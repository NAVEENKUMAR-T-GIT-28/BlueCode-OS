import { scheduleChanges } from '../../followups/signals.js';
import { randomUUID } from 'node:crypto';
import { db } from '../../../infrastructure/database/supabase.js';
import { ok, HttpError, findOwned } from '../../../shared/helpers.js';
import { gmail, tokenRequest, unseal } from '../../../infrastructure/providers/gmail/client.js';
import { compose, classifyIncoming, classifyIntent } from './message.js';

async function session(sid) {
  const connection = ok(await db.from('mailbox_connections').select('email,gmail_refresh_cipher')
    .eq('startup_id', sid).eq('provider', 'google').eq('connected', true).maybeSingle());
  if (!connection?.gmail_refresh_cipher) throw new HttpError(409, 'Connect Gmail in Settings first.');
  const grant = await tokenRequest({ grant_type: 'refresh_token', refresh_token: unseal(connection.gmail_refresh_cipher, sid) });
  return { sender: connection.email, access: grant.access_token };
}

export async function send(sid, input, requestKey, parent, outreachId = parent?.outreach_id || null, job = null) {
  const existing = ok(await db.from('mail_messages').select('id,submission').eq('startup_id', sid).eq('request_key', requestKey).maybeSingle());
  if (existing) return existing;
  if (outreachId) {
    const draft=await findOwned('outreach',outreachId,sid,'draft_provider');
    if (draft.draft_provider==='mock') throw new HttpError(409,'Mock drafts cannot be delivered.');
  }
  const domain = input.to.split('@').pop().toLowerCase();
  const blocked = ok(await db.from('hunter_suppressions').select('domain').eq('domain', domain).maybeSingle());
  const optOut = ok(await db.from('mail_observations')
    .select('event_key,mail_messages!inner(startup_id,recipient)').eq('kind', 'REPLIED')
    .eq('mail_messages.startup_id', sid).ilike('mail_messages.recipient', input.to.replace(/[\\%_]/g, '\\$&'))
    .or('excerpt.ilike.unsubscribe*,excerpt.ilike.please unsubscribe*,excerpt.ilike.remove me*,excerpt.ilike.please remove me*,excerpt.ilike.stop emailing*,excerpt.ilike.please stop emailing*')
    .limit(1).maybeSingle());
  if (blocked || optOut) throw new HttpError(409, 'Outreach to this recipient is suppressed.');
  const { sender, access } = await session(sid);
  if (parent && parent.sender !== sender) throw new HttpError(409, 'Reconnect the original sending mailbox.');
  const id = randomUUID(), token = randomUUID();
  const base = process.env.PUBLIC_TRACKING_URL?.replace(/\/+$/, '');
  const message = compose({ sender, recipient: input.to, subject: input.subject, body: input.body, id, token,
    replyTo: parent?.reply_header, trackingBase: base ? base + '/api/mail/track' : null });
  // Reserve before handing the message to Google. Retried requests cannot send it twice.
  const payload = { id, startup_id: sid, request_key: requestKey, tracking_token: token,
    sender, recipient: input.to, subject: input.subject, links: message.links, outreach_id: outreachId };
  const reservation = job ? await db.rpc('reserve_followup_message',{sequence_id:job.id, lease:job.lease_id, payload})
    : await db.from('mail_messages').insert(payload);
  if (reservation.error?.code === '23505') {
    return ok(await db.from('mail_messages').select('id,submission').eq('startup_id', sid).eq('request_key', requestKey).single());
  }
  ok(reservation);
  let receipt;
  try {
    receipt = await gmail(access, 'messages/send', { raw: message.raw, ...(parent && { threadId: parent.thread_id }) });
  } catch (error) {
    if (job && error.providerStatus === 429) {
      // Google explicitly rejected this attempt. Allow a later worker to reserve it again.
      ok(await db.from('mail_messages').delete().eq('id',id).eq('startup_id',sid).eq('submission','SENDING'));
      throw error;
    }
    const state = error.providerStatus && error.providerStatus < 500 ? 'SEND_FAILED' : 'DELIVERY_UNKNOWN';
    ok(await db.from('mail_messages').update({ submission: state }).eq('id', id).eq('startup_id', sid));
    throw new HttpError(502, state === 'SEND_FAILED' ? 'Gmail rejected the message.' : 'Submission uncertain. Check Gmail Sent before trying again.');
  }
  const saved = await db.from('mail_messages').update({ submission: 'SUBMITTED', gmail_id: receipt.id, thread_id: receipt.threadId })
    .eq('id', id).eq('startup_id', sid).select('id,submission').single();
  if (saved.error) throw new HttpError(502,'Gmail accepted the message but its receipt could not be saved. Reconcile the reserved message with Gmail Sent before any further delivery.');
  const sent = saved.data;
  if (!parent && outreachId) scheduleChanges.emit('changed');
  return sent;
}

