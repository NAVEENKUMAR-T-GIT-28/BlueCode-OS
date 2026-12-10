import { z } from 'zod';
import { db } from '../../infrastructure/database/supabase.js';
import { ok, parse, HttpError } from '../../shared/helpers.js';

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
  businessAddress:string(1000), website:string(2048), problemSolved:string(2000), portfolioUrl:string(2048),
  portfolioLinkName:string(200), senderEmail:z.string().email().max(254).or(z.literal('')), sendingDomain:string(253),
  bookingUrl:z.string().url().max(2048).startsWith('https://'), setupComplete:z.boolean()
}).partial().strict();
const account = z.object({name:string(100).min(1),designation:string(160),mobileNumber:string(40),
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
const docFields='id,clientRef:client_ref,name,category,type:mime_type,size:size_bytes,uploadedAt:uploaded_at';

export const documents = async sid => ok(await db.from('documents').select(docFields).eq('startup_id',sid)
  .order('uploaded_at').order('id'));
export const subscription = async sid => ok(await db.from('subscriptions').select('plan_code,status,started_at,ends_at')
  .eq('startup_id',sid).order('created_at',{ascending:false}).order('id').limit(1).maybeSingle());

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
export async function saveProfile(user,body) {
  const d=parse(patch,body);
  const result=await db.rpc('founder_save_profile',{p_startup:user.startupId,p_user:user.id,p_account:d.account,
    p_company:d.startup,p_preferences:d.notificationPreferences,p_documents:d.documentChanges});
  if(result.error?.code==='P0002') throw new HttpError(404,'Record not found');
  if(result.error?.code==='22023') throw new HttpError(400,'Document limit exceeded');
  ok(result);
  return {saved:true};
}
export async function navigation(user) {
  const [s,i]=await Promise.all([
    db.from('startups').select('companyName:company_name,setup_complete,booking_url').eq('id',user.startupId).single().then(ok),
    db.from('icps').select('id,name,is_approved').eq('startup_id',user.startupId).order('created_at',{ascending:false}).order('id').limit(1).maybeSingle().then(ok)
  ]);
  return {setupComplete:s.setup_complete,bookingUrl:s.booking_url??'',startup:{companyName:s.companyName},icp:i&&{id:i.id,name:i.name},icpApproved:!!i?.is_approved};
}
