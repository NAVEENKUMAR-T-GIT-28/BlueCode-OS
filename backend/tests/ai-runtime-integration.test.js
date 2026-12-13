import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../src/ai/runtime/engine.js';
import {createAccounting} from '../src/ai/runtime/accounting.js';
import {createEngine as legacy} from '../src/ai/engine.js';
const req={workflowId:'intelligence.icp_fit',input:{},user:{id:'actor',startupId:'tenant'},operationKey:'op'};
const workflow={version:'1',validateInput:()=>true,validateOutput:x=>x?.fit===true,prompt:()=> 'test',schema:{type:'object'}};
function setup({reserve='reserved',settle='settled',fail=false}={}){const calls=[];const accounting=createAccounting({db:{rpc:async(n,p)=>{calls.push([n,p]);return {data:n==='reserve_ai_execution'?reserve:settle};}}});const engine=createEngine({accounting,resolveWorkflow:()=>workflow,observability:{record:async()=> 'delivered'},provider:{name:'ollama',model:'qwen3:4b',generate:async()=>{calls.push(['generate']);if(fail)throw new Error('private');return {provider:'ollama',model:'qwen3:4b',content:{fit:true},usage:{inputTokens:2,outputTokens:3}};}}});return {engine,calls};}
test('reservation precedes dispatch and settlement precedes return',async()=>{const {engine,calls}=setup();assert.deepEqual((await engine.execute(req)).output,{fit:true});assert.deepEqual(calls.map(x=>x[0]),['reserve_ai_execution','generate','settle_ai_execution']);assert.equal(calls[2][1].receipt.totalTokens,5);});
test('duplicate and denied never dispatch',async()=>{for(const reserve of ['duplicate','SUBSCRIPTION_REQUIRED']){const {engine,calls}=setup({reserve});await assert.rejects(engine.execute(req));assert.equal(calls.length,1);}});
test('provider failure settles uncertain without replay',async()=>{const {engine,calls}=setup({fail:true});await assert.rejects(engine.execute(req),/AI_PROVIDER_ERROR/);assert.equal(calls[2][1].final_state,'uncertain');assert.equal(calls.length,3);});
test('lost settlement never redispatches or resettles',async()=>{const {engine,calls}=setup({settle:null});await assert.rejects(engine.execute(req),/AI_SETTLEMENT_UNCERTAIN/);assert.equal(calls.length,3);});
test('missing identity and retired engine fail closed',async()=>{const {engine,calls}=setup();await assert.rejects(engine.execute({...req,user:null}),/AI_ACCOUNTING_REQUIRED/);assert.equal(calls.length,0);assert.throws(()=>legacy(),/AI_LEGACY_DISABLED/);});
