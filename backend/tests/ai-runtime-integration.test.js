import test from 'node:test';
import {draftEngine} from '../src/ai/runtime/outreach.js';
import {claim,ownershipReply} from './ai-claim-fixture.js';
import assert from 'node:assert/strict';
import {createEngine} from '../src/ai/runtime/engine.js';
import {createAccounting} from '../src/ai/runtime/accounting.js';
import {createEngine as legacy} from '../src/ai/engine.js';
const req={workflowId:'intelligence.icp_fit',input:{},user:{id:'actor',startupId:'tenant'},operationKey:'op'};
const workflow={version:'1',validateInput:()=>true,validateOutput:x=>x?.fit===true,prompt:()=> 'test',schema:{type:'object'}};
function setup({reserve=claim,dispatch='dispatching',settle='settled',retrieve={status:'pending'},fail=false,content={fit:true}}={}){const calls=[];const accounting=createAccounting({db:{rpc:async(n,p)=>{calls.push([n,p]);return {data:n==='claim_ai_execution'?reserve:n==='dispatch_ai_execution'?dispatch:n==='retrieve_ai_execution_result'?(typeof retrieve==='function'?retrieve(calls):retrieve):settle};}}});const engine=createEngine({accounting,resolveWorkflow:()=>workflow,observability:{record:async()=> 'delivered'},provider:{name:'ollama',model:'qwen3:4b',generate:async()=>{calls.push(['generate']);if(fail)throw new Error('private');return {provider:'ollama',model:'qwen3:4b',content,usage:{inputTokens:2,outputTokens:3}};}}});return {engine,calls};}
test('reservation precedes dispatch and settlement precedes return',async()=>{const {engine,calls}=setup();assert.deepEqual((await engine.execute(req)).output,{fit:true});assert.deepEqual(calls.map(x=>x[0]),['claim_ai_execution','dispatch_ai_execution','generate','complete_ai_execution']);assert.equal(calls[3][1].receipt.totalTokens,5);assert.deepEqual(calls[3][1].validated_result,{fit:true});});
test('duplicate and denied never dispatch',async()=>{for(const reserve of ['duplicate','SUBSCRIPTION_REQUIRED']){const {engine,calls}=setup({reserve:{status:reserve}});await assert.rejects(engine.execute(req));assert.equal(calls.length,1);}});
test('provider failure settles uncertain without replay',async()=>{const {engine,calls}=setup({fail:true});await assert.rejects(engine.execute(req),/AI_PROVIDER_ERROR/);assert.equal(calls[3][1].final_state,'uncertain');assert.equal(calls.length,4);});
test('lost settlement never redispatches or resettles',async()=>{const {engine,calls}=setup({settle:null});await assert.rejects(engine.execute(req),/AI_SETTLEMENT_UNCERTAIN/);assert.equal(calls.length,5);});
test('missing identity and retired engine fail closed',async()=>{const {engine,calls}=setup();await assert.rejects(engine.execute({...req,user:null}),/AI_ACCOUNTING_REQUIRED/);assert.equal(calls.length,0);assert.throws(()=>legacy(),/AI_LEGACY_DISABLED/);});

test('only a valid claim and an acknowledged one-time marker permit inference',async()=>{
  for (const reserve of ['reserved',null,{status:'claimed',executionId:'123'},{...claim,token:'wrong'},{...claim,executionId:0}]) {
    const {engine,calls}=setup({reserve});
    await assert.rejects(engine.execute(req),/AI_ACCOUNTING_UNAVAILABLE/);
    assert.equal(calls.length,1);
  }
  for (const dispatch of [null,'denied','duplicate','SUBSCRIPTION_REQUIRED','SERVICE_LIMIT_REACHED']) {
    const {engine,calls}=setup({dispatch});
    await assert.rejects(engine.execute(req),{message:dispatch?.endsWith('REQUIRED')||dispatch==='SERVICE_LIMIT_REACHED'?dispatch:'AI_ACCOUNTING_UNAVAILABLE'});
    assert.deepEqual(calls.map(c=>c[0]),['claim_ai_execution','dispatch_ai_execution']);
  }
});

test('duplicates preserve execution identity without disclosure of a claim or replay',async()=>{
  for (const state of ['claimed','dispatching','uncertain','confirmed','failed','legacy']) {
    const {engine,calls}=setup({reserve:{status:'duplicate',state,executionId:'9007199254740993'}});
    await assert.rejects(engine.execute(req),{message:'AI_DUPLICATE_OPERATION',executionState:state,executionId:'9007199254740993'});
    assert.deepEqual(calls.map(c=>c[0]),['claim_ai_execution','retrieve_ai_execution_result']);
  }
  const {engine,calls}=setup({reserve:{status:'incompatible'}});
  await assert.rejects(engine.execute(req),/AI_OPERATION_CONFLICT/);
  assert.equal(calls.length,1);
});

