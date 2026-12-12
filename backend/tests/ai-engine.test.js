import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createEngine} from '../src/ai/engine.js';
import {aiConfig} from '../src/ai/config.js';
import {aiError} from '../src/ai/errors.js';
import {unknownUsage,zeroUsage} from '../src/ai/providers.js';

const actor={userId:randomUUID(),startupId:randomUUID(),subscriptionId:randomUUID()};
const request={actor,operationKey:'draft-1',workflow:'outreach.generate',
  input:{company:'Example',product:'Calendar',tone:'friendly'}};
const usage={inputTokens:13,outputTokens:7,totalTokens:20};
const output={subject:'Hello',body:'A short introduction.'};
const answer=(content=output,status=200)=>Response.json({done:true,prompt_eval_count:13,
  eval_count:7,message:{content:JSON.stringify(content)}},{status});

function setup(t,{env={},authorize=()=>true,reserve,finish,persist,fetch=async()=>answer()}={}) {
  const network=t.mock.method(globalThis,'fetch',fetch);
  const starts=[],ends=[],keys=new Set();
  const accounting={async rpc(name,args){
    if (name==='reserve_ai_run') {
      starts.push(args);
      if (reserve) return reserve(args);
      if (keys.has(args.op_key)) return {data:'duplicate',error:null};
      keys.add(args.op_key);
      return {data:'reserved',error:null};
    }
    assert.equal(name,'finish_ai_run');
    ends.push(args);
    return finish?finish(args):{data:null,error:null};
  }};
  const config=aiConfig({NODE_ENV:'test',AI:'true',AI_FALLBACK_TO_MOCK:'false',...env});
  const {execute}=createEngine({config,authorize,accounting,persist});
  return {execute,starts,ends,calls:()=>network.mock.callCount(),config};
}

test('an unacknowledged draft save preserves tokens and holds the operation',async t=>{
  const h=setup(t,{env:{AI_FALLBACK_TO_MOCK:'true'},persist:()=>{throw aiError('AI_DRAFT_SAVE_UNCERTAIN');}});
  await assert.rejects(h.execute(request),{code:'AI_DRAFT_SAVE_UNCERTAIN',usage,outcome:'uncertain'});
  assert.equal(h.ends[0].consumed,0);
  assert.equal(h.ends[0].result_meta.totalTokens,20);
  assert.equal(h.calls(),1);
});

test('registered workflow uses authorized facts and settles one draft',async t=>{
  const h=setup(t,{authorize:async facts=>{
    assert.deepEqual(facts,{actor,input:request.input,workflow:request.workflow});
    return true;
  }});
  const run=await h.execute(request);
  assert.deepEqual(run,{runId:run.runId,workflow:request.workflow,provider:'ollama',model:'qwen3:4b',
    output,usage,latencyMs:run.latencyMs,outcome:'confirmed',fallback:false});
  assert.ok(Number.isInteger(run.latencyMs) && run.latencyMs>=0);
  const scope={sid:actor.startupId,actor:actor.userId,op_key:request.operationKey};
  const ids={runId:run.runId,subscriptionId:actor.subscriptionId};
  assert.deepEqual(h.starts,[{...scope,budget:2048,metadata:{...ids,workflow:request.workflow,
    provider:'ollama',model:'qwen3:4b',promptVersion:'1.0.0'}}]);
  assert.deepEqual(h.ends,[{...scope,result_meta:{...ids,...usage,latencyMs:run.latencyMs,fallback:false},
    final_state:'confirmed',consumed:1}]);
});

test('invalid or unauthorized requests never reserve or dispatch',async t=>{
  const h=setup(t,{authorize:()=>false,env:{AI_FALLBACK_TO_MOCK:'true'}});
  for(const [patch,code] of [[{workflow:'other'},'AI_WORKFLOW_NOT_FOUND'],[{actor:null},'AI_ACCESS_DENIED'],
    [{operationKey:' '},'AI_INVALID_INPUT'],[{input:{...request.input,userId:'other'}},'AI_INVALID_INPUT'],
    [{input:{...request.input,company:''}},'AI_INVALID_INPUT'],[{},'AI_ACCESS_DENIED']]){
    await assert.rejects(h.execute({...request,...patch}),{code});
  }
  await assert.rejects(createEngine().execute(request),{code:'AI_ACCESS_DENIED'});
  assert.equal(h.starts.length+h.calls(),0);
});

test('production blocks both modes, strict flags fail closed, development mock uses zero',async t=>{
  const h=setup(t,{env:{AI:'false'}});
  for (const AI of ['true','false','TRUE']) {
    const config=aiConfig({NODE_ENV:'production',AI});
    await assert.rejects(createEngine({authorize:()=>true,config}).execute(request),
      {code:AI==='TRUE'?'AI_CONFIGURATION_ERROR':'AI_DISABLED'});
  }
  const run=await h.execute(request);
  assert.equal(run.provider,'mock');
  assert.deepEqual(run.usage,zeroUsage);
  assert.equal(h.starts[0].budget,0);
  assert.equal(h.ends[0].consumed,0);
  assert.equal(h.calls(),0);
});

