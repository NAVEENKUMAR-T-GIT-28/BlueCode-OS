import test from 'node:test';
import assert from 'node:assert/strict';
import {configuredProvider,createEngine,workflowRequestHash} from '../src/ai/runtime/engine.js';
import {createObservability} from '../src/ai/runtime/observability.js';
import {fitWorkflow} from '../src/ai/runtime/icp-fit.js';
import {chatUsage} from '../src/ai/runtime/openai.js';
import {normalizeUsage} from '../src/ai/runtime/provider.js';
const input={criteria:{industry:['IT'],geography:['India'],size:['11-50'],type:['B2B']},company:{industry:'it',geography:'India',size:'11-50',type:'B2B',description:'Builds software'},offering:'Website services',exclusions:{industry:[],geography:[],size:[],type:[]}};
const output={businessRelevanceScore:80,confidence:85,reasoning:'Possible relevance',evidenceReferences:['company_description','founder_offering'],missingInformation:[],status:'evaluated'};
const env={NODE_ENV:'test',AI_PROVIDER:'openai',OPENAI_MODEL:'fixture',AI_PRICE_VERSION:'synthetic',
  OPENAI_CONTEXT_BOUND:'500',OPENAI_MAX_COMPLETION_TOKENS:'50',OPENAI_TEMPERATURE:'0',OPENAI_API_KEY:'fixture-only'};
const usage={prompt_tokens:10,completion_tokens:5,total_tokens:15,prompt_tokens_details:{cached_tokens:3},
  completion_tokens_details:{reasoning_tokens:2}};
const answer=(result=output,finish_reason='stop')=>Response.json({model:'fixture',usage,
  choices:[{finish_reason,message:{content:JSON.stringify({result})}}]});
