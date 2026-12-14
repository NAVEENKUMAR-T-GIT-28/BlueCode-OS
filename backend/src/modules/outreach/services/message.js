import { randomUUID } from 'node:crypto';

const escape = text => text.replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);

export function compose({ sender, recipient, subject, body, token, id, trackingBase, replyTo }) {
  const links = [];
  const parts = [];
  let cursor = 0;
  const webLinks = /(?<![\w@./:-])(?:https?:\/\/[^\s<>"']+|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}\b(?:[/?#][^\s<>"']*)?)/gi;
  let plain = '';
  for (const match of body.matchAll(webLinks)) {
    const raw = match[0].replace(/[.,;!?)]+$/, '');
    const destination = /^https?:/i.test(raw) ? raw : `https://${raw}`;
    if (!URL.canParse(destination)) continue;
    parts.push(escape(body.slice(cursor, match.index)));
    const href = trackingBase ? trackingBase + '/click/' + token + '/' + links.length : destination;
    if (trackingBase) links.push(destination);
    plain += body.slice(cursor, match.index) + (trackingBase ? href : raw);
    parts.push('<a href="' + escape(href) + '">' + escape(raw) + '</a>');
    cursor = match.index + raw.length;
  }
  parts.push(escape(body.slice(cursor)));
  const html = parts.join('').replace(/\r?\n/g, '<br>') +
    (trackingBase ? '<img alt="" width="1" height="1" src="' + escape(trackingBase) + '/open/' + token + '.gif">' : '');
  const boundary = randomUUID();
  const headers = ['From: ' + sender, 'To: ' + recipient, 'Date: ' + new Date().toUTCString(),
    'Message-ID: <' + id + '@' + sender.split('@').pop() + '>',
    'Subject: =?UTF-8?B?' + Buffer.from(subject).toString('base64') + '?=', 'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="' + boundary + '"'];
  if (replyTo && /^<[^<>\s]+>$/.test(replyTo)) headers.push('In-Reply-To: ' + replyTo, 'References: ' + replyTo);
  for (const [type, content] of [['plain', plain + body.slice(cursor)], ['html', html]]) {
    headers.push('', '--' + boundary, 'Content-Type: text/' + type + '; charset=UTF-8',
      'Content-Transfer-Encoding: base64', '', Buffer.from(content).toString('base64').match(/.{1,76}/g)?.join('\r\n') || '');
  }
  headers.push('--' + boundary + '--', '');
  return { raw: Buffer.from(headers.join('\r\n')).toString('base64url'), links };
}

export function classifyIntent(text) {
  const value = String(text || '').toLowerCase();
  if (/(not interested|unsubscribe|remove me|no thanks|stop emailing)/.test(value)) return 'negative';
  if (/(maybe|not now|later|next (quarter|month)|send (more )?(info|details))/.test(value)) return 'neutral';
  if (/(interested|sounds good|let'?s (talk|chat|meet)|schedule|book|call|demo|available)/.test(value)) return 'positive';
  return 'unknown';
}

export function classifyIncoming(message, original) {
  if (message.id === original.gmail_id || message.labelIds?.some(label => ['SENT','DRAFT'].includes(label))) return null;
  const entries = message.payload?.headers;
  if (!Array.isArray(entries) || entries.some(h => typeof h?.name !== 'string' || typeof h.value !== 'string'))
    throw new Error('Ambiguous Gmail message headers');
  const headers = Object.create(null);
  for (const {name,value} of entries) {
    const key = name.toLowerCase();
    if (['from','auto-submitted','x-autoreply','subject','message-id'].includes(key) && Object.hasOwn(headers,key))
      throw new Error('Ambiguous duplicate Gmail message header');
    headers[key] = value;
  }
  const from = (headers.from?.match(/<([^>]+)>/)?.[1] || headers.from || '').trim().toLowerCase();
  const text = [message.snippet || ''];
  function collect(part) {
    if (part?.body?.data && ['text/plain','message/delivery-status'].includes(part.mimeType)) {
      text.push(Buffer.from(part.body.data, 'base64url').toString('utf8').slice(0, 12000));
    }
    part?.parts?.forEach(collect);
  }
  collect(message.payload);
  const content = text.join('\n');
  let kind;
  if (/^(mailer-daemon|postmaster)@/i.test(from) && /(?:\b5\.\d\.\d\b|undeliverable|delivery failed|address not found)/i.test(content + ' ' + headers.subject)) {
    kind = /5\.1\.1|address not found/i.test(content) ? 'ADDRESS_NOT_FOUND' : 'BOUNCED';
  } else if (from === original.recipient.toLowerCase()) {
    if (/^auto-(submitted|generated|replied)(?:\s*;|\s*$)/i.test(headers['auto-submitted']||'')||headers['x-autoreply']) return null;
    if (/out of office|automatic reply|auto.reply/i.test(headers.subject||'')||
        (headers['auto-submitted']&&!/^no$/i.test(headers['auto-submitted']))) throw new Error('Ambiguous automatic reply');
    kind = 'REPLIED';
  } else throw new Error('Ambiguous Gmail thread sender');
  return { kind, event_key: message.id, provider_message_id: message.id, excerpt: (text[1] || text[0]).slice(0, 4000),
    observed_at: new Date(Number(message.internalDate)).toISOString(), reply_header: headers['message-id'] || null };
}
