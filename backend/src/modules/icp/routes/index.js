import {icpSchema} from '../criteria.js';
import { Router } from "express";
import { z } from "zod";
import { db } from "../../../infrastructure/database/supabase.js";
import { requireAuth } from "../../../core/middleware/auth.js";
import { wrap, parse, ok, HttpError } from "../../../shared/helpers.js";

const r = Router();
r.use(requireAuth);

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
r.put("/",wrap(async(req,res)=>res.json({icp:await write(req.user,parse(icpSchema,req.body))})));
r.post("/approve",wrap(async(req,res)=>{
  const {updated_at}=parse(z.object({updated_at:z.string().datetime({offset:true}).optional()}).strict(),req.body??{});
  const icp=await write(req.user,null,updated_at);
  res.json({icp});
}));
export default r;
