import test from 'node:test';
import {claim} from './ai-claim-fixture.js';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createEngine as retiredEngine} from '../src/ai/engine.js';
import {createEngine} from '../src/ai/runtime/engine.js';
import {createAccounting} from '../src/ai/runtime/accounting.js';
import {runtimeConfig} from '../src/ai/runtime/config.js';
import {createOllama} from '../src/ai/runtime/ollama.js';
import {qualifyProspect} from '../src/ai/runtime/qualification.js';

// Exercise the registered BC-03 workflow. BC-04 owns future draft persistence.
const user={id:randomUUID(),startupId:randomUUID()};
const evaluationId=randomUUID();
const input={
  company:{industry:'IT',geography:'India',size:'11-50',type:'B2B',description:'Develops software'},
  criteria:{industry:['IT'],geography:['India'],size:['11-50'],type:['B2B']},
  exclusions:{industry:[],geography:[],size:[],type:[]},offering:'Software testing'
};
const request={user,operationKey:'fit:'+evaluationId,workflowId:'intelligence.icp_fit',input};
const scope={sid:user.startupId,actor:user.id,op:request.operationKey};
const output={status:'evaluated',businessRelevanceScore:80,confidence:85,reasoning:'Possible relevance',
  evidenceReferences:['company_description','founder_offering'],missingInformation:[]};
const receipt={inputTokens:13,outputTokens:7,totalTokens:20,latencyMs:2};
const unknown={inputTokens:null,outputTokens:null,totalTokens:null,latencyMs:null};
const answer=(content=output,status=200)=>Response.json({done:true,done_reason:'stop',
  prompt_eval_count:13,eval_count:7,total_duration:2000000,response:JSON.stringify(content)},{status});

function setup({reserve,dispatch,settle,fetcher=async()=>answer()}={}) {
  const starts=[],ends=[],dispatches=[],keys=new Set();
  const applicationId=randomUUID();
  const accounting=createAccounting({db:{async rpc(name,args){
    if(name==='prepare_ai_application'){
      assert.equal(args.application_kind,'fit');
      assert.deepEqual(args.target,{evaluationId});
      return {data:applicationId};
    }
    if(name==='read_ai_application'){
      assert.equal(args.application_id,applicationId);
      return {data:{applicationId,state:'bound',executionId:claim.executionId}};
    }
    if(name==='claim_ai_execution'){
      assert.match(args.request_hash,/^[0-9a-f]{64}$/);
      assert.match(args.trace_id,/^[0-9a-f]{32}$/);
      starts.push(args);
      if(reserve)return reserve(args);
      if(keys.has(args.op))return {data:{status:'duplicate'}};
      keys.add(args.op);
      return {data:claim};
    }
    if(name==='dispatch_ai_execution'){
      assert.equal(args.claim_token,claim.token);
      return dispatch?dispatch(args):{data:'dispatching'};
    }
    if(name==='retrieve_ai_execution_result')return {data:{status:'pending'}};
    assert.equal(name,Object.hasOwn(args,'validated_result')?'complete_ai_execution':'settle_claimed_ai');
    ends.push(args);
    return settle?settle(args):{data:'settled'};
  }}});
  const config=runtimeConfig({NODE_ENV:'test',AI_TIMEOUT_MS:'1000',AI_FALLBACK_TO_MOCK:'true'});
  const provider=createOllama({config,fetcher:async(url,options)=>{
    dispatches.push(url.pathname);
    return fetcher(url,options);
  }});
  const observability={record:async()=> 'delivered'};
  const engine=createEngine({provider,accounting,observability});
  return {engine,execute:engine.execute,starts,ends,dispatches,provider,observability};
}

test('lost dispatch acknowledgement cannot call a provider or finish the business evaluation',async()=>{
  const h=setup({dispatch:()=>{throw Error('lost acknowledgement');}});
  const calls=[];
  const db={rpc:async name=>{calls.push(name);return {data:{evaluationId,input,blockedReason:null}};}};
  const args={user,prospectId:randomUUID(),icpId:randomUUID(),requestKey:'dispatch',engine:h.engine,db};
  await assert.rejects(qualifyProspect(args),/AI_ACCOUNTING_UNAVAILABLE/);
  await assert.rejects(qualifyProspect(args),/AI_DUPLICATE_OPERATION/);
  assert.deepEqual(calls,['begin_fit_evaluation','begin_fit_evaluation']);
  assert.equal(h.dispatches.length+h.ends.length,0);
});