function setup(fetcher,trace=async()=>Response.json({})){
  const receipts=[],calls=[];
  const provider=configuredProvider({env,fetcher:(url,init)=>{calls.push(JSON.parse(init.body));return fetcher();}});
  const observability=createObservability({env:{NODE_ENV:'test',AI_OBSERVABILITY:'langsmith',
    LANGSMITH_API_KEY:'trace-only',LANGSMITH_PROJECT:'synthetic'},fetcher:trace});
  const accounting={prepareApplication:async()=>1,reserve:async()=>({executionId:2,token:'fixture'}),
    readApplication:async()=>({state:'bound',executionId:2}),dispatch:async()=>{},
    complete:async(u,r)=>receipts.push(r),settle:async(u,r)=>receipts.push(r)};
  const engine=createEngine({provider,observability,accounting});
  return {receipts,calls,run:()=>engine.execute({workflowId:'intelligence.icp_fit',user:{id:'user',startupId:'tenant'},
    application:{},operationKey:'one',input})};
}
test('strict chat schema, cached subset and reasoning counted once, metadata only trace',async()=>{
  const spans=[];
  const f=setup(()=>answer(),async(url,init)=>{spans.push([init.method,init.body]);return Response.json({});});
  const result=await f.run();
  assert.equal(result.observability,'delivered');
  assert.deepEqual(result.output,output);
  assert.equal(f.calls[0].response_format.json_schema.strict,true);
  assert.equal(f.calls[0].response_format.json_schema.schema.properties.result.anyOf.length,2);
  assert.doesNotMatch(JSON.stringify(f.calls[0].response_format),/uniqueItems|minLength|maxLength/);
  assert.equal(fitWorkflow.schema.oneOf[0].properties.evidenceReferences.uniqueItems,true);
  assert.equal(f.calls[0].max_completion_tokens,50);
  assert.equal(f.receipts[0].usage.totalTokens,15);
  assert.equal(f.receipts[0].usage.cachedInputTokens,3);
  assert.equal(f.receipts[0].usage.costInr,null);
  assert.deepEqual(spans.map(s=>s[0]),['POST','PATCH']);
  assert.doesNotMatch(JSON.stringify(spans),/Builds|Website|Possible|fixture-only|trace-only|cost|price/i);
});
test('trace outage cannot interrupt settlement',async()=>{
  const f=setup(()=>answer(),()=>{throw Error('private');});
  assert.equal((await f.run()).observability,'failed');
  assert.equal(f.receipts.length,1);
});
test('invalid evidence and truncation retain measured failed usage',async()=>{
  for(const response of [answer({...output,evidenceReferences:['invented']}),answer(output,'length')]){
    const f=setup(()=>response);
    await assert.rejects(f.run(),/AI_INVALID_RESPONSE/);
    assert.equal(f.receipts[0].state,'failed');
    assert.equal(f.receipts[0].usage.cachedInputTokens,3);
    assert.equal(f.receipts[0].usage.totalTokens,15);
  }
});
test('sanitized transport failures remain uncertain without fallback',async()=>{
  for(const [fetcher,code] of [[()=>Response.json({secret:'private'},{status:429}),'AI_BUSY'],
    [()=>{throw Error('private');},'AI_PROVIDER_ERROR'],[()=>{throw new DOMException('private','TimeoutError');},'AI_TIMEOUT']]){
    const f=setup(fetcher);
    await assert.rejects(f.run(),{message:code});
    assert.equal(f.calls.length,1);
    assert.equal(f.receipts[0].state,'uncertain');
    assert.equal(f.receipts[0].usage.costInr,null);
  }
});
test('malformed counts remain unknown and partial receipts keep only measured components',()=>{
  for(const raw of [{...usage,total_tokens:1},{...usage,completion_tokens_details:{reasoning_tokens:6}},null])
    assert.equal(normalizeUsage(chatUsage(raw,1),'openai').kind,'unknown');
  const partial=normalizeUsage(chatUsage({prompt_tokens:10,total_tokens:15},1),'openai');
  assert.equal(partial.inputTokens,10);
  assert.equal(partial.totalTokens,null);
});
test('provider activation requires fixture transport and explicit version',()=>{
  assert.throws(()=>configuredProvider({env}),/CONFIGURATION/);
  for(const patch of [{NODE_ENV:'production'},{AI_PRICE_VERSION:''},{OPENAI_MODEL:''}])
    assert.throws(()=>configuredProvider({env:{...env,...patch},fetcher:()=>{}}),/CONFIGURATION/);
});
test('B1-07 request identity changes on generation settings but ignores credential rotation',()=>{
  const hash=(patch={},workflow=fitWorkflow,data=input)=>workflowRequestHash(workflow,data,
    configuredProvider({env:{...env,...patch},fetcher:()=>{}}));
  const base=hash();
  for(const patch of [{OPENAI_TEMPERATURE:'1'},{OPENAI_MAX_COMPLETION_TOKENS:'49'},
    {OPENAI_CONTEXT_BOUND:'501'},{OPENAI_MODEL:'other'},{AI_PRICE_VERSION:'v2'}])assert.notEqual(hash(patch),base);
  assert.equal(hash({OPENAI_API_KEY:'rotated'}),base);
  assert.notEqual(hash({},{...fitWorkflow,version:'other'}),base);
  assert.notEqual(hash({},{...fitWorkflow,schema:{type:'object'}}),base);
  assert.notEqual(hash({},fitWorkflow,{...input,offering:'Other'}),base);
  const local=temperature=>workflowRequestHash(fitWorkflow,input,configuredProvider({env:{OLLAMA_TEMPERATURE:temperature}}));
  assert.notEqual(local('0'),local('1'));
});

test('reservation cannot change the fingerprinted response schema before dispatch',async()=>{
 const workflow=structuredClone(fitWorkflow.schema);
 const provider=configuredProvider({env,fetcher:async(url,init)=>{
   const schema=JSON.parse(init.body).response_format.json_schema.schema;
   assert.deepEqual(schema.properties.result.anyOf[0].properties.status.enum,['evaluated']);
   return answer();
 }});
 const engine=createEngine({provider,resolveWorkflow:()=>({...fitWorkflow,schema:workflow}),
   accounting:{prepareApplication:async()=>1,readApplication:async()=>({state:'bound',executionId:2}),
     reserve:async()=>{workflow.oneOf[0].properties.status.enum=['changed'];return {executionId:2,token:'fixture'};},
     dispatch:async()=>{},complete:async()=>{},settle:async()=>{}},observability:{record:async()=>{}}});
 await engine.execute({workflowId:'intelligence.icp_fit',user:{id:'user',startupId:'tenant'},operationKey:'two',input,application:{}});
});
