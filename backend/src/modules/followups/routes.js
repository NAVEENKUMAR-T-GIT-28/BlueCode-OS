import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../core/middleware/auth.js';
import { db } from '../../infrastructure/database/supabase.js';
import { ok, parse, uuid, wrap, findOwned, HttpError } from '../../shared/helpers.js';
import { scheduleChanges } from './signals.js';
import { config } from './config.js';
import { queueFields } from './fields.js';

const r=Router();
r.use(requireAuth);
const table='followup_sequences';
r.get('/automation/status',wrap(async(req,res)=>{
  const scoped=()=>db.from(table).select('id',{count:'exact',head:true}).eq('startup_id',req.user.startupId);
  const results=await Promise.all([scoped().eq('stage',1).eq('status','due'),scoped().in('stage',[2,3]).eq('status','waiting'),
    scoped().eq('status','completed_no_reply'),scoped().eq('status','paused')]);
  const [first,second,completed,paused]=results.map(result=>{ok(result);return result.count;});
  const next=ok(await db.from(table).select('available_at').eq('startup_id',req.user.startupId)
    .in('status',['new','waiting','due']).order('available_at').limit(1).maybeSingle());
  res.json({...config,first,second,completed,paused,next:config.enabled ? next?.available_at || null : null});
}));
r.get('/',wrap(async(req,res,next)=>{
  if (!req.query.stage && !req.query.view) return next('router'); // Existing record-only API.
  const {stage,limit,offset,view}=parse(z.object({stage:z.coerce.number().int().min(1).max(2).optional(),
    limit:z.coerce.number().int().min(1).max(100).default(20),offset:z.coerce.number().int().nonnegative().default(0),
    view:z.enum(['due','all']).default('due')}),req.query);
  let q=db.from(table).select(queueFields,{count:'exact'}).eq('startup_id',req.user.startupId);
  if (stage && view === 'all') {
    // Preserve first-send history after the workflow advances to its final check.
    q = stage === 1
      ? q.or('and(stage.eq.1,status.neq.completed_no_reply),first_sent_at.not.is.null')
      : q.or('stage.in.(2,3),status.eq.completed_no_reply');
  } else if (stage) q = q.eq('stage', stage);
  if(view==='due') q=q.eq('status','due');
  const result=await q.order('next_at',{nullsFirst:false}).order('id').range(offset,offset+limit-1);
  res.json({followUps:ok(result),total:result.count});
}));
r.get('/:id',wrap(async(req,res)=>{
  const sid=req.user.startupId;
  const sequence=await findOwned(table,parse(uuid,req.params.id),sid,queueFields+',history,original_id');
  const messages=ok(await db.from('mail_messages').select('id,subject,recipient,submission,thread_id,gmail_id,created_at,mail_observations(kind,excerpt,observed_at)')
    .eq('startup_id',sid).eq('outreach_id',sequence.outreach_id).order('created_at'));
  const replies=ok(await db.from('outreach_replies').select('*').eq('startup_id',sid).eq('outreach_id',sequence.outreach_id));
  res.json({followUp:sequence,messages,replies});
}));
r.patch('/:id',wrap(async(req,res,next)=>{
  if(!req.body?.action) return next('router');
  const sid=req.user.startupId;
  const body=z.string().trim().min(1).max(10000);
  const input=parse(z.object({action:z.enum(['approve','edit','pause','resume','cancel']),first_body:body.optional(),}).strict(),req.body);
  const row=await findOwned(table,parse(uuid,req.params.id),sid);
  const allowed={approve:['waiting','due'],edit:['new','waiting','due','paused'],pause:['new','waiting','due'],resume:['paused'],cancel:['new','waiting','due','paused']};
  if(!allowed[input.action].includes(row.status) || (input.action==='approve' && row.approved))
    throw new HttpError(409,'Sequence changed. Refresh the queue.');
  const patch={};
  if(input.action==='approve' || input.action==='edit'){
    if(input.first_body && row.stage===1) patch.first_body=input.first_body;
    if(row.stage!==1 || (row.review_until && Date.parse(row.review_until)<=Date.now())) throw new HttpError(409,'Follow-up review has ended.');
    if(input.action==='approve') {
      patch.approved=true;
      if(row.status==='due') patch.next_at=new Date().toISOString();
    }
    if(!Object.keys(patch).length) throw new HttpError(400,'Provide editable message content.');
  } else if(input.action==='cancel') Object.assign(patch,{status:'cancelled',next_at:null});
  else if(input.action==='pause') patch.status='paused';
  else {
    patch.status=row.review_until ? 'due' : 'waiting';
    if(row.review_until) patch.next_at=row.review_until;
    else if(row.stage===1) patch.next_at=new Date(Date.parse(row.original_sent_at)+config.delays[0]*1000).toISOString();
  }
  const result=ok(await db.from(table).update(patch).eq('startup_id',sid).eq('id',row.id).eq('stage',row.stage)
    .eq('status',row.status).eq('approved',row.approved).or('lease_until.is.null,lease_until.lt.'+new Date().toISOString()).select().maybeSingle());
  if(!result) throw new HttpError(409,'Sequence is being processed. Refresh and retry.');
  scheduleChanges.emit('changed');
  res.json({followUp:result});
}));
export default r;
