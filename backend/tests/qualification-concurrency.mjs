// Only run from verify-qualification.ps1 in the synthetic, loopback-only cluster.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fitWorkflow} from '../src/ai/runtime/icp-fit.js';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createAccounting} from '../src/ai/runtime/accounting.js';
import {createEngine,workflowRequestHash} from '../src/ai/runtime/engine.js';

const [port,database,dataDir]=process.argv.slice(2);
const recoveryOnly=process.argv[5]==='--recovery-only';
assert.ok(['upgrade_test','fresh_test'].includes(database) && /^\d+$/.test(port));
assert.match(dataDir, /[\\/]bc03-3a3-[a-f0-9]{32}[\\/]data$/);
const exec=promisify(execFile);
async function query(sql) {
  const {stdout}=await exec('psql',[
    '-X','-qAtw','-h','127.0.0.1','-p',port,'-d',database,'-U','bc03_local',
    '-v','ON_ERROR_STOP=1','-c',sql
  ],{windowsHide:true,timeout:30000});
  return stdout.trim();
}
assert.equal(resolve(await query('show data_directory')),resolve(dataDir));
assert.equal(await query("select inet_server_addr()='127.0.0.1'::inet and bluecode_schema_version()=45"),'t');
const service="set role service_role; set statement_timeout='15s';";
const run=sql=>query(service+sql);

// Transaction A holds the real business locks. B starts its competing call only
// after A signals readiness. A must observe B blocked by its own backend PID
// before committing. Advisory locks are distinct signals, never the contested lock.
async function race(label,first,second,expected,claimRace=false) {
  const signal=id=>`select pid from pg_locks where locktype='advisory' and granted
    and classid=0 and objid=${id} and database=(select oid from pg_database where datname=current_database())`;
  const waitFor=condition=>`do $$ begin
    for attempt in 1..1000 loop
      if ${condition} then return; end if;
      perform pg_sleep(0.01);
    end loop;
    raise exception 'Concurrency barrier timeout';
  end $$;`;
  const start="begin; select pg_backend_pid();";
  const a=run(`${start} ${first}
    select pg_advisory_xact_lock(31001);
    ${waitFor(`exists (${signal(31002)} and pg_backend_pid()=any(pg_blocking_pids(pid)))`)}
    commit;`);
  const b=run(`${start} select pg_advisory_xact_lock(31002);
    ${waitFor(`exists (${signal(31001)})`)}
    ${second} commit;`);
  const outcomes=await Promise.allSettled([a,b]);
  for (const outcome of outcomes) if(outcome.status==='rejected') throw outcome.reason;
  const sessions=outcomes.map(x=>x.value.split(/\s+/));
  assert.notEqual(sessions[0][0],sessions[1][0]);
  const values=sessions.map(x=>x.slice(1).join(' '));
  const winner=claimRace ? JSON.parse(values[0]) : null;
  if(claimRace) values[0]=winner.status;
  assert.deepEqual(values,expected,label);
  console.log('PASS',database,label,'blocked sessions',sessions.map(x=>x[0]).join('/'),expected.join('/'));
  return winner;
}

{
  const {verifyCalibration}=await import('./ai-calibration.mjs');
  await verifyCalibration(query);
  const {verifyCommercial,verifyCrossProviderBudget}=await import('./ai-commercial.mjs');
  await verifyCommercial({database,query,run,race});
  await verifyCrossProviderBudget({database,query,run,race});
}
if(!recoveryOnly){
  const {verifyDrafts}=await import('./ai-outreach-applications.mjs');
  await verifyDrafts({database,query,run,race});
}
const {verifyOwnership}=await import('./ai-ownership.mjs');
await verifyOwnership({database,query,run,race});

