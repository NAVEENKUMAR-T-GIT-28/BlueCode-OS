import { db } from '../../infrastructure/database/supabase.js';
import { findOwned, ok } from '../../shared/helpers.js';
import { submit } from '../outreach/services/submission.js';
import {matchesReceipt,receiptCost} from '../outreach/services/reconcile.js';
import { syncThread } from '../outreach/services/delivery.js';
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
  const workspace=ok(await db.from('startups').select('status').eq('id',sid).single());
  if(workspace.status!=='active')throw Error('Workspace unavailable');
  const optOut=ok(await db.from('mail_observations').select('event_key,mail_messages!inner(startup_id,recipient)')
   .eq('mail_messages.startup_id',sid).eq('mail_messages.recipient',row.original.recipient).eq('kind','REPLIED')
   .or('excerpt.ilike.*unsubscribe*,excerpt.ilike.*remove me*,excerpt.ilike.*stop emailing*').limit(1));
  if(optOut.length)return {stop:'cancelled'};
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
  const thread = await syncThread(sid,original);
  const anchor = thread.findIndex(m => m.id === original.gmail_id);
  if (anchor < 0) throw new Error('Original message is missing from the Gmail thread.');
  for (const mail of thread.slice(anchor+1)) {
    const event = classifyIncoming(mail,original);
    if (event) return { stop:event.kind === 'REPLIED' ? 'replied' : 'cancelled' };
  }
  const parent = thread.find(m => m.id === previous.gmail_id);
  const header = parent?.payload?.headers?.find(h => h.name.toLowerCase()==='message-id')?.value;
  if (!header) throw new Error('Gmail message header is unavailable.');
  return { user:{id:user.id,startupId:sid}, original, previous:{...previous,reply_header:header}, thread };
}

async function deliverStage(s,{user,original,previous,thread},stored){
  if(stored){
    if(stored.submission==='SUBMITTED')return stored.accepted_at;
    const matches=thread.filter(m=>matchesReceipt(stored,m));
    const receipt=matches.length===1?matches[0]:null;
    if(!receipt||!receipt.id)throw Error('Reconciliation required.');
    const cost=await receiptCost(user,'mail:'+stored.draft_revision_id);
    const result=ok(await db.rpc('followup_dispatch',{sid:s.startup_id,actor:user.id,seq:s.id,action:'confirmed',
      payload:{claim:stored.id,gmail_id:receipt.id,thread_id:original.thread_id,cost}}));
    if(!['duplicate','settled'].includes(result))throw Error('Reconciliation required.');
    return new Date(Number(receipt.internalDate)).toISOString();
  }
  const body=s.stage===1?s.first_body:s.final_body;
  if(!body?.trim()||previous.thread_id!==original.thread_id||previous.sender!==original.sender||previous.recipient!==original.recipient)
   throw Error('Original mailbox and thread required.');
  const saved=await submit(user,{recipient:original.recipient,subject:original.subject,body},
    {sequence:s,parent:original,header:previous.reply_header});
  return saved.accepted_at;
}

export async function processClaim(s) {
  const save = async patch => ok(await db.from('followup_sequences').update({
    lease_id:null, lease_until:null, retry_at:null, last_error:null, ...patch
  }).eq('id',s.id).eq('lease_id',s.lease_id));
  async function reviewRejected(){
    // The database verifies the failed receipt and releases only this stage slot.
    ok(await db.from('followup_sequences').update({
      status:'paused', approved:false, send_revision:null, lease_id:null, lease_until:null,
      retry_at:null, last_error:'Gmail rejected this follow-up. Resume to review and approve a new revision, or cancel.'
    }).eq('startup_id',s.startup_id).eq('id',s.id).eq('lease_id',s.lease_id)
      .eq('status','due').eq('send_revision',s.send_revision));
  }
  try {
    // Resolve a committed failure even if Gmail is now disconnected.
    let stored;
    if(s.status==='due' && s.approved && s.send_revision && s.send_revision===s.revision_id){
      const key='followup:'+s.outreach_id+':'+s.stage;
      stored=ok(await db.from('mail_messages').select('*').eq('startup_id',s.startup_id).eq('request_key',key).maybeSingle());
      if(stored && stored.draft_revision_id!==s.send_revision)throw Error('Different revision reserved.');
      if(stored?.submission==='SEND_FAILED')return reviewRejected();
    }
    await advance(s, {save, inspect: () => inspectSequence(s), deliver: inspection => deliverStage(s, inspection, stored)});
  } catch (e) {
    if (e.providerRejected===true) return reviewRejected();
    if (e.message === 'Outreach to this recipient is suppressed.') return save({status:'cancelled',next_at:null});
    await save({last_error:'Gmail check or settlement incomplete.', retry_at:new Date(Date.now()+60000).toISOString()});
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