test('request fingerprint binds rendered prompt and schema independently of trace and ownership',async()=>{
  const fingerprints=[];
  for (const [prompt,schema] of [['A',{}],['A',{}],['B',{}],['A',{type:'object'}]]) {
    const calls=[];
    const accounting=createAccounting({db:{rpc:async(name,args)=>{
      calls.push(args);
      return {data:name==='claim_ai_execution'?claim:name==='dispatch_ai_execution'?'dispatching':'settled'};
    }}});
    const provider={name:'ollama',model:'fixture',generate:async args=>{
      assert.equal(args.traceId,calls[0].trace_id);
      assert.ok(!JSON.stringify(args).includes(claim.token));
      return {provider:'ollama',model:'fixture',content:{fit:true},usage:{}};
    }};
    const engine=createEngine({provider,accounting,resolveWorkflow:()=>({...workflow,prompt:()=>prompt,schema}),
      observability:{record:async event=>{assert.ok(!JSON.stringify(event).includes(claim.token));return 'delivered';}}});
    const result=await engine.execute({...req,requestHash:'caller',traceId:'caller'});
    assert.equal(result.observability,'delivered');
    assert.ok(!JSON.stringify(result).includes(claim.token));
    assert.equal(calls[1].claim_token,claim.token);
    assert.equal(calls[2].claim_token,claim.token);
    assert.match(calls[0].request_hash,/^[a-f0-9]{64}$/);
    fingerprints.push(calls[0].request_hash);
  }
  assert.equal(fingerprints[0],fingerprints[1]);
  assert.equal(new Set(fingerprints).size,3);
});

test('duplicate and lost completion acknowledgement recover original receipt and result without replay',async()=>{
  const retrieve={status:'completed',executionId:'42',result:{fit:true},receipt:{inputTokens:7,outputTokens:8,totalTokens:15,latencyMs:4},traceId:'a'.repeat(32)};
  for(const options of [{reserve:{status:'duplicate',state:'confirmed',executionId:'42'}},{settle:null}]) {
    const {engine,calls}=setup({...options,retrieve:options.reserve?retrieve:calls=>({...retrieve,executionId:claim.executionId,receipt:calls[3][1].receipt,traceId:calls[0][1].trace_id})});
    const run=await engine.execute(req);
    assert.deepEqual(run.output,{fit:true}); assert.equal(run.usage.totalTokens,options.reserve?15:5); assert.equal(run.traceId,options.reserve?retrieve.traceId:calls[0][1].trace_id);
    assert.equal(run.observability,'recovered');
    assert.deepEqual(calls.map(c=>c[0]),options.reserve?['claim_ai_execution','retrieve_ai_execution_result']:['claim_ai_execution','dispatch_ai_execution','generate','complete_ai_execution','retrieve_ai_execution_result']);
    assert.equal(calls.at(-1)[1].request_hash,calls[0][1].request_hash);
  }
});
test('recovery rejects invalid stored output and never dispatches',async()=>{
  const {engine,calls}=setup({reserve:{status:'duplicate',state:'confirmed',executionId:'42'},retrieve:{status:'completed',executionId:'42',result:{fit:false},receipt:{inputTokens:2,outputTokens:3,totalTokens:5,latencyMs:null},traceId:'a'.repeat(32)}});
  await assert.rejects(engine.execute(req),/AI_ACCOUNTING_UNAVAILABLE/);
  assert.deepEqual(calls.map(c=>c[0]),['claim_ai_execution','retrieve_ai_execution_result']);
});

test('lost acknowledgement rejects contradictory recovered output, trace or receipt without replay',async()=>{
 for(const change of [r=>({...r,executionId:'43'}),r=>({...r,result:{fit:true,extra:true}}),r=>({...r,traceId:'f'.repeat(32)}),r=>({...r,receipt:{...r.receipt,inputTokens:4,totalTokens:7}})]) {
  const {engine,calls}=setup({settle:null,retrieve:c=>change({status:'completed',executionId:claim.executionId,result:{fit:true},receipt:c[3][1].receipt,traceId:c[0][1].trace_id})});
  await assert.rejects(engine.execute(req),{message:'AI_SETTLEMENT_UNCERTAIN'});
  assert.deepEqual(calls.map(c=>c[0]),['claim_ai_execution','dispatch_ai_execution','generate','complete_ai_execution','retrieve_ai_execution_result']);
 }
});

