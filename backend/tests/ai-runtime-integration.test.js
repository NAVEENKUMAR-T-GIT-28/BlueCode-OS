import test from 'node:test';
import {claim} from './ai-claim-fixture.js';
import assert from 'node:assert/strict';
import {createEngine} from '../src/ai/runtime/engine.js';
import {createAccounting} from '../src/ai/runtime/accounting.js';
import {createEngine as legacy} from '../src/ai/engine.js';
const req={workflowId:'intelligence.icp_fit',input:{},user:{id:'actor',startupId:'tenant'},operationKey:'op'};
const workflow={version:'1',validateInput:()=>true,validateOutput:x=>x?.fit===true,prompt:()=> 'test',schema:{type:'object'}};
function setup({reserve=claim,dispatch='dispatching',settle='settled',fail=false}={}){const calls=[];const accounting=createAccounting({db:{rpc:async(n,p)=>{calls.push([n,p]);return {data:n==='claim_ai_execution'?reserve:n==='dispatch_ai_execution'?dispatch:settle};}}});const engine=createEngine({accounting,resolveWorkflow:()=>workflow,observability:{record:async()=> 'delivered'},provider:{name:'ollama',model:'qwen3:4b',generate:async()=>{calls.push(['generate']);if(fail)throw new Error('private');return {provider:'ollama',model:'qwen3:4b',content:{fit:true},usage:{inputTokens:2,outputTokens:3}};}}});return {engine,calls};}
test('reservation precedes dispatch and settlement precedes return',async()=>{const {engine,calls}=setup();assert.deepEqual((await engine.execute(req)).output,{fit:true});assert.deepEqual(calls.map(x=>x[0]),['claim_ai_execution','dispatch_ai_execution','generate','settle_claimed_ai']);assert.equal(calls[3][1].receipt.totalTokens,5);});
test('duplicate and denied never dispatch',async()=>{for(const reserve of ['duplicate','SUBSCRIPTION_REQUIRED']){const {engine,calls}=setup({reserve:{status:reserve}});await assert.rejects(engine.execute(req));assert.equal(calls.length,1);}});
test('provider failure settles uncertain without replay',async()=>{const {engine,calls}=setup({fail:true});await assert.rejects(engine.execute(req),/AI_PROVIDER_ERROR/);assert.equal(calls[3][1].final_state,'uncertain');assert.equal(calls.length,4);});
test('lost settlement never redispatches or resettles',async()=>{const {engine,calls}=setup({settle:null});await assert.rejects(engine.execute(req),/AI_SETTLEMENT_UNCERTAIN/);assert.equal(calls.length,4);});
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
    assert.equal(calls.length,1);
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
