import test from 'node:test';
import assert from 'node:assert/strict';
import {qualifyProspect} from '../src/ai/runtime/qualification.js';
const input={criteria:{industry:['IT'],geography:['India'],size:['11-50'],type:['B2B']},company:{industry:'IT',geography:'India',size:'11-50',type:'B2B',description:null},offering:'Web services',exclusions:{industry:[],geography:[],size:[],type:[]}};
const base={user:{id:'actor',startupId:'tenant'},prospectId:'p',icpId:'i',requestKey:'r',engine:{execute:()=>{throw Error('unexpected dispatch')}}};
test('missing evidence persisted without inference',async()=>{const calls=[];const r=await qualifyProspect({...base,db:{rpc:async(n,a)=>{calls.push([n,a]);return {data:calls.length===1?{evaluationId:'eid',input,blockedReason:null}:'insufficient_data'};}}});assert.equal(r.status,'insufficient_data');assert.equal(calls[1][1].result.fitScore,null);assert.equal(calls[0][1].sid,'tenant');});
test('duplicate reservation prevents execution',async()=>{await assert.rejects(qualifyProspect({...base,db:{rpc:async()=>({error:{message:'duplicate'}})}}),/EVALUATION_RPC_REJECTED/);});
test('lost persistence response never retries',async()=>{let n=0;await assert.rejects(qualifyProspect({...base,db:{rpc:async()=>{if(++n===1)return {data:{evaluationId:'eid',input,blockedReason:null}};throw Error('lost');}}}),/EVALUATION_RPC_UNCERTAIN/);assert.equal(n,2);});

test('caller cannot supply snapshot or revision',async()=>{for(const extra of [{input},{revision:'fake'}])await assert.rejects(qualifyProspect({...base,...extra,db:{rpc:()=>{throw Error('unexpected RPC')}}}),/INVALID_EVALUATION_CONTEXT/);});
test('unmapped exclusions persist insufficient data without inference',async()=>{const calls=[];const r=await qualifyProspect({...base,db:{rpc:async(n,a)=>{calls.push(a);return {data:calls.length===1?{evaluationId:'eid',input,blockedReason:'UNMAPPED_EXCLUSIONS'}:'insufficient_data'};}}});assert.equal(r.status,'insufficient_data');assert.equal(calls[1].result.fitScore,null);assert.deepEqual(Object.keys(calls[0]).sort(),['actor','iid','job','pid','req','sid']);});
test('unknown company type is not inferred',async()=>{const r=await qualifyProspect({...base,db:{rpc:async(n)=>({data:n==='begin_fit_evaluation'?{evaluationId:'eid',input:{...input,company:{...input.company,type:null,description:'Business'}},blockedReason:null}:'insufficient_data'})}});assert.equal(r.result.status,'insufficient_data');assert.ok(r.result.missing.includes('type'));});

test('job-linked requests and scoring overrides stop before RPC or inference',async()=>{
 const calls=[];
 const db={rpc:()=>calls.push('rpc')};
 const engine={execute:()=>calls.push('inference')};
 for(const extra of [{jobId:'job'},{jobId:''},{env:{}},{threshold:0},{mode:'full'},{scoringVersion:'2'}]){
   await assert.rejects(qualifyProspect({...base,db,engine,...extra}),/INVALID_EVALUATION_CONTEXT/);
 }
 assert.deepEqual(calls,[]);
});

test('jobless qualification persists only the reserved snapshot result and keeps unknown type unknown',async()=>{
 const calls=[];
 const snapshot=structuredClone(input);
 snapshot.company.type=null;
 snapshot.company.description='B2B services';
 const db={rpc:async(name,args)=>{
   calls.push(name);
   if(name==='begin_fit_evaluation'){
     assert.deepEqual(args,{sid:'tenant',actor:'actor',pid:'p',iid:'i',job:null,req:'r'});
     return {data:{evaluationId:'eid',input:snapshot,blockedReason:null}};
   }
   assert.equal(args.eid,'eid');
   assert.equal(args.result.components.type,null);
   assert.equal(args.result.aiReceipt,null);
   return {data:args.result.status};
 }};
 const result=await qualifyProspect({...base,jobId:null,db,engine:{execute:()=>calls.push('inference')}});
 assert.equal(result.status,'insufficient_data');
 assert.deepEqual(calls,['begin_fit_evaluation','finish_fit_evaluation']);
});

