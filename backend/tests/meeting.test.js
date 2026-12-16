import test from 'node:test';
import assert from 'node:assert/strict';
import {demoDiscoveryRequest,pageLimit} from '../src/modules/prospects/services/discovery-contract.js';
import {domainPricing} from '../scripts/founder-providers.mjs';
test('all search quantities respect the selected count and remaining allowance',()=>{
 const r={icpId:crypto.randomUUID(),idempotencyKey:crypto.randomUUID(),requestedCount:10};
 for(const size of [25,50,100])assert.equal(demoDiscoveryRequest({...r,requestedCount:size}).requestedCount,size);
 r.idempotencyKey=r.idempotencyKey.slice(0,14)+'8'+r.idempotencyKey.slice(15);
 assert.equal(demoDiscoveryRequest(r).requestedCount,25);
 const job={requested_count:25,request_key:r.idempotencyKey};
 assert.equal(pageLimit(job,25),10);assert.equal(pageLimit(job,6),6);
 assert.equal(pageLimit({...job,request_key:crypto.randomUUID()},25),25);
 for(const requestedCount of [25,50,100,0,'10'])assert.throws(()=>demoDiscoveryRequest({...r,requestedCount}));
 assert.throws(()=>demoDiscoveryRequest({...r,batchSize:25}));
});
test('meeting pricing requires explicit approval',()=>assert.equal(domainPricing({},{}),undefined));

test('meeting Domain Search honors a selected one-candidate request',async t=>{
 const previous=process.env;
 t.after(()=>{process.env=previous;});
 process.env={NODE_ENV:'test',SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture',
  HUNTER_API_KEY:'fixture',Hunter_Lock_Key:'false',HUNTER_DM_PRICING_APPROVED:'true',
  HUNTER_DM_CREDIT_UNIT:'fixture',HUNTER_DM_INR_PER_CREDIT:'1',HUNTER_DM_MAX_INR:'1'};
 const {installMeeting}=await import('../scripts/meeting.mjs');
 const {findDecisionMakers}=await import('../src/modules/prospects/services/controlled-dm.js');
 const app={locals:{}};
 installMeeting(app);
 const domain='company.invalid',control=app.locals.meeting.domainSearch(domain,1);
 assert.equal(app.locals.meeting.domainSearch(domain,8).limit,8);
 let requests=0;
 const db={rpc:async(name,args)=>{
  assert.equal(name,'controlled_domain_search');
  if(!args.ticket)return {data:{status:'reserved',ticket:'fixture',op:'hunter:dm:e',domain,roles:['CEO']}};
  assert.equal(args.payload.issue,'DM_PAGE_SIZE');
  return {data:{status:'uncertain'}};
 }};
 const result=await findDecisionMakers({user:{role:'owner',startupId:'company',id:'owner'},db,control,pid:'p',eid:'e',diagnose(){},fetcher:async url=>{
  requests++;assert.equal(url.searchParams.get('limit'),'1');assert.equal(url.searchParams.get('type'),'personal');
  return Response.json({data:{domain,emails:[{},{}]}});
 }});
 assert.equal(requests,1);assert.equal(result.status,'uncertain');
});
