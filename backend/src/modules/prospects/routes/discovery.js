import {findDecisionMakers} from '../services/controlled-dm.js';
import {classifyFitRecoveryError} from '../services/fit-recovery-error.js';
import {fitOfferingError} from '../../../ai/runtime/icp-fit.js';
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../../core/middleware/auth.js";
import { db } from "../../../infrastructure/database/supabase.js";
import { domainPattern, requireHunterAccess } from "../../../infrastructure/providers/hunter/client.js";
import { parse, wrap, HttpError } from "../../../shared/helpers.js";
import { pageLimit, demoDiscoveryRequest, parseDiscoveryRequest, rejectLegacyDiscovery } from "../services/discovery-contract.js";

import {projectFitCriteria} from '../../../infrastructure/providers/hunter/criteria.js';
import {loadIndustries} from '../../../infrastructure/providers/hunter/industries.js';

const router = Router();
function protect(req,res,next){
  res.set('Cache-Control','no-store');
  if(!['GET','HEAD'].includes(req.method)&&req.get('X-CSRF-Token')!=='bluecode-browser')
    return next(new HttpError(403,'CSRF header required'));
  next();
}
router.use(protect);
const domain = z.string().trim().toLowerCase().regex(domainPattern, "Enter a company domain");

const errors = { ONBOARDING_REQUIRED:403, INVALID_BATCH:400, REQUEST_CONFLICT:409,
  APPROVED_ICP_REQUIRED:409, ACTIVE_DISCOVERY:409, SUBSCRIPTION_REQUIRED:403,
  ALLOWANCE_EXHAUSTED:429, SERVICE_LIMIT_REACHED:429 };
async function call(req, name, args) {
  const {data,error}=await db.rpc(name,{sid:req.user.startupId,actor:req.user.id,...args});
  if(error){
    if(Object.hasOwn(errors,error.message)) throw new HttpError(errors[error.message],error.message,undefined,error.message);
    throw new HttpError(503,'Discovery temporarily unavailable');
  }
  if(data==null) throw new HttpError(404,'Record not found');
  // Rehydrate the provider page separately from the SQL reservation bucket.
  const job=name==='read_discovery'?data.latestJob:data;
  if(req.app.locals.developmentProviders && job?.jobId && job.requestedCount===25){
    const result=await db.from('discovery_jobs').select('requested_count,request_key')
      .eq('startup_id',req.user.startupId).eq('founder_id',req.user.id).eq('id',job.jobId).single();
    if(result.error)throw new HttpError(503,'Search quantity unconfirmed. Refresh progress.');
    job.searchLimit=result.data.request_key.startsWith('test-recipient:')?1:pageLimit(result.data,job.requestedCount);
  }
  return data;
}
router.post('/discover',requireAuth,wrap(async(req,res)=>{
  // Validate the approved tenant profile before creating a job or claiming the local grant.
  const demo=req.app.locals.developmentProviders;
  const {icpId,requestedCount,idempotencyKey}=(demo?demoDiscoveryRequest:parseDiscoveryRequest)(req.body);
  if(!development())throw new HttpError(503,'Development qualification unavailable');
  requireHunterAccess();
  const submit=()=>call(req,'submit_discovery',{iid:icpId,batch:requestedCount,req:idempotencyKey});
  const control=demo?await demo.discovery():req.app.locals.founderProviders?.discovery;

  const {data:profile,error}=await db.from('icps')
    .select('id,industries,geography,company_size,roles,target_company_types,exclusions,is_approved,approved_at,updated_at')
    .eq('startup_id',req.user.startupId).eq('id',icpId).maybeSingle();
  if(error)throw new HttpError(503,'ICP validation unavailable');
  if(!profile?.is_approved||!profile.approved_at||profile.approved_at!==profile.updated_at)
    throw new HttpError(409,'Approve the current ICP revision before searching.',undefined,'APPROVED_ICP_REQUIRED');
  try {
    const mapper=control?.mapIndustries??await loadIndustries();
    projectFitCriteria(profile,mapper);
  } catch(error) {
    if(error.guidance)throw new HttpError(422,error.guidance,{field:error.field},error.code);
    throw new HttpError(503,'Hunter industry catalog unavailable.',undefined,'HUNTER_CATALOG_UNAVAILABLE');
  }
  const offering=await db.from('startups').select('product,problem_solved').eq('id',req.user.startupId).single();
  if(offering.error||!offering.data)throw new HttpError(503,'Offering validation unavailable');
  const warning=fitOfferingError(offering.data.product,offering.data.problem_solved);
  if(warning)throw new HttpError(422,warning,{field:'offering'},'INCOMPLETE_OFFERING');
  // SQL independently validates ownership, approval and allowance. The worker checks the frozen job again.
  const job=control ? await control.submit(req.user,{icpId,requestedCount,idempotencyKey,revision:profile.approved_at},submit) : await submit();
  res.status(202).json(job);
}));
const id=z.string().uuid();
router.get('/discovery-jobs/:id',requireAuth,wrap(async(req,res)=>{
  res.json(await call(req,'discovery_progress',{jid:parse(id,req.params.id)}));
}));