test('lost evaluation save acknowledgement retains settled tokens and cannot repeat inference',async()=>{
  const h=setup();
  const args={user,prospectId:randomUUID(),icpId:randomUUID(),requestKey:'save',engine:h.engine};
  const calls=[];
  let completion;
  const db={rpc:async(name,params)=>{
    calls.push(name);
    if(name==='begin_fit_evaluation'){
      if(calls.length>1)return {error:{code:'duplicate'}};
      return {data:{evaluationId,input,blockedReason:null}};
    }
    completion=params;
    throw Error('lost acknowledgement');
  }};
  await assert.rejects(qualifyProspect({...args,db}),/EVALUATION_RPC_UNCERTAIN/);
  await assert.rejects(qualifyProspect({...args,db}),/EVALUATION_RPC_REJECTED/);
  assert.deepEqual(calls,['begin_fit_evaluation','apply_fit_application','begin_fit_evaluation']);
  assert.deepEqual(completion,{sid:user.startupId,actor:user.id,eid:evaluationId,execution_id:claim.executionId,worker_token:null});
  assert.equal(h.ends[0].receipt.totalTokens,20);
  assert.deepEqual(h.ends,[{...scope,claim_token:claim.token,receipt,validated_result:output}]);
  assert.equal(h.dispatches.length,1);
});

test('registered fit binds tenant, actor and prompt version and settles only actual AI usage',async()=>{
  const h=setup();
  const {traceId,...run}=await h.execute(request);
  assert.match(traceId,/^[0-9a-f]{32}$/);
  assert.deepEqual(run,{workflowId:request.workflowId,promptVersion:'1',
    provider:'ollama',model:'qwen3:4b',output,usage:{...receipt,costInr:0},observability:'delivered'});
  assert.deepEqual(h.starts,[{...scope,workflow:request.workflowId,version:'1',model:'qwen3:4b',request_hash:h.starts[0].request_hash,trace_id:traceId}]);
  assert.deepEqual(h.ends,[{...scope,claim_token:claim.token,receipt,validated_result:output}]);
  assert.deepEqual(h.dispatches,['/api/generate']);
});

test('retired engine, disabled workflows, invalid identities and injected context never dispatch',async()=>{
  const h=setup();
  assert.throws(()=>retiredEngine({authorize:()=>true}),/^Error: AI_LEGACY_DISABLED$/);
  for(const [patch,code] of [
    [{workflowId:'other'},'AI_WORKFLOW_DISABLED'],[{workflowId:'outreach.generate'},'AI_WORKFLOW_DISABLED'],
    [{user:null},'AI_ACCOUNTING_REQUIRED'],[{user:{id:user.id}},'AI_ACCOUNTING_REQUIRED'],
    [{operationKey:' '},'AI_ACCOUNTING_REQUIRED'],[{input:{...input,userId:'other'}},'AI_INVALID_INPUT'],
    [{input:{...input,company:{...input.company,industry:''}}},'AI_INVALID_INPUT']
  ])await assert.rejects(h.execute({...request,...patch}),{message:code});
  assert.equal(h.starts.length+h.dispatches.length,0);
});

test('production, mock provider and invalid flags fail closed, diagnostic readiness is unbilled',async()=>{
  for(const AI of ['true','false','TRUE']){
    assert.throws(()=>runtimeConfig({NODE_ENV:'production',AI}),/AI_CONFIGURATION_ERROR/);
  }
  for(const env of [{AI_PROVIDER:'mock'},{OLLAMA_THINK:'FALSE'}]){
    assert.throws(()=>runtimeConfig(env),/AI_CONFIGURATION_ERROR/);
  }
  const h=setup({fetcher:async()=>answer({status:'ready'})});
  const run=await h.execute({workflowId:'system.readiness',input:{}});
  assert.equal(run.provider,'ollama');
  assert.deepEqual(run.usage,{...receipt,costInr:0});
  assert.equal(h.starts.length+h.ends.length,0);
});

test('accounting absence, errors, denial and limits never fall back',async()=>{
  let response;
  const h=setup({reserve:()=>response});
  await assert.rejects(createEngine({provider:h.provider,observability:h.observability}).execute(request),/AI_ACCOUNTING_REQUIRED/);
  for(const data of ['SUBSCRIPTION_REQUIRED','ALLOWANCE_EXHAUSTED','SERVICE_LIMIT_REACHED','duplicate',null,'unexpected']){
    response={data:{status:data}};
    const message=data==='duplicate'?'AI_DUPLICATE_OPERATION':
      [null,'unexpected'].includes(data)?'AI_ACCOUNTING_UNAVAILABLE':data;
    await assert.rejects(h.execute(request),{message});
  }
  response={data:claim,error:{message:'storage error'}};
  await assert.rejects(h.execute(request),/AI_ACCOUNTING_UNAVAILABLE/);
  assert.equal(h.dispatches.length+h.ends.length,0);
});

