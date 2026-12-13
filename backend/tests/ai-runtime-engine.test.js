import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../src/ai/runtime/engine.js';
import {getWorkflow} from '../src/ai/runtime/workflows.js';
import {createOllama} from '../src/ai/runtime/ollama.js';
import {runtimeConfig} from '../src/ai/runtime/config.js';
const request={workflowId:'system.readiness',input:{}};
const result={provider:'ollama',model:'qwen3:4b',content:{status:'ready'},usage:{inputTokens:18,outputTokens:10,latencyMs:100}};
const engine = generate => createEngine({provider:{name:'ollama',model:result.model,generate}});
test('versioned allowlisted workflow through actual adapter',async()=>{
 const provider=createOllama({config:runtimeConfig({}),fetcher:async(url,opts)=>{const b=JSON.parse(opts.body);assert.equal(b.think,false);assert.deepEqual(b.format,getWorkflow(request.workflowId).schema);return {ok:true,json:async()=>({done:true,done_reason:'stop',response:'{"status":"ready"}',prompt_eval_count:18,eval_count:10})};}});
 const r=await createEngine({provider}).execute(request);assert.equal(r.promptVersion,'1');assert.equal(r.usage.totalTokens,28);assert.deepEqual(r.output,{status:'ready'});
});
test('disabled workflows and invalid input never dispatch',async()=>{const e=engine(()=>assert.fail('dispatched'));for(const id of ['intelligence.triggers','outreach.generate','constructor','__proto__'])await assert.rejects(e.execute({...request,workflowId:id}),/AI_WORKFLOW_DISABLED/);for(const input of [null,[],{prompt:'override'},undefined])await assert.rejects(e.execute({...request,input}),/AI_INVALID_INPUT/);});
test('strict output rejects extra fields and preserves usage',async()=>{for(const content of [{status:'ready',extra:1},{status:'wrong'},{},null,[]])await assert.rejects(engine(async()=>({...result,content})).execute(request),e=>e.message==='AI_INVALID_RESPONSE'&&e.usage.totalTokens===28);});
test('process-wide concurrency across engines and release',async()=>{let resolve;const first=engine(()=>new Promise(r=>{resolve=r;})).execute(request);const second=engine(async()=>result);await assert.rejects(second.execute(request),/AI_BUSY/);resolve(result);await first;assert.equal((await second.execute(request)).output.status,'ready');});
test('sanitized provider failure and timeout release',async()=>{await assert.rejects(engine(async()=>{throw new Error('secret payload');}).execute(request),e=>e.message==='AI_PROVIDER_ERROR'&&e.usage.totalTokens===null);await assert.rejects(engine(async()=>{throw new DOMException('private','TimeoutError');}).execute(request),/AI_TIMEOUT/);await engine(async()=>result).execute(request);});
test('registry schema immutable and unknown counts remain null',async()=>{assert.throws(()=>getWorkflow(request.workflowId).schema.properties.status.enum.push('wrong'));const r=await engine(async()=>({...result,usage:{inputTokens:18}})).execute(request);assert.equal(r.usage.totalTokens,null);assert.equal(r.usage.costInr,0);});