router.post('/:id/decision-makers',requireAuth,wrap(async(req,res)=>{
  const demo=req.app.locals.developmentProviders;
  const {evaluationId,domain:target,limit}=parse((demo?z.object({evaluationId:id,domain,limit:z.number().int().min(1).max(10),confirm:z.literal(true)}):z.object({evaluationId:id})).strict(),req.body);
  if(demo && target.endsWith('.invalid'))throw new HttpError(400,'Synthetic contacts do not use Hunter.');
  const result=await findDecisionMakers({db,requestId:req.id,user:req.user,pid:parse(id,req.params.id),eid:evaluationId,
    control:demo?demo.domainSearch(target,limit):req.app.locals.founderProviders?.domainSearch});
  res.json(result);
}));

router.post("/contacts/find", requireAuth, wrap(async (req, res) => {
  const input = parse(z.object({ domain }), req.body);
  rejectLegacyDiscovery();
}));

router.post('/discovery-jobs/:id/resume',requireAuth,wrap(async(req,res)=>{
  if(!req.app.locals.developmentProviders||req.user.role!=='owner')throw new HttpError(403,'Founder access required');
  const job=await call(req,'discovery_progress',{jid:parse(id,req.params.id)});
  if(!['queued','discovering','qualifying','finding_contacts'].includes(job.status))
    throw new HttpError(409,'Check the saved job before continuing.');
  await req.app.locals.developmentProviders.wake();
  res.json(job);
}));
router.post('/discovery-jobs/:id/cancel',requireAuth,wrap(async(req,res)=>{
  res.json(await call(req,'discovery_step',{jid:parse(id,req.params.id),token:null,action:'cancel',payload:{}}));
}));

