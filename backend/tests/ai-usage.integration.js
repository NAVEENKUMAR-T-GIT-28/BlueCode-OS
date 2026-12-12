// Run only via ai-usage-local.py. No hosted URL or application credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {createAiUsage} from '../src/ai/usage.js';
import {createEngine} from '../src/ai/engine.js';
import {aiConfig} from '../src/ai/config.js';
import express from 'express';

const url=process.env.AI_TEST_URL;
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const network=globalThis.fetch;
const client=()=>createClient(url,process.env.AI_TEST_TOKEN,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(path,opts)=>network(String(path).replace(url+'/rest/v1/',url+'/'),opts)}
});
const db=client();

test('Founder generation endpoint saves owned drafts and accounts for real, mock and offline providers',async t=>{
  Object.assign(process.env,{SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:process.env.AI_TEST_TOKEN,
    JWT_SECRET:randomUUID(),AI:'false',AI_FALLBACK_TO_MOCK:'false',LANGFUSE_ENABLED:'false',
    OLLAMA_BASE_URL:'http://127.0.0.1:11400',OLLAMA_MODEL:'qwen3:4b',AI_TIMEOUT_MS:'120000'});
  const {default:router}=await import('../src/modules/outreach/routes/index.js');
  const {signToken}=await import('../src/core/middleware/auth.js');
  const {send}=await import('../src/modules/outreach/services/delivery.js');
  const app=express();
  app.use(express.json(),router);
  app.use((error,_req,res,_next)=>res.status(error.status||500).json({code:error.code,message:error.message}));
  const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const a=await tenant(8192),b=await tenant();
  const prospect=randomUUID();
  await ok(db.from('prospects').insert({id:prospect,startup_id:a.actor.startupId,company:'Example Labs'}));
  async function newDraft(){
    const id=randomUUID();
    await ok(db.from('outreach').insert({id,prospect_id:prospect,startup_id:a.actor.startupId}));
    return id;
  }
  const token=x=>signToken({id:x.actor.userId,startup_id:x.actor.startupId,role:'owner'});
  const endpoint=(id,auth=token(a))=>network('http://127.0.0.1:'+server.address().port+'/ai/generate/'+id,
    {method:'POST',headers:{authorization:'Bearer '+auth}});
  let offline=false,attempts=0,raw,simulate,onDispatch;
  t.mock.method(globalThis,'fetch',async(path,opts)=>{
    if (String(path).startsWith(url+'/rest/v1/')) return network(String(path).replace('/rest/v1/','/'),opts);
    assert.equal(String(path),'http://127.0.0.1:11400/api/chat');
    attempts++;
    if (simulate==='abort') {
      onDispatch();
      return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true}));
    }
    if (simulate==='invalid') return Response.json({done:true,message:{content:'{}'},prompt_eval_count:5,eval_count:2});
    if (simulate==='valid') return valid();
    if (offline) throw Error('offline fixture');
    const response=await network(path,opts);
    raw=await response.clone().json();
    return response;
  });
  const sample=await newDraft();
  assert.equal((await endpoint(sample,'')).status,401);
  assert.equal((await endpoint(sample,token(b))).status,404);
  const response=await endpoint(sample);
  const body=await response.json();
  assert.equal(response.status,200,JSON.stringify(body));
  assert.equal(body.outreach.draft_provider,'mock');
  assert.equal(body.outreach.status,'draft');
  assert.ok(body.outreach.subject && body.outreach.body);
  const original=body.outreach.updated_at;
  assert.equal((await endpoint(sample)).status,409);
  assert.equal((await ok(db.from('outreach').select('updated_at').eq('id',sample).single())).updated_at,original);
  assert.equal(attempts,0);
  await ok(db.from('outreach').update({status:'approved',body:'Edited preview'}).eq('id',sample));
  for (const key of ['outreach:'+sample,'reply:'+sample,'followup:'+sample+':1']) {
    await assert.rejects(send(a.actor.startupId,{},key,{outreach_id:sample}),/Mock drafts cannot be delivered/);
  }
  process.env.AI='true';
  offline=true;
  assert.equal((await endpoint(await newDraft())).status,503);
  process.env.AI_FALLBACK_TO_MOCK='true';
  const fallback=await endpoint(await newDraft());
  assert.equal((await fallback.json()).outreach.draft_provider,'mock');
  process.env.AI_FALLBACK_TO_MOCK='false';
  const before=await rows(a);
  assert.equal(before.length,3);
  assert.ok(before.every(event=>event.units===0));
  assert.equal(before.find(event=>event.operation_key.endsWith(sample)).ai_run.receipt.totalTokens,0);
  if (process.env.AI_TEST_LIVE==='1') {
    offline=false;
    const id=await newDraft();
    const live=await endpoint(id);
    const data=await live.json();
    assert.equal(live.status,200,JSON.stringify(data));
    const persisted=await ok(db.from('outreach').select('*').eq('id',id).single());
    assert.deepEqual(data.outreach,persisted);
    assert.equal(persisted.draft_provider,'ollama');
    assert.equal(persisted.draft_model,'qwen3:4b');
    assert.equal(persisted.status,'draft');
    const event=(await rows(a)).find(row=>row.operation_key.endsWith(id));
    assert.equal(event.units,1);
    assert.equal(event.ai_run.receipt.inputTokens,raw.prompt_eval_count);
    assert.equal(event.ai_run.receipt.outputTokens,raw.eval_count);
    assert.equal(event.ai_run.receipt.totalTokens,raw.prompt_eval_count+raw.eval_count);
    console.log('Founder outreach receipt',JSON.stringify({runId:event.ai_run.runId,provider:event.ai_run.provider,
      model:event.ai_run.model,units:event.units,...event.ai_run.receipt}));
    await metrics(a,1);
  }
  const retryId=await newDraft();
  simulate='invalid';
  assert.equal((await endpoint(retryId)).status,502);
  const beforeRetry=attempts;
  simulate='valid';
  const retries=await Promise.all([endpoint(retryId),endpoint(retryId)]);
  assert.deepEqual(retries.map(r=>r.status).sort(),[200,409]);
  assert.equal(attempts,beforeRetry+1);
  const attemptsForDraft=(await rows(a)).filter(row=>row.operation_key.includes(retryId));
  assert.equal(attemptsForDraft.length,2);
  assert.equal(attemptsForDraft.find(row=>row.outcome==='failed').ai_run.receipt.totalTokens,7);
  assert.equal(attemptsForDraft.find(row=>row.outcome==='confirmed').units,1);
  const cancelId=await newDraft(),controller=new AbortController();
  const dispatched=new Promise(resolve=>{onDispatch=resolve});
  simulate='abort';
  const aborted=network('http://127.0.0.1:'+server.address().port+'/ai/generate/'+cancelId,
    {method:'POST',headers:{authorization:'Bearer '+token(a)},signal:controller.signal}).catch(e=>e.name);
  await dispatched;
  controller.abort();
  assert.equal(await aborted,'AbortError');
  let cancelled;
  for(let i=0;i<60;i++) {
    cancelled=(await rows(a)).find(row=>row.operation_key.endsWith(cancelId));
    if(cancelled?.outcome==='uncertain') break;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.equal(cancelled.outcome,'uncertain');
  assert.equal(cancelled.ai_run.receipt.errorCode,'AI_CANCELLED');
  assert.equal(cancelled.ai_run.receipt.totalTokens,null);
  assert.equal((await endpoint(cancelId)).status,409);
});
async function ok(query) {
  const {error,data}=await query;
  assert.equal(error,null,error?.message);
  return data;
}
async function tenant(limit=2048,fields={}) {
  const userId=randomUUID(),startup_id=randomUUID();
  await ok(db.from('startups').insert({id:startup_id}));
  await ok(db.from('users').insert({id:userId,startup_id,name:'Synthetic',email:userId+'@example.test',password_hash:'fixture'}));
  await ok(db.from('subscriptions').insert({startup_id,plan_code:'trial',status:'active',
    started_at:'2024-01-31T12:00:00Z',ai_token_limit:limit,...fields}));
  return createAiUsage({db,userId});
}
const request=(a,key)=>({actor:a.actor,operationKey:key,workflow:'outreach.generate',
  input:{company:'Example Labs',product:'Calendar software',tone:'friendly'}});
