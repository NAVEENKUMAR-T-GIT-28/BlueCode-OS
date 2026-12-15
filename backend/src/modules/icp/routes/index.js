import {fitOfferingError} from '../../../ai/runtime/icp-fit.js';
import {projectFitCriteria} from '../../../infrastructure/providers/hunter/criteria.js';
import {icpSchema} from '../criteria.js';
import { Router } from "express";
import { z } from "zod";
import { db } from "../../../infrastructure/database/supabase.js";
import { requireAuth, requireFounderWrite } from "../../../core/middleware/auth.js";
import { wrap, parse, ok, HttpError } from "../../../shared/helpers.js";

const r = Router();
r.use(requireAuth,requireFounderWrite);

const current = async (startupId) =>
  ok(await db.from("icps").select("id,startup_id,name,industries,company_size,geography,roles,pain_points,exclusions,target_company_types,objective,is_approved,approved_at,created_at,updated_at").eq("startup_id", startupId)
    .order("created_at", { ascending: false }).order("id").limit(1).maybeSingle());

r.get("/", wrap(async (req, res) => res.json({ icp: await current(req.user.startupId) })));

async function write(user,criteria,reviewed_at=null) {
  const result=await db.rpc('founder_write_icp',{sid:user.startupId,actor:user.id,criteria,reviewed_at});
  if(result.error?.code==='P0001') throw new HttpError(409,result.error.message);
  if(result.error?.code==='22023') throw new HttpError(400,'Complete all required ICP criteria.');
  if(result.error?.code==='P0002') throw new HttpError(404,'ICP not found');
  const row=ok(result);
  return Array.isArray(row)?row[0]:row;
}
// Validate the exact reviewed revision before the SQL approval CAS.
async function validateCriteria(req, criteria, target=null, revision=null) {
  if(!criteria){
    let query=db.from('icps').select('*').eq('startup_id',req.user.startupId);
    if(target)query=query.eq('id',target);
    else query=query.order('created_at',{ascending:false}).order('id').limit(1);
    criteria=ok(await query.maybeSingle());
    if(!criteria)throw new HttpError(404,'ICP not found');
    if(!revision||criteria.updated_at!==revision)throw new HttpError(409,'Criteria changed. Reload the review.');
  }
  try {projectFitCriteria(criteria,req.app.locals.founderProviders?.discovery?.mapIndustries);}
  catch(error){if(error.guidance)throw new HttpError(422,error.guidance,{field:error.field},error.code);throw error;}
  const startup=ok(await db.from('startups').select('product,problem_solved').eq('id',req.user.startupId).single());
  const warning=fitOfferingError(startup.product,startup.problem_solved);
  if(warning)throw new HttpError(422,warning,{field:'offering'},'INCOMPLETE_OFFERING');
}
r.put("/",wrap(async(req,res)=>{const criteria=parse(icpSchema,req.body);await validateCriteria(req,criteria);res.json({icp:await write(req.user,criteria)});}));
r.post("/approve",wrap(async(req,res)=>{
  const {updated_at}=parse(z.object({updated_at:z.string().datetime({offset:true}).optional()}).strict(),req.body??{});
  await validateCriteria(req,null,null,updated_at);
  const icp=await write(req.user,null,updated_at);
  res.json({icp});
}));
const targetSchema=z.string().uuid();
const revisionSchema=z.string().datetime({offset:true});
async function manage(user,target,criteria,reviewed_at){
 const result=await db.rpc('founder_manage_icp',{sid:user.startupId,actor:user.id,target,criteria,reviewed_at});
 if(result.error?.code==='P0001')throw new HttpError(409,result.error.message);
 if(result.error?.code==='P0002')throw new HttpError(404,'ICP not found');
 if(result.error?.code==='22023')throw new HttpError(400,'Incomplete ICP criteria');
 return ok(result);
}
r.get('/profiles',wrap(async(req,res)=>{
 const items=ok(await db.from('icps').select('*').eq('startup_id',req.user.startupId).order('created_at').order('id'));
 const control=req.app.locals.founderProviders?.discovery;
 if(!control)return res.json({items});
 // Pure preview from the loaded catalog. Browsing cannot start provider work.
 const discovery={};
 for(const icp of items){
   try{
     const {filters,qualificationDescription}=projectFitCriteria(icp,control.mapIndustries);
     discovery[icp.id]={headcount:filters.headcount,descriptionRequired:Boolean(qualificationDescription)};
   }catch(error){
     if(!error.guidance)throw error;
     discovery[icp.id]={error:error.guidance,field:error.field};
   }
 }
 res.json({items,discovery});
}));
r.post('/profiles',wrap(async(req,res)=>{const criteria=parse(icpSchema,req.body);await validateCriteria(req,criteria);res.status(201).json({icp:await manage(req.user,null,criteria,null)});}));
r.put('/profiles/:id',wrap(async(req,res)=>{const d=parse(z.object({criteria:icpSchema,updated_at:revisionSchema}).strict(),req.body);await validateCriteria(req,d.criteria);res.json({icp:await manage(req.user,parse(targetSchema,req.params.id),d.criteria,d.updated_at)});}));
r.post('/profiles/:id/approve',wrap(async(req,res)=>{const d=parse(z.object({updated_at:revisionSchema}).strict(),req.body);const target=parse(targetSchema,req.params.id);await validateCriteria(req,null,target,d.updated_at);res.json({icp:await manage(req.user,target,null,d.updated_at)});}));
export default r;
