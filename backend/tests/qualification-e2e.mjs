// Sprint 3A.5. Local PostgreSQL transport for the actual runtime RPC contract.
// Only the positive controls substitute the unavailable company-type source.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {promisify} from 'node:util';
import {qualifyProspect} from '../src/ai/runtime/qualification.js';
import {createAccounting} from '../src/ai/runtime/accounting.js';
import {createEngine} from '../src/ai/runtime/engine.js';
import {validateFitOutput,evidenceIds} from '../src/ai/runtime/icp-fit.js';
import {createOllama} from '../src/ai/runtime/ollama.js';
import {runtimeConfig} from '../src/ai/runtime/config.js';
import {createObservability} from '../src/ai/runtime/observability.js';

const [port,database,dataDir,liveBase]=process.argv.slice(2);
assert.ok(['upgrade_test','fresh_test'].includes(database) && /^\d+$/.test(port));
assert.match(dataDir,/[\\/]bc03-3a3-[a-f0-9]{32}[\\/]data$/);
const exec=promisify(execFile);
async function query(sql) {
  const child=exec('psql',['-X','-qAtw','-h','127.0.0.1','-p',port,'-d',database,'-U','bc03_local',
    '-v','ON_ERROR_STOP=1','-f','-'],{windowsHide:true,timeout:15000});
  child.child.stdin.end(sql+'\n');
  return (await child).stdout.trim();
}
assert.equal(resolve(await query('show data_directory')),resolve(dataDir));
assert.equal(await query("select inet_server_addr()='127.0.0.1'::inet and bluecode_schema_version()=40;"),'t');
const run=sql=>query('set role service_role; '+sql);
const json=async sql=>JSON.parse(await run(sql));
// Encode even synthetic model output as data, never interpolate it as SQL.
const literal=value=>value===null?'null':`convert_from(decode('${Buffer.from(String(value)).toString('base64')}','base64'),'UTF8')`;
const signatures={
  begin_fit_evaluation:['sid','actor','pid','iid','job','req'],
  prepare_ai_application:['sid','actor','op','application_kind','workflow_name','version','model_name','request_hash','target','generation_settings','development','worker_token'],
  read_ai_application:['sid','actor','application_id','op','execution_id'],
  apply_fit_application:['sid','actor','eid','worker_token','execution_id'],
  claim_ai_execution:['sid','actor','op','workflow','version','model','request_hash','trace_id'],
  dispatch_ai_execution:['sid','actor','op','claim_token'],
  settle_claimed_ai:['sid','actor','op','claim_token','final_state','receipt'],
  complete_ai_execution:['sid','actor','op','claim_token','receipt','validated_result'],
  retrieve_ai_execution_result:['sid','actor','op','execution_id','workflow','version','model','request_hash'],
  finish_fit_evaluation:['sid','actor','eid','result']
};
async function rpc(name,args) {
  assert.ok(Object.hasOwn(signatures,name));
  assert.deepEqual(Object.keys(args).sort(),[...signatures[name]].sort());
  const sqlArgs=signatures[name].map(k=>{
    if(['receipt','result','validated_result','target','generation_settings'].includes(k))return literal(JSON.stringify(args[k]))+'::jsonb';
    if(k==='development')return literal(args[k])+'::boolean';
    if(k==='execution_id')return literal(args[k])+'::bigint';
    return literal(args[k])+(['sid','actor','pid','iid','job','eid','claim_token','worker_token','application_id'].includes(k)?'::uuid':'');
  });
  return json(`select to_jsonb(public.${name}(${sqlArgs.join(',')}));`);
}