function engine(a,real=true) {
  const config=aiConfig({NODE_ENV:'test',AI:String(real),AI_FALLBACK_TO_MOCK:'false',
    OLLAMA_BASE_URL:'http://127.0.0.1:11400',OLLAMA_MODEL:'qwen3:4b',AI_TIMEOUT_MS:'120000'});
  return createEngine({accounting:a.accounting,config,authorize:({actor})=>actor.userId===a.actor.userId});
}
const rows=a=>ok(db.from('usage_events').select('*').eq('startup_id',a.actor.startupId));
function reserve(a,key,budget=2048) {
  const {startupId:sid,userId:actor,subscriptionId}=a.actor;
  return ok(a.accounting.rpc('reserve_ai_run',{sid,actor,op_key:key,budget,metadata:{
    subscriptionId,runId:randomUUID(),provider:'ollama',model:'qwen3:4b',workflow:'outreach.generate',promptVersion:'1.0.0'}}));
}
const valid=()=>Response.json({done:true,prompt_eval_count:8,eval_count:3,
  message:{content:JSON.stringify({subject:'Hello',body:'Introduction'})}});

test('separate clients race for quota and duplicate keys without repeated inference',async t=>{
  const a=await tenant(),b=await createAiUsage({db:client(),userId:a.actor.userId});
  const results=await Promise.all(Array.from({length:10},(_,i)=>reserve(i%2?a:b,'race'+i)));
  assert.equal(results.filter(x=>x==='reserved').length,1);
  assert.equal(results.filter(x=>x==='limit').length,9);
  const fetch=t.mock.method(globalThis,'fetch',async()=>valid());
  await assert.rejects(engine(a).execute(request(a,'full')),{code:'AI_USAGE_LIMIT_EXCEEDED'});
  assert.equal(fetch.mock.callCount(),0);
  const c=await tenant(10000),d=await createAiUsage({db:client(),userId:c.actor.userId});
  const runs=await Promise.allSettled([c,d,c,d].map(x=>engine(x).execute(request(x,'same'))));
  assert.equal(runs.filter(x=>x.reason?.code==='AI_DUPLICATE_RUN').length,3);
  assert.equal(runs.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(fetch.mock.callCount(),1);
  assert.equal((await rows(c)).length,1);
});

test('tenant, subscription, expiration and start checks fail closed before dispatch',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>valid());
  const a=await tenant(),b=await tenant();
  for (const field of ['userId','startupId','subscriptionId']) {
    await assert.rejects(engine(a).execute({...request(a,'forged'),actor:{...a.actor,[field]:b.actor[field]}}),
      {code:field==='userId'?'AI_ACCESS_DENIED':'AI_USAGE_RECORD_FAILED'});
  }
  for (const changes of [{ends_at:'2025-01-01Z'},{started_at:'2100-01-01Z'},{status:'cancelled'}]) {
    assert.equal(await reserve(await tenant(2048,changes),'inactive'),'denied');
  }
  assert.equal(fetch.mock.callCount(),0);
  assert.deepEqual(await rows(a),[]);
  assert.deepEqual(await rows(b),[]);
});

