// Called only after qualification-concurrency verifies the disposable data directory and role.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function verifyOwnership({database,query,run,race}) {
  const id=()=>"'"+randomUUID()+"'";
  const sid=id(),actor=id(),sub=id(),other=id(),otherActor=id();
  const scope=sid+','+actor;
  const receipt=`'{"inputTokens":1,"outputTokens":2,"totalTokens":3,"latencyMs":4}'`;
  const claim=(op,who=scope)=>`claim_ai_execution(${who},'${op}','outreach.generate','1','fixture',repeat('a',64),repeat('b',32))`;
  const get=async op=>JSON.parse(await run('select '+claim(op)+';'));
  const dispatch=(op,token)=>`select dispatch_ai_execution(${scope},'${op}','${token}');`;
  const settle=(op,token,state)=>`select settle_claimed_ai(${scope},'${op}','${token}','${state}',${receipt});`;
  const where=op=>`where startup_id=${sid} and operation_key='${op}'`;
  const rejected=(sql,pattern=/Denied|ownership RPC required|Immutable|Retain AI/)=>assert.rejects(run(sql),pattern);
  await run(`
    insert into startups(id,company_name) values(${sid},'Owner'),(${other},'Other');
    insert into users(id,startup_id,name,email,password_hash) values
      (${actor},${sid},'Test',${actor}||'@example.invalid','unused'),
      (${otherActor},${other},'Test',${otherActor}||'@example.invalid','unused');
    insert into subscriptions(id,startup_id,plan_code,ends_at)
      values(${sub},${sid},'trial',now()+interval '1 day'),(gen_random_uuid(),${other},'trial',now()+interval '1 day');
  `);
  assert.equal(await run(`select count(*)=3 and bool_and(prosecdef and
    has_function_privilege('service_role',oid,'execute') and not has_function_privilege('anon',oid,'execute')
    and not has_function_privilege('authenticated',oid,'execute') and proconfig @> array['search_path=pg_catalog, pg_temp'])
    from pg_proc where pronamespace='public'::regnamespace
      and proname in ('claim_ai_execution','dispatch_ai_execution','settle_claimed_ai');`),'t');
  assert.equal(await run(`select count(*)=3 and bool_and(not has_function_privilege('service_role',oid,'execute'))
    from pg_proc where pronamespace='public'::regnamespace
      and proname in ('guard_ai_ownership','lock_ai_execution','ai_dispatch_denial');`),'t');
  if(database==='upgrade_test'){
    assert.equal(await run(`select count(*)=3 and bool_and(ai_request_hash is null and
      claim_ai_execution(startup_id,user_id,operation_key,'outreach.generate','1','fixture',
        repeat('a',64),repeat('b',32)) @> jsonb_build_object('state','legacy','status','duplicate','outcome',outcome))
      from usage_events where operation_key like 'legacy-%';`),'t');
  }

  const competing="select "+claim('race')+"->>'status';";
  await race('one AI execution claim',competing,competing,['claimed','duplicate']);
  const original=await get('race');
  assert.equal(original.state,'claimed');
  assert.equal(original.token,undefined);
  assert.equal(await run(`select id::text from usage_events ${where('race')};`),original.executionId);
  for (const changed of ["'fixture'","'outreach.generate'","'1'","repeat('a',64)"]) {
    const expr=claim('race').replace(changed,changed.includes('repeat')?"repeat('c',64)":"'changed'");
    assert.equal(await run("select "+expr+"->>'status';"),'incompatible');
  }
  await rejected('select '+claim('race',sid+','+otherActor)+';');
  const foreign=JSON.parse(await run('select '+claim('race',other+','+otherActor)+';'));
  assert.notEqual(foreign.executionId,original.executionId);
  assert.equal(await run(dispatch('race',foreign.token)),'denied');
  for(const edit of ["ai_claim_hash=sha256(uuid_send(gen_random_uuid()))","ai_dispatched_at=now()",
    "ai_request_hash=repeat('c',64)","subscription_id=gen_random_uuid()",
    "runtime_ai=runtime_ai||'{\"provider\":\"other\"}'","runtime_ai=runtime_ai||'{\"workflow\":\"other\"}'"]){
    await rejected(`update usage_events set ${edit} ${where('race')};`);
  }
  await rejected(`delete from usage_events ${where('race')};`);
  console.log('PASS',database,'ownership permissions, request binding, actor, tenant, identity and mutation guards');

  const first=await get('interrupt');
  await rejected(settle('interrupt',first.token,'confirmed'));
  await rejected(`select settle_ai_execution(${scope},'interrupt','confirmed',${receipt});`);
  await rejected(`select settle_allowance(${scope},'interrupt','confirmed',0,0);`);
  // Fixture clock advance by the cluster owner, never through the application role.
  await query(`update usage_events set ai_claimed_at=now()-interval '61 seconds' ${where('interrupt')};`);
  assert.equal(await run(dispatch('interrupt',first.token)),'denied');
  const owner=await get('interrupt');
  assert.equal(owner.status,'claimed');
  assert.equal(owner.executionId,first.executionId);
  assert.notEqual(owner.token,first.token);
  assert.equal(await run(dispatch('interrupt',first.token)),'denied');
  const send=dispatch('interrupt',owner.token);
  await race('single AI dispatch marker',send,send,['dispatching','denied']);
  assert.equal((await get('interrupt')).state,'dispatching');
  await rejected(settle('interrupt',first.token,'confirmed'));
  await rejected(settle('interrupt',owner.token,'confirmed').replace(scope,other+','+otherActor));
  assert.equal(await run(settle('interrupt',owner.token,'uncertain')),'settled');
  assert.equal((await get('interrupt')).state,'uncertain');
  assert.equal(await run(send),'denied');
  console.log('PASS',database,'interrupted pre-dispatch reclaim, fenced old owner and no replay after dispatch or uncertainty');

  const cancelled=await get('cancelled');
  await run(`update startups set status='suspended' where id=${sid};`);
  await rejected("select "+claim('suspended')+";");
  assert.equal(await run(dispatch('cancelled',cancelled.token)),'SUBSCRIPTION_REQUIRED');
  await run(`update startups set status='active' where id=${sid};`);
  assert.equal((await get('cancelled')).state,'failed');
  const expiring=await get('expiring');
  await run(`update subscriptions set started_at=now()-interval '2 days',ends_at=now()-interval '1 day' where id=${sub};`);
  assert.equal((await get('expired')).status,'SUBSCRIPTION_REQUIRED');
  assert.equal(await run(dispatch('expiring',expiring.token)),'SUBSCRIPTION_REQUIRED');
  await run(`update subscriptions set status='expired' where id=${sub};
    insert into subscriptions(startup_id,plan_code,status,ends_at) values(${sid},'starter','active',now()+interval '1 month');`);
  const final=settle('interrupt',owner.token,'confirmed');
  await race('claimed AI late settlement',final,final,['settled','duplicate']);
  await rejected(settle('interrupt',owner.token,'failed'),/Already settled/);
  assert.equal((await get('interrupt')).state,'confirmed');
  assert.equal(await run(send),'denied');
  assert.equal(await run(`select subscription_id=${sub} and units=0 and cost_inr=0 and outcome='confirmed'
    and runtime_ai->'receipt'=${receipt}::jsonb and runtime_ai->>'provider'='ollama'
    from usage_events ${where('interrupt')};`),'t');
  console.log('PASS',database,'suspension, expiry, late original period settlement, duplicate and terminal fencing');
}