test('concurrent duplicates dispatch once and replay is blocked by the ledger',async()=>{
  const h=setup();
  const results=await Promise.allSettled([h.execute(request),h.execute(request)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.message,'AI_BUSY');
  await assert.rejects(h.execute(request),/AI_DUPLICATE_OPERATION/);
  assert.equal(h.dispatches.length,1);
  assert.equal(h.ends.length,1);
});

test('invalid structured output retains actual tokens without business acceptance',async()=>{
  const h=setup({fetcher:async()=>answer({...output,extra:true})});
  await assert.rejects(h.execute(request),{message:'AI_INVALID_RESPONSE',usage:{...receipt,costInr:0}});
  assert.deepEqual(h.ends,[{...scope,claim_token:claim.token,final_state:'failed',receipt}]);
});

test('HTTP failure never falls back and retains reported usage without accepting output',async()=>{
  for(const [response,expected] of [
    [answer(output,503),receipt],
    [new Response('unavailable',{status:503}),unknown],
    [Response.json({prompt_eval_count:8,eval_count:-1},{status:503}),{...unknown,inputTokens:8}]
  ]){
    const h=setup({fetcher:async()=>response});
    await assert.rejects(h.execute(request),{message:'AI_PROVIDER_ERROR',usage:{...expected,costInr:0}});
    assert.deepEqual(h.ends,[{...scope,claim_token:claim.token,final_state:'uncertain',receipt:expected}]);
    await assert.rejects(h.execute(request),/AI_DUPLICATE_OPERATION/);
    assert.equal(h.dispatches.length,1);
  }
});

test('unknown transport usage stays uncertain and partial counts survive',async()=>{
  let offline=true;
  const h=setup({fetcher:async()=>{
    if(offline)throw Error('offline');
    return Response.json({done:true,done_reason:'stop',response:'{}',prompt_eval_count:8});
  }});
  await assert.rejects(h.execute(request),{message:'AI_PROVIDER_ERROR',usage:{...unknown,costInr:0}});
  offline=false;
  const partial={...unknown,inputTokens:8};
  await assert.rejects(h.execute({...request,operationKey:'partial'}),
    {message:'AI_INVALID_RESPONSE',usage:{...partial,costInr:0}});
  assert.deepEqual(h.ends,[{...scope,claim_token:claim.token,final_state:'uncertain',receipt:unknown},
    {...scope,claim_token:claim.token,op:'partial',final_state:'failed',receipt:partial}]);
});

test('interrupted reservation, aborted provider and configured deadline never retry',async()=>{
  const interrupted=setup({reserve:()=>{throw new DOMException('cancelled','AbortError');}});
  await assert.rejects(interrupted.execute(request),/AI_ACCOUNTING_UNAVAILABLE/);
  assert.equal(interrupted.dispatches.length+interrupted.ends.length,0);
  let abort=true;
  const h=setup({fetcher:async(url,{signal})=>{
    if(abort)throw new DOMException('cancelled','AbortError');
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('deadline ignored')),3000);
      signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);},{once:true});
    });
  }});
  await assert.rejects(h.execute(request),/AI_TIMEOUT/);
  abort=false;
  await assert.rejects(h.execute({...request,operationKey:'timeout'}),/AI_TIMEOUT/);
  assert.equal(h.dispatches.length,2);
  assert.deepEqual(h.ends,[{...scope,claim_token:claim.token,final_state:'uncertain',receipt:unknown},
    {...scope,claim_token:claim.token,op:'timeout',final_state:'uncertain',receipt:unknown}]);
});

test('lost settlement acknowledgement preserves receipt and does not replay',async()=>{
  const h=setup({settle:()=>{throw Error('lost acknowledgement');}});
  await assert.rejects(h.execute(request),{message:'AI_SETTLEMENT_UNCERTAIN',
    operationKey:request.operationKey,usage:{...receipt,costInr:0}});
  assert.deepEqual(h.ends,[{...scope,claim_token:claim.token,receipt,validated_result:output}]);
  await assert.rejects(h.execute(request),/AI_DUPLICATE_OPERATION/);
  assert.equal(h.dispatches.length,1);
  assert.equal(h.ends.length,1);
});