export async function syncThread(sid, original) {
  if (!original.thread_id) throw new HttpError(409, 'No Gmail thread is available for this message.');
  const { sender, access } = await session(sid);
  if (sender !== original.sender) throw new HttpError(409, 'Reconnect the original sending mailbox.');
  const thread = await gmail(access, 'threads/' + encodeURIComponent(original.thread_id) + '?format=full');
  const messages = thread.messages || [];
  const start = messages.findIndex(m => m.id === original.gmail_id);
  if (start < 0) throw new HttpError(409, 'Original Gmail message missing from thread.');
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
      ok(await db.from('follow_ups').update({ status: 'cancelled' })
        .eq('outreach_id', original.outreach_id).eq('startup_id', sid).eq('status', 'pending'));
    }
  }
  return messages;
}


async function sendDraft(sid, id, input) {
  const key = 'outreach:' + id;
  const previous = ok(await db.from('mail_messages').select('id,submission')
    .eq('startup_id', sid).eq('request_key', key).maybeSingle());
  if (previous) return previous;
  const draft = await findOwned('outreach', id, sid,
    'subject,body,status,decision_maker_id,prospects(decision_makers(id,email,is_primary))');
  const contacts = draft.prospects?.decision_makers || [];
  const contact = draft.decision_maker_id ? contacts.find(c => c.id === draft.decision_maker_id)
    : contacts.find(c => c.is_primary) || contacts[0];
  if (!/^approved\b/i.test(draft.status) || draft.subject !== input.subject || draft.body !== input.body ||
      contact?.email?.toLowerCase() !== input.to.toLowerCase()) {
    throw new HttpError(409, 'Save and approve the current draft and recipient before sending.');
  }
  return send(sid, input, key, null, id);
}

async function sendReply(sid, message, input) {
  const incoming = ok(await db.from('mail_observations').select('reply_header')
    .eq('message_id', message.id).eq('event_key', input.eventKey).eq('kind', 'REPLIED').maybeSingle());
  if (!incoming) throw new HttpError(404, 'Reply not found.');
  const subject = /^re:/i.test(message.subject) ? message.subject : 'Re: ' + message.subject;
  return send(sid, { to:message.recipient, subject, body:input.body }, 'reply:' + input.requestId, { ...message, ...incoming });
}

const historyFields = 'id,outreach_id,subject,recipient,submission,created_at,mail_observations(event_key,kind,excerpt,observed_at)';

export async function processMessage(sid, id, input) {
  let messageId = id;
  if (input.action === 'send') {
    messageId = (await sendDraft(sid, id, input)).id;
  } else if (input.action === 'reply') {
    const parent = await findOwned('mail_messages', id, sid);
    messageId = (await sendReply(sid, parent, input)).id;
  }
  const message = await findOwned('mail_messages', messageId, sid);
  if (message.submission !== 'SUBMITTED') {
    return { synced: false, message: await findOwned('mail_messages', messageId, sid, historyFields) };
  }
  // Repair the draft status on retry if the provider receipt was stored before an interruption.
  if (message.outreach_id && message.request_key === 'outreach:' + message.outreach_id) {
    ok(await db.from('outreach').update({ status: 'sent', sent_at: new Date().toISOString() })
      .eq('id', message.outreach_id).eq('startup_id', sid).eq('status', 'approved'));
  }
  const synced = input.action === 'sync';
  if (synced) await syncThread(sid, message);
  return { synced, message: await findOwned('mail_messages', messageId, sid, historyFields) };
}