const uuid=()=>`'${randomUUID()}'`;
const sid=uuid(),actor=uuid(),iid=uuid(),pid=uuid();
const identity=`${sid},${actor}`;
const criteria='{"name":"Test","industries":["IT"],"roles":["Owner"],"company_size":"11-50","geography":"India","pain_points":"Time","target_company_types":"B2B"}';
await run(`
  insert into startups(id,company_name,setup_complete,product,problem_solved)
    values(${sid},'Race',true,'Product','Problem');
  insert into users(id,startup_id,name,email,password_hash)
    values(${actor},${sid},'Test',${sid}||'@example.invalid','unused');
  insert into subscriptions(startup_id,plan_code,ends_at) values(${sid},'trial',now()+interval '1 day');
  insert into icps(id,startup_id,industries,roles,company_size,geography,pain_points,target_company_types)
    values(${iid},${sid},array['IT'],array['Owner'],'11-50','India','Time','B2B');
  insert into prospects(id,startup_id,company) values(${pid},${sid},'Candidate');
  insert into prospect_icps(startup_id,prospect_id,icp_id) values(${sid},${pid},${iid});
`);
const manage=body=>`select (founder_manage_icp(${identity},${iid},${body},updated_at)).is_approved
  from icps where id=${iid};`;
assert.equal(await run(manage('null')),'t');
const begin=key=>`begin_fit_evaluation(${identity},${pid},${iid},null,'${key}')`;
const expectError=(call,message)=>`do $$ begin
  perform ${call};
  raise exception 'Unexpected success';
exception when raise_exception then
  if sqlerrm <> '${message}' then raise; end if;
end $$; select 'rejected';`;
await race('logical duplicate',`select ${begin('race-a')} ? 'evaluationId';`,
  expectError(begin('race-b'),'Duplicate evaluation'),['t','rejected']);
assert.equal(await run(`select count(*) from prospect_evaluations where startup_id=${sid};`),'1');
assert.equal(await run(`select count(*) from usage_events where startup_id=${sid};`),'0');

// Separate complete, synthetic ledger controls. Production snapshots remain unchanged.
const recoveredOutput={status:'evaluated',businessRelevanceScore:50,confidence:80,reasoning:'Synthetic',evidenceReferences:['company_description','founder_offering'],missingInformation:[]};
const recoveredReceipt={inputTokens:10,outputTokens:5,totalTokens:15,latencyMs:25};
assert.ok(fitWorkflow.validateOutput(recoveredOutput));
async function ledgerFixture() {
  const company=uuid(),eid=randomUUID(),op=`fit:${eid}`;
  await query(`
    update startups set onboarding_completed_at=now() where id=${sid};
    insert into prospects(id,startup_id,company) values(${company},${sid},'Ledger fixture');
    insert into prospect_icps(startup_id,prospect_id,icp_id) values(${sid},${company},${iid});
    insert into prospect_evaluations(id,startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,
      scoring_version,prompt_version,mode,status,request_key)
    select '${eid}',startup_id,${company},icp_id,icp_revision,
      jsonb_set(criteria_snapshot,'{company}','{"industry":"IT","size":"Other","type":"B2B","geography":"India","description":"Fixture"}'),
      '1','1','icp_fit_only','fit_processing','${eid}'
    from prospect_evaluations where startup_id=${sid} and request_key='race-a';
  `);
  const input=JSON.parse(await run(`select criteria_snapshot-'mappingBlockedReason'
    from prospect_evaluations where startup_id=${sid} and id='${eid}' and status='fit_processing';`));
  const hash=workflowRequestHash(fitWorkflow,input,{name:'ollama',model:'fixture'});
  const claim=`claim_ai_execution(${identity},'${op}','intelligence.icp_fit','1','fixture','${hash}',repeat('b',32))`;
  await run(`select prepare_ai_application(${identity},'${op}','fit','intelligence.icp_fit','1','fixture','${hash}','{"evaluationId":"${eid}"}','{}',true);`);
  const winner=await race('AI reservation',`select ${claim};`,`select ${claim}->>'status';`,['claimed','duplicate'],true);
  assert.equal(await run(`select dispatch_ai_execution(${identity},'${op}','${winner.token}');`),'dispatching');
  return {
    eid,company,op,input,token:winner.token,
    settle:`select complete_ai_execution(${identity},'${op}','${winner.token}','{"inputTokens":10,"outputTokens":5,"totalTokens":15,"latencyMs":25}','${JSON.stringify(recoveredOutput)}');`,
    finish:`select apply_fit_application(${identity},'${eid}',null,${winner.executionId});`
  };
}
const active=await ledgerFixture();


