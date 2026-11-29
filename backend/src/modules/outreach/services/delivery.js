import { randomUUID } from 'node:crypto';
import { db } from '../../../infrastructure/database/supabase.js';
import { ok, HttpError } from '../../../shared/helpers.js';
import { gmail, tokenRequest, unseal } from '../../../infrastructure/providers/gmail/client.js';
import { compose, classifyIncoming, classifyIntent } from './message.js';

export async function session(sid) {
  const connection = ok(await db.from('mailbox_connections').select('email,gmail_refresh_cipher')
    .eq('startup_id', sid).eq('provider', 'google').eq('connected', true).maybeSingle());
  if (!connection?.gmail_refresh_cipher) throw new HttpError(409, 'Connect Gmail in Settings first.');
  const grant = await tokenRequest({ grant_type: 'refresh_token', refresh_token: unseal(connection.gmail_refresh_cipher, sid) });
  return { sender: connection.email, access: grant.access_token };
}

export async function send(sid, input, requestKey, parent, outreachId = parent?.outreach_id || null) {
  const existing = ok(await db.from('mail_messages').select('id,submission').eq('startup_id', sid).eq('request_key', requestKey).maybeSingle());
  if (existing) return existing;
  const { sender, access } = await session(sid);
  if (parent && parent.sender !== sender) throw new HttpError(409, 'Reconnect the original sending mailbox.');
  const id = randomUUID(), token = randomUUID();
  const base = process.env.PUBLIC_TRACKING_URL?.replace(/\/+$/, '');
  const message = compose({ sender, recipient: input.to, subject: input.subject, body: input.body, id, token,
    replyTo: parent?.reply_header, trackingBase: base ? base + '/api/outreach/track' : null });
  // Reserve before handing the message to Google. Retried requests cannot send it twice.
  ok(await db.from('mail_messages').insert({ id, startup_id: sid, request_key: requestKey, tracking_token: token,
    sender, recipient: input.to, subject: input.subject, links: message.links, outreach_id: outreachId }));
  let receipt;
  try {
    receipt = await gmail(access, 'messages/send', { raw: message.raw, ...(parent && { threadId: parent.thread_id }) });
  } catch (error) {
    const state = error.providerStatus && error.providerStatus < 500 ? 'SEND_FAILED' : 'DELIVERY_UNKNOWN';
    ok(await db.from('mail_messages').update({ submission: state }).eq('id', id).eq('startup_id', sid));
    throw new HttpError(502, state === 'SEND_FAILED' ? 'Gmail rejected the message.' : 'Submission uncertain. Check Gmail Sent before trying again.');
  }
  const sent = ok(await db.from('mail_messages').update({ submission: 'SUBMITTED', gmail_id: receipt.id, thread_id: receipt.threadId })
    .eq('id', id).eq('startup_id', sid).select('id,submission').single());
  if (outreachId && !parent) {
    ok(await db.from('outreach').update({ status: 'sent', sent_at: new Date().toISOString() })
      .eq('id', outreachId).eq('startup_id', sid).eq('status', 'approved'));
  }
  return sent;
}

export async function syncThread(sid, original) {
  if (!original.thread_id) throw new HttpError(409, 'No Gmail thread is available for this message.');
  const { sender, access } = await session(sid);
  if (sender !== original.sender) throw new HttpError(409, 'Reconnect the original sending mailbox.');
  const thread = await gmail(access, 'threads/' + encodeURIComponent(original.thread_id) + '?format=full');
  const messages = thread.messages || [];
  const start = messages.findIndex(m => m.id === original.gmail_id);
  if (start < 0) return;
  for (const m of messages.slice(start + 1)) {
    if (m.labelIds?.includes('SENT')) break;
    const observation = classifyIncoming(m, original);
    if (!observation) continue;
    ok(await db.from('mail_observations').upsert({ message_id: original.id, ...observation },
      { onConflict: 'message_id,event_key', ignoreDuplicates: true }));
    if (observation.kind === 'REPLIED' && original.outreach_id) {
      ok(await db.from('outreach_replies').upsert({
        startup_id: sid, outreach_id: original.outreach_id, body: observation.excerpt || 'Reply received by Gmail.',
        provider_message_id: observation.provider_message_id, intent: classifyIntent(observation.excerpt),
        intent_source: 'keyword', received_at: observation.observed_at
      }, { onConflict: 'startup_id,provider_message_id', ignoreDuplicates: true }));
      ok(await db.from('outreach').update({ status: 'replied' }).eq('id', original.outreach_id).eq('startup_id', sid));
      await db.from('follow_ups').update({ status: 'cancelled' })
        .eq('outreach_id', original.outreach_id).eq('startup_id', sid).eq('status', 'pending');
    }
  }
}