test('historical missing fingerprint and noncompleted recovery never redispatch',async()=>{
 for(const status of ['historical','pending','uncertain','failed','not_found']) {
  const {engine,calls}=setup({reserve:{status:'duplicate',state:'legacy',executionId:'42'},retrieve:{status}});
  await assert.rejects(engine.execute(req),{message:'AI_DUPLICATE_OPERATION',executionId:'42'});
  assert.deepEqual(calls.map(c=>c[0]),['claim_ai_execution','retrieve_ai_execution_result']);
 }
});

test('duplicate recovery rejects mismatched identity and impossible terminal completion without dispatch',async()=>{
 const executionId='9007199254740993';
 for(const [state,id] of [['confirmed','9007199254740992'],['failed',executionId],['legacy',executionId],
     ['claimed',executionId],['dispatching',executionId],['uncertain',executionId],['confirmed',executionId]]){
  const retrieve={status:'completed',executionId:id,result:{fit:true},receipt:{inputTokens:2,outputTokens:3,totalTokens:5,latencyMs:4},traceId:'a'.repeat(32)};
  const {engine,calls}=setup({reserve:{status:'duplicate',state,executionId},retrieve});
  if(id!==executionId || ['failed','legacy'].includes(state)){
   await assert.rejects(engine.execute(req),{message:'AI_ACCOUNTING_UNAVAILABLE'});
  }else assert.equal((await engine.execute(req)).observability,'recovered');
  assert.deepEqual(calls.map(c=>c[0]),['claim_ai_execution','retrieve_ai_execution_result']);
  assert.equal(calls[1][1].execution_id,executionId);
 }
});

test('malformed or contradictory claim identity never triggers recovery or dispatch',async()=>{
 for(const reserve of [{status:'duplicate',executionId:42,state:'confirmed'},
    {status:'duplicate',executionId:'42',state:'confirmed',outcome:'failed'},
    {...claim,executionId:'9223372036854775808'}]){
  const {engine,calls}=setup({reserve});
  await assert.rejects(engine.execute(req),{message:reserve.status==='duplicate'?'AI_DUPLICATE_OPERATION':'AI_ACCOUNTING_UNAVAILABLE'});
  assert.deepEqual(calls.map(c=>c[0]),['claim_ai_execution']);
 }
});

test('JSONB byte boundary includes separator spaces, UTF-8, escaping and numeric expansion',async()=>{
 const prefix='界😀"\\\n';
 const overhead=Buffer.byteLength('{"fit": true, "body": '+JSON.stringify(prefix)+', "numbers": [0.0000001, 1000000000000000000000]}');
 for(const size of [262144,262145]){
  const content={fit:true,body:prefix+'x'.repeat(size-overhead),numbers:[1e-7,1e21]};
  assert.ok(Buffer.byteLength(JSON.stringify(content))<262144);
  const {engine,calls}=setup({content});
  if(size===262144){
   assert.deepEqual((await engine.execute(req)).output,content);
   assert.equal(calls[3][0],'complete_ai_execution');
  }else{
   await assert.rejects(engine.execute(req),{message:'AI_INVALID_RESPONSE'});
   assert.equal(calls[3][0],'settle_claimed_ai');
   assert.equal(calls[3][1].final_state,'failed');
  }
  assert.equal(calls.length,4);
 }
});

test('outreach storage failures retain measured usage once without exposing or storing the draft',async()=>{
 const input={company:'Test',product:'Test',position:'Owner',settings:{callToAction:'reply'},evidence:{}};
 const receipt={inputTokens:20,outputTokens:10,totalTokens:30,latencyMs:25};
 for(const patch of [{warnings:Array(10).fill('界'.repeat(10000))},{body:'Test\u0000body'},{body:'Test\ud800'},{warnings:['Test\udfff']}]){
  const content={subject:'Test',body:'Example',personalizationReason:'Fixture',evidenceReferences:[],callToAction:'reply',warnings:[],...patch};
  const calls=[],events=[];
  const db={rpc:async(n,p)=>{calls.push([n,p]);return {data:ownershipReply(n)};}};
  const provider={name:'ollama',model:'fixture',generate:async()=>{
   calls.push(['generate']);return {provider:'ollama',model:'fixture',content,usage:receipt};
  }};
  const engine=draftEngine(db,input,{provider,observability:{record:async e=>events.push(e)}});
  await assert.rejects(engine.execute({...req,workflowId:'outreach.generate',input}),error=>{
   assert.equal(error.message,'AI_INVALID_RESPONSE');
   assert.doesNotMatch(JSON.stringify([error,events,calls]),/Fixture|Test|界/);
   return true;
  });
  assert.deepEqual(calls.map(c=>c[0]),['claim_ai_execution','dispatch_ai_execution','generate','settle_claimed_ai']);
  assert.equal(calls[3][1].final_state,'failed');
  assert.deepEqual(calls[3][1].receipt,receipt);
  assert.equal(events.length,1);
  assert.equal(events[0].code,'AI_INVALID_RESPONSE');
 }
});

