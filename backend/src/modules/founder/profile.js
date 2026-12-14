import {fitOfferingError} from '../../ai/runtime/icp-fit.js';
import { z } from 'zod';
import { db } from '../../infrastructure/database/supabase.js';
import { ok, parse, HttpError } from '../../shared/helpers.js';

import {subscriptionView} from '../subscriptions/lifecycle.js';

const companyColumns = {
  "companyName": "company_name",
  "industry": "industry",
  "customIndustry": "custom_industry",
  "companySize": "company_size",
  "country": "country",
  "businessAddress": "business_address",
  "website": "website",
  "product": "product",
  "problemSolved": "problem_solved",
  "customers": "customers",
  "geography": "geography",
  "portfolioUrl": "portfolio_url",
  "portfolioLinkName": "portfolio_link_name",
  "senderEmail": "sender_email",
  "sendingDomain": "sending_domain"
};
const accountColumns = {name:'name', designation:'designation', mobileNumber:'mobile_number', contactEmail:'contact_email'};
const mapFields = (row, columns) => Object.fromEntries(Object.entries(columns).map(([key,column]) => [key,row[column] ?? '']));
const string = max => z.string().trim().max(max);
const company = z.object({
  companyName:string(200), product:string(1000), customers:string(1000), geography:string(200),
  industry:string(200), customIndustry:string(200), companySize:string(100), country:string(100),
  businessAddress:string(1000), website:z.union([z.literal(''),z.string().trim().url().max(2048).regex(/^https?:\/\//i)]), problemSolved:string(2000), portfolioUrl:string(2048),
  portfolioLinkName:string(200), senderEmail:z.string().email().max(254).or(z.literal('')), sendingDomain:string(253),
  bookingUrl:z.string().url().max(2048).startsWith('https://'), setupComplete:z.boolean()
}).partial().strict();
const account = z.object({name:string(100).min(1),designation:string(160),mobileNumber:string(40).refine(v=>!v || /^\+[1-9]\d{0,2} \d{6,14}$/.test(v) && v.replace(/\D/g,'').length<=15 && (!v.startsWith('+91 ')||/^\+91 [6-9]\d{9}$/.test(v)) && (!v.startsWith('+1 ')||/^\+1 \d{10}$/.test(v)), 'Invalid international mobile number'),
  contactEmail:z.string().email().max(254).or(z.literal(''))}).partial().strict();
const preferences = z.object({campaignCompletion:z.boolean(),subscriptionReminders:z.boolean()}).partial().strict();
const doc = z.object({id:string(120).min(1),name:string(200).min(1),type:string(150).min(1),
  category:z.enum(['Company Profile','Portfolio','Case Study','Other Supporting Document']),
  size:z.number().int().min(0).max(1048576),dataUrl:z.string().max(1500000).regex(/^data:[^,]*;base64,[A-Za-z0-9+/]*={0,2}$/i)
}).refine(d=>Buffer.from(d.dataUrl.split(',')[1],'base64').length===d.size,'Invalid document size');
const changes = z.discriminatedUnion('op',[
  z.object({op:z.literal('add'),document:doc}),z.object({op:z.literal('replace'),id:z.string().uuid(),document:doc}),
  z.object({op:z.literal('remove'),id:z.string().uuid()})
]);
const patch = z.object({account:account.default({}),startup:company.default({}),notificationPreferences:preferences.default({}),
  documentChanges:z.array(changes).max(20).default([])}).strict();
const onboardingPatch=z.object({account:account.optional(),startup:company.pick({
  companyName:true,product:true,problemSolved:true,industry:true,customIndustry:true,companySize:true,
  country:true,businessAddress:true,website:true,setupComplete:true,bookingUrl:true
})}).strict();
const docFields='id,clientRef:client_ref,name,category,type:mime_type,size:size_bytes,uploadedAt:uploaded_at';

export const documents = async sid => ok(await db.from('documents').select(docFields).eq('startup_id',sid)
  .order('uploaded_at').order('id'));
export const subscription = async sid => subscriptionView(ok(await db.from('subscriptions').select('plan_code,status,started_at,ends_at,cancelled_at,cancel_at_period_end')
  .eq('startup_id',sid).order('started_at',{ascending:false}).order('id').limit(1).maybeSingle()));

export async function profile(user,settings) {
  const [s,a,extra]=await Promise.all([
    db.from('startups').select([...Object.values(companyColumns),'setup_complete','booking_url'].join(',')).eq('id',user.startupId).single().then(ok),
    db.from('users').select([...Object.values(accountColumns),'email',...(settings?['notification_preferences']:[])].join(','))
      .eq('startup_id',user.startupId).eq('id',user.id).single().then(ok),
    settings?subscription(user.startupId):documents(user.startupId)
  ]);
  return {account:{...mapFields(a,accountColumns),email:a.email},startup:mapFields(s,companyColumns),
    setupComplete:s.setup_complete,bookingUrl:s.booking_url??'',
    ...(settings?{notificationPreferences:a.notification_preferences,subscription:extra}:{documents:extra})};
}
export async function saveProfile(user,body,onboarding=false) {
  const d=parse(patch,onboarding?parse(onboardingPatch,body):body);
  if (d.startup.setupComplete!==undefined) {
    if (d.startup.setupComplete!==true || !d.account.name || !d.startup.companyName || !d.startup.product ||
        !d.startup.problemSolved || (d.startup.industry==='Other' && !d.startup.customIndustry))
      throw new HttpError(400,'Complete the required Founder and company fields.');
    const allowed=['setupComplete','companyName','product','problemSolved','industry','customIndustry','companySize','website','country','businessAddress'];
    if(Object.keys(d.startup).some(k=>!allowed.includes(k)) || d.documentChanges.length || Object.keys(d.notificationPreferences).length)
      throw new HttpError(400,'Only onboarding profile fields can be submitted.');
  }
  if ('product' in d.startup || 'problemSolved' in d.startup) {
    const current=('product' in d.startup && 'problemSolved' in d.startup) ? {} :
      ok(await db.from('startups').select('product,problem_solved').eq('id',user.startupId).single());
    const error=fitOfferingError(d.startup.product??current.product,d.startup.problemSolved??current.problem_solved);
    if(error) throw new HttpError(400,error);
  }
  const result=await db.rpc('founder_save_profile',{p_startup:user.startupId,p_user:user.id,p_account:d.account,
    p_company:d.startup,p_preferences:d.notificationPreferences,p_documents:d.documentChanges});
  if(result.error?.code==='P0001' && result.error.message==='Approve your ICP before saving a booking link') throw new HttpError(409,result.error.message);
  if(result.error?.code==='P0002') throw new HttpError(404,'Record not found');
  if(result.error?.code==='22023') throw new HttpError(400,'Document limit exceeded');
  ok(result);
  return {saved:true};
}
export async function navigation(user) {
  const [s,i]=await Promise.all([
    db.from('startups').select('companyName:company_name,setup_complete,product,problem_solved,industry,custom_industry,booking_url,onboarding_completed_at,trial_offer_dismissed_at').eq('id',user.startupId).single().then(ok),
    db.from('icps').select('id,name,is_approved,industries,roles,company_size,geography,pain_points').eq('startup_id',user.startupId).order('created_at',{ascending:false}).order('id').limit(1).maybeSingle().then(ok)
  ]);
  const setupComplete=!!(s.setup_complete && s.companyName.trim() && s.product.trim() && s.problem_solved?.trim() && (s.industry!=='Other'||s.custom_industry?.trim()));
  const validItems=v=>Array.isArray(v)&&v.length>0&&v.every(x=>x?.trim());
  const completeIcp=!!(i?.name?.trim() && i.company_size?.trim() && i.geography?.trim() && i.pain_points?.trim() && validItems(i.roles) && validItems(i.industries));
  const icpApproved=!!(completeIcp && i.is_approved);
  return {setupComplete,fitOfferingError:fitOfferingError(s.product,s.problem_solved),onboardingComplete:!!s.onboarding_completed_at,trialOfferDismissed:!!s.trial_offer_dismissed_at,bookingUrl:s.booking_url??'',startup:{companyName:s.companyName},icp:completeIcp?{id:i.id,name:i.name}:null,icpApproved};
}
