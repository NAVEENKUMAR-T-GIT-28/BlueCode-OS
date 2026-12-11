import { db } from '../../infrastructure/database/supabase.js';
import { findOwned, ok } from '../../shared/helpers.js';
import { activeUser } from '../../core/middleware/auth.js';
import { send, syncThread } from '../outreach/services/delivery.js';
import { requireGmail } from '../../infrastructure/providers/gmail/client.js';
import { classifyIncoming } from '../outreach/services/message.js';
import { scheduleChanges } from './signals.js';
import { advance } from './workflow.js';
import { config } from './config.js';

import { inspectionFields } from './fields.js';

const terminal = /declined|not interested|rejected|do not contact|unsubscrib|meeting booked|closed|bounced/i;

async function inspectSequence(s) {
  const sid = s.startup_id;
  const row = await findOwned('followup_sequences',s.id,sid,inspectionFields);
  const o = row.outreach, p = o.prospects;
  const ui = p?.ui || {};
  if (row.lease_id !== s.lease_id || !p || terminal.test(p.pipeline_status) || terminal.test(o.status) ||
    terminal.test(ui.status) || terminal.test(ui.intent) || ui.meetingBooked || ui.bookingLinkSent || ui.unsubscribed || ui.doNotContact || ['negative','unsubscribe'].includes(String(ui.replyIntent || ui.intent).toLowerCase())) return { stop:'cancelled' };
  if (ui.replyReceived || o.status === 'replied') return { stop:'replied' };
  const person = p.decision_makers.find(c => c.email?.toLowerCase() === row.original.recipient.toLowerCase());
  if (!person) return { stop:'cancelled' };
  const user = ok(await db.from('users').select('id').eq('startup_id',sid).single());
  await activeUser({sid,sub:user.id});
  const blocked = ok(await db.from('hunter_suppressions').select('domain')
    .in('domain',[p.domain,row.original.recipient.split('@').pop()].filter(Boolean).map(d=>d.toLowerCase())).limit(1));
  if (blocked.length) return { stop:'cancelled' };
  const observed = ok(await db.from('mail_observations').select('kind,mail_messages!inner(outreach_id,startup_id)')
    .eq('mail_messages.startup_id',sid).eq('mail_messages.outreach_id',s.outreach_id)
    .in('kind',['REPLIED','ADDRESS_NOT_FOUND','BOUNCED']).limit(1));
  if (observed.length) return {stop:observed[0].kind==='REPLIED'?'replied':'cancelled'};
  const original = await findOwned('mail_messages',s.original_id,sid);
  const recorded = ok(await db.from('outreach_replies').select('id').eq('startup_id',sid).eq('outreach_id',s.outreach_id).limit(1));
  if (recorded.length) return { stop:'replied' };
  const previous = s.stage === 1 ? original : ok(await db.from('mail_messages').select('*').eq('startup_id',sid)
    .eq('request_key','followup:'+s.outreach_id+':'+(s.stage-1)).single());
  requireGmail();
  // Approval can reuse the thread header captured at the first deadline.
  // A retry still reads Gmail to reconcile an uncertain submission.
  if (s.status === 'due' && s.approved && s.stage === 1 && s.parent_message_header &&
      !s.retry_at && Date.parse(s.review_until) > Date.now()) {
    return {original, previous:{...previous,reply_header:s.parent_message_header}, thread:[]};
  }
  const thread = await syncThread(sid,previous);
  const anchor = thread.findIndex(m => m.id === original.gmail_id);
  if (anchor < 0) throw new Error('Original message is missing from the Gmail thread.');
  for (const mail of thread.slice(anchor+1)) {
    const event = classifyIncoming(mail,original);
    if (event) return { stop:event.kind === 'REPLIED' ? 'replied' : 'cancelled' };
  }
  const parent = thread.find(m => m.id === previous.gmail_id);
  const header = parent?.payload?.headers?.find(h => h.name.toLowerCase()==='message-id')?.value;
  if (!header) throw new Error('Gmail message header is unavailable.');
  return { original, previous:{...previous,reply_header:header}, thread };
}

async function deliverStage(s, {original, previous, thread}) {
  const sid = s.startup_id;
  const key = 'followup:' + s.outreach_id + ':' + s.stage;
  const body = s.first_body.trim();
  if (!body || !original.subject.trim()) throw new Error('Review the follow-up content.');
  const result = await send(sid,{to:original.recipient,subject:original.subject,body},key,previous,s.outreach_id,s);
  const stored = await findOwned('mail_messages',result.id,sid);
  const header = '<'+stored.id+'@'+original.sender.split('@').pop()+'>';
  const receipt = thread.find(m => m.labelIds?.includes('SENT') && m.payload?.headers?.some(h => h.name.toLowerCase()==='message-id' && h.value===header));
  if (stored.submission === 'SEND_FAILED') throw new Error('Gmail rejected the follow-up. Review this sequence.');
  if (stored.submission !== 'SUBMITTED') {
    if (!receipt) throw new Error('Submission requires reconciliation. Check Gmail Sent before further delivery.');
    ok(await db.from('mail_messages').update({submission:'SUBMITTED',gmail_id:receipt.id,thread_id:original.thread_id}).eq('startup_id',sid).eq('id',stored.id));
  }
  return receipt ? new Date(Number(receipt.internalDate)).toISOString() : new Date().toISOString();
}

export async function processClaim(s) {
  const save = async patch => ok(await db.from('followup_sequences').update({
    lease_id:null, lease_until:null, retry_at:null, last_error:null, ...patch
  }).eq('id',s.id).eq('lease_id',s.lease_id));
  try {
    await advance(s, {save, inspect: () => inspectSequence(s), deliver: inspection => deliverStage(s, inspection)});
  } catch (e) {
    if (e.message === 'Gmail rejected the follow-up. Review this sequence.') return save({status:'paused', last_error:e.message});
    if (e.message === 'Outreach to this recipient is suppressed.') return save({status:'cancelled',next_at:null});
    await save({last_error:e.message, retry_at:new Date(Date.now()+60000).toISOString()});
  }
}

export function startFollowups() {
  if (!config.enabled) return () => {};
  let timer, running = false, pending = false, stopped = false;
  function wake() {
    if (stopped) return;
    clearTimeout(timer);
    if (running) { pending = true; return; }
    timer = setTimeout(drain, 0);
    timer.unref();
  }
  async function drain() {
    if (stopped || running) return;
    running = true;
    let delay;
    try {
      while (!stopped) {
        const [job] = ok(await db.rpc('claim_due_followup'));
        if (!job) break;
        await processClaim(job);
      }
      const next = ok(await db.from('followup_sequences').select('available_at')
        .in('status',['new','waiting','due']).order('available_at').limit(1).maybeSingle());
      if (next) delay = Math.max(0, Date.parse(next.available_at) - Date.now());
    } catch (e) {
      console.error('[follow-ups]',e.message);
      delay = 60000;
    } finally {
      running = false;
      if (!stopped && (pending || delay !== undefined)) {
        timer = setTimeout(drain, pending ? 0 : Math.min(delay,2147483647));
        timer.unref();
      }
      pending = false;
    }
  }
  scheduleChanges.on('changed',wake);
  wake();
  return () => { stopped=true; clearTimeout(timer); scheduleChanges.off('changed',wake); };
}
