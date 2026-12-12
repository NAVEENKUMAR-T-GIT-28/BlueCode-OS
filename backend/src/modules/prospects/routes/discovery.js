import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../../core/middleware/auth.js";
import { db } from "../../../infrastructure/database/supabase.js";
import { domainPattern, requireHunterAccess } from "../../../infrastructure/providers/hunter/client.js";
import { parse, wrap, HttpError } from "../../../shared/helpers.js";
import { parseDiscoveryRequest, rejectLegacyDiscovery } from "../services/discovery-contract.js";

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
  return data;
}
router.post('/discover',requireAuth,wrap(async(req,res)=>{
  // Validate the wire format only. SQL computes the real remaining cap under lock.
  const {icpId,requestedCount,idempotencyKey}=parseDiscoveryRequest(req.body);
  if(!development())throw new HttpError(503,'Development qualification unavailable');
  requireHunterAccess();
  const job=await call(req,'submit_discovery',{iid:icpId,batch:requestedCount,req:idempotencyKey});
  res.status(202).json(job);
}));
const id=z.string().uuid();
router.get('/discovery-jobs/:id',requireAuth,wrap(async(req,res)=>{
  res.json(await call(req,'discovery_progress',{jid:parse(id,req.params.id)}));
}));

router.post("/contacts/find", requireAuth, wrap(async (req, res) => {
  const input = parse(z.object({ domain }), req.body);
  rejectLegacyDiscovery();
}));

router.post('/discovery-jobs/:id/cancel',requireAuth,wrap(async(req,res)=>{
  res.json(await call(req,'discovery_step',{jid:parse(id,req.params.id),token:null,action:'cancel',payload:{}}));
}));

const development=()=>['development','test'].includes(process.env.NODE_ENV??'development');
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
    const data=await call(req,'read_discovery',{options});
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
