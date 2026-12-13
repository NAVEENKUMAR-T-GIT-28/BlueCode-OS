import test from 'node:test';
import {claim} from './ai-claim-fixture.js';
import assert from 'node:assert/strict';
import {createAccounting} from '../src/ai/runtime/accounting.js';
const user={id:'actor',startupId:'tenant'}, request={operationKey:'op',workflowId:'intelligence.icp_fit',promptVersion:'1',provider:'ollama',model:'qwen3:4b',requestHash:'a'.repeat(64),traceId:'b'.repeat(32)};
test('reservation binds server identity and metadata',async()=>{const a=createAccounting({db:{rpc:async(n,p)=>{assert.equal(n,'claim_ai_execution');assert.deepEqual(p,{sid:'tenant',actor:'actor',op:'op',workflow:'intelligence.icp_fit',version:'1',model:'qwen3:4b',request_hash:request.requestHash,trace_id:request.traceId});return {data:claim};}}});assert.deepEqual(await a.reserve(user,request),{token:claim.token,executionId:claim.executionId});});
test('duplicate and entitlement fail closed',async()=>{for(const [data,code] of [['duplicate','AI_DUPLICATE_OPERATION'],['SUBSCRIPTION_REQUIRED','SUBSCRIPTION_REQUIRED'],['SERVICE_LIMIT_REACHED','SERVICE_LIMIT_REACHED'],['unknown','AI_ACCOUNTING_UNAVAILABLE']])await assert.rejects(createAccounting({db:{rpc:async()=>({data:{status:data}})}}).reserve(user,request),{message:code});});
test('settlement preserves unknown tokens and excludes private content',async()=>{await createAccounting({db:{rpc:async(n,p)=>{assert.equal(n,'settle_claimed_ai');assert.equal(p.claim_token,claim.token);assert.deepEqual(p.receipt,{inputTokens:19,outputTokens:null,totalTokens:null,latencyMs:null});assert.equal(p.final_state,'failed');return {data:'settled'};}}}).settle(user,{operationKey:'op',token:claim.token,state:'failed',usage:{inputTokens:19,secret:'private'}});});
test('lost RPC response is sanitized and never retried',async()=>{let calls=0;const a=createAccounting({db:{rpc:async()=>{calls++;throw new Error('private');}}});await assert.rejects(a.settle(user,{operationKey:'op',token:claim.token,state:'confirmed'}),{message:'AI_ACCOUNTING_UNAVAILABLE'});assert.equal(calls,1);});

test('retrieval binds identity and never calls settlement or dispatch',async()=>{
 const a=createAccounting({db:{rpc:async(n,p)=>{assert.equal(n,'retrieve_ai_execution_result');assert.deepEqual(p,{sid:'tenant',actor:'actor',op:'op',execution_id:'42',workflow:request.workflowId,version:'1',model:request.model,request_hash:request.requestHash});return {data:{status:'completed',executionId:'42',result:{draft:'original'},receipt:{inputTokens:2,outputTokens:null,totalTokens:null,latencyMs:null},traceId:'a'.repeat(32)}};}}});
 assert.deepEqual(await a.retrieve(user,{...request,executionId:'42'}),{status:'completed',executionId:'42',result:{draft:'original'},receipt:{inputTokens:2,outputTokens:null,totalTokens:null,latencyMs:null},traceId:'a'.repeat(32)});
});
test('retrieval states and malformed responses fail closed',async()=>{
 for(const status of ['not_found','historical','pending','uncertain','failed']) assert.deepEqual(await createAccounting({db:{rpc:async()=>({data:{status}})}}).retrieve(user,{...request,executionId:'42'}),{status});
 for(const data of [{status:'completed'},{status:'pending',result:{draft:'private'}},{status:'unknown'}]) await assert.rejects(createAccounting({db:{rpc:async()=>({data})}}).retrieve(user,{...request,executionId:'42'}),{message:'AI_ACCOUNTING_UNAVAILABLE'});
});