test('accounting absence, errors, denial and limits never fall back',async t=>{
  let response;
  const h=setup(t,{env:{AI_FALLBACK_TO_MOCK:'true'},reserve:()=>response});
  await assert.rejects(createEngine({config:h.config,authorize:()=>true}).execute(request),{code:'AI_USAGE_RECORD_FAILED'});
  for (const [data,code] of [['limit','AI_USAGE_LIMIT_EXCEEDED'],['denied','AI_ACCESS_DENIED'],
    ['duplicate','AI_DUPLICATE_RUN'],[null,'AI_USAGE_RECORD_FAILED'],['unexpected','AI_USAGE_RECORD_FAILED']]){
    response={data,error:null};
    await assert.rejects(h.execute(request),{code});
  }
  response={data:'reserved',error:{message:'storage error'}};
  await assert.rejects(h.execute(request),{code:'AI_USAGE_RECORD_FAILED'});
  assert.equal(h.calls()+h.ends.length,0);
});

test('concurrent duplicates dispatch just once',async t=>{
  const h=setup(t);
  const results=await Promise.allSettled([h.execute(request),h.execute(request)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'AI_DUPLICATE_RUN');
  assert.equal(h.calls(),1);
  assert.equal(h.ends.length,1);
});

test('invalid structured output retains actual tokens with zero business units',async t=>{
  const h=setup(t,{fetch:async()=>answer({...output,extra:true})});
  await assert.rejects(h.execute(request),{code:'AI_INVALID_RESPONSE',usage,outcome:'failed'});
  assert.equal(h.ends[0].result_meta.totalTokens,20);
  assert.equal(h.ends[0].consumed,0);
});

test('permitted fallback keeps provider receipt and never charges a draft',async t=>{
  const h=setup(t,{env:{AI_FALLBACK_TO_MOCK:'true'},fetch:async()=>answer({},503)});
  const run=await h.execute(request);
  assert.equal(run.provider,'mock');
  assert.equal(run.fallback,true);
  assert.deepEqual(run.usage,usage);
  assert.equal(h.starts[0].metadata.provider,'ollama');
  assert.equal(h.ends[0].result_meta.errorCode,'AI_PROVIDER_UNAVAILABLE');
  assert.equal(h.ends[0].result_meta.totalTokens,20);
  assert.equal(h.ends[0].consumed,0);
});

test('unknown transport usage stays uncertain and partial counts survive',async t=>{
  let offline=true;
  const h=setup(t,{fetch:async()=>{
    if (offline) throw Error('offline');
    return Response.json({done:true,message:{content:'{}'},prompt_eval_count:8});
  }});
  await assert.rejects(h.execute(request),{code:'AI_PROVIDER_UNAVAILABLE',usage:unknownUsage,outcome:'uncertain'});
  offline=false;
  await assert.rejects(h.execute({...request,operationKey:'partial'}),{code:'AI_INVALID_RESPONSE',
    usage:{inputTokens:8,outputTokens:null,totalTokens:null}});
  assert.equal(h.ends[1].result_meta.inputTokens,8);
});

test('cancellation before and during dispatch and configured timeout never retry',async t=>{
  const controller=new AbortController();
  const h=setup(t,{env:{AI_TIMEOUT_MS:'25',AI_FALLBACK_TO_MOCK:'true'},
    fetch:async(url,{signal})=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('timeout ignored')),500);
      signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);},{once:true});
      if (!controller.signal.aborted) controller.abort();
    })});
  await assert.rejects(h.execute({...request,signal:AbortSignal.abort()}),{code:'AI_CANCELLED'});
  assert.equal(h.starts.length,0);
  await assert.rejects(h.execute({...request,signal:controller.signal}),{code:'AI_CANCELLED',outcome:'uncertain'});
  await assert.rejects(h.execute({...request,operationKey:'timeout'}),{code:'AI_TIMEOUT',outcome:'uncertain'});
  assert.equal(h.calls(),2);
  assert.ok(h.ends.every(e=>e.consumed===0 && e.result_meta.totalTokens===null));
});

test('lost settlement acknowledgement preserves receipt and does not replay',async t=>{
  const h=setup(t,{env:{AI_FALLBACK_TO_MOCK:'true'},finish:()=>{throw Error('lost acknowledgement');}});
  await assert.rejects(h.execute(request),error=>{
    assert.equal(error.code,'AI_USAGE_RECORD_FAILED');
    assert.equal(error.outcome,'uncertain');
    assert.deepEqual(error.usage,usage);
    assert.deepEqual(error.receipt,{...usage,runId:h.starts[0].metadata.runId,
      subscriptionId:actor.subscriptionId,latencyMs:error.latencyMs,fallback:false});
    assert.deepEqual(error.receipt,h.ends[0].result_meta);
    return true;
  });
  await assert.rejects(h.execute(request),{code:'AI_DUPLICATE_RUN'});
  assert.equal(h.calls(),1);
  assert.equal(h.ends.length,1);
});
