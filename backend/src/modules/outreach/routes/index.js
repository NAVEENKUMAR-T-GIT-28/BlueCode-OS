import { Router } from "express";
import { z } from "zod";
import { db } from "../../../infrastructure/database/supabase.js";
import { requireAuth,requireRole } from "../../../core/middleware/auth.js";
import { wrap, parse, ok, HttpError, findOwned, uuidParams, uuid } from "../../../shared/helpers.js";

import {generateBatch,regenerateInitial} from '../services/batches.js';
import {revision,deliverQueued,conversation} from '../services/submission.js';
import {syncThread} from '../services/delivery.js';
import {reconcile} from '../services/reconcile.js';

import {fixtureId,saveTestRecipient,prepareTestRecipient,readTestRecipient} from '../../workspace/services/demoSeed.js';
const r=Router();
r.use(requireAuth,requireRole('owner'),(req,res,next)=>{
 res.set('Cache-Control','no-store');
 if(req.method!=='GET'&&req.get('X-CSRF-Token')!=='bluecode-browser')return next(new HttpError(403,'CSRF header required'));
 next();
});
r.param("id", (req, res, next) => uuidParams("id")(req, res, next));


const details = "id,created_at,updated_at,approved_at,draft_generated_at,status,subject,body,decision_maker_id,draft_provider, outreach_draft_revisions(id,revision,stage,recipient,context_snapshot,approved_at), followup_sequences(status), prospects(company), outreach_replies(*), follow_ups(*), mail_messages(id,recipient,subject,links,submission,accepted_at,created_at,thread_id,mail_observations(event_key,kind,excerpt,observed_at))";

r.get("/", wrap(async (req, res) => {
  const { limit, offset, prospect_id, status } = parse(z.object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1000000).default(0),
    prospect_id: uuid.optional(), status: z.string().max(80).optional()
  }), req.query);
  let q = db.from("outreach").select("id,subject,status,followup_sequences(status),prospects(company)", { count: "exact" })
    .eq("startup_id", req.user.startupId).eq("prospects.startup_id", req.user.startupId)
    .eq("followup_sequences.startup_id",req.user.startupId);
  if (prospect_id) q = q.eq("prospect_id", prospect_id);
  if (status) q = q.eq("status", status);
  const result = await q.order("created_at", { ascending: false }).order("id").range(offset, offset + limit - 1);
  const outreach = ok(result).map(({ prospects, ...row }) => ({ ...row, company: prospects?.company || "" }));
  res.json({ outreach, limit, offset, total: result.count });
}));

r.get("/:id", wrap(async (req, res) => {
  const sid = req.user.startupId;
  const result = await db.from("outreach").select(details).eq("id", req.params.id).eq("startup_id", sid)
    .eq("prospects.startup_id", sid).eq("outreach_draft_revisions.startup_id",sid)
    .eq("mail_messages.startup_id", sid).eq("outreach_replies.startup_id", sid)
    .eq("follow_ups.startup_id", sid).eq("followup_sequences.startup_id", sid).maybeSingle();
  const outreach = ok(result);
  if (!outreach) throw new HttpError(404, "Not found");
  res.json({ outreach });
}));

