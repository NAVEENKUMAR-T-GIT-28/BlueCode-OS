import test from 'node:test';
import {ownershipReply} from './ai-claim-fixture.js';
import assert from 'node:assert/strict';
import {createEngine} from '../src/ai/runtime/engine.js';
import {createAccounting} from '../src/ai/runtime/accounting.js';
import {createObservability} from '../src/ai/runtime/observability.js';
import {normalizeUsage} from '../src/ai/runtime/provider.js';
import {runtimeConfig} from '../src/ai/runtime/config.js';
import {createOllama} from '../src/ai/runtime/ollama.js';
import {draftEngine} from '../src/ai/runtime/outreach.js';

const diagnostic={workflowId:'system.readiness',input:{}};
const request={workflowId:'outreach.generate',user:{id:'actor',startupId:'workspace'},operationKey:'private-key',
  input:{company:'private-company',product:'private-product',position:'Founder',settings:{callToAction:'reply'},evidence:{}}};
const ready={status:'ready'};
const env={NODE_ENV:'test',AI_OBSERVABILITY:'langfuse',LANGFUSE_PUBLIC_KEY:'pk-lf-test',LANGFUSE_SECRET_KEY:'sk-lf-test'};

test('schema 36 rejects unnamed, mock and incompatible adapters before reservation or dispatch',async()=>{
  const calls=[];
  const db={rpc:async()=>{calls.push('reserve');return {data:'reserved'};}};
  for(const name of [undefined,'mock','other']){
    const provider={name,model:'fixture',generate:async()=>calls.push('dispatch')};
    await assert.rejects(draftEngine(db,request.input,{provider}).execute(request),/AI_CONFIGURATION_ERROR/);
  }
  assert.deepEqual(calls,[]);
});

test('prompt construction errors are sanitized before reservation and dispatch',async()=>{
  const calls=[];
  const provider={name:'ollama',model:'fixture',generate:async()=>calls.push('dispatch')};
  const circular=structuredClone(request.input);
  circular.self=circular;
  const engine=draftEngine({rpc:async()=>calls.push('reserve')},circular,{provider});
  await assert.rejects(engine.execute({...request,input:circular}),{message:'AI_INVALID_INPUT'});
  assert.deepEqual(calls,[]);
});

test('only local direct cost is known, counts are rechecked and supplied totals are ignored',()=>{
  assert.deepEqual(normalizeUsage({inputTokens:7,outputTokens:2,totalTokens:500,costInr:0},'fixture'),
    {inputTokens:7,outputTokens:2,totalTokens:9,costInr:null,latencyMs:null});
  assert.deepEqual(normalizeUsage({inputTokens:-1,outputTokens:1.5,latencyMs:Infinity,costInr:9},'ollama'),
    {inputTokens:null,outputTokens:null,totalTokens:null,costInr:0,latencyMs:null});
  assert.equal(normalizeUsage({inputTokens:0,outputTokens:0}).costInr,null);
});

test('one random ID per attempt links adapter, OTLP and success or sanitized timeout',async()=>{
  const ids=[],spans=[];
  const observability=createObservability({env,fetcher:async(url,options)=>{
    spans.push(JSON.parse(options.body).resourceSpans[0].scopeSpans[0].spans[0]);
    return Response.json({});
  }});
  const provider={name:'fixture',model:'synthetic',generate:async({traceId})=>{
    ids.push(traceId);
    if(ids.length===2)throw new DOMException('private-provider-message','TimeoutError');
    return {provider:'fixture',model:'synthetic',content:ready,usage:{inputTokens:1,outputTokens:3}};
  }};
  const engine=createEngine({provider,observability});
  const result=await engine.execute({...diagnostic,traceId:'caller-id'});
  assert.equal(result.traceId,ids[0]);
  assert.equal(result.usage.costInr,null);
  await assert.rejects(engine.execute(diagnostic),error=>error.message==='AI_TIMEOUT' &&
    error.traceId===ids[1] && error.usage.costInr===null);
  assert.equal(new Set(ids).size,2);
  assert.deepEqual(spans.map(span=>span.traceId),ids);
  for(const span of spans){
    assert.match(span.traceId,/^[a-f0-9]{32}$/);
    const attrs=Object.fromEntries(span.attributes.map(a=>[a.key,a.value.stringValue]));
    assert.equal(attrs['gen_ai.provider.name'],'fixture');
    assert.equal(attrs['gen_ai.request.model'],'synthetic');
    assert.equal(attrs['langfuse.observation.cost_details'],undefined);
    assert.doesNotMatch(JSON.stringify(span),/private-provider-message|caller-id|Return only|ollama/);
  }
});

test('a mismatched provider or model cannot become a confirmed result or trace identity',async()=>{
  for(const change of [{provider:'wrong'},{model:'wrong'}]){
    const calls=[];
    const accounting=createAccounting({db:{rpc:async(name,args)=>{
      calls.push(args);
      return {data:ownershipReply(name)};
    }}});
    let trace;
    const engine=createEngine({accounting,observability:{record:async event=>{trace=event;return 'delivered';}},
      resolveWorkflow:()=>({validateInput:()=>true,validateOutput:()=>true,version:'1',schema:{type:'object'},prompt:()=> 'private-prompt'}),
      provider:{name:'ollama',model:'fixture',generate:async()=>({
        provider:'ollama',model:'fixture',...change,content:ready,usage:{inputTokens:3,outputTokens:2}
      })}});
    await assert.rejects(engine.execute(request),/AI_INVALID_RESPONSE/);
    assert.equal(calls.length,3);
    assert.equal(calls[2].final_state,'failed');
    assert.equal(calls[2].receipt.totalTokens,5);
    assert.equal(trace.provider,'ollama');
    assert.equal(trace.model,'fixture');
    assert.doesNotMatch(JSON.stringify(trace),/private-|wrong|workspace|actor/);
  }
});

test('malformed endpoint and oversized accounting model produce safe configuration errors',()=>{
  for(const settings of [{OLLAMA_BASE_URL:'private malformed input'},{OLLAMA_MODEL:'x'.repeat(101)}]){
    assert.throws(()=>runtimeConfig(settings),{message:'AI_CONFIGURATION_ERROR'});
  }
});

test('Ollama preserves actual counts when a different model answers and never retries',async()=>{
  let attempts=0;
  const provider=createOllama({config:runtimeConfig({}),fetcher:async()=>{
    attempts++;
    return Response.json({model:'unexpected',done:true,done_reason:'stop',response:JSON.stringify(ready),
      prompt_eval_count:5,eval_count:7});
  }});
  await assert.rejects(createEngine({provider}).execute(diagnostic),
    error=>error.message==='AI_INVALID_RESPONSE' && error.usage.totalTokens===12);
  assert.equal(attempts,1);
});
