import {HttpError} from '../../../core/errors/HttpError.js';
import {stageCompanyEvidence} from '../../prospects/services/company-evidence.js';
import { createHash } from 'node:crypto';
import { db } from '../../../infrastructure/database/supabase.js';

export const marker = 'dev-gmail-delivery-test-v1';
const company = 'BlueCode Mail Test Labs';
const email = 'naveenkumarsnr28@gmail.com';

export function fixtureId(startupId, kind) {
  const hex = createHash('sha256').update([marker,startupId,kind].join(':')).digest('hex');
  return [hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-');
}

export async function seedDemoWorkspace(startupId) {
  // Both historical mail-test seeders used this company, with different IDs.
  const {data:existing} = await db.from('prospects').select('id,source')
    .eq('startup_id',startupId).eq('company',company).maybeSingle().throwOnError();
  const prospectId = existing?.id ?? fixtureId(startupId,'prospect');
  if (!existing) {
    await db.from('prospects').upsert({id:prospectId,startup_id:startupId,company,
      source:marker,icp_fit_score:95},{onConflict:'id',ignoreDuplicates:true}).throwOnError();
  }
  const {data:contacts} = await db.from('decision_makers').select('id,email,is_primary')
    .eq('startup_id',startupId).eq('prospect_id',prospectId).throwOnError();
  const match = contacts.find(row=>row.email?.toLowerCase()===email);
  if (!match && contacts.length) throw new Error('Existing mail-test contact differs. Review the workspace before seeding.');
  const contactId = match?.id ?? fixtureId(startupId,'contact');
  if (!match) {
    await db.from('decision_makers').upsert({id:contactId,startup_id:startupId,prospect_id:prospectId,
      name:'Naveen',email,is_primary:true},{onConflict:'id',ignoreDuplicates:true}).throwOnError();
  }
  return {prospectId,contactId,seeded:!existing || !match};
}

// Separate address-specific test record. It cannot qualify or replace a real contact.
export async function saveTestRecipient(startup_id,address){
 const key=fixtureId(startup_id,'test:'+address);
 const id=fixtureId(startup_id,'recipient:'+key);
 await db.from('prospects').upsert({id:key,startup_id,company:'Synthetic mail test '+key.slice(0,12),source:marker},
  {onConflict:'id',ignoreDuplicates:true}).throwOnError();
 await db.from('prospects').select('id').eq('startup_id',startup_id).eq('source',marker).eq('id',key).single().throwOnError();
 await db.from('decision_makers').upsert({id,startup_id,prospect_id:key,name:'Synthetic test recipient',email:address},
  {onConflict:'id',ignoreDuplicates:true}).throwOnError();
 await db.from('decision_makers').select('id').eq('startup_id',startup_id).eq('prospect_id',key).eq('email',address).eq('id',id).single().throwOnError();
 return id;
}

// Synthetic observations are isolated by workspace, address and approved revision.
// Stage as paused until all links exist. Only the normal fit worker can award a score.
export async function prepareTestRecipient(user,{address,icpId,revision,evidence,role}){
 if(process.env.NODE_ENV!=='development'||user.role!=='owner')throw new HttpError(403,'Development Founder required.');
 const startup_id=user.startupId;
 const {data:profile}=await db.from('icps').select('*').eq('startup_id',startup_id).eq('id',icpId)
  .eq('is_approved',true).maybeSingle().throwOnError();
 if(!profile?.roles?.[0]||profile.approved_at!==revision||profile.updated_at!==revision)
  throw new HttpError(409,'Select a current approved ICP with a target role.');
 const position=role??profile.roles[0];
 if(!profile.roles.includes(position))throw new HttpError(400,'Choose an exact approved target role.');
 const {data:workspace}=await db.from('startups').select('product,problem_solved,onboarding_completed_at,status')
  .eq('id',startup_id).single().throwOnError();
 const now=new Date().toISOString();
 const {data:active}=await db.from('subscriptions').select('id').eq('startup_id',startup_id)
  .in('status',['active','trialing']).lte('started_at',now).gt('ends_at',now).limit(1).throwOnError();
 if(!active.length||workspace.status!=='active'||!workspace.onboarding_completed_at)
  throw new HttpError(403,'Complete onboarding and activate a subscription first.');
 let facts;
 try{facts=stageCompanyEvidence({...evidence,sourceUrl:'https://example.invalid/synthetic'},user.id).fields;}
 catch{throw new HttpError(400,'Check the synthetic company evidence.');}
 const prospect_id=fixtureId(startup_id,JSON.stringify([address,icpId,revision]));
 const recipientId=fixtureId(startup_id,'recipient:'+prospect_id);
 const job_id=fixtureId(startup_id,'qualification:'+prospect_id);
 const domain=prospect_id+'.invalid', company='Synthetic mail test '+prospect_id.slice(0,12);
 const observation={company,domain,industry:facts.industry??null,location:facts.location??null,
  size:facts.company_size??null,description:'Synthetic test. '+(facts.description||''),
  operation:'test-recipient:'+job_id,source:'Synthetic test'};
 const insert=(table,row,onConflict='id')=>db.from(table).upsert(row,{onConflict,ignoreDuplicates:true}).throwOnError();
 await insert('prospects',{id:prospect_id,startup_id,company,domain,source:marker});
 await db.from('prospects').select('id').eq('id',prospect_id).eq('domain',domain).eq('source',marker).eq('startup_id',startup_id).single().throwOnError();
 await insert('prospect_icps',{startup_id,prospect_id,icp_id:icpId},'startup_id,prospect_id,icp_id');
 await insert('decision_makers',{id:recipientId,startup_id,prospect_id,name:'Synthetic test recipient',
   position,email:address,is_primary:true,is_decision_maker:true,provenance:marker});
 const {data:contact}=await db.from('decision_makers').select('id,position').eq('startup_id',startup_id).eq('id',recipientId)
   .eq('prospect_id',prospect_id).eq('email',address).single().throwOnError();
 await insert('discovery_jobs',{id:job_id,startup_id,founder_id:user.id,icp_id:icpId,revision,
   criteria_snapshot:{icp:profile,product:workspace.product,problem:workspace.problem_solved},
   request_key:observation.operation,requested_count:25,effective_count:1,status:'paused',last_error:'STAGING_TEST_CONTACT'});
 await insert('discovery_items',{startup_id,job_id,prospect_id,observation,company_type:facts.company_type??null,
   contact_ids:[recipientId],preferred_id:recipientId,dm_done:true},'job_id,prospect_id');
 const {data:item}=await db.from('discovery_items').select('observation,company_type')
  .eq('startup_id',startup_id).eq('job_id',job_id).eq('prospect_id',prospect_id).single().throwOnError();
 if(Object.keys(observation).some(k=>item.observation[k]!==observation[k])||item.company_type!==(facts.company_type??null))
   throw new HttpError(409,'This address already has frozen evidence for this ICP revision. Review it in Prospects.');
 const owned=query=>query.eq('startup_id',startup_id).eq('id',job_id).eq('founder_id',user.id).eq('request_key',observation.operation);
 const {error}=await owned(db.from('discovery_jobs').update({status:'qualifying',last_error:null}))
   .eq('status','paused').eq('last_error','STAGING_TEST_CONTACT').eq('stopped',false);
 if(error?.code==='23505')throw new HttpError(409,'Finish the current ICP search before preparing the contact.');
 if(error)throw error;
 const {data:job}=await owned(db.from('discovery_jobs').select('status,last_error')).single().throwOnError();
 const {data:evaluation}=await db.from('prospect_evaluations').select('id,status,reason')
   .eq('startup_id',startup_id).eq('prospect_id',prospect_id).eq('icp_id',icpId).eq('icp_revision',revision)
   .order('created_at',{ascending:false}).limit(1).maybeSingle().throwOnError();
 return {recipientId,prospectId:prospect_id,jobId:job_id,status:job.status,address,role:contact.position,
   jobReason:job.last_error??null,evaluation:evaluation??null};
}

// Read-only lookup: never creates a contact, wakes a worker or invokes AI.
export async function readTestRecipient(user,{address,icpId,revision}){
 if(process.env.NODE_ENV!=='development'||user.role!=='owner')throw new HttpError(403,'Development Founder required.');
 const sid=user.startupId, prospectId=fixtureId(sid,JSON.stringify([address,icpId,revision]));
 const recipientId=fixtureId(sid,'recipient:'+prospectId),jobId=fixtureId(sid,'qualification:'+prospectId);
 const {data:job}=await db.from('discovery_jobs').select('status,last_error').eq('startup_id',sid).eq('id',jobId)
  .eq('founder_id',user.id).eq('icp_id',icpId).eq('revision',revision).eq('request_key','test-recipient:'+jobId).maybeSingle().throwOnError();
 if(!job)throw new HttpError(404,'No existing controlled recipient for this address and revision.');
 const {data:contact}=await db.from('decision_makers').select('id,position').eq('startup_id',sid).eq('id',recipientId)
  .eq('prospect_id',prospectId).eq('email',address).maybeSingle().throwOnError();
 if(!contact)throw new HttpError(409,'Controlled contact unavailable.');
 const {data:evaluation}=await db.from('prospect_evaluations').select('id,status,reason').eq('startup_id',sid)
  .eq('prospect_id',prospectId).eq('icp_id',icpId).eq('icp_revision',revision).order('created_at',{ascending:false}).limit(1).maybeSingle().throwOnError();
 return {recipientId,prospectId,jobId,address,role:contact.position,status:job.status,jobReason:job.last_error??null,evaluation:evaluation??null};
}