r.post('/generate',wrap(async(req,res)=>res.status(201).json(await generateBatch(db,req.user,req.body))));
const change=z.discriminatedUnion('action',[
 z.object({action:z.literal('regenerate'),outreachId:uuid,revisionId:uuid,requestId:uuid}).strict(),
 z.object({revisionId:uuid,action:z.literal('edit'),subject:z.string().max(200).regex(/^[^\x00-\x1f\x7f-\x9f\u2028\u2029\p{Cs}]+$/u).trim().min(1),body:z.string().max(20000).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\p{Cs}]+$/u).trim().min(1)}).strict(),
 ...['approve','revoke'].map(action=>z.object({revisionId:uuid,action:z.literal(action)}).strict()),
 z.object({revisionId:uuid,action:z.literal('enqueue'),confirm:z.literal(true)}).strict()
]);
const testAddress=z.string().trim().email().max(254).toLowerCase();
r.post('/test-recipient',wrap(async(req,res)=>{
 if(!req.app.locals.developmentProviders||process.env.NODE_ENV!=='development')throw new HttpError(404,'Unavailable');
 if(req.body?.statusOnly===true){
  const input=parse(z.object({address:testAddress,icpId:uuid,revision:z.string().datetime({offset:true}),statusOnly:z.literal(true)}).strict(),req.body);
  return res.json(await readTestRecipient(req.user,input));
 }
 if(req.body?.icpId){
  const input=parse(z.object({address:testAddress,icpId:uuid,revision:z.string().datetime({offset:true}),
   role:z.string().trim().min(1).max(200).optional(),evidence:z.record(z.string(),z.string()),confirm:z.literal(true)}).strict(),req.body);
  const result=await prepareTestRecipient(req.user,input);
  if(result.status==='qualifying')await req.app.locals.developmentProviders.wake();
  return res.json(result);
 }
 const {address}=parse(z.object({address:testAddress}).strict(),req.body);
 const recipientId=await saveTestRecipient(req.user.startupId,address);
 res.json({recipientId,address});
}));
r.post('/revisions',wrap(async(req,res)=>{
 let input=req.body;
 if(req.app.locals.developmentProviders&&input?.action==='enqueue'){
  const {testRecipient,recipientId,...request}=parse(z.object({testRecipient:testAddress,recipientId:uuid,
   action:z.literal('enqueue'),revisionId:uuid,confirm:z.literal(true)}).strict(),input);
  const sid=req.user.startupId;
  const draft=await findOwned('outreach_draft_revisions',request.revisionId,sid,'recipient,approved_by,stage,outreach_id');
  const target=await findOwned('outreach',draft.outreach_id,sid,'prospect_id,decision_maker_id');
  const prospect=target.prospect_id;
  if(target.decision_maker_id!==recipientId)throw new HttpError(409,'Select the exact test contact.');
  if(recipientId!==fixtureId(sid,'recipient:'+prospect)||draft.stage!==0||draft.approved_by!==req.user.id||
     draft.recipient?.toLowerCase()!==testRecipient)throw new HttpError(409,'Test address must match the approved recipient.');
  const saved=ok(await db.from('decision_makers').select('id').eq('startup_id',sid).eq('prospect_id',prospect)
   .eq('id',recipientId).eq('email',testRecipient).maybeSingle());
  if(!saved)throw new HttpError(409,'Save the test recipient first.');
  input=request;
 }
 const {action,...payload}=parse(change,input);
 if(action==='regenerate')return res.json(await regenerateInitial(db,req.user,payload));
 if(action==='enqueue'){
  const existing=ok(await db.from('mail_messages').select('id,submission,accepted_at')
   .eq('startup_id',req.user.startupId).eq('draft_revision_id',payload.revisionId).maybeSingle());
  if(existing)return res.json({message:existing,synced:false});
 }
 const saved=await revision(req.user,action,payload);
 if(action==='enqueue'){
  const message=await deliverQueued(req.user,saved.revisionId);
  return res.json({...saved,status:'sent',message,synced:false});
 }
 res.json(saved);
}));
r.post('/messages/:id/sync',wrap(async(req,res)=>{
 const input=parse(z.union([z.object({}).strict(),z.object({action:z.literal('reply'),confirm:z.literal(true),
  requestId:uuid,eventKey:z.string().min(1).max(200),body:z.string().trim().min(1).max(10000)}).strict()]),req.body);
 if(input.action==='reply')return res.json({message:await conversation(req.user,req.params.id,input)});
 const parent=await findOwned('mail_messages',req.params.id,req.user.startupId);
 if(['SENDING','DELIVERY_UNKNOWN'].includes(parent.submission))return res.json(await reconcile(req.user,parent));
 await syncThread(req.user.startupId,parent);
 res.json({synced:true});
}));
export default r;