// Both reserving sessions have exited. A restarted worker has only persisted
// state. Never call a provider to learn whether a pending request ran.
const {input}=active;
const user={id:actor.slice(1,-1),startupId:sid.slice(1,-1)};
let dispatches=0;
async function assertNoReplay(outcome) {
  assert.equal(await run(`select count(*)=1 and bool_and(operation_key='${active.op}'
    and allowance_category='ai' and outcome='${outcome}' and units=0)
    from usage_events where startup_id=${sid};`),'t');
  let executionId, retrievals=0;
  const accounting=createAccounting({db:{rpc:async(name,args)=>{
    if(name==='retrieve_ai_execution_result') {
      retrievals++;
      assert.match(args.request_hash,/^[a-f0-9]{64}$/);
      assert.match(args.execution_id,/^[1-9]\d*$/);
      assert.deepEqual(args,{sid:user.startupId,actor:user.id,op:active.op,execution_id:executionId,
        workflow:'intelligence.icp_fit',version:'1',model:'fixture',request_hash:args.request_hash});
      const data=JSON.parse(await run(`select retrieve_ai_execution_result(${identity},'${active.op}',${args.execution_id},'intelligence.icp_fit','1','fixture','${args.request_hash}');`));
      assert.deepEqual(data,outcome==='confirmed'?{status:'completed',executionId:args.execution_id,result:recoveredOutput,receipt:recoveredReceipt,traceId:'b'.repeat(32)}:{status:outcome});
      return {data};
    }
    assert.equal(name,'claim_ai_execution');
    assert.match(args.request_hash,/^[a-f0-9]{64}$/);
    assert.match(args.trace_id,/^[a-f0-9]{32}$/);
    assert.deepEqual(args,{sid:user.startupId,actor:user.id,op:active.op,
      workflow:'intelligence.icp_fit',version:'1',model:'fixture',request_hash:args.request_hash,trace_id:args.trace_id});
    const data=JSON.parse(await run(`select claim_ai_execution(${identity},'${active.op}','intelligence.icp_fit','1','fixture','${args.request_hash}','${args.trace_id}');`));
    assert.equal(data.state,outcome==='pending'?'dispatching':outcome);
    assert.equal(data.outcome,outcome);
    executionId=data.executionId;
    return {data};
  }}});
  const engine=createEngine({accounting,observability:{record:async()=> 'disabled'},
    provider:{name:'ollama',model:'fixture',generate:async()=>{dispatches++; throw Error('Unexpected redispatch');}}});
  const execute=()=>engine.execute({workflowId:'intelligence.icp_fit',input,user,operationKey:active.op});
  if(outcome==='confirmed') {
    const recovered=await execute();
    assert.deepEqual(recovered.output,recoveredOutput);
    for(const [key,value] of Object.entries(recoveredReceipt)) assert.equal(recovered.usage[key],value);
    assert.equal(recovered.traceId,'b'.repeat(32));
    assert.equal(recovered.observability,'recovered');
  } else await assert.rejects(execute(),{message:'AI_DUPLICATE_OPERATION'});
  assert.equal(dispatches,0);
  assert.equal(retrievals,1);
  assert.equal(await run(expectError(`begin_fit_evaluation(${identity},${active.company},${iid},null,'recover')`,
    'Duplicate evaluation')),'rejected');
}
await assertNoReplay('pending');
await assert.rejects(run(active.finish),e=>e.stderr.includes('Invalid fit execution'));
// An ambiguous outcome must remain held until explicit receipt reconciliation.
assert.equal(await run(`select settle_claimed_ai(${identity},'${active.op}','${active.token}','uncertain',
  '{"inputTokens":null,"outputTokens":null,"totalTokens":null,"latencyMs":null}');`),'settled');
