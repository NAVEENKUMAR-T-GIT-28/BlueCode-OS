import {Router} from 'express';
import {requireAuth} from '../../core/middleware/auth.js';
import {db} from '../../infrastructure/database/supabase.js';
import {wrap,ok,HttpError} from '../../shared/helpers.js';
import {profile,saveProfile,subscription} from './profile.js';
const r=Router();
for(const path of ['/startup','/settings']){
 r.get(path,requireAuth,wrap(async(req,res)=>res.json(await profile(req.user,path==='/settings'))));
 r.patch(path,requireAuth,wrap(async(req,res)=>res.json(await saveProfile(req.user,req.body,path==='/startup'))));
}
r.get('/icp',requireAuth,wrap(async(req,res,next)=>{
 if(req.query.view!=='founder')return next();
 const sid=req.user.startupId;
 const [icp,startup]=await Promise.all([db.from('icps').select('*').eq('startup_id',sid).order('created_at',{ascending:false}).order('id').limit(1).maybeSingle().then(ok),db.from('startups').select('product,website,geography,problemSolved:problem_solved').eq('id',sid).single().then(ok)]);
 res.json({icp,startup,documents:[]});
}));
async function action(req,name){const result=await db.rpc(name,{sid:req.user.startupId,actor:req.user.id});if(result.error?.code==='P0001')throw new HttpError(409,result.error.message);return ok(result);}
r.post('/onboarding/complete',requireAuth,wrap(async(req,res)=>res.json({completedAt:await action(req,'complete_founder_onboarding')})));
r.post('/subscriptions/claim-trial',requireAuth,wrap(async(req,res)=>res.json({subscription:await action(req,'claim_founder_trial')})));
r.get('/subscriptions/current',requireAuth,wrap(async(req,res)=>res.json({subscription:await subscription(req.user.startupId)})));
r.post('/onboarding/dismiss-trial',requireAuth,wrap(async(req,res)=>{ok(await db.from('startups').update({trial_offer_dismissed_at:new Date().toISOString()}).eq('id',req.user.startupId));res.json({success:true});}));
export default r;