const applicationId='00000000-0000-4000-8000-000000000001';
const application={kind:'fit',target:{evaluationId:'00000000-0000-4000-8000-000000000002'}};
function managed({bad,duplicate=false,lost=false}={}) {
 const calls=[];
 const db={rpc:async(name,args)=>{
  calls.push([name,args]);
  const metadata={applicationId,state:'bound',executionId:claim.executionId};
  if(name==='prepare_ai_application')return {data:bad==='intent'?null:applicationId};
  if(name==='claim_ai_execution'&&duplicate)return {data:{status:'duplicate',state:'confirmed',executionId:claim.executionId}};
  if(name==='read_ai_application'){
   if(args.execution_id===null)return {data:bad==='binding'?{...metadata,executionId:'124'}:metadata};
   const execution={status:'completed',executionId:bad==='result'?'124':claim.executionId,result:{fit:true},
     receipt:{inputTokens:2,outputTokens:3,totalTokens:5,latencyMs:null},traceId:calls[1][1].trace_id};
   return {data:{...metadata,execution}};
  }
  if(name==='complete_ai_execution'&&lost)throw Error('private');
  return {data:ownershipReply(name)};
 }};
 const engine=createEngine({accounting:createAccounting({db}),resolveWorkflow:()=>workflow,observability:{record:async()=> 'disabled'},
  provider:{name:'ollama',model:'fixture',generate:async payload=>{
   calls.push(['generate',payload]);
   return {provider:'ollama',model:'fixture',content:{fit:true},usage:{inputTokens:2,outputTokens:3}};
  }}});
 return {calls,execute:()=>engine.execute({...req,application})};
}
test('B3 registers server identity and matching fingerprint and checks binding before dispatch',async()=>{
 const {execute,calls}=managed();
 assert.deepEqual((await execute()).output,{fit:true});
 assert.deepEqual(calls.map(c=>c[0]),['prepare_ai_application','claim_ai_execution','read_ai_application','dispatch_ai_execution','generate','complete_ai_execution']);
 assert.equal(calls[0][1].sid,req.user.startupId);
 assert.equal(calls[0][1].actor,req.user.id);
 assert.equal(calls[0][1].op,req.operationKey);
 assert.equal(calls[0][1].request_hash,calls[1][1].request_hash);
 assert.deepEqual(calls[0][1].target,application.target);
 assert.equal(calls[2][1].application_id,applicationId);
 assert.deepEqual(Object.keys(calls[4][1]).sort(),['prompt','schema','traceId']);
});
test('B3 missing intent or conflicting binding stops before provider dispatch',async()=>{
 for(const bad of ['intent','binding']){
  const {execute,calls}=managed({bad});
  await assert.rejects(execute(),/AI_ACCOUNTING_UNAVAILABLE/);
  assert.deepEqual(calls.map(c=>c[0]),bad==='intent'?['prepare_ai_application']:['prepare_ai_application','claim_ai_execution','read_ai_application']);
 }
});
test('B3 duplicate and lost acknowledgements read only the bound result without redispatch or settlement',async()=>{
 for(const duplicate of [true,false])for(const bad of [undefined,'result']){
  const {execute,calls}=managed({duplicate,lost:!duplicate,bad});
  if(bad)await assert.rejects(execute(),{message:duplicate?'AI_ACCOUNTING_UNAVAILABLE':'AI_SETTLEMENT_UNCERTAIN'});
  else assert.equal((await execute()).observability,'recovered');
  assert.deepEqual(calls.map(c=>c[0]),['prepare_ai_application','claim_ai_execution',
   ...(duplicate?[]:['read_ai_application','dispatch_ai_execution','generate','complete_ai_execution']),'read_ai_application']);
  assert.equal(calls.at(-1)[1].execution_id,claim.executionId);
 }
});
test('B3 provider-free read preserves exact execution ID and holds uncertainty',async()=>{
 const executionId='9007199254740993';
 const calls=[];
 const accounting=createAccounting({db:{rpc:async(name,args)=>{
   calls.push(name);
   assert.equal(args.execution_id,executionId);
   return {data:{applicationId,state:'bound',executionId,execution:{status:'uncertain'}}};
 }}});
 const recovered=await accounting.readApplication(req.user,{operationKey:req.operationKey,executionId,applicationId});
 assert.deepEqual(recovered.execution,{status:'uncertain'});
 await assert.rejects(accounting.readApplication(req.user,{operationKey:req.operationKey,executionId:123,applicationId}),/AI_ACCOUNTING_UNAVAILABLE/);
 assert.deepEqual(calls,['read_ai_application']);
});