function completePass(status,calls=[]) {
 const snapshot={...input,company:{...input.company,description:'Builds software'}};
 const db={rpc:async(name,args)=>{
   calls.push(name);
   if(name==='begin_fit_evaluation')return {data:{evaluationId:'eid',input:snapshot,blockedReason:null}};
   assert.equal(name,'apply_fit_application');
   assert.deepEqual(args,{sid:'tenant',actor:'actor',eid:'eid',execution_id:'9007199254740993',worker_token:null});
   return {data:status};
 }};
 const engine={execute:async({application})=>{
   assert.deepEqual(application,{kind:'fit',target:{evaluationId:'eid'},workerToken:null});
   calls.push('inference');
   return {executionId:'9007199254740993',output:{status:'evaluated',businessRelevanceScore:80,confidence:85,
     reasoning:'Possible relevance',evidenceReferences:['company_description','founder_offering'],missingInformation:[]}};
 }};
 return qualifyProspect({...base,db,engine});
}

test('a failed revision check at finish suppresses a synthetic provisional pass',async()=>{
 const r=await completePass('failed');
 assert.equal(r.status,'failed');
 assert.deepEqual(r.result,{status:'failed',fitScore:null,reason:'STALE_ICP_REVISION'});
});

test('duplicate, unknown and incompatible completions never return the proposed fit or retry',async()=>{
 for(const status of ['duplicate','other','fit_passed','qualified ','fit_failed','insufficient_data',{},['qualified'],true,null]){
   const calls=[];
   const message=status==='duplicate'?'EVALUATION_DUPLICATE':'EVALUATION_RPC_UNCERTAIN';
   await assert.rejects(completePass(status,calls),error=>error.message===message && !Object.hasOwn(error,'result'));
   assert.deepEqual(calls,['begin_fit_evaluation','inference','apply_fit_application']);
 }
});

test('only confirmed qualification or known allowance blocks retain a passing fit',async()=>{
 for(const status of ['qualified','SUBSCRIPTION_REQUIRED','ALLOWANCE_EXHAUSTED','SERVICE_LIMIT_REACHED','REQUALIFICATION_POLICY_UNRESOLVED']){
   const r=await completePass(status);
   assert.equal(r.status,status);
   assert.equal(r.result.status,'fit_passed');
   assert.equal(r.result.fitScore,96);
 }
});

test('insufficient data cannot complete as qualified or allowance blocked',async()=>{
 for(const status of ['qualified','ALLOWANCE_EXHAUSTED']){
   const db={rpc:async name=>({data:name==='begin_fit_evaluation'?{evaluationId:'eid',input,blockedReason:null}:status})};
   await assert.rejects(qualifyProspect({...base,db}),/EVALUATION_RPC_UNCERTAIN/);
 }
});

test('missing completion acknowledgement is uncertain and never replayed',async()=>{
 let calls=0;
 const db={rpc:async()=>++calls===1?{data:{evaluationId:'eid',input,blockedReason:null}}:{data:null}};
 await assert.rejects(qualifyProspect({...base,db}),/EVALUATION_RPC_UNCERTAIN/);
 assert.equal(calls,2);
});

test('job-linked mandatory description is held before inference even with an observed legal type',async()=>{
 const token='11111111-1111-4111-8111-111111111111',pid='22222222-2222-4222-8222-222222222222';
 for(const blockedReason of [null,'UNMAPPED_EVIDENCE']){
  const snapshot=structuredClone(input);
  snapshot.criteria.type=['Growing companies actively looking for new business customers.'.repeat(blockedReason?5:1)];
  snapshot.company.type='privately held';
  const calls=[];
  const db={rpc:async(name,args)=>{
    calls.push(name);
    if(name==='begin_fit_evaluation')return {data:{evaluationId:'eid',input:snapshot,blockedReason}};
    assert.equal(args.result.workerToken,token);
    assert.equal(args.result.fitScore,null);
    assert.equal(args.result.confidence,null);
    assert.equal(args.result.status,'insufficient_data');
    assert.match(args.result.reason,/mandatory target company description/);
    return {data:'insufficient_data'};
  }};
  await qualifyProspect({...base,db,prospectId:pid,jobId:token,requestKey:token+':'+pid});
  assert.deepEqual(calls,['begin_fit_evaluation','finish_fit_evaluation']);
 }
});
