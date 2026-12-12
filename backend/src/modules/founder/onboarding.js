import {Router} from 'express';
import {requireAuth} from '../../core/middleware/auth.js';
import {db} from '../../infrastructure/database/supabase.js';
import {wrap,ok,HttpError} from '../../shared/helpers.js';
import {profile,saveProfile,subscription} from './profile.js';
import {usage} from '../subscriptions/entitlement.js';
import {payu} from '../billing/providers/payu.js';
const r=Router();
r.get('/subscriptions/usage',requireAuth,wrap(async(req,res)=>res.json(await usage(req.user))));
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
const publicPlanFields='code,name,price_inr,max_users,max_icps,max_prospects,max_qualified_leads,max_dm_searches,max_initial_emails,max_first_follow_ups,max_second_follow_ups,max_emails,duration_days';
r.get('/subscriptions/plans',requireAuth,wrap(async(req,res)=>res.json({plans:ok(await db.from('plans').select(publicPlanFields).order('price_inr'))})));
r.get('/subscriptions/current',requireAuth,wrap(async(req,res)=>{
 const sid=req.user.startupId;
 const [sub,workspace,prior]=await Promise.all([subscription(sid),db.from('startups').select('onboarding_completed_at,trial_offer_dismissed_at').eq('id',sid).single().then(ok),db.from('subscriptions').select('id').eq('startup_id',sid).limit(1).then(ok)]);
 const active=!!sub&&['trialing','active'].includes(sub.status)&&Date.parse(sub.started_at)<=Date.now()&&Date.parse(sub.ends_at)>Date.now();
 res.json({subscription:sub,active,trialEligible:!!workspace.onboarding_completed_at&&!prior.length,trialOfferDismissed:!!workspace.trial_offer_dismissed_at});
}));
r.get('/subscriptions/history',requireAuth,wrap(async(req,res)=>{
 const page=Number(req.query.page??1);if(!Number.isSafeInteger(page)||page<1||page>10000)throw new HttpError(400,'Invalid page');
 const rows=ok(await db.from('subscriptions').select('id,plan_code,status,started_at,ends_at').eq('startup_id',req.user.startupId).order('created_at',{ascending:false}).order('id').range((page-1)*20,page*20));
 res.json({items:rows.slice(0,20),page,hasMore:rows.length>20});
}));
r.post('/subscriptions/cancel',requireAuth,wrap(async(req,res)=>{
 const sid=req.user.startupId;const sub=await subscription(sid);
 if(!sub||sub.plan_code!=='trial'||sub.status!=='trialing'||Date.parse(sub.ends_at)<=Date.now())throw new HttpError(409,'No cancellable trial');
 const now=new Date().toISOString();const row=ok(await db.from('subscriptions').update({status:'cancelled',ends_at:now}).eq('startup_id',sid).eq('plan_code','trial').eq('status','trialing').gt('ends_at',now).select('plan_code,status,started_at,ends_at').maybeSingle());
 if(!row)throw new HttpError(409,'Trial no longer active');res.json({subscription:row});
}));
r.post('/billing/checkout',requireAuth,wrap(async()=>{try{await payu.checkout();}catch(e){if(e.code==='PAYMENT_DISABLED')throw new HttpError(503,'Payment is not enabled',undefined,e.code);throw e;}}));
r.post('/onboarding/dismiss-trial',requireAuth,wrap(async(req,res)=>{ok(await db.from('startups').update({trial_offer_dismissed_at:new Date().toISOString()}).eq('id',req.user.startupId));res.json({success:true});}));
export default r;