await assertNoReplay('uncertain');
await assert.rejects(run(active.finish),e=>e.stderr.includes('Invalid fit execution'));
console.log('PASS',database,'pending and uncertain recovery: zero dispatches, premature qualification rejected');

// A recovered receipt, never a second inference, supplies the terminal outcome.
await race('AI settlement',active.settle,active.settle,['settled','duplicate']);
await assertNoReplay('confirmed');
console.log('PASS',database,'confirmed recovery: original output, receipt and trace without redispatch');
await assert.rejects(run(active.settle.replace('"latencyMs":25','"latencyMs":26')),
  e=>e.stderr.includes('Receipt already settled'));
await race('qualification settlement',active.finish,active.finish,['qualified','qualified']);
const durableState=()=>run(`select jsonb_build_array(
  (select jsonb_agg(u order by id) from usage_events u where startup_id=${sid}),
  (select to_jsonb(e) from prospect_evaluations e where startup_id=${sid} and id='${active.eid}'));`);
const settled=await durableState();
assert.equal(await run(active.settle),'duplicate');
assert.equal(await run(active.finish),'qualified');
assert.equal(await durableState(),settled);
const [events,evaluation]=JSON.parse(settled);
assert.equal(events.length,2);
const [ai,qualified]=events;
assert.deepEqual([ai.operation_key,ai.outcome,ai.units,ai.cost_inr],[active.op,'confirmed',0,0]);
assert.deepEqual(ai.runtime_ai.receipt,{inputTokens:10,outputTokens:5,totalTokens:15,latencyMs:25});
assert.deepEqual([qualified.operation_key,qualified.allowance_category,qualified.outcome,qualified.units],
  ['qualified:'+evaluation.prospect_id,'qualified','confirmed',1]);
assert.equal(qualified.subscription_id,ai.subscription_id);
assert.equal(evaluation.status,'qualified');
assert.equal(evaluation.operation_key,active.op);
console.log('PASS',database,'one confirmed receipt, one qualified unit, unchanged after replay');

if (!recoveryOnly) await verifyEditRaces();
async function verifyEditRaces() {
const stale=await ledgerFixture();
assert.equal(await run(stale.settle),'settled');
await race('edit before completion',manage(`'${criteria}'`),stale.finish,['f','failed']);
assert.equal(await run(`select status='failed' and reason='STALE_ICP_REVISION' and confidence is null
  and fit_score is null and exact_fit_score is null and components='{}' and evidence='[]'
  and operation_key='fit:${stale.eid}' from prospect_evaluations where id='${stale.eid}';`),'t');
assert.equal(await run(manage('null')),'t');
await race('edit before reservation',manage(`'${criteria}'`),expectError(begin('stale'),'Invalid evaluation context'),['f','rejected']);
const reviewed=await run(`select updated_at from icps where id=${iid};`);
const revised=JSON.stringify({...JSON.parse(criteria),geography:'Europe'});
await race('edit before approval',manage(`'${revised}'`),
  expectError(`founder_manage_icp(${identity},${iid},null,'${reviewed}')`,
    'Criteria changed. Reload the review.'),['f','rejected']);
assert.equal(await run(`select not is_approved and approved_at is null and geography='Europe'
  from icps where id=${iid};`),'t');
assert.equal(await run(manage('null')),'t');
assert.equal(await run(`select approved_at=updated_at from icps where id=${iid};`),'t');
assert.equal(await run(`select count(*) from prospect_evaluations where startup_id=${sid};`),'3');
assert.equal(await run(`select count(*)=3 and
   count(*) filter(where allowance_category='qualified' and outcome='confirmed' and units=1)=1 and
   count(*) filter(where allowance_category='ai' and outcome='confirmed' and cost_inr=0
      and runtime_ai #>> '{receipt,totalTokens}'='15')=2
   from usage_events where startup_id=${sid};`),'t');
console.log('PASS',database,'exactly one qualified unit and two distinct AI receipts');
}