test('pending and uncertain hold quota until evidenced reconciliation, including after renewal',async()=>{
  const a=await tenant(),other=await tenant();
  assert.equal(await reserve(a,'held'),'reserved');
  const [event]=await rows(a);
  const {runId,subscriptionId}=event.ai_run;
  const settlement={operationKey:'held',outcome:'uncertain',consumed:0,
    receipt:{runId,subscriptionId,inputTokens:6,outputTokens:null,totalTokens:null,fallback:false}};
  await a.reconcile(settlement);
  await a.reconcile(settlement);
  assert.equal(await reserve(a,'another',1),'limit');
  assert.equal((await rows(a))[0].ai_run.receipt.totalTokens,null);
  await assert.rejects(other.reconcile(settlement),{code:'AI_USAGE_RECORD_FAILED'});
  await ok(db.from('subscriptions').insert({startup_id:a.actor.startupId,status:'active',plan_code:'trial',ai_token_limit:2048}));
  assert.equal(await reserve(a,'stale'),'denied');
  const renewed=await createAiUsage({db,userId:a.actor.userId});
  assert.notEqual(renewed.actor.subscriptionId,subscriptionId);
  const final={...settlement,outcome:'failed',receipt:{...settlement.receipt,outputTokens:5,totalTokens:11}};
  await renewed.reconcile(final);
  await renewed.reconcile(final);
  await assert.rejects(renewed.reconcile({...final,outcome:'confirmed',consumed:1}),{code:'AI_USAGE_RECORD_FAILED'});
  const [row]=await rows(a);
  assert.equal(row.ai_run.subscriptionId,subscriptionId);
  assert.equal(row.ai_run.cycleStart,event.ai_run.cycleStart);
  assert.equal(row.ai_run.receipt.totalTokens,11);
  assert.equal(row.units,0);
  assert.equal(await reserve(renewed,'new'),'reserved');
});