const development=()=>['development','test'].includes(process.env.NODE_ENV??'development');
// Staging only: do not mutate provider observations or qualification snapshots.
import {qualifyProspect} from '../../../ai/runtime/qualification.js';
import {createEngine} from '../../../ai/runtime/engine.js';
import {createAccounting} from '../../../ai/runtime/accounting.js';
import {stageCompanyEvidence,effectiveRecoveryFacts,canonicalCorrectionFacts} from '../services/company-evidence.js';
async function evidenceProspect(req){
  if(!development()||req.user.role!=='owner')throw new HttpError(403,'Founder evidence staging unavailable');
  const pid=parse(id,req.params.id);
  const visible=await call(req,'read_discovery',{options:{view:'prospects',prospectId:pid,page:1,limit:1,development:true}});
  if(!visible.total)throw new HttpError(404,'Record not found');
  const {data,error}=await db.from('prospects').select('id,ui,updated_at,source,domain').eq('startup_id',req.user.startupId).eq('id',pid).maybeSingle();
  if(error)throw new HttpError(503,'Company evidence unavailable');
  if(!data)throw new HttpError(404,'Record not found');
  return data;
}
router.get('/:id/company-evidence',requireAuth,wrap(async(req,res)=>{
  const p=await evidenceProspect(req);
  const evidence=p.ui?.founderCompanyEvidence??null;
  const response={evidence,version:p.updated_at};
  if(!req.query.icpId)return res.json(response);
  const iid=parse(id,req.query.icpId),sid=req.user.startupId;
  const {data:latest}=await db.from('prospect_evaluations').select('id,status,mode,icp_revision,criteria_snapshot,discovery_job_id')
    .eq('startup_id',sid).eq('prospect_id',p.id).eq('icp_id',iid)
    .order('created_at',{ascending:false}).limit(1).maybeSingle().throwOnError();
  if(!latest)return res.json({...response,fit:null});
  const fit={id:latest.id,status:latest.status,mode:latest.mode,revision:latest.icp_revision};
  if(latest.status==='fit_processing'){
    const {data:event}=await db.from('usage_events').select('outcome').eq('startup_id',sid)
      .eq('user_id',req.user.id).eq('operation_key','fit:'+latest.id).maybeSingle().throwOnError();
    fit.uncertain=event?.outcome==='uncertain';
  }
  const snap=latest.criteria_snapshot;
  if(latest.status==='insufficient_data'&&evidence){
    fit.owned=evidence.suppliedBy===req.user.id;
    const jid=latest.discovery_job_id??snap.originalJob;
    if(jid){
      const {data:item}=await db.from('discovery_items').select('observation,company_type')
        .eq('startup_id',sid).eq('job_id',jid).eq('prospect_id',p.id).maybeSingle().throwOnError();
      if(item){
        const effective=effectiveRecoveryFacts(p,item,evidence,jid);
        const candidate=canonicalCorrectionFacts(effective.company);
        const previous=canonicalCorrectionFacts(snap.company);
        fit.synthetic=effective.synthetic;
        fit.incomplete=!candidate;
        fit.unchanged=!!candidate&&!!previous&&Object.keys(candidate).every(k=>candidate[k]===previous[k]);
      }
    }
  }
  res.json({...response,fit});
}));
router.put('/:id/company-evidence',requireAuth,wrap(async(req,res)=>{
  const p=await evidenceProspect(req);
  const {version,input}=parse(z.object({version:z.string().min(1).max(80),input:z.record(z.any())}).strict(),req.body);
  if(version!==p.updated_at)throw new HttpError(409,'Company changed. Reload evidence before saving.');
  let evidence;try{evidence=stageCompanyEvidence(input,req.user.id);}catch(e){throw new HttpError(400,e.message);}
  const {data,error}=await db.from('prospects').update({ui:{...p.ui,founderCompanyEvidence:evidence}})
    .eq('startup_id',req.user.startupId).eq('id',p.id).eq('updated_at',version).select('updated_at').maybeSingle();
  if(error)throw new HttpError(503,'Company evidence could not be saved');
  if(!data)throw new HttpError(409,'Company changed. Reload evidence before saving.');
  res.json({evidence,version:data.updated_at});
}));
// KI-001: only identifiers cross the HTTP boundary. No provider discovery or contact work.
router.post('/:id/re-evaluate',requireAuth,wrap(async(req,res)=>{
  if(process.env.NODE_ENV!=='development'||req.user.role!=='owner')throw new HttpError(403,'Development Founder access required.');
  const {icpId,previousId,suppliedAt,revision}=parse(z.object({icpId:id,previousId:id,
    suppliedAt:z.string().datetime(),revision:z.string().datetime({offset:true})}).strict(),req.body);
  const p=await evidenceProspect(req);
  const saved=p.ui?.founderCompanyEvidence;
  if(!saved||saved.suppliedBy!==req.user.id||saved.suppliedAt!==suppliedAt)
    throw new HttpError(409,'Reload the saved company evidence before evaluating.');
  try{
    const {evaluationId,status}=await qualifyProspect({db,engine:createEngine({accounting:createAccounting({db})}),
      user:req.user,prospectId:p.id,icpId,requestKey:previousId,founderRecovery:{previousId,suppliedAt,revision}});
    res.json({evaluationId,status});
  }catch(error){
    const recoveryError=classifyFitRecoveryError(error);
    console.warn(JSON.stringify({level:'warn',requestId:req.id,event:'fit_recovery_failed',reason:recoveryError.reason}));
    if(recoveryError.conflict)throw new HttpError(409,recoveryError.message,undefined,recoveryError.reason);
    if(error.message==='EVALUATION_RPC_REJECTED')throw new HttpError(409,'Check the current approved ICP, subscription, offering and all five company facts. Unchanged evidence cannot be scored twice.');
    throw new HttpError(503,'Evaluation unconfirmed. Refresh results and retry the same saved evidence to recover.');
  }
}));
const paging=z.object({
  icpId:id.optional(),q:z.string().trim().max(200).optional(),
  page:z.coerce.number().int().min(1).max(100000).default(1),
  limit:z.coerce.number().int().min(1).max(100).default(25),
  priority:z.enum(['Hot','High','Medium','Low','Unscored']).optional(),status:z.string().max(32).optional()
}).strict();
function read(view,key){
  return wrap(async(req,res)=>{
    const options={...parse(paging,req.query),view,development:development()};
    if(key)options[key]=parse(id,req.params.id);
    let data=await call(req,'read_discovery',{options});
    // A scoped contact list can be empty even when its current lead is eligible.
    // Reuse the tenant-scoped qualification projection; never bypass eligibility.
    if(view==='contacts'&&key==='prospectId'&&data.total===0){
      data=await call(req,'read_discovery',{options:{...options,view:'leads'}});
    }
    if(key&&data.total===0)throw new HttpError(404,'Record not found');
    res.json(data);
  });
}
router.get('/',requireAuth,read('prospects'));
router.get('/:id',requireAuth,read('prospects','prospectId'));
router.get('/:id/intelligence',requireAuth,read('history','prospectId'));
router.get('/:id/decision-makers',requireAuth,read('contacts','prospectId'));
export const projections=Router();
projections.use(['/leads','/decision-makers'],protect);
projections.get('/leads',requireAuth,read('leads'));
projections.get('/leads/:id',requireAuth,read('leads','evaluationId'));
projections.get('/decision-makers',requireAuth,read('contacts'));
projections.patch('/decision-makers/:id',requireAuth,wrap(async(req,res)=>{
  const {evaluationId}=parse(z.object({primary:z.literal(true),evaluationId:id}).strict(),req.body);
  const saved=await call(req,'choose_primary',{contact:parse(id,req.params.id),development:development(),evaluation:evaluationId});
  if(!saved)throw new HttpError(404,'Record not found');
  res.json({primary:true});
}));
export default router;
