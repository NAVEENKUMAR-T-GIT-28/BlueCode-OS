import test from 'node:test';
import assert from 'node:assert/strict';
import {exportRun} from '../src/ai/observability.js';
import {aiConfig} from '../src/ai/config.js';
const config=aiConfig({LANGFUSE_ENABLED:'true',LANGFUSE_PUBLIC_KEY:'public-test',LANGFUSE_SECRET_KEY:'secret-test'}).trace;
const run={runId:'test-run',workflow:'outreach.generate',latencyMs:8,outcome:'failed',fallback:false,
  usage:{inputTokens:9,outputTokens:null,totalTokens:null},output:'sensitive content'};
const attempt={provider:'ollama',model:'qwen3:4b'};
test('a stalled exporter aborts at its configured deadline',async t=>{
  let aborted=false;
  t.mock.method(globalThis,'fetch',(_url,{signal})=>new Promise((resolve,reject)=>{
    const timer=setTimeout(resolve,1000);
    signal.addEventListener('abort',()=>{clearTimeout(timer);aborted=true;reject(signal.reason);},{once:true});
  }));
  await exportRun({...config,timeout:15},'actor',run,attempt);
  assert.equal(aborted,true);
});
test('correlates metadata and omits content, raw identity, credentials and unknown counters',async t=>{
  let batch;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(String(url),'http://localhost:3000/api/public/ingestion');
    batch=JSON.parse(options.body).batch;
    return Response.json({});
  });
  await exportRun(config,'private-actor',run,attempt);
  assert.equal(batch[0].body.id,run.runId);
  assert.equal(batch[1].body.traceId,run.runId);
  assert.match(batch[0].body.userId,/^[a-f0-9]{64}$/);
  assert.deepEqual(batch[1].body.usage,{input:9});
  assert.doesNotMatch(JSON.stringify(batch),/sensitive content|private-actor|secret-test/);
});
test('disabled, rejected and unavailable exports are isolated',async t=>{
  const warnings=t.mock.method(console,'warn',()=>{});
  const f=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});
  await exportRun(undefined,'actor',run,attempt);
  assert.equal(f.mock.callCount(),0);
  await exportRun(config,'actor',run,attempt);
  f.mock.mockImplementation(async()=>new Response(null,{status:403}));
  await exportRun(config,'actor',run,attempt);
  assert.equal(f.mock.callCount(),2);
  f.mock.mockImplementation(async()=>Response.json({successes:[],errors:[{message:'private diagnostic'}]},{status:207}));
  await exportRun(config,'actor',run,attempt);
  assert.equal(warnings.mock.callCount(),3);
  assert.doesNotMatch(JSON.stringify(warnings.mock.calls.map(c=>c.arguments)),/private diagnostic|secret-test|private-actor|sensitive content/);
});