test('invalid output retains provider counts, mock consumes zero, DB03 metrics remain separate',async t=>{
  const a=await tenant();
  t.mock.method(globalThis,'fetch',async()=>Response.json({done:true,prompt_eval_count:10,eval_count:4,message:{content:'{}'}}));
  await assert.rejects(engine(a).execute(request(a,'bad')),{code:'AI_INVALID_RESPONSE'});
  assert.equal(await reserve(a,'over',2035),'limit');
  await engine(a,false).execute(request(a,'preview'));
  const events=await rows(a);
  assert.equal(events.find(e=>e.operation_key==='bad').ai_run.receipt.totalTokens,14);
  assert.equal(events.find(e=>e.operation_key==='preview').ai_run.receipt.totalTokens,0);
  assert.ok(events.every(e=>e.units===0 && e.cost_inr===null));
  await metrics(a,0);
});

async function metrics(a,count) {
  const since='2020-01-01T00:00:00Z',until='2100-01-01T00:00:00Z';
  const [founder]=await ok(db.rpc('founder_usage',{p_startup:a.actor.startupId,p_since:since,p_until:until}));
  const admin=await ok(db.rpc('admin_user_usage',{actor:a.actor.userId,since_at:since,until_at:until}));
  const allowances=await ok(db.rpc('allowance_usage',{tenant:a.actor.startupId,since_at:since,until_at:until}));
  assert.deepEqual(founder,{kind:'email_draft',units:count,cost:null});
  assert.deepEqual(admin,{units_by_kind:{email_draft:count},recorded_cost_inr:null});
  assert.deepEqual(allowances,{users:1,prospects:0,qualifiedLeads:0,decisionMakers:0,initialEmails:0,firstFollowUps:0,secondFollowUps:0});
}

test('settlement interruption leaves one pending row and recovers without new inference',async t=>{
  const a=await tenant();
  const fetch=t.mock.method(globalThis,'fetch',async()=>valid());
  const original=a.accounting.rpc;
  const broken={...a,accounting:{rpc:(name,args)=>{
    if (name==='finish_ai_run') throw Error('interrupted connection');
    return original(name,args);
  }}};
  let replay;
  await assert.rejects(engine(broken).execute(request(a,'recover')),error=>{
    replay=error.settlement;
    return error.code==='AI_USAGE_RECORD_FAILED';
  });
  assert.equal((await rows(a))[0].outcome,'pending');
  await assert.rejects(engine(a).execute(request(a,'recover')),{code:'AI_DUPLICATE_RUN'});
  await a.reconcile(replay);
  await a.reconcile(replay);
  assert.equal(fetch.mock.callCount(),1);
  const events=await rows(a);
  assert.equal(events.length,1);
  assert.equal(events[0].ai_run.receipt.totalTokens,11);
  await metrics(a,1);
});

test('live qwen3:4b response equals saved receipt and subscription period',{skip:process.env.AI_TEST_LIVE!=='1'},async t=>{
  const a=await tenant();
  let raw;
  const fetch=t.mock.method(globalThis,'fetch',async(path,options)=>{
    assert.equal(String(path),'http://127.0.0.1:11400/api/chat');
    const response=await network(path,options);
    raw=await response.clone().json();
    return response;
  });
  const run=await engine(a).execute(request(a,'live'));
  assert.equal(fetch.mock.callCount(),1);
  assert.equal(raw.model,'qwen3:4b');
  assert.equal(run.fallback,false);
  const events=await rows(a);
  assert.equal(events.length,1);
  const row=events[0],saved=row.ai_run;
  assert.equal(saved.runId,run.runId);
  assert.equal(saved.subscriptionId,a.actor.subscriptionId);
  assert.equal(row.outcome,'confirmed');
  assert.equal(row.units,1);
  const expected={inputTokens:raw.prompt_eval_count,outputTokens:raw.eval_count,totalTokens:raw.prompt_eval_count+raw.eval_count};
  assert.ok(expected.totalTokens>0);
  assert.deepEqual(run.usage,expected);
  for (const [key,value] of Object.entries(expected)) assert.equal(saved.receipt[key],value);
  const cycle=await ok(db.rpc('billing_cycle_start',{anchor_at:'2024-01-31T12:00:00Z',at_time:row.created_at}));
  assert.equal(Date.parse(saved.cycleStart),Date.parse(cycle));
  await metrics(a,1);
  console.log(JSON.stringify({runId:run.runId,provider:raw.model,expected,receipt:saved.receipt,cycle,units:row.units}));
});
