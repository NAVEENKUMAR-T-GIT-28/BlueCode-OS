import test from 'node:test';
import assert from 'node:assert/strict';
import {aiConfig} from '../src/ai/config.js';
import {selectProvider, mockProvider, ollamaProvider} from '../src/ai/providers.js';

const workflow={mock:()=>({subject:'Preview',body:'Sample'}),messages:()=>[],schema:{},
  output:{safeParse:value=>({success:typeof value?.subject==='string' && typeof value?.body==='string'})}};
const real = aiConfig({NODE_ENV:'test',AI:'true'});
const usage={inputTokens:11,outputTokens:4,totalTokens:15};

test('defaults, strict flags and invalid optional settings are isolated',()=>{
  assert.equal(aiConfig({}).mode,'mock');
  assert.equal(aiConfig({AI:'false'}).mode,'mock');
  assert.equal(aiConfig({AI:'FALSE'}).mode,'invalid');
  assert.equal(aiConfig({AI:'true',OLLAMA_BASE_URL:'bad'}).mode,'invalid');
  assert.equal(real.options.base,'http://127.0.0.1:11400');
  assert.equal(real.options.model,'qwen3:4b');
  assert.equal(real.fallback,false);
  assert.equal(aiConfig({AI:'true',OLLAMA_MAX_OUTPUT_TOKENS:'2048'}).mode,'invalid');
  for(const base of ['bad','http://localhost']){
    const config=aiConfig({AI:'true',LANGFUSE_ENABLED:'true',LANGFUSE_BASE_URL:base});
    assert.deepEqual(config.observability,{enabled:true,status:'degraded'});
    assert.equal(config.mode,'real');
    assert.equal(config.trace,undefined);
  }
  assert.equal(aiConfig({LANGFUSE_ENABLED:'false'}).observability.status,'disabled');
});

test('production rejects real and mock selection, even with valid options',async()=>{
  for(const AI of ['true','false']){
    const config=aiConfig({NODE_ENV:'production',AI,OLLAMA_BASE_URL:'https://example.test',AI_FALLBACK_TO_MOCK:'true'});
    assert.equal(config.fallback,false);
    assert.throws(()=>selectProvider(config),{code:'AI_DISABLED'});
  }
  const previous=process.env.NODE_ENV;
  try {
    process.env.NODE_ENV='production';
    assert.throws(()=>ollamaProvider(real.options),{code:'AI_DISABLED'});
    await assert.rejects(mockProvider.generate({workflow}),{code:'AI_MOCK_FORBIDDEN'});
  } finally {
    if(previous===undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV=previous;
  }
});

test('development mock is offline and deterministic',async t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail('mock attempted network'));
  const provider=selectProvider(aiConfig({AI:'false'}));
  const sample=await provider.generate({workflow});
  assert.equal(sample.usage.totalTokens,0);
  assert.deepEqual(await provider.generate({workflow}),sample);
});

test('health validates tags and distinguishes missing models',async t=>{
  const provider=selectProvider(real);
  let response;
  t.mock.method(globalThis,'fetch',async()=>Response.json(response));
  for(response of [null,{}, {models:1},{models:[null]},{models:[{name:3}]}]){
    await assert.rejects(provider.healthCheck(),{code:'AI_INVALID_RESPONSE'});
  }
  response={models:[]};
  assert.equal(await provider.healthCheck(),false);
  response={models:[{model:'qwen3:4b'}]};
  assert.equal(await provider.healthCheck(),true);
});

test('record usage before validation or draft persistence, including failed HTTP responses',async t=>{
  let status=200,content='{}';
  const saved=[];
  t.mock.method(globalThis,'fetch',async()=>Response.json({
    prompt_eval_count:11,eval_count:4,done:true,message:{content}
  },{status}));
  const provider=selectProvider(real);
  const request={workflow,onUsage:async value=>saved.push(value)};
  for(content of ['{}','malformed']){
    await assert.rejects(provider.generate(request),{code:'AI_INVALID_RESPONSE',usage});
  }
  status=503;
  await assert.rejects(provider.generate(request),{code:'AI_PROVIDER_UNAVAILABLE',usage});
  status=200;
  content=JSON.stringify(workflow.mock());
  await assert.rejects(async()=>{
    await provider.generate(request);
    throw Error('draft write failed');
  },/draft write failed/);
  assert.deepEqual(saved,[usage,usage,usage,usage]);
  await assert.rejects(provider.generate({workflow,onUsage:async()=>{throw Error('storage failure');}}),
    {code:'AI_USAGE_RECORD_FAILED',usage});
});
