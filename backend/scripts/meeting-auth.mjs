// Synthetic, opt-in HTTP integration against the disposable database only.
import {provision} from './restricted-db.mjs';
import {restReady} from './restricted-launch.mjs';
import {databaseFetch,origin} from './restricted-api-policy.mjs';
import {registrationPayload} from '../../next-frontend/src/features/auth/registration.js';
import {LEGAL_DOCUMENTS} from '../../next-frontend/src/legalDocuments.js';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import jwt from 'jsonwebtoken';
import mail from 'nodemailer';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

import {checkPort} from '../../next-frontend/scripts/restricted-preflight.mjs';
// This standalone integration test starts no UI and uses an OS-assigned loopback listener.
const db=await provision({probe:async port=>{if(port===54042)await checkPort(port);}});
let server;
try{
 await restReady(db);
 const {seedOwners}=await import('./restricted-fixtures.mjs');
 const accounts=await seedOwners(db);
 const secret=()=>randomBytes(32).toString('hex');
 const rawFetch=globalThis.fetch;
 globalThis.fetch=databaseFetch(rawFetch);
 for(const key of Object.keys(process.env))if(!/^(path|systemroot|temp|tmp|windir|userprofile)$/i.test(key))delete process.env[key];
 Object.assign(process.env,{NODE_ENV:'development',NEXT_PUBLIC_BLUECODE_LIVE:'1',AUTH_RATE_LIMIT:'40',DOTENV_CONFIG_PATH:'NUL',PORT:'4000',HOST:'127.0.0.1',CORS_ORIGINS:origin,
  SUPABASE_URL:'http://127.0.0.1:54042',SUPABASE_SERVICE_ROLE_KEY:jwt.sign({role:'service_role'},db.restSecret),
  GOOGLE_CLIENT_ID:'isolated.invalid',GOOGLE_CLIENT_SECRET:secret(),TOKEN_ENCRYPTION_KEY:secret(),
  GOOGLE_REDIRECT_URI:origin+'/oauth/gmail/callback',EMAIL_PROVIDER:'GMAIL_API',
  JWT_SECRET:secret(),ADMIN_JWT_SECRET:secret(),PASSWORD_RESET_OTP_SECRET:secret(),SMTP_HOST:'localhost',SMTP_FROM_EMAIL:'fixture@example.invalid'});
 let otp;
 mail.createTransport=()=>({sendMail:async({text,to})=>{otp=text.match(/\b\d{6}\b/)[0];return {accepted:[to],rejected:[]};}});
 const {createApp}=await import('../src/app.js');
 const {loadConfig}=await import('../src/config/env.js');
 const app=createApp(loadConfig());
 const {installMeeting}=await import('./meeting.mjs');
 installMeeting(app);
 // Manual worker advancement below. The disposable harness forbids external HTTP.
 app.locals.meeting.wake=async()=>{};
 server=app.listen(0,'127.0.0.1');
 await once(server,'listening');
 const cookies=new Map();
 async function call(path,body,status,method=body?'POST':'GET'){
  const response=await rawFetch('http://127.0.0.1:'+server.address().port+'/api/'+(path.startsWith('mail/')||path.startsWith('outreach/')||path.startsWith('prospects/')||!body?path:'auth/'+path),{method,redirect:'error',
   headers:{Origin:origin,'Content-Type':'application/json','X-CSRF-Token':'bluecode-browser',Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')},body:JSON.stringify(body)});
  assert.equal(response.status,status,path.split('?')[0]+' HTTP '+response.status);
  for(const line of response.headers.getSetCookie()){
   const [k,v]=line.split(';')[0].split('=');if(v)cookies.set(k,v);else cookies.delete(k);
  }
  console.log(path.split('?')[0],response.status);return response.json().catch(()=>null);
 }
 const email='synthetic@example.invalid',password=secret(),newPassword=secret();
 const stamp=new Date().toISOString();
 const times=Object.fromEntries(LEGAL_DOCUMENTS.map(d=>[d.id,stamp]));
 await call('register',registrationPayload({name:'Fixture',email,password,openedAt:times,readDocs:times,
  consents:Object.fromEntries(LEGAL_DOCUMENTS.map(d=>[d.id,{acceptedAt:stamp}]))}),201);
 await call('logout',{},200);
 await call('login',{email,password},200);
 await call('logout',{},200);
 await call('outreach/test-recipient',{address:email},401);
 await call('login',{email,password},200);
 const saved=await call('outreach/test-recipient',{address:email},200);
 assert.ok(saved.recipientId);
 assert.equal((await call('outreach/test-recipient',{address:email},200)).recipientId,saved.recipientId);
 await call('outreach/revisions',{action:'enqueue',confirm:true,revisionId:crypto.randomUUID()},400);
 await call('prospects/discover',{icpId:crypto.randomUUID(),requestedCount:12,idempotencyKey:crypto.randomUUID()},400);
 await call('logout',{},200);
 await call('forgot-password',{email},202);
 const {db:client}=await import('../src/infrastructure/database/supabase.js');
 let accepted=false;
 for(let i=0;i<40&&!accepted;i++){
  accepted=(await client.from('auth_challenges').select('delivery_state').eq('purpose','password_reset').single()).data?.delivery_state==='accepted';
  if(!accepted)await delay(100);
 }
 assert.ok(otp&&accepted,'SMTP capture and delivery acknowledgement');
 await call('verify-otp',{email,otp},200);
 assert.ok(cookies.has('bc_recovery'));
 await call('reset-password',{email,newPassword,confirmPassword:newPassword},200);
 await call('login',{email,password},401);
 await call('login',{email,password:newPassword},200);
 await call('logout',{},200);
 for(const {email,password,tag} of accounts){
  await call('login',{email,password},200);
  const list=await call('leads?page=1&limit=25',undefined,200);
  assert.equal(list.items.length,1);
  const lead=list.items[0];
  assert.equal(lead.status,'qualified');
  assert.equal(lead.current_revision,true);
  assert.equal(lead.company,tag+' Company');
  const contacts=await call('prospects/'+lead.id+'/decision-makers?icpId='+lead.icp_id,undefined,200);
  assert.equal(contacts.items[0].contacts[0].name,tag+' Contact');
  const denied=await call('outreach/test-recipient',{address:'demo@example.invalid'},200);
  assert.notEqual(denied.recipientId,saved.recipientId);
  const {data:icp}=await client.from('icps').select('id,approved_at').eq('id',lead.icp_id).single().throwOnError();
  const prepare={address:'demo@example.invalid',icpId:lead.icp_id,revision:icp.approved_at,confirm:true,
    evidence:{industry:'Technology',company_size:'11-50',location:'India',company_type:'B2B'}};
  await call('outreach/test-recipient',{...prepare,revision:'2000-01-01T00:00:00Z'},409);
  const fixture=await call('outreach/test-recipient',prepare,200);
  assert.equal(fixture.status,'qualifying');
  assert.deepEqual(await call('outreach/test-recipient',prepare,200),fixture);
  await call('outreach/test-recipient',{...prepare,evidence:{industry:'New'}},409);
  const {data:job}=await client.rpc('claim_discovery',{}).throwOnError();
  assert.equal(job.id,fixture.jobId);
  const step={sid:job.startup_id,actor:job.founder_id,jid:job.id,token:job.lease_token,action:'next',payload:{}};
  const {data:task}=await client.rpc('discovery_step',step).throwOnError();
  assert.equal(task.kind,'fit');assert.equal(task.pid,fixture.prospectId);
  const {qualifyProspect}=await import('../src/ai/runtime/qualification.js');
  const result=await qualifyProspect({db:client,engine:{},user:{id:job.founder_id,startupId:job.startup_id},
   icpId:job.icp_id,prospectId:task.pid,jobId:job.id,requestKey:job.lease_token+':'+task.pid});
  assert.equal(result.status,'insufficient_data');
  assert.equal((await client.rpc('discovery_step',step).throwOnError()).data,null);
  assert.equal((await call('leads?page=1&limit=25',undefined,200)).items.length,1);
  const {data:item}=await client.from('discovery_items').select('contact_ids,dm_done').eq('job_id',job.id).single().throwOnError();
  assert.deepEqual(item.contact_ids,[fixture.recipientId]);assert.equal(item.dm_done,true);

  // Disposable DB only. Replay the same request and simulate a fresh worker
  // receiving an offline company page, without invoking any provider.
  const req=crypto.randomUUID().replace(/^(.{14})./,(_,prefix)=>prefix+'8');
  const submit=()=>client.rpc('submit_discovery',{sid:step.sid,actor:step.actor,iid:job.icp_id,batch:25,req}).throwOnError();
  const [{data:first},{data:again}]=await Promise.all([submit(),submit()]);
  assert.equal(first.jobId,again.jobId);
  const read=()=>call('prospects/discovery-jobs/'+first.jobId,undefined,200);
  assert.equal((await read()).searchLimit,10);
  const {data:claimed}=await client.rpc('claim_discovery',{}).throwOnError();
  assert.equal(claimed.id,first.jobId);
  const next={...step,jid:claimed.id,token:claimed.lease_token};
  const {data:page}=await client.rpc('discovery_step',next).throwOnError();
  const {pageLimit}=await import('../src/modules/prospects/services/discovery-contract.js');
  assert.equal(pageLimit(claimed,page.limit),10);
  const {receive}=await import('../src/modules/prospects/services/discovery-worker.js');
  const companies=Array.from({length:10},(_,i)=>({domain:'sample'+i+'.invalid',organization:'Synthetic '+i}));
  const payload=await receive({...page,limit:pageLimit(claimed,page.limit)},null,{},async()=>Response.json({data:companies,meta:{results:100}}),null,false);
  assert.equal(payload.more,false);
  await client.rpc('discovery_step',{...next,action:'receipt',payload}).throwOnError();
  assert.equal((await read()).discovered,10);
  const {data:events}=await client.from('usage_events').select('units,reserved_units,outcome')
   .eq('startup_id',step.sid).eq('operation_key',page.op).throwOnError();
  assert.equal(events.length,1);assert.equal(events[0].units,10);assert.equal(events[0].reserved_units,25);
  assert.equal(events[0].outcome,'confirmed');
  assert.equal((await submit()).data.jobId,first.jobId);
  await call('prospects/discovery-jobs/'+first.jobId+'/cancel',{},200);
  console.log('PASS duplicate request, durable ten-company page and settlement');
  if(tag==='Amber'){
   for(const path of ['auth/me?view=founder','dashboard','startup','settings','icp/profiles','pipeline','reports',
     'subscriptions/current','subscriptions/plans','subscriptions/history','subscriptions/usage','outreach','follow-ups'])
      await call(path,undefined,200);
   const consent=await call('mail/auth/connect',{},200);
   const google=new URL(consent.url);
   assert.equal(google.searchParams.get('redirect_uri'),origin+'/oauth/gmail/callback');
   assert.equal(google.searchParams.get('state'),consent.state);
   const restricted=globalThis.fetch;
   const callback='mail/auth/callback?'+new URLSearchParams({code:'fixture',state:consent.state});
   let exchanges=0;
   try{
    globalThis.fetch=(url,options)=>{
     if(String(url)==='https://oauth2.googleapis.com/token'){
      exchanges++;
      return Response.json({access_token:secret(),refresh_token:secret(),scope:google.searchParams.get('scope')});
     }
     if(String(url)==='https://gmail.googleapis.com/gmail/v1/users/me/profile')
       return Response.json({emailAddress:email});
     return restricted(url,options);
    };
    assert.equal((await call(callback,undefined,200)).connected,true);
    await call(callback,undefined,400);
    assert.equal(exchanges,1);
   }finally{globalThis.fetch=restricted;}
   assert.equal((await call('mail/auth/status',undefined,200)).connected,true);
   console.log('PASS isolated Gmail fixture callback, durable connection and replay rejection');
   const stamp=new Date().toISOString();
   const {data:valid}=await client.from('icps').insert({startup_id:step.sid,name:'Synthetic software teams',
    industries:['Technology'],roles:['Owner'],company_size:'11-50',geography:'India',pain_points:'Manual tracking',
    target_company_types:'privately held',is_approved:true,approved_at:stamp,updated_at:stamp}).select('id,approved_at').single().throwOnError();
   const target=await call('outreach/test-recipient',{...prepare,icpId:valid.id,revision:valid.approved_at,
    evidence:{...prepare.evidence,company_type:'privately held',description:'Software teams tracking invoices manually.'}},200);
   const {createOllama}=await import('../src/ai/runtime/ollama.js');
   const {runtimeConfig}=await import('../src/ai/runtime/config.js');
   const {createEngine}=await import('../src/ai/runtime/engine.js');
   const {createAccounting}=await import('../src/ai/runtime/accounting.js');
   const {processDiscovery}=await import('../src/modules/prospects/services/discovery-worker.js');
   let calls=0;
   const provider=createOllama({config:runtimeConfig({NODE_ENV:'test'}),fetcher:async()=>{
    const output=++calls===1?{status:'evaluated',businessRelevanceScore:75,confidence:85,
     reasoning:'Possible relevance to manual tracking.',evidenceReferences:['company_description','founder_offering'],missingInformation:[]}:
     {subject:'Tracking invoices',body:'Hello, '+('Our software helps teams coordinate manual tracking and keep their work organized. '.repeat(7)).trim(),
      personalizationReason:'Company context',evidenceReferences:['company'],callToAction:'discovery_conversation',warnings:[]};
    return Response.json({done:true,done_reason:'stop',response:JSON.stringify(output),prompt_eval_count:20,eval_count:10,total_duration:25000000});
   }});
   const engine=createEngine({provider,accounting:createAccounting({db:client})});
   assert.ok(await processDiscovery({db:client,engine,send:()=>assert.fail('Unexpected Hunter dispatch')}));
   const {data:evaluation}=await client.from('prospect_evaluations').select('status,id,final_score')
    .eq('discovery_job_id',target.jobId).single().throwOnError();
   assert.equal(calls,1);assert.equal(evaluation.status,'qualified');assert.equal(evaluation.final_score,null);
   const projection=await call('prospects/'+target.prospectId+'/decision-makers?icpId='+valid.id,undefined,200);
   assert.equal(projection.items[0].contacts[0].id,target.recipientId);
   const {generateBatch}=await import('../src/modules/outreach/services/batches.js');
   const request={requestKey:crypto.randomUUID(),selections:[{evaluationId:evaluation.id,contactId:target.recipientId}]};
   const generate=()=>generateBatch(client,{startupId:step.sid,id:step.actor},request,{provider});
   const drafts=await generate();assert.equal(drafts.status,'completed');
   assert.deepEqual(await generate(),drafts);assert.equal(calls,2);
   const edit=await call('outreach/revisions',{action:'edit',revisionId:drafts.items[0].revisionId,
    subject:'Edited synthetic draft',body:'A controlled test message for your team.'},200);
   await call('outreach/revisions',{action:'approve',revisionId:edit.revisionId},200);
   await call('outreach/revisions',{action:'enqueue',revisionId:edit.revisionId,recipientId:target.recipientId,
    testRecipient:'changed@example.invalid',confirm:true},409);
   console.log('PASS fixture provider, actual qualification, contact binding, draft replay, edit, approval and recipient mismatch rejection');
   const {data:recovery}=await client.rpc('submit_discovery',{sid:step.sid,actor:step.actor,iid:valid.id,
    batch:25,req:crypto.randomUUID()}).throwOnError();
   let searches=0;
   await processDiscovery({db:client,engine,send:async()=>{
     searches++;return Response.json({data:[{domain:'unknown.invalid',organization:'Unknown fixture'}]});
   }});
   assert.equal(searches,1);
   const {data:prior}=await client.from('prospect_evaluations').select('id,status,prospect_id')
    .eq('discovery_job_id',recovery.jobId).single().throwOnError();
   assert.equal(prior.status,'insufficient_data');
   const endpoint='prospects/'+prior.prospect_id;
   const current=await call(endpoint+'/company-evidence',undefined,200);
   const staged=await call(endpoint+'/company-evidence',{version:current.version,
    input:{...prepare.evidence,company_type:'privately held',description:'Synthetic invoice tracking software team',
      sourceUrl:'https://example.invalid/synthetic'}},200,'PUT');
   const reevaluate={previousId:prior.id,icpId:valid.id,suppliedAt:staged.evidence.suppliedAt,revision:valid.approved_at};
   let inferences=0;
   try{
    globalThis.fetch=(url,options)=>{
     if(url.pathname!=='/api/generate')return restricted(url,options);
     inferences++;
     return Response.json({done:true,done_reason:'stop',response:JSON.stringify({status:'evaluated',
       businessRelevanceScore:65,confidence:75,reasoning:'Invoice tracking is relevant.',
       evidenceReferences:['company_description','founder_offering'],missingInformation:[]}),
       prompt_eval_count:25,eval_count:12,total_duration:30000000});
    };
    const fit=await call(endpoint+'/re-evaluate',reevaluate,200);
    assert.notEqual(fit.evaluationId,prior.id);
    assert.equal((await call(endpoint+'/re-evaluate',reevaluate,200)).evaluationId,fit.evaluationId);
    assert.equal(inferences,1);
    const leads=await call('leads?icpId='+valid.id,undefined,200);
    assert.ok(leads.items.some(x=>x.evaluation_id===fit.evaluationId&&x.status==='qualified'&&x.final_score===null));
   }finally{globalThis.fetch=restricted;}
   console.log('PASS evidence persistence, explicit re-evaluation, idempotency and provisional Leads');
  }
  await call('logout',{},200);
 }
 console.log('PASS isolated qualified Leads and decision-maker projections');
}finally{server?.close();db.cleanup();}
