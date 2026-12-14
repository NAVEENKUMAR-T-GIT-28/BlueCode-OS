import test from 'node:test';
import assert from 'node:assert/strict';
import {runFollowupGeneration} from '../src/modules/followups/generation.js';
const user={startupId:'11111111-1111-4111-8111-111111111111',id:'22222222-2222-4222-8222-222222222222'};
const target={sequenceId:'33333333-3333-4333-8333-333333333333',stage:2,revisionId:null,requestId:'44444444-4444-4444-8444-444444444444'};
const applied={status:'applied',revisionId:'55555555-5555-4555-8555-555555555555'};
const recover={status:'recover',applicationId:'66666666-6666-4666-8666-666666666666',executionId:'9007199254740993',recoveryPeriod:'77777777-7777-4777-8777-777777777777'};
const forbidden={engineFactory(){throw Error('Provider constructed during recovery');},HttpError:Error};
test('historical follow-up replay never constructs provider or writes',async()=>{
 const db={rpc:async(name,args)=>{assert.equal(name,'followup_generation');assert.equal(args.request_id,target.requestId);assert.equal(args.stage_no,2);return {data:applied};}};
 assert.deepEqual(await runFollowupGeneration(db,user,target,forbidden),applied);
});
test('lost application acknowledgement reads durable effect without provider',async()=>{
 let reads=0,writes=0;
 const db={rpc:async(name,args)=>{
   if(name==='followup_generation')return {data:++reads===1?recover:applied};
   assert.equal(name,'apply_followup_application');writes++;assert.equal(args.execution_id,recover.executionId);assert.equal(args.recovery_period,recover.recoveryPeriod);throw Error('lost acknowledgement');
 }};
 assert.deepEqual(await runFollowupGeneration(db,user,target,forbidden),applied);assert.equal(writes,1);assert.equal(reads,2);
});
test('pending or failed execution cannot dispatch or apply',async()=>{
 for(const status of ['pending','failed']){
   const db={rpc:async(name)=>{assert.equal(name,'followup_generation');return {data:{status}};}};
   await assert.rejects(runFollowupGeneration(db,user,target,forbidden));
 }
});

test('renewal recovery forwards exact period and bigint execution without inference',async()=>{
 const calls=[];
 const db={rpc:async(name,args)=>{
   calls.push([name,args]);
   if(name==='followup_generation')return {data:calls.length===1?recover:applied};
   assert.deepEqual(args,{sid:user.startupId,actor:user.id,application_id:recover.applicationId,execution_id:recover.executionId,recovery_period:recover.recoveryPeriod});
   return {data:applied};
 }};
 assert.deepEqual(await runFollowupGeneration(db,user,target,forbidden),applied);
 assert.deepEqual(calls.map(x=>x[0]),['followup_generation','apply_followup_application','followup_generation']);
});
test('stale application denial cannot be reported as success or retry inference',async()=>{
 let reads=0,writes=0;
 const db={rpc:async(name)=>{
   if(name==='followup_generation')return ++reads===1?{data:recover}:{error:{code:'P0001',message:'Stale follow-up'}};
   assert.equal(name,'apply_followup_application');writes++;return {error:{code:'P0001'}};
 }};
 await assert.rejects(runFollowupGeneration(db,user,target,forbidden));
 assert.equal(reads,2);assert.equal(writes,1);
});
test('lost settlement acknowledgement reads durable state without repeating execution',async()=>{
 const input={settings:{callToAction:'reply'}};
 let reads=0,executions=0;
 const db={rpc:async(name)=>{
   assert.equal(name,'followup_generation');
   return {data:++reads===1?{status:'generate',applicationId:recover.applicationId,input,operationKey:'fixture',target}:{status:'recover',...recover}};
 }};
 await assert.rejects(runFollowupGeneration(db,user,target,{HttpError:Error,engineFactory(){return {async execute(){executions++;throw Error('lost settlement');}};}}));
 assert.equal(executions,1);assert.equal(reads,2);
});
test('application response alone cannot establish durable success',async()=>{
 let reads=0,writes=0;
 const db={rpc:async(name)=>{
   if(name==='followup_generation'){reads++;return {data:recover};}
   assert.equal(name,'apply_followup_application');writes++;return {data:applied};
 }};
 await assert.rejects(runFollowupGeneration(db,user,target,forbidden));
 assert.equal(reads,2);assert.equal(writes,1);
});

import {generateFollowup} from '../../frontend/src/lib/followupRequest.js';
test('Founder retries across reload preserve the exact request, isolate identity and clear terminal results',async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const row={id:target.sequenceId,stage:2,revision_id:null,generation_epoch:0,generationScope:{workspace:user.startupId,founder:user.id}};
 const ids=[];
 const ambiguous=async payload=>{ids.push(payload.requestId);throw Error('offline');};
 const retry=async current=>assert.rejects(generateFollowup(current,current.stage,ambiguous,storage),/offline/);
 await retry(row);
 await retry(structuredClone(row));
 assert.equal(ids.shift(),ids[0]);
 for(const delta of [{stage:1},{revision_id:applied.revisionId},{generation_epoch:1},{id:'other'},
   {generationScope:{...row.generationScope,founder:'other'}},{generationScope:{...row.generationScope,workspace:'other'}}])
   await retry({...row,...delta});
 assert.equal(new Set(ids).size,ids.length);
 for(const code of ['FOLLOWUP_FAILED','FOLLOWUP_INVALIDATED']){
   await assert.rejects(generateFollowup(row,2,async payload=>{
     assert.equal(payload.requestId,ids[0]);
     throw Object.assign(Error(code),{code});
   },storage),new RegExp(code));
   await retry(row);
   const next=ids.pop();
   assert.notEqual(next,ids[0]);
   ids[0]=next;
 }
 await generateFollowup(row,2,async payload=>{assert.equal(payload.requestId,ids[0]);return {action:'generate'};},storage);
 await retry(row);
 assert.notEqual(ids.at(-1),ids[0]);
});

 test('stale follow-up acknowledgement cannot erase a newer recovery identity',async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const row={id:target.sequenceId,stage:2,revision_id:null,generation_epoch:0,generationScope:{workspace:user.startupId,founder:user.id}};
 for(const terminal of ['success','FOLLOWUP_FAILED','FOLLOWUP_INVALIDATED']){
   map.clear();
   let newer;
   const pending=generateFollowup(row,2,async()=>{
     const key=[...map.keys()][0];
     newer=crypto.randomUUID();map.set(key,newer);
     if(terminal!=='success')throw Object.assign(Error(terminal),{code:terminal});
     return {action:'generate'};
   },storage);
   if(terminal==='success')await pending;else await assert.rejects(pending);
   await assert.rejects(generateFollowup(row,2,async payload=>{assert.equal(payload.requestId,newer);throw Error('offline');},storage),/offline/);
 }
});

test('manual follow-up body validates raw length and Unicode before trimming',async()=>{
 const {validManualBody}=await import('../src/modules/followups/validation.js');
 for(const value of ['', ' \t\n', ' '.repeat(10000)+'x', 'a\x00b', 'a\x0bb', 'a\x85b', 'a\ud800b', '😀'.repeat(5001), undefined])
   assert.equal(validManualBody(value),false);
 for(const value of [' hello ', 'hello\r\n\tworld', '😀'.repeat(5000), 'x'.repeat(10000)])
   assert.equal(validManualBody(value),true);
});