const sid=randomUUID(),actor=randomUUID(),iid=randomUUID();
const user={id:actor,startupId:sid};
await run(`
  insert into startups(id,company_name,setup_complete,onboarding_completed_at,product,problem_solved)
    values('${sid}','Synthetic','true',now(),'Automated invoice reconciliation software','Manual invoice matching delays payments');
  insert into users(id,startup_id,name,email,password_hash)
    values('${actor}','${sid}','Tester','${actor}@example.invalid','unused');
  insert into subscriptions(startup_id,plan_code,ends_at) values('${sid}','trial',now()+interval '1 day');
  insert into icps(id,startup_id,industries,roles,company_size,geography,pain_points,target_company_types)
    values('${iid}','${sid}',array['Software'],array['Owner'],'11-50','India','Invoice matching','B2B');
  select (founder_manage_icp('${sid}','${actor}','${iid}',null,updated_at)).id from icps where id='${iid}';
`);
async function prospect() {
  const pid=randomUUID();
  await run(`
    insert into prospects(id,startup_id,company,industry,company_size,location,description)
      values('${pid}','${sid}','Synthetic billing company','Software','11-50','India',
        'Develops B2B software and manually reconciles invoices against customer payments.');
    insert into prospect_icps(startup_id,prospect_id,icp_id) values('${sid}','${pid}','${iid}');
  `);
  return {user,icpId:iid,prospectId:pid,requestKey:randomUUID()};
}
const count=async table=>Number(await run(`select count(*) from ${table} where startup_id='${sid}';`));
const evaluation=id=>json(`select to_jsonb(e) from prospect_evaluations e where startup_id='${sid}' and id='${id}';`);
const ledger=id=>json(`select to_jsonb(u) from usage_events u where startup_id='${sid}' and operation_key='fit:${id}';`);
const realDb={rpc:async(name,args)=>{
  try {return {data:await rpc(name,args)};}
  catch (error) {
    if(error.stderr?.includes('Duplicate evaluation'))return {error:{code:'P0001'}};
    throw error;
  }
}};
const primary=await prospect();
let attempts=0;
const guard={execute:()=>{attempts++; throw Error('Unexpected inference');}};
const first=await qualifyProspect({...primary,db:realDb,engine:guard});
assert.equal(first.status,'insufficient_data');
assert.deepEqual(first.result.missing,['type']);
const saved=await evaluation(first.evaluationId);
assert.equal(saved.criteria_snapshot.company.type,null);
assert.equal(saved.criteria_snapshot.criteria.type[0],'B2B');
assert.equal(saved.status,'insufficient_data');
assert.equal(saved.exact_fit_score,null);
assert.equal(saved.icp_revision,await json(`select to_jsonb(approved_at) from icps where id='${iid}' and approved_at=updated_at;`));
await assert.rejects(qualifyProspect({...primary,requestKey:randomUUID(),db:realDb,engine:guard}),/EVALUATION_RPC_REJECTED/);
assert.equal(await count('prospect_evaluations'),1);
assert.equal(await count('usage_events'),0);
assert.equal(attempts,0);
console.log('PASS',database,'real reservation, approved snapshot, unknown type, no inference or consumption');

// A separate synthetic row copies the original input, with a known test classification.
// It cannot confer evidence on the real prospect or authorize a production caller.
async function controlReservation(args) {
  assert.equal(args.sid,sid);
  assert.equal(args.actor,actor);
  assert.equal(args.iid,iid);
  assert.equal(args.job,null);
  return JSON.parse(await query(`
    insert into prospect_evaluations(startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,
      scoring_version,prompt_version,mode,status,request_key)
    select e.startup_id,'${args.pid}',e.icp_id,e.icp_revision,
      jsonb_set(e.criteria_snapshot,'{company,type}','"B2B"'),
      e.scoring_version,e.prompt_version,e.mode,'fit_processing','${args.req}'
    from prospect_evaluations e join icps i on i.id=e.icp_id and i.startup_id=e.startup_id
    where e.id='${first.evaluationId}' and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
    returning jsonb_build_object('evaluationId',id,'input',criteria_snapshot-'mappingBlockedReason',
                                 'blockedReason',criteria_snapshot->'mappingBlockedReason');`));
}
const simulated={status:'evaluated',businessRelevanceScore:80,confidence:85,reasoning:'Potential relevance to invoice matching.',
  evidenceReferences:['company_description','founder_offering'],missingInformation:[]};
