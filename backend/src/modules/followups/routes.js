import { Router } from 'express';
import { z } from 'zod';
import { requireAuth,requireRole } from '../../core/middleware/auth.js';
import { db } from '../../infrastructure/database/supabase.js';
import { ok, parse, uuid, wrap, findOwned, HttpError } from '../../shared/helpers.js';
import { scheduleChanges } from './signals.js';
import { config } from './config.js';
import { queueFields } from './fields.js';

const r=Router();
r.use(requireAuth,requireRole('owner'),(req,res,next)=>{
 res.set('Cache-Control','no-store');
 if(req.method==='PATCH'&&req.get('X-CSRF-Token')!=='bluecode-browser')return next(new HttpError(403,'CSRF header required'));
 next();
});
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
  const messages=ok(await db.from('mail_messages').select('id,subject,body,recipient,submission,thread_id,gmail_id,created_at,mail_observations(kind,excerpt,observed_at)')
    .eq('startup_id',sid).eq('outreach_id',sequence.outreach_id).order('created_at'));
  const replies=ok(await db.from('outreach_replies').select('*').eq('startup_id',sid).eq('outreach_id',sequence.outreach_id));
  res.json({followUp:sequence,messages,replies});
}));
import {gmailDirectCost} from '../../infrastructure/providers/gmail/client.js';
import {draftEngine} from '../../ai/runtime/outreach.js';

// Dispatch checks the initial provider. Reject mock follow-up output before persistence.
export function followupBody(result){
 const provider=result.provider?.trim().toLowerCase();
 if(!provider||provider==='mock')throw new HttpError(409,'Mock follow-ups cannot enter the delivery workflow.');
 return result.output.body;
}

r.patch('/:id',wrap(async(req,res)=>{
 const sid=req.user.startupId,actor=req.user.id,seq=parse(uuid,req.params.id);
 const {action,stage,revisionId,body,requestId,confirm}=parse(z.object({
  action:z.enum(['generate','edit','approve','send','pause','resume','cancel']),
  stage:z.number().int().min(1).max(2),revisionId:uuid.nullable(),
  body:z.string().trim().min(1).max(10000).optional(),requestId:uuid.optional(),confirm:z.literal(true).optional()
 }).strict(),req.body);
 const payload={stage,revisionId};
 if(action==='edit')payload.body=body;
 if(action==='send')Object.assign(payload,{confirm,estimate:gmailDirectCost()});
 if(action==='generate'){
  const row=await findOwned(table,seq,sid,queueFields);
  if(!requestId||row.status!=='due'||stage!==row.stage||row.revision_id!==revisionId||row.send_revision)
    throw new HttpError(409,'Refresh the follow-up.');
  const messages=ok(await db.from('mail_messages').select('subject,body,recipient,request_key')
   .eq('startup_id',sid).eq('outreach_id',row.outreach_id).eq('submission','SUBMITTED').order('accepted_at'));
  const prior=messages.filter(m=>m.request_key.startsWith('outreach:')||m.request_key.startsWith('followup:'));
  if(prior.length!==stage||prior.some(m=>!m.body||m.recipient!==row.original.recipient))throw new HttpError(409,'Missing sent context.');
  const profile=ok(await db.from('startups').select('company_name,product').eq('id',sid).single());
  const context={company:row.outreach.prospects.company,product:profile.product,position:row.outreach.prospects.decision_makers.find(c=>c.email===row.original.recipient)?.position,
    signature:profile.company_name,settings:{callToAction:'reply'},prior:prior.map(({subject,body})=>({subject,body})),evidence:{company:row.outreach.prospects.company}};
  payload.operationKey='followup-draft:'+seq+':'+requestId;
  const result=await draftEngine(db,context).execute({workflowId:'outreach.generate',input:context,user:req.user,operationKey:payload.operationKey});
  payload.body=followupBody(result);
 }
 const result=ok(await db.rpc('followup_action',{sid,actor,seq,action,payload}));
 if(result!==action)throw new HttpError(409,'Check the current stage, approval and allowance.');
 scheduleChanges.emit('changed');
 res.json({action});
}));
export default r;
