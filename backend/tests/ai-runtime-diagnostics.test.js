import test from 'node:test';
import assert from 'node:assert/strict';
import {createOllama} from '../src/ai/runtime/ollama.js';
import {createEngine} from '../src/ai/runtime/engine.js';
import {createObservability} from '../src/ai/runtime/observability.js';
const config={base:'http://127.0.0.1:11434',model:'qwen3:4b',timeout:1000};
const valid={model:config.model,done:true,done_reason:'stop',response:'{"status":"ready"}',prompt_eval_count:398,eval_count:308};
for(const [reason,override] of Object.entries({MODEL_MISMATCH:{model:'other'},INCOMPLETE_GENERATION:{done_reason:'length'},UNEXPECTED_THINKING:{thinking:'private'},INVALID_JSON:{response:'private'},INVALID_SCHEMA:{response:'[]'}})){
 test(reason,async()=>{
  const provider=createOllama({config,fetcher:async()=>({ok:true,json:async()=>({...valid,...override})})});
  let trace;
  const engine=createEngine({provider,observability:{record:async x=>{trace=x;return 'delivered';}}});
  await assert.rejects(engine.execute({workflowId:'system.readiness',input:{}}),e=>e.message==='AI_INVALID_RESPONSE'&&e.usage.totalTokens===706);
  assert.equal(trace.diagnostic,reason);assert.equal(trace.code,'AI_INVALID_RESPONSE');assert.ok(!JSON.stringify(trace).includes('private'));
 });
}
test('metadata allowlist excludes arbitrary diagnostic content',async()=>{
 let payload;
 const o=createObservability({env:{AI_OBSERVABILITY:'langfuse',LANGFUSE_PUBLIC_KEY:'pk-lf-test',LANGFUSE_SECRET_KEY:'sk-lf-test'},fetcher:async(_,opts)=>{payload=opts.body;return {ok:true,json:async()=>({})};}});
 const data={workflowId:'outreach.generate',code:'AI_INVALID_RESPONSE',startedAt:new Date().toISOString(),endedAt:new Date().toISOString()};
 await o.record({...data,diagnostic:'CTA_MISMATCH'});assert.ok(payload.includes('failureReason'));assert.ok(payload.includes('CTA_MISMATCH'));
 await o.record({...data,diagnostic:'private'});assert.ok(!payload.includes('private'));assert.ok(!payload.includes('failureReason'));
});