async function control(scenario) {
  const live=scenario==='local-ollama';
  const request=await prospect();
  const calls=[];
  const diagnostic={};
  let eid,trace,originalPeriod;
  const db={rpc:async(name,args)=>{
    calls.push(name);
    if(name==='begin_fit_evaluation'){
      const data=await controlReservation(args);
      eid=data.evaluationId;
      return {data};
    }
    const data=await rpc(name,args);
    if ((scenario==='lost-settlement' && name==='complete_ai_execution') ||
        (scenario==='lost-finish' && name==='apply_fit_application')) throw Error('simulated lost acknowledgement');
    return {data};
  }};
  const provider=createOllama({
    config:runtimeConfig(live?{NODE_ENV:'test',OLLAMA_BASE_URL:liveBase,OLLAMA_MODEL:'qwen3:4b'}:{}),
    fetcher:async(url,options)=>{
      calls.push('generate');
      const held=await ledger(eid);
      originalPeriod=held.subscription_id;
      assert.equal(held.outcome,'pending');
      assert.equal(held.user_id,actor);
      assert.ok(held.ai_dispatched_at && held.ai_claimed_at);
      assert.match(held.ai_request_hash,/^[a-f0-9]{64}$/);
      assert.equal(held.runtime_ai.workflow,'intelligence.icp_fit');
      if(live){
        const response=await fetch(url,options);
        diagnostic.http=response.status;
        // Inspect only shape and contract checks. Never print source or generated text.
        try {
          const raw=await response.clone().json();
          diagnostic.stopped=raw.done===true && raw.done_reason==='stop';
          diagnostic.thinking=Boolean(raw.thinking?.trim());
          const output=JSON.parse(raw.response);
          const refs=Array.isArray(output?.evidenceReferences)?output.evidenceReferences:[];
          Object.assign(diagnostic,{valid:validateFitOutput(output),evaluated:output?.status==='evaluated',
            company:refs.includes('company_description'),offering:refs.includes('founder_offering'),
            unknown:refs.some(id=>!evidenceIds.includes(id)),duplicates:new Set(refs).size!==refs.length,
            reasoningLength:typeof output?.reasoning==='string'?output.reasoning.length:null,
            numericScores:[output?.businessRelevanceScore,output?.confidence].every(Number.isFinite)});
        } catch { diagnostic.parseFailed=true; }
        return response;
      }
      if(scenario==='timeout')throw new DOMException('fixture','TimeoutError');
      return Response.json({done:true,done_reason:'stop',response:JSON.stringify(
        scenario==='storage-invalid'?{...simulated,reasoning:'private\u0000fixture'}:
        scenario==='invalid-output'?{...simulated,evidenceReferences:['invented']}:simulated),
        prompt_eval_count:20,eval_count:10,total_duration:25000000});
    }
  });
  const observability=createObservability({
    env:live?process.env:{NODE_ENV:'test',AI_OBSERVABILITY:'langfuse',LANGFUSE_PUBLIC_KEY:'pk-lf-fixture',LANGFUSE_SECRET_KEY:'sk-lf-fixture'},
    fetcher:async(url,options)=>{
      calls.push('trace');
      const payload=JSON.parse(options.body);
      const span=payload.resourceSpans[0].scopeSpans[0].spans[0];
      const attributes=Object.fromEntries(span.attributes.map(({key,value})=>[key,value.stringValue]));
      assert.equal(span.name,'intelligence.icp_fit');
      assert.equal(span.traceId,(await ledger(eid)).ai_trace_id);
      assert.equal(attributes['langfuse.observation.metadata.promptVersion'],'1');
      for(const privateField of [sid,actor,eid,'invoice','reconciles','customer payments','company_description']){
        assert.ok(!options.body.includes(privateField));
      }
      trace=attributes;
      if(live)return fetch(url,options);
      return Response.json({});
    }
  });
  const engine=createEngine({provider,observability,accounting:createAccounting({db})});
  let observed;
  const instrumented={execute:async args=>{
    try {const answer=await engine.execute(args); observed=answer.observability; return answer;}
    catch(error){
      observed=error.observability;
      diagnostic.error=/^AI_[A-Z_]+$/.test(error.message)?error.message:'unexpected';
      throw error;
    }
  }};
  const pending=qualifyProspect({...request,db,engine:instrumented});
  if(scenario==='lost-finish')await assert.rejects(pending,/EVALUATION_RPC_UNCERTAIN/);
  else if(scenario==='timeout')await assert.rejects(pending,/AI_TIMEOUT/);
  else {
    const answer=await pending;
    if(live){
      const usage=await ledger(eid);
      console.log('Local fit diagnostics',JSON.stringify({...diagnostic,status:answer.status,
        persisted:(await evaluation(eid)).status,score:answer.result.fitScore,trace:observed,
        settlement:usage?.outcome,tokens:usage?.runtime_ai?.receipt?.totalTokens}));
    }
    assert.equal(answer.status,['invalid-output','storage-invalid','timeout'].includes(scenario)?'failed':'qualified');
  }
  const failed=['invalid-output','storage-invalid','timeout'].includes(scenario);
  const expected=['begin_fit_evaluation','prepare_ai_application','claim_ai_execution','read_ai_application','dispatch_ai_execution','generate',failed?'settle_claimed_ai':'complete_ai_execution'];
  expected.push(...(scenario==='lost-settlement'?['read_ai_application']:['trace']));
  if(scenario!=='timeout')expected.push(failed?'finish_fit_evaluation':'apply_fit_application');
  assert.deepEqual(calls,expected);
  assert.equal(observed,scenario==='lost-settlement'?'recovered':'delivered');
  const row=await evaluation(eid);
  const usage=await ledger(eid);
  if(scenario==='lost-finish'){
    assert.equal(await rpc('apply_fit_application',{sid,actor,eid,execution_id:String(usage.id),worker_token:null}),'qualified');
    assert.deepEqual(await evaluation(eid),row);
  }
  const receipt=usage.runtime_ai.receipt;
  if(scenario==='storage-invalid') {
    assert.ok(originalPeriod);
    assert.equal(usage.subscription_id,originalPeriod);
    assert.deepEqual(receipt,{inputTokens:20,outputTokens:10,totalTokens:30,latencyMs:25});
    assert.equal(await query(`select count(*) from ai_execution_results where execution_id=${usage.id};`),'0');
  }
  assert.equal(usage.cost_inr,0);
  assert.equal(usage.units,0);
  assert.equal(usage.outcome,scenario==='timeout'?'uncertain':failed?'failed':'confirmed');
  if(scenario==='timeout')assert.equal(receipt.totalTokens,null);
  else {
    assert.equal(receipt.totalTokens,receipt.inputTokens+receipt.outputTokens);
    assert.ok(receipt.totalTokens>0);
    if(scenario!=='lost-settlement')assert.equal(JSON.parse(trace['langfuse.observation.usage_details']).total,receipt.totalTokens);
  }
  const qualified=Number(await run(`select count(*) from usage_events where startup_id='${sid}'
     and operation_key='qualified:${request.prospectId}' and allowance_category='qualified' and units=1 and outcome='confirmed';`));
  if(['invalid-output','storage-invalid','timeout'].includes(scenario)){
    assert.equal(row.status,scenario==='timeout'?'fit_processing':'failed');
    assert.equal(row.exact_fit_score,null);
    assert.equal(qualified,0);
  } else {
    assert.equal(row.status,'qualified');
    assert.equal(qualified,1);
    assert.equal(row.mode,'icp_fit_only');
    assert.equal(row.operation_key,'fit:'+eid);
    assert.equal(row.final_score,null);
    assert.equal(row.exact_fit_score,(8000+20*row.components.relevance)/100);
    if(!live)assert.equal(row.exact_fit_score,96);
    assert.ok(row.evidence.includes('company_description') && row.evidence.includes('founder_offering'));
  }
  if(scenario.startsWith('lost-') || scenario==='timeout'){
    await assert.rejects(qualifyProspect({...request,requestKey:randomUUID(),db:realDb,engine:guard}),/EVALUATION_RPC_REJECTED/);
    assert.equal(attempts,0);
    assert.equal((await evaluation(eid)).status,row.status);
  }
  console.log('PASS',database,'synthetic evidence control',scenario,row.status,usage.outcome,receipt.totalTokens,'tokens',observed);
}
for(const scenario of ['accepted','invalid-output','storage-invalid','timeout','lost-settlement','lost-finish'])await control(scenario);
if(liveBase)await control('local-ollama');
assert.deepEqual(await evaluation(first.evaluationId),saved);
