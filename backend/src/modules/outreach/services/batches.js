import {z} from 'zod';
import {draftEngine,generationRequest} from '../../../ai/runtime/outreach.js';
import {ok,parse,HttpError} from '../../../shared/helpers.js';

const conflict=()=>new HttpError(409,'Review the selected qualified lead and contact.');
export async function generateBatch(db,user,input,adapters={}){
 const {requestKey,selections,...settings}=parse(generationRequest,input);
 const sid=user.startupId, actor=user.id;
 const profile=ok(await db.from('startups').select('product,company_name,booking_url').eq('id',sid).eq('status','active').single());
 const founder=ok(await db.from('users').select('name').eq('startup_id',sid).eq('id',actor).eq('role','owner').single());
 const seen=new Set(),targets=[];
 for(const {evaluationId,contactId} of selections){
  const options={view:'contacts',development:['test','development'].includes(process.env.NODE_ENV??'development'),evaluationId,page:1,limit:1};
  const lead=ok(await db.rpc('read_discovery',{sid,actor,options})).items[0];
  const contact=lead?.contacts.find(c=>c.id===contactId);
  if(!contact||lead.evaluation_id!==evaluationId||!lead.current_revision||lead.status!=='qualified'||!lead.domain||
    !z.string().email().safeParse(contact.email).success||seen.has(lead.domain.toLowerCase()))throw conflict();
  seen.add(lead.domain.toLowerCase());
  const prior=ok(await db.from('outreach_restrictions').select('state').eq('startup_id',sid).eq('domain',lead.domain.toLowerCase()).maybeSingle());
  if(prior)throw conflict();
  const icp=ok(await db.from('icps').select('roles,pain_points,objective').eq('startup_id',sid).eq('id',lead.icp_id)
    .eq('is_approved',true).eq('updated_at',lead.icp_revision).single());
  const evidence=Object.fromEntries(Object.entries({company:lead.company,industry:lead.industry,description:lead.description,position:contact.position}).filter(([,v])=>v));
  const context={company:lead.company,product:profile.product,position:contact.position,name:contact.name,
   signature:[founder.name,profile.company_name],icp,evidence,settings};
  if(settings.callToAction==='booking'){
   if(!/^https:\/\/(www\.)?calendly\.com\//i.test(profile.booking_url))throw conflict();
   context.bookingUrl=profile.booking_url;
  }
  targets.push({lead,contact,context});
 }
 const batch=ok(await db.from('outreach_batches').insert({startup_id:sid,user_id:actor,request_key:requestKey,
  requested_count:targets.length,settings,status:'generating'}).select('id').single());
 const items=[];
 for(const {lead,contact,context} of targets){
  const operationKey='outreach:'+batch.id+':'+lead.id;
  try{
   const result=await draftEngine(db,context,adapters).execute({workflowId:'outreach.generate',input:context,user,operationKey});
   const {subject,body,...review}=result.output;
   const saved=ok(await db.rpc('outreach_revision',{sid,actor,action:'create',payload:{
    development:['development','test'].includes(process.env.NODE_ENV??'development'),batch:batch.id,operationKey,evaluation:lead.evaluation_id,contact:contact.id,recipient:contact.email,
    provider:result.provider,model:result.model,subject,body,review,settings,promptVersion:result.promptVersion
   }}));
   if(!saved?.revisionId)throw conflict();
   items.push({...saved,status:'draft'});
  }catch{
   items.push({evaluationId:lead.evaluation_id,status:'generation_failed'});
  }
 }
 const status=items.every(i=>i.status==='draft')?'completed':items.some(i=>i.status==='draft')?'partial':'failed';
 ok(await db.from('outreach_batches').update({status}).eq('startup_id',sid).eq('id',batch.id));
 return {batchId:batch.id,status,items};
}