test('retrieval rejects invalid execution identifiers before RPC and sanitizes RPC failures',async()=>{
 let calls=0;
 const a=createAccounting({db:{rpc:async()=>{calls++;throw new Error('private output');}}});
 for(const executionId of [undefined,null,42,'0','-1','1.5','01']) await assert.rejects(a.retrieve(user,{...request,executionId}),{message:'AI_ACCOUNTING_UNAVAILABLE'});
 assert.equal(calls,0);
 await assert.rejects(a.retrieve(user,{...request,executionId:'42'}),{message:'AI_ACCOUNTING_UNAVAILABLE'});
 assert.equal(calls,1);
});

test('atomic completion binds owner, claim, validated output and measured receipt',async()=>{
 const output={draft:'original'};
 for(const status of ['settled','duplicate']) {
  let calls=0;
  const a=createAccounting({db:{rpc:async(n,p)=>{calls++;assert.equal(n,'complete_ai_execution');assert.deepEqual(p,{sid:'tenant',actor:'actor',op:'op',claim_token:claim.token,receipt:{inputTokens:2,outputTokens:3,totalTokens:5,latencyMs:null},validated_result:output});return {data:status};}}});
  await a.complete(user,{operationKey:'op',token:claim.token,output,usage:{inputTokens:2,outputTokens:3,totalTokens:5,private:'excluded'}});
  assert.equal(calls,1);
 }
});
test('atomic completion rejects malformed input and never retries ambiguous acknowledgement',async()=>{
 let calls=0;
 const a=createAccounting({db:{rpc:async()=>{calls++;throw Error('private');}}});
 for(const output of [null,[],{},'draft']) await assert.rejects(a.complete(user,{operationKey:'op',token:claim.token,output}),{message:'AI_ACCOUNTING_UNAVAILABLE'});
 await assert.rejects(a.complete(user,{operationKey:'op',token:'invalid',output:{draft:'original'}}),{message:'AI_ACCOUNTING_UNAVAILABLE'});
 assert.equal(calls,0);
 await assert.rejects(a.complete(user,{operationKey:'op',token:claim.token,output:{draft:'original'}}),{message:'AI_ACCOUNTING_UNAVAILABLE'});
 assert.equal(calls,1);
});

test('recovery rejects malformed receipts without exposing stored content',async()=>{
 const valid={inputTokens:2,outputTokens:3,totalTokens:5,latencyMs:0};
 for(const receipt of [{},{...valid,totalTokens:6},{...valid,inputTokens:'2'},{...valid,latencyMs:-1},{...valid,extra:'private'},{...valid,outputTokens:null}]) {
  const a=createAccounting({db:{rpc:async()=>({data:{status:'completed',executionId:'42',result:{draft:'private'},receipt,traceId:'a'.repeat(32)}})}});
  await assert.rejects(a.retrieve(user,{...request,executionId:'42'}),{message:'AI_ACCOUNTING_UNAVAILABLE'});
 }
});

test('strict retrieval accepts only canonical bigint text and the exact response shape',async()=>{
 const valid={status:'completed',result:{draft:'private'},receipt:{inputTokens:1,outputTokens:2,totalTokens:3,latencyMs:4},traceId:'b'.repeat(32)};
 for(const data of [valid,...[null,42,'042','43','42 ',''].map(executionId=>({...valid,executionId})),
    {...valid,executionId:'42',state:'failed'},{status:'failed',executionId:'42'}]){
  const a=createAccounting({db:{rpc:async()=>({data})}});
  await assert.rejects(a.retrieve(user,{...request,executionId:'42'}),{message:'AI_ACCOUNTING_UNAVAILABLE'});
 }
 let calls=0;
 const a=createAccounting({db:{rpc:async()=>{calls++;}}});
 for(const executionId of [42,'0','-1','042','9223372036854775808','10000000000000000000']){
  await assert.rejects(a.retrieve(user,{...request,executionId}),{message:'AI_ACCOUNTING_UNAVAILABLE'});
 }
 assert.equal(calls,0);
});
