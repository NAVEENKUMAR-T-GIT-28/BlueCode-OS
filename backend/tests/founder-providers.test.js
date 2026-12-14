import test from 'node:test';
import assert from 'node:assert/strict';
import {settings,oneSearch,permitted,gmailCallback} from '../scripts/founder-providers.mjs';
import {industryMapper} from '../src/infrastructure/providers/hunter/industries.js';
import {requireTestRecipient} from '../src/infrastructure/providers/gmail/client.js';
import {projectCriteria,headcounts,country,qualificationHold} from '../src/infrastructure/providers/hunter/criteria.js';
import {searchQuantity,retireMappingPause} from '../../frontend/src/lib/discoveryProfiles.mjs';
import {filters} from '../src/modules/prospects/services/discovery-worker.js';

const labels=['Technology, Information and Internet','IT Services and IT Consulting','Software Development'];
const map=industryMapper(labels);
test('HostedRC mailbox connection is opt-in, same-origin and never authorizes sending or Hunter',()=>{
 const env={BC_HOSTED_RC:'1',BC_HUNTER_10:'0',CORS_ORIGINS:'http://127.0.0.1:5190'};
 assert.equal(gmailCallback(env),null);
 env.BC_HOSTED_GMAIL_CONNECT='1';
 assert.equal(gmailCallback(env),env.CORS_ORIGINS+'/oauth/gmail/callback');
 for(const bad of [{BC_HUNTER_10:'1'},{CORS_ORIGINS:'http://localhost:5180'},{BC_TEST_RECIPIENT:'test@example.invalid'}])
   assert.equal(gmailCallback({...env,...bad}),null);
 env.GOOGLE_REDIRECT_URI=gmailCallback(env);
 assert.equal(permitted(new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages/send'),'POST','',env),false);
 assert.equal(permitted(new URL('https://api.hunter.io/v2/domain-search'),'GET',null,env),false);
 assert.equal(gmailCallback({}),'http://127.0.0.1:5180/oauth/gmail/callback');
});
test('Hunter projection translates categories, deduplicates and leaves ICP untouched',()=>{
 const industries=Object.freeze([' Technology ','IT SERVICES','it services','Software Development']);
 const icp=Object.freeze({industries,company_size:'11-50',roles:['Director'],geography:'India'});
 assert.deepEqual(filters(icp,map).industry.include,labels);
 assert.throws(()=>map(['Technology','unsupported category']),/UNSUPPORTED_INDUSTRY/);
 assert.throws(()=>industryMapper([]),/CATALOG_UNAVAILABLE/);
});
test('local settings exclude unrelated credentials and arbitrary destinations',()=>{
 assert.deepEqual(settings('OTHER=ignored\nSUPABASE_URL=ignored\nHUNTER_API_KEY=allowed\nGOOGLE_REDIRECT_URI=ignored\nJWT_SECRET=ignored'),{HUNTER_API_KEY:'allowed'});
 for(const url of ['https://api.hunter.io/v2/discover','https://gmail.googleapis.com/gmail/v1/users/me/profile','https://oauth2.googleapis.com/token'])
   assert.equal(permitted(new URL(url),'POST','',{}),false);
});
test('one explicit Founder request, bound to its own job, limited to one Discover page',async()=>{
 const control=oneSearch(map,{});
 const user={id:'owner',startupId:'workspace'};
 const request={icpId:'profile',idempotencyKey:'key',requestedCount:25,revision:'v1'};
 const job={founder_id:user.id,startup_id:user.startupId,icp_id:request.icpId,request_key:'key',criteria_snapshot:{icp:{approved_at:'v1'}},status:'discovering',page_offset:0};
 const allow=(path,body)=>permitted(new URL('https://api.hunter.io/v2/'+path),'POST',JSON.stringify(body),{},control);
 assert.equal(control.ready(),false);
 assert.equal(allow('discover',{limit:10}),false);
 await assert.rejects(control.submit(user,{...request,requestedCount:50},assert.fail),{status:423});
 await control.submit(user,request,()=>{});
 assert.equal(control.permits(job),true);
 assert.equal(control.permits({...job,criteria_snapshot:{icp:{approved_at:'v2'}}}),false);
 await assert.rejects(control.submit(user,{...request,revision:'v2'},assert.fail),{status:409});
 for(const key of ['founder_id','startup_id','icp_id','request_key','page_offset'])assert.equal(control.permits({...job,[key]:'other'}),false);
 await assert.rejects(control.submit(user,{...request,idempotencyKey:'other'},assert.fail),{status:423});
 for(const body of [{limit:11},{limit:0},{limit:10,offset:1},{}])assert.equal(allow('discover',body),false);
 assert.equal(allow('domain-search',{limit:1}),false);
 assert.equal(allow('discover',{limit:10}),true);
 assert.equal(control.permits(job),false);
 assert.equal(control.permits({...job,status:'qualifying'}),true);
 await control.submit(user,request,()=>{});
 assert.equal(allow('discover',{limit:10}),false);
});
test('Gmail requires the authorized recipient before reservation and again at transport',()=>{
 const env={BC_LIVE_PROVIDERS:'1',GOOGLE_REDIRECT_URI:'local',GOOGLE_CLIENT_ID:'client'};
 const to='owner@example.invalid';
 const url=new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
 const check=headers=>permitted(url,'POST',JSON.stringify({raw:Buffer.from(headers+'\r\n\r\n').toString('base64url')}),env);
 assert.throws(()=>requireTestRecipient(to,env),{status:403});
 assert.equal(check('To: '+to),false);
 env.BC_TEST_RECIPIENT=to;
 assert.equal(check('To: '+to),false);
 env.GMAIL_VERIFIED_ZERO_COST_CLIENT_ID='client';
 assert.throws(()=>requireTestRecipient('other@example.invalid',env),{status:403});
 assert.equal(check('To: '+to+'\r\nBcc: other@example.invalid'),false);
 assert.equal(check('To: '+to),true);
 assert.equal(permitted(new URL('https://oauth2.googleapis.com/token'),'POST','',env),true);
 assert.equal(permitted(new URL('https://oauth2.googleapis.com.other.invalid/token'),'POST','',env),false);
});

const approved=Object.freeze({industries:['IT Services','Technology'],geography:'India',company_size:'11–50 employees, 51–200 employees',
 roles:['Founder','CEO','HR Manager'],target_company_types:'Growing companies actively looking for new business customers.',exclusions:''});
test('approved ICP projects to both exact bands while the narrative stays mandatory',()=>{
 const original=structuredClone(approved);
 const projected=projectCriteria(approved,map);
 assert.deepEqual(projected.filters,{industry:{include:[labels[1],labels[0]]},headcount:['11-50','51-200'],headquarters_location:{include:[{country:'IN'}]}});
 assert.equal(projected.qualificationDescription,approved.target_company_types);
 assert.deepEqual(approved,original);
 for(const value of ['public company','non-profit','self-employed','privately held']){
   const legal=projectCriteria({...approved,target_company_types:value},map);
   assert.deepEqual(legal.filters.company_type.include,[value.replace('-',' ')]);
   assert.equal(legal.qualificationDescription,null);
 }
});
test('only whole employee bands are translated, without widening or inferred geography',()=>{
 for(const text of ['11-200','11 – 50 Employees and 51—200 employees','11-50, 51-200, 11-50'])
   assert.deepEqual(headcounts(text),['11-50','51-200']);
 assert.deepEqual(headcounts('10001+ employees'),['10001+']);
 for(const text of ['11-50,unknown','10-200','11-199','200-11','11-50,','small','1-10 or larger'])
   assert.throws(()=>headcounts(text),{field:'company_size'});
 assert.equal(country(' IN '),'IN');
 assert.equal(country('India'),'IN');
 assert.equal(country('EU'),undefined);
});
test('unsupported filters produce field-specific guidance, including mixed restrictions',()=>{
 for(const [field,value] of Object.entries({industries:['Technology','unknown'],company_size:'11–53 employees',geography:'India, UK',
       roles:[''],target_company_types:'public company, unknown',exclusions:'Do not include competitors'}))
   assert.throws(()=>projectCriteria({...approved,[field]:value},map),error=>error.field===field&&!!error.guidance);
});
test('a legal classification cannot prove a narrative or a composite size in schema 42',()=>{
 const criteria={type:[approved.target_company_types],size:['11-50']};
 assert.match(qualificationHold({criteria}),/mandatory target company description/);
 assert.equal(qualificationHold({criteria:{...criteria,type:['privately held']}}),null);
 assert.match(qualificationHold({criteria:{type:['privately held'],size:[approved.company_size]}}),/employee-range/);
});
test('display separates the provider limit from the immutable ledger ceiling',()=>{
 const job={requestedCount:25,effectiveCount:25,discovered:0};
 assert.deepEqual(searchQuantity(job,10),{maximum:10,capped:true});
 assert.deepEqual(searchQuantity({...job,effectiveCount:4},10),{maximum:4,capped:false});
 assert.deepEqual(searchQuantity(job),{maximum:25,capped:false});
 assert.equal(job.requestedCount,25);
});

test('only a matching empty pre-dispatch pause is retired and cancellation must be confirmed',async()=>{
 const job={status:'paused',reason:'UNMAPPED_CRITERIA',icpId:'i',jobId:'j',revision:'rev',discovered:0,evaluated:0,qualified:0,searched:0};
 const profile={id:'i',approved_at:'rev'};
 const calls=[];
 await retireMappingPause(job,profile,async id=>{calls.push('read '+id);return job;},
   async id=>{calls.push('cancel '+id);return {...job,status:'cancelled'};});
 assert.deepEqual(calls,['read j','cancel j']);
 for(const patch of [{discovered:1},{reason:'RECONCILE_PROVIDER'},{revision:'other'},{icpId:'other'},{status:'queued'}])
   await retireMappingPause({...job,...patch},profile,assert.fail,assert.fail);
 await assert.rejects(retireMappingPause(job,profile,async()=>({...job,status:'completed'}),assert.fail),/status changed/);
 await assert.rejects(retireMappingPause(job,profile,async()=>job,async()=>job),/not confirmed/);
});

test('Founder profile validates the paired offering before writes and keeps unrelated patches narrow',async t=>{
 Object.assign(process.env,{SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture'});
 const actor={startupId:'workspace',id:'founder'};
 const writes=[];
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   const target=new URL(url);
   assert.equal(target.hostname,'fixture.invalid');
   if(target.pathname==='/rest/v1/startups'){
     assert.equal(target.searchParams.get('id'),'eq.workspace');
     return Response.json({product:'x'.repeat(598),problem_solved:'old problem'});
   }
   assert.equal(target.pathname,'/rest/v1/rpc/founder_save_profile');
   const payload=JSON.parse(init.body);
   assert.equal(payload.p_startup,actor.startupId);
   assert.equal(payload.p_user,actor.id);
   writes.push(payload.p_company);
   return Response.json(true);
 });
 const {saveProfile}=await import('../src/modules/founder/profile.js');
 await assert.rejects(saveProfile(actor,{account:{name:'Owner'},startup:{setupComplete:true,companyName:'Company',product:'x'.repeat(599),problemSolved:'y'}},true),{status:400,message:/601 of 600/});
 await assert.rejects(saveProfile(actor,{startup:{problemSolved:'yy'}}),{status:400,message:/601 of 600/});
 assert.equal(writes.length,0);
 await saveProfile(actor,{startup:{companyName:'Revised'}});
 await saveProfile(actor,{startup:{problemSolved:'y'}});
 assert.deepEqual(writes,[{companyName:'Revised'},{problemSolved:'y'}]);
});
