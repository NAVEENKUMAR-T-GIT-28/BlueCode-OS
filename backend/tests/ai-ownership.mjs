import {followupVectors} from './followup-vectors.js';
// Called only after qualification-concurrency verifies the disposable data directory and role.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function verifyOwnership({database,query,run,race}) {
  const id=()=>"'"+randomUUID()+"'";
  const sid=id(),actor=id(),sub=id(),other=id(),otherActor=id();
  const vectors=JSON.stringify(followupVectors).replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  assert.equal(await query(`select bool_and(valid_followup_result(x->1) is not distinct from (x->>0)::boolean)
    from jsonb_array_elements('${vectors}') x;`),'t');
  console.log('PASS A06 shared vectors',followupVectors.length);
  for(const fence of ['tenantRace','globalRace','pauseEmpty','pauseDraft','pauseApproved','rotate','reconnect','replaceSame','lostSettlement','pricedRecovery'])
    await bindingLockRaces({run,race,id,query,applicationRace:true,fence});
  const scope=sid+','+actor;
  const receipt=`'{"inputTokens":1,"outputTokens":2,"totalTokens":3,"latencyMs":4}'`;
  const claim=(op,who=scope)=>`claim_ai_execution(${who},'${op}','outreach.generate','1','fixture',repeat('a',64),repeat('b',32))`;
  const get=async op=>JSON.parse(await run('select '+claim(op)+';'));
  const dispatch=(op,token)=>`select dispatch_ai_execution(${scope},'${op}','${token}');`;
  const settle=(op,token,state)=>state==='confirmed'?`select complete_ai_execution(${scope},'${op}','${token}',${receipt},'{"fixture":true}');`:`select settle_claimed_ai(${scope},'${op}','${token}','${state}',${receipt});`;
  const where=op=>`where startup_id=${sid} and operation_key='${op}'`;
  const rejected=(sql,pattern=/Denied|ownership RPC required|Immutable|Retain AI|permission denied for function settle_ai_execution/)=>assert.rejects(run(sql),pattern);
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
  assert.equal(await run(`select count(*)=4 and bool_and(not has_function_privilege('service_role',oid,'execute')
    and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('authenticated',oid,'execute'))
    from pg_proc where pronamespace='public'::regnamespace
      and proname in ('reserve_ai_execution','settle_ai_execution','reserve_ai_run','finish_ai_run');`),'t');
  const row=op=>run(`select to_jsonb(u) from usage_events u ${where(op)};`);
  await rejected(`select reserve_ai_execution(${scope},'legacy','outreach.generate','1','fixture');`,/permission denied for function reserve_ai_execution/);
  await rejected(`select reserve_allowance(${scope},'generic','ai',0,0);`);
  await rejected(`insert into usage_events(startup_id,user_id,kind,operation_key,outcome,units,subscription_id,
    allowance_category,reserved_units,reserved_cost,runtime_ai) values(${scope},'email_draft','forged','pending',0,${sub},
    'ai',0,0,'{"workflow":"outreach.generate","provider":"ollama","model":"fixture","promptVersion":"1"}');`);
  await run(`insert into usage_events(startup_id,user_id,kind,operation_key,outcome,units) values(${scope},'email_draft','plain','pending',0);`);
  await rejected(`update usage_events set subscription_id=${sub},allowance_category='ai',reserved_units=0,
    reserved_cost=0,runtime_ai='{"workflow":"outreach.generate"}',outcome='confirmed' ${where('plain')};`);
  assert.equal(await run(`select count(*) from usage_events where startup_id=${sid} and allowance_category='ai';`),'0');
  if(database==='upgrade_test'){
    assert.equal(await run(`select count(*)=3 and bool_and(ai_request_hash is null and
      claim_ai_execution(startup_id,user_id,operation_key,'outreach.generate','1','fixture',
        repeat('a',64),repeat('b',32)) @> jsonb_build_object('state','legacy','status','duplicate','outcome',outcome))
      from usage_events where operation_key like 'legacy-%';`),'t');
    const prior="from usage_events where operation_key='legacy-uncertain'";
    const historical=await run("select to_jsonb(usage_events) "+prior);
    await rejected(`select settle_allowance(startup_id,user_id,operation_key,'confirmed',0,0) ${prior};`);
    await rejected(`select settle_ai_execution(startup_id,user_id,operation_key,'confirmed',runtime_ai->'receipt') ${prior};`);
    await rejected("update usage_events set outcome='confirmed' where operation_key='legacy-uncertain';");
    await rejected("delete from usage_events where operation_key='legacy-uncertain';");
    assert.equal(await run("select to_jsonb(usage_events) "+prior),historical);
    // Only the migration owner can reconcile a real legacy row. Roll back the probe.
    assert.equal(await query(`begin; select settle_ai_execution(startup_id,user_id,operation_key,'confirmed',
      runtime_ai->'receipt') ${prior}; rollback;`),'settled');
    assert.equal(await run("select to_jsonb(usage_events) "+prior),historical);
  }
  console.log('PASS',database,'legacy RPC, allowance and direct role bypasses blocked');
  const b2=await get('b2-completion-race');
  assert.equal(await run(dispatch('b2-completion-race',b2.token)),'dispatching');
  const completion=`select complete_ai_execution(${scope},'b2-completion-race','${b2.token}',${receipt},'{"draft":"race"}');`;
  await race('B2 atomic completion',completion,completion,['settled','duplicate']);
  assert.equal(await query(`select count(*)=1 and bool_and(r.result='{"draft":"race"}'::jsonb and u.outcome='confirmed' and u.subscription_id=${sub} and u.runtime_ai->'receipt'=${receipt}::jsonb) from ai_execution_results r join usage_events u on u.id=r.execution_id where u.id=${b2.executionId};`),'t');
  for(const role of ['anon','authenticated','service_role']) {
    for(const statement of [`insert into ai_execution_results(execution_id,result) values(${b2.executionId},'{}')`,`update ai_execution_results set result='{}' where execution_id=${b2.executionId}`,`delete from ai_execution_results where execution_id=${b2.executionId}`]) {
      await assert.rejects(query(`set role ${role}; ${statement};`),/permission denied/);
    }
  }
  console.log('PASS',database,'B2 concurrent result and accounting, direct mutation denied');
  // Race an authorized reader against atomic completion on a separate execution.
  const recoveryOp='b2-recovery-race';
  const recoveryClaim=await get(recoveryOp);
  assert.equal(await run(dispatch(recoveryOp,recoveryClaim.token)),'dispatching');
  const recover=`retrieve_ai_execution_result(${scope},'${recoveryOp}',${recoveryClaim.executionId},'outreach.generate','1','fixture',repeat('a',64))`;
  const finish=`select complete_ai_execution(${scope},'${recoveryOp}','${recoveryClaim.token}',${receipt},'{"draft":"recovery"}');`;
  await race('B2 completion versus retrieval',finish,`select ${recover}->>'status';`,['settled','completed']);
  const before=await row(recoveryOp);
  const expected={status:'completed',executionId:recoveryClaim.executionId,result:{draft:'recovery'},receipt:JSON.parse(receipt.slice(1,-1)),traceId:'b'.repeat(32)};
  const readers=await Promise.all(Array.from({length:4},()=>run(`select ${recover};`)));
  for(const reader of readers) assert.deepEqual(JSON.parse(reader),expected);
  assert.equal(await row(recoveryOp),before);
  assert.equal(await query(`select count(*) from ai_execution_results where execution_id=${recoveryClaim.executionId};`),'1');
  console.log('PASS',database,'B2 P04 concurrent recovery returns one immutable result without accounting mutation');


  await discoveryRaces({run,query,race,sid,actor,id});
  await bindingLockRaces({run,race,id,query});
  await bindingLockRaces({run,race,id,query,applicationRace:true});
  await bindingLockRaces({run,race,id,query,applicationRace:true,manualEdit:true});

  for(const fence of ['mailbox','reply','bounce','opt-out','suppression'])
    await bindingLockRaces({run,race,id,query,applicationRace:true,fence});

  await bindingLockRaces({run,race,id,query,applicationRace:true,renewal:true});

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

  const evidence=await get('measured');
  assert.equal(await run(dispatch('measured',evidence.token)),'dispatching');
  const report=(state,counts)=>settle('measured',evidence.token,state).replace(receipt,"'"+JSON.stringify(counts)+"'");
  const partial={inputTokens:1,outputTokens:null,totalTokens:null,latencyMs:4};
  const complete={...partial,outputTokens:2,totalTokens:3};
  const initial=report('uncertain',partial);
  assert.equal(await run(initial),'settled');
  const held=await row('measured');
  assert.equal(await run(initial),'duplicate');
  assert.equal(await row('measured'),held);
  assert.equal(await run(report('uncertain',complete)),'settled');
  const enriched=await row('measured');
  assert.deepEqual(JSON.parse(enriched).runtime_ai.receipt,complete);
  for(const change of [partial,{...complete,inputTokens:null,totalTokens:null},
    {...complete,latencyMs:null},{...complete,inputTokens:2,totalTokens:4},
    {...complete,outputTokens:3,totalTokens:4},{...complete,latencyMs:5}]){
    for(const state of ['uncertain','confirmed','failed']){
      await rejected(report(state,change),/Conflicting AI measurement/);
      assert.equal(await row('measured'),enriched);
    }
  }
  await rejected(`update usage_events set cost_inr=8 ${where('measured')};`);
  assert.equal(await row('measured'),enriched);
  assert.equal(await run(report('confirmed',complete)),'settled');
  await rejected(report('confirmed',partial),/Receipt already settled/);
  const conflict=await get('concurrent');
  assert.equal(await run(dispatch('concurrent',conflict.token)),'dispatching');
  const conflicting=settle('concurrent',conflict.token,'confirmed').replace('"outputTokens":2,"totalTokens":3','"outputTokens":3,"totalTokens":4');
  await race('conflicting measured receipts',settle('concurrent',conflict.token,'uncertain'),
    `do $$ begin ${conflicting.replace('select ','perform ')}
      raise exception 'conflict accepted';
    exception when check_violation then if sqlerrm<>'Conflicting AI measurement' then raise; end if; end $$; select 'rejected';`,
    ['settled','rejected']);
  const retained=JSON.parse(await row('concurrent'));
  assert.equal(retained.outcome,'uncertain');
  assert.deepEqual(retained.runtime_ai.receipt,complete);
  console.log('PASS',database,'idempotent replay, compatible enrichment, rejected measurements and terminal protection');

  const expired=await get('expired-owner');
  await query(`update usage_events set ai_claimed_at=now()-interval '61 seconds' ${where('expired-owner')};`);
  const pending=await row('expired-owner');
  const cancelled=await get('cancelled');
  await run(`update startups set status='suspended' where id=${sid};`);
  assert.equal(await run(dispatch('expired-owner',expired.token)),'denied');
  assert.equal(await row('expired-owner'),pending);
  console.log('PASS',database,'expired owner cannot fail reservation under suspended entitlement');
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

// Force expiry only in the replacement transaction. claim_discovery rotates the
// real lease. The dispatch transaction must serialize on that same job row.
async function discoveryRaces({run,query,race,sid,actor,id}) {
  const iid=id();
  await run(`update startups set setup_complete=true,onboarding_completed_at=now(),product='Test',problem_solved='Time' where id=${sid};
    insert into icps(id,startup_id,industries,roles,company_size,geography,pain_points,target_company_types)
    values(${iid},${sid},array['IT'],array['Owner'],'11-50','India','Time','B2B');
    select founder_manage_icp(${sid},${actor},${iid},null,updated_at) from icps where id=${iid};`);
  for (const [managed,replaceFirst,domainRace] of [[false,true],[false,false],[true,true],[true,false],[true,false,true]]) {
    const job=id(),lease=id(),pid=id(),domain=randomUUID()+'.example';
    const op='fit:'+await run(`
      insert into discovery_jobs(id,startup_id,founder_id,icp_id,revision,status,criteria_snapshot,request_key,
        requested_count,effective_count,lease_token,lease_until)
      select ${job},${sid},${actor},id,approved_at,'qualifying','{"product":"Test","problem":"Time"}',
        ${job},25,25,${lease},clock_timestamp()+interval '90 seconds' from icps where id=${iid};
      insert into prospects(id,startup_id,company,domain) values(${pid},${sid},'Fixture','${domain}');
      insert into prospect_icps(startup_id,prospect_id,icp_id) values(${sid},${pid},${iid});
      insert into discovery_items(startup_id,job_id,prospect_id,company_type,observation)
        values(${sid},${job},${pid},'B2B','{"domain":"${domain}","industry":"IT","location":"India","size":"11-50","description":"Example"}');
      select begin_fit_evaluation(${sid},${actor},${pid},${iid},${job},${lease}||':'||${pid})->>'evaluationId';`);
    const claim=`claim_ai_execution(${sid},${actor},'${op}','intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32))`;
    let grant;
    if(managed) {
      const prepare=`prepare_ai_application(${sid},${actor},'${op}','fit','intelligence.icp_fit','1','fixture',
        repeat('a',64),'{"evaluationId":"${op.slice(4)}"}','{}',true,${lease})`;
      await assert.rejects(run(`select ${prepare.replace(lease,id())};`),/Lease lost/);
      const register=`select ${prepare} is not null;`;
      await race('B3 concurrent intent',register,register,['t','t']);
      const app=await run(`select ${prepare};`);
      grant=await race('B3 concurrent execution binding',`select ${claim};`,`select ${claim}->>'status';`,['claimed','duplicate'],true);
      const read=`select read_ai_application(${sid},${actor},'${app}','${op}');`;
      const binding={applicationId:app,state:'bound',executionId:grant.executionId};
      assert.deepEqual(JSON.parse(await run(read)),binding);
      assert.equal(await query(`select count(*) from ai_business_applications where startup_id=${sid} and operation_key='${op}'
          and execution_id=${grant.executionId};`),'1');
      // Crash between claim and dispatch: reclaim the same execution, never rebind it.
      await query(`update usage_events set ai_claimed_at=clock_timestamp()-interval '61 seconds' where id=${grant.executionId};`);
      const prior=grant;
      grant=JSON.parse(await run(`select ${claim};`));
      assert.equal(grant.status,'claimed');
      assert.notEqual(grant.token,prior.token);
      assert.deepEqual(JSON.parse(await run(read)),binding);
      assert.equal(await run(`select dispatch_ai_execution(${sid},${actor},'${op}','${prior.token}');`),'denied');
    } else {
      await assert.rejects(run(`select ${claim};`),/Fit intent required/);
      await run(`select prepare_ai_application(${sid},${actor},'${op}','fit','intelligence.icp_fit','1','fixture',
        repeat('a',64),'{"evaluationId":"${op.slice(4)}"}','{}',true,${lease});`);
      grant=JSON.parse(await run(`select ${claim};`));
    }
    assert.equal(grant.status,'claimed');
    const send=`select dispatch_ai_execution(${sid},${actor},'${op}','${grant.token}');`;
    const replace=`update discovery_jobs set lease_until=clock_timestamp()-interval '1 second' where id=${job};
      select claim_discovery()->>'id'=${job};`;
    if(replaceFirst) await race((managed?'B3 ':'')+'job replacement before dispatch',replace,send,['t','denied']);
    else await race((managed?'B3 ':'')+'dispatch before job replacement',send,replace,['dispatching','t']);
    assert.equal(await run(`select lease_token<>${lease} from discovery_jobs where id=${job};`),'t');
    assert.equal(await run(send),'denied');
    assert.equal(await run(`select ai_dispatched_at is not null from usage_events where startup_id=${sid} and operation_key='${op}';`),replaceFirst?'f':'t');
    if(!replaceFirst){
      const eid=op.slice(4);
      const scope=`${sid},${actor}`;
      const receipt='{"inputTokens":10,"outputTokens":5,"totalTokens":15,"latencyMs":25}';
      const current=await run(`select lease_token from discovery_jobs where id=${job};`);
      const recover=`select recover_discovery_fit(${scope},${job},'${current}');`;
      assert.equal(await run(recover),'');
      assert.equal(await run(`select complete_ai_execution(${scope},'${op}','${grant.token}','${receipt}','{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}');`),'settled');
      const apply=`select apply_fit_application(${scope},'${eid}','${current}',${grant.executionId});`;
      await assert.rejects(run(apply.replace(`'${current}'`,lease)),/Lease lost/);
      await assert.rejects(run(apply.replace(`,${grant.executionId});`,',-1);')),/Invalid fit execution/);
      await assert.rejects(run(`select finish_fit_evaluation(${scope},'${eid}','{"status":"fit_passed","fitScore":100,"aiReceipt":{"operationKey":"${op}"}}');`),/Managed AI application required/);
      await assert.rejects(run(`update prospect_evaluations set status='qualified' where id='${eid}';`),/permission denied/);
      await assert.rejects(run(`select reserve_allowance(${scope},'qualified:'||${pid},'qualified',1,0);`),/Qualification application required/);
      // Change only the source or eligibility in a transaction that aborts.
      await assert.rejects(query(`begin; update discovery_items set company_type='Changed' where job_id=${job} and prospect_id=${pid};
        set local role service_role; ${apply} commit;`),/Stale business source/);
      await assert.rejects(query(`begin; update discovery_items set observed_at=now()-interval '31 days' where job_id=${job} and prospect_id=${pid};
        set local role service_role; ${apply} commit;`),/Invalid observation/);
      await assert.rejects(query(`begin; update icps set industries=array['Changed'] where id=${iid};
        set local role service_role; ${apply} commit;`),/Stale ICP/);
      await assert.rejects(run(`begin; insert into hunter_suppressions values('${domain}'); ${apply} rollback;`),
        e=>/Invalid business context/.test(e.stderr));
      const history=()=>query(`select to_jsonb(u) from usage_events u where id=${grant.executionId};`);
      const original=await history();
      await assert.rejects(query(`begin;
        create function pg_temp.reject_marker() returns trigger language plpgsql as $$ begin raise exception 'Injected marker fault'; end $$;
        create trigger reject_marker before update on ai_business_applications for each row execute function pg_temp.reject_marker();
        set local role service_role; ${recover} commit;`),error=>/ERROR:\s+Injected marker fault/.test(error.stderr));
      assert.equal(await query(`select a.state='bound' and e.status='fit_processing' and not exists(
        select from usage_events where startup_id=${sid} and operation_key='qualified:'||${pid})
        from prospect_evaluations e join ai_business_applications a on a.evaluation_id=e.id where e.id='${eid}';`),'t');
      if(domainRace){
        await race('P06 fit application before global suppression',recover,
          `insert into hunter_suppressions values('${domain}') returning 'suppressed';`,['qualified','suppressed']);
      }else await race('B3 concurrent fit recovery',recover,recover,['qualified','qualified']);
      assert.equal(await run(apply),'qualified');
      if(domainRace)await run(`delete from hunter_suppressions where domain='${domain}';`);
      assert.equal(await run(recover),'');
      assert.equal(await history(),original);
      await assert.rejects(run(`delete from usage_events where startup_id=${sid} and operation_key='qualified:'||${pid};`),/Qualification application required/);
      assert.equal(await query(`select a.state='applied' and e.status='qualified' and e.exact_fit_score=96 and e.confidence=85
        and e.reason='Model rationale' and e.evidence='["company_description","founder_offering"]'::jsonb
        and (select count(*) from usage_events where startup_id=${sid} and operation_key='qualified:'||${pid}
         and outcome='confirmed' and units=1)=1
        from prospect_evaluations e join ai_business_applications a on a.evaluation_id=e.id where e.id='${eid}';`),'t');
      console.log('PASS B3 stale worker, forged result, rollback, exact recovered score and single charge');
    }
    await run(`update discovery_jobs set status='paused' where id=${job};`);
  }
}

// Only the existing SQL lock paths run here. There is no Gmail client or worker.
async function bindingLockRaces({run,race,id,query,applicationRace=false,manualEdit=false,fence=null,renewal=false}) {
  const sid=id(), actor=id(), pid=id(), oid=id(), seq=id(), mid=id(), rid=id();
  const scope=sid+','+actor;
  // Only the fixture owner can seed a historical revision and its sequence pointer.
  await query(`
    insert into startups(id,company_name,setup_complete,onboarding_completed_at) values(${sid},'B3',true,now());
    insert into users(id,startup_id,name,email,password_hash) values(${actor},${sid},'Fixture',${actor}||'@example.invalid','unused');
    insert into subscriptions(startup_id,plan_code,ends_at) values(${sid},'trial',now()+interval '1 day');
    insert into prospects(id,startup_id,company,domain) values(${pid},${sid},'B3','b3.invalid');
    insert into decision_makers(startup_id,prospect_id,name,email,position) values(${sid},${pid},'Fixture','owner@b3.invalid','Owner');
    insert into outreach(id,startup_id,prospect_id,status,draft_provider) values(${oid},${sid},${pid},'sent','ollama');
    insert into mail_messages(id,startup_id,request_key,outreach_id,sender,recipient,subject,body,thread_id,gmail_id,tracking_token,submission)
      values(${mid},${sid},'outreach:'||${oid},${oid},'sender@example.invalid','owner@b3.invalid','Subject','Sent','thread','gmail',gen_random_uuid(),'SUBMITTED');
    insert into mailbox_connections(startup_id,provider,email,connected) values(${sid},'google','sender@example.invalid',true);
    insert into outreach_draft_revisions(id,startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash)
      select ${rid},${sid},${oid},1,1,'Subject','owner@b3.invalid','Fixture','fixture' where ${fence!=='pauseEmpty'};
    insert into followup_sequences(id,startup_id,outreach_id,original_id,original_sent_at,status,first_body,final_body,revision_id,approved)
      values(${seq},${sid},${oid},${mid},now(),'due','Fixture','',${fence==='pauseEmpty'?'null':rid},false);
  `);
  const key=randomUUID(),op='followup-draft:'+seq.slice(1,-1)+':'+key;
  const prep=`prepare_ai_application(${scope},'${op}','followup','outreach.generate','1','fixture',repeat('a',64),
    jsonb_build_object('requestId','${key}','sequenceId',${seq},'stage',1,'revisionId',${fence==='pauseEmpty'?'null':rid}),'{"callToAction":"reply"}')`;
  if(fence==='lostSettlement'||fence==='pricedRecovery'){
    const {runFollowupGeneration}=await import('../src/modules/followups/generation.js');
    const {draftEngine}=await import('../src/ai/runtime/outreach.js');
    const {generateFollowup}=await import('../../frontend/src/lib/followupRequest.js');
    const user={startupId:sid.slice(1,-1),id:actor.slice(1,-1)};
    const row={id:seq.slice(1,-1),stage:1,revision_id:rid.slice(1,-1),generation_epoch:0,
      generationScope:{workspace:user.startupId,founder:user.id}};
    const cache=new Map(),storage={getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
    await run(`update startups set product='Fixture' where id=${sid};`);
    let calls=0,lost=0,reads=0,effect,requestId;
    const paid=fence==='pricedRecovery';
    const {configuredProvider}=await import('../src/ai/runtime/engine.js');
    const provider=paid?configuredProvider({env:{NODE_ENV:'test',AI_PROVIDER:'openai',OPENAI_MODEL:'fixture',
      OPENAI_CONTEXT_BOUND:'400',OPENAI_MAX_COMPLETION_TOKENS:'100',OPENAI_TEMPERATURE:'0',
      AI_PRICE_VERSION:'synthetic',OPENAI_API_KEY:'fixture'},fetcher:async()=>{
        calls++;
        return Response.json({model:'fixture',choices:[{finish_reason:'stop',message:{content:JSON.stringify(followupVectors[0][1])}}],
          usage:{prompt_tokens:2,completion_tokens:5,total_tokens:7,prompt_tokens_details:{cached_tokens:1}}});
      }}):{name:'ollama',model:'fixture',generate:async()=>{
      calls++;
      return {provider:'ollama',model:'fixture',content:followupVectors[0][1],usage:{inputTokens:2,outputTokens:5}};
    }};
    const literal=v=>v==null?'null':"'"+(typeof v==='object'?JSON.stringify(v):String(v)).replaceAll("'","''")+"'";

    const db={async rpc(name,args){
      if(name==='read_ai_application'&&args.execution_id){reads++;throw Error('Read offline');}
      const params=Object.entries(args).map(([k,v])=>k+'=>'+literal(v)).join(',');
      const data=JSON.parse(await run(`select to_jsonb(public.${name}(${params}));`));
      if(name==='complete_ai_execution'){lost++;throw Error('Lost commit acknowledgement');}
      return {data};
    }};
    const send=engineFactory=>async payload=>{
      requestId??=payload.requestId;
      assert.equal(payload.requestId,requestId);
      effect=await runFollowupGeneration(db,user,{sequenceId:row.id,...payload},
        {engineFactory,HttpError:Error,adapters:{provider,observability:{record:async()=>true}}});
      return {action:'generate'};
    };
    await assert.rejects(generateFollowup(row,1,send(draftEngine),storage),/503/);
    assert.deepEqual([calls,lost,reads,cache.size],[1,1,1,1]);
    const proof=`select count(*)=1 and bool_and(u.outcome='confirmed' and u.runtime_ai->'receipt' @> '{"inputTokens":2,"outputTokens":5,"totalTokens":7}'::jsonb and a.state=`;
    const join=` from usage_events u left join ai_business_applications a on a.execution_id=u.id where u.startup_id=${sid} and u.allowance_category='ai';`;
    assert.equal(await query(proof+"'bound')"+join),'t');
    await generateFollowup(structuredClone(row),1,send(()=>assert.fail('redispatch')),storage);
    assert.equal(cache.size,0);
    assert.equal(effect.status,'applied');
    assert.equal(await query(proof+`'applied' and a.effect_revision_id='${effect.revisionId}')`+join),'t');
    assert.equal(await query(`select count(*)=2 and count(*) filter(where revision=2 and body='Text')=1 from outreach_draft_revisions where outreach_id=${oid};`),'t');
    assert.equal(calls,1);
    if(paid){
      assert.equal(await query(`select cost_inr=22.50 and runtime_ai#>>'{pricing,version}'='synthetic' from usage_events where startup_id=${sid};`),'t');
      console.log('PASS C paid fixture atomic recovery, cached input and original pricing');
    }
    console.log('PASS A01 A05 lost settlement, reload, one measured execution and one applied revision');
    return;
  }
  if(applicationRace){
    const app=await run(`select ${prep};`);
    const c=JSON.parse(await run(`select claim_ai_execution(${scope},'${op}','outreach.generate','1','fixture',repeat('a',64),repeat('b',32));`));
    assert.equal(c.status,'claimed');
    assert.equal(await run(`select dispatch_ai_execution(${scope},'${op}','${c.token}');`),'dispatching');
    assert.equal(await run(`select complete_ai_execution(${scope},'${op}','${c.token}',
      '{"inputTokens":2,"outputTokens":5,"totalTokens":7,"latencyMs":42}',
      '{"subject":"Fixture","body":"H02 draft","personalizationReason":"Fixture","evidenceReferences":[],"callToAction":"reply","warnings":[]}');`),'settled');
    const snapshot=`select jsonb_build_array(to_jsonb(u),to_jsonb(r)) from usage_events u join ai_execution_results r on r.execution_id=u.id where u.id=${c.executionId};`;
    const before=await query(snapshot);
    assert.ok(before);
    const apply=`apply_followup_application(${scope},'${app}',${c.executionId})`;
    if(fence?.endsWith('Race')){
      const tenant=fence==='tenantRace';
      if(tenant)await run(`insert into outreach_restrictions(startup_id,domain,state) values(${sid},'b3.invalid','contacted');`);
      const write=tenant?`update outreach_restrictions set state='suppressed' where startup_id=${sid};`:
        "insert into hunter_suppressions values('b3.invalid') on conflict do nothing;";
      const clear=tenant?`update outreach_restrictions set state='contacted' where startup_id=${sid};`:
        "delete from hunter_suppressions where domain='b3.invalid';";
      await Promise.all([
        run(`begin; ${write} select pg_advisory_xact_lock(31887); select pg_sleep(1.5); commit;`),
        assert.rejects(run(`do $$ begin for i in 1..300 loop exit when exists(select from pg_locks where locktype='advisory' and objid=31887 and granted); perform pg_sleep(0.01); end loop; end $$;
          select ${apply};`),/Suppression busy/)
      ]);
      await assert.rejects(run(`select ${apply};`),/Invalid follow-up (context|recipient)/);
      await run(clear);
      await race('A04 '+fence,`select ${apply}->>'status';`,write+" select 'suppressed';",['applied','suppressed']);
      await run(clear);
      assert.equal(await query(snapshot),before);
      return;
    }
    if(fence?.startsWith('pause')){
      const action=name=>run(`select followup_action(${scope},${seq},'${name}',jsonb_build_object('stage',1,'revisionId',revision_id)) from followup_sequences where id=${seq};`);
      if(fence==='pauseApproved')assert.equal(await action('approve'),'approve');
      assert.equal(await action('pause'),'pause');
      assert.equal(await action('resume'),'resume');
      await run(`update followup_sequences set status='due' where id=${seq};`);
      await assert.rejects(run(`select ${apply};`),/Stale follow-up|Invalid business context/);
      assert.equal(await query(`select generation_epoch>0 and not approved and send_revision is null and
        ${fence==='pauseEmpty'?'revision_id is null':'exists(select from outreach_draft_revisions where id=s.revision_id and approved_at is null and body=\'Fixture\')'}
        from followup_sequences s where id=${seq};`),'t');
      assert.equal(await run(`select followup_generation(${scope},${seq},1,revision_id,gen_random_uuid(),false)->>'status' from followup_sequences where id=${seq};`),'generate');
      assert.equal(await query(snapshot),before);
      console.log('PASS A02',fence);
      return;
    }
    if(['rotate','replaceSame','reconnect'].includes(fence)){
      const change=`update mailbox_connections set email='sender@example.invalid',connected=true where startup_id=${sid};`;
      if(fence==='rotate'){
        const payload=JSON.stringify({expected_cipher:'fixture',cipher:'rotated',operation:randomUUID()});
        await run(`update mailbox_connections set gmail_refresh_cipher='fixture' where startup_id=${sid};`);
        for(const name of ['refresh','rotate'])assert.equal(await run(`select gmail_mailbox_transition(${sid},'${name}','${payload}');`),'t');
        const applied=await run(`select ${apply};`);
        assert.equal(JSON.parse(applied).status,'applied');
        await run(change);
        assert.equal(await run(`select ${apply};`),applied);
      }else{
        if(fence==='reconnect')assert.equal(await run(`select gmail_mailbox_transition(${sid},'disconnect');`),'t');
        await run(change);
        await assert.rejects(run(`select ${apply};`),/Stale follow-up/);
      }
      assert.equal(await query(snapshot),before);
      console.log('PASS A03',fence);
      return;
    }
    if(renewal){
      const lookup=`followup_generation(${scope},${seq},1,${rid},'${key}',false)`;
      const originalPeriod=await query(`select subscription_id from usage_events where id=${c.executionId};`);
      const initial=JSON.parse(await run(`select ${lookup};`));
      assert.equal(initial.status,'recover');
      assert.equal(initial.recoveryPeriod,null);
      await run(`update subscriptions set status='expired',started_at=now()-interval '2 days',ends_at=now()-interval '1 day' where id='${originalPeriod}';`);
      await assert.rejects(run(`select ${lookup};`),/SUBSCRIPTION_REQUIRED/);
      await assert.rejects(run(`select ${apply};`),/SUBSCRIPTION_REQUIRED/);
      const renewed=await query(`insert into subscriptions(startup_id,plan_code,status,ends_at) values(${sid},'starter','active',now()+interval '1 month') returning id;`);
      const recovery=JSON.parse(await run(`select ${lookup};`));
      assert.deepEqual(recovery,{status:'recover',applicationId:app,executionId:String(c.executionId),recoveryPeriod:renewed});
      await assert.rejects(run(`select ${apply};`),/SUBSCRIPTION_REQUIRED/);
      assert.equal(await query(`select count(*)=1 from outreach_draft_revisions where outreach_id=${oid} and stage=1;`),'t');
      assert.equal(await query(snapshot),before);
      const explicit=`apply_followup_application(${scope},'${app}',${c.executionId},'${renewed}')`;
      const effect=JSON.parse(await run(`select ${explicit};`));
      assert.equal(effect.status,'applied');
      assert.deepEqual(JSON.parse(await run(`select ${explicit};`)),effect);
      assert.deepEqual(JSON.parse(await run(`select ${lookup};`)),effect);
      assert.equal(await query(`select count(*)=2 and count(*) filter(where id='${effect.revisionId}' and body='H02 draft')=1 from outreach_draft_revisions where outreach_id=${oid} and stage=1;`),'t');
      assert.equal(await query(snapshot),before);
      assert.equal(await query(`select count(*)=1 and bool_and(subscription_id='${originalPeriod}') from usage_events where startup_id=${sid} and allowance_category='ai';`),'t');
      console.log('PASS P05 H05 expiry, explicit renewal and original-period accounting');
      return;
    }
    if(fence){
      const mutations={
        mailbox:`update mailbox_connections set email='replacement@example.invalid' where startup_id=${sid} returning email;`,
        reply:`insert into mail_observations(message_id,event_key,kind) values(${mid},'h04','REPLIED') returning kind;`,
        bounce:`insert into mail_observations(message_id,event_key,kind) values(${mid},'h04','BOUNCED') returning kind;`,
        'opt-out':`update prospects set ui=coalesce(ui,'{}'::jsonb)||'{"unsubscribed":true}'::jsonb where id=${pid} returning ui->>'unsubscribed';`,
        suppression:`insert into outreach_restrictions(startup_id,domain,outreach_id,state) values(${sid},'b3.invalid',${oid},'suppressed') returning state;`
      };
      const expected={mailbox:'replacement@example.invalid',reply:'REPLIED',bounce:'BOUNCED','opt-out':'true',suppression:'suppressed'};
      assert.equal(await query(mutations[fence]),expected[fence]);
      const business=`select jsonb_build_array(to_jsonb(s),(select jsonb_agg(to_jsonb(r) order by r.revision) from outreach_draft_revisions r where r.outreach_id=${oid} and r.stage=1)) from followup_sequences s where s.id=${seq};`;
      const fenced=await query(business);
      assert.ok(fenced);
      for(let attempt=0;attempt<2;attempt++){
        await assert.rejects(run(`select ${apply};`),/Invalid business context|Invalid follow-up (mailbox|recipient|context|state)|Stale follow-up/);
        assert.equal(await query(business),fenced);
        assert.equal(await query(snapshot),before);
        assert.equal(await query(`select count(*)=1 from ai_business_applications where id='${app}' and execution_id=${c.executionId} and state='bound' and effect_revision_id is null;`),'t');
        assert.equal(await query(`select count(*)=1 from outreach_draft_revisions where outreach_id=${oid} and stage=1;`),'t');
        assert.equal(await query(`select count(*)=1 from usage_events where startup_id=${sid} and allowance_category='ai';`),'t');
      }
      console.log('PASS P05 H04 application fence:',fence);
      return;
    }
    if(manualEdit){
      assert.equal(await run(`select followup_action(${scope},${seq},'edit',jsonb_build_object('stage',1,'revisionId',${rid},'body','Founder manual edit'));`),'edit');
      const business=`select jsonb_build_array(to_jsonb(s), (select jsonb_agg(to_jsonb(r) order by r.revision) from outreach_draft_revisions r where r.outreach_id=${oid} and r.stage=1)) from followup_sequences s where s.id=${seq};`;
      const edited=await query(business);
      assert.equal(await query(`select count(*)=2 and count(*) filter(where revision=2 and body='Founder manual edit')=1 from outreach_draft_revisions where outreach_id=${oid} and stage=1;`),'t');
      assert.equal(await query(`select first_body='Founder manual edit' and not approved and send_revision is null from followup_sequences where id=${seq};`),'t');
      for(let attempt=0;attempt<2;attempt++){
        await assert.rejects(run(`select ${apply};`),/Invalid business context|Stale follow-up/);
        assert.equal(await query(business),edited);
        assert.equal(await query(snapshot),before);
        assert.equal(await query(`select count(*)=1 from ai_business_applications where id='${app}' and execution_id=${c.executionId} and state='bound' and effect_revision_id is null;`),'t');
        assert.equal(await query(`select count(*)=1 from usage_events where startup_id=${sid} and allowance_category='ai';`),'t');
      }
      console.log('PASS P05 H03 manual edit preserved across stale application and replay');
      return;
    }
    await race('P05 H02 concurrent follow-up application',`select ${apply}->>'status';`,`select ${apply}->>'status';`,['applied','applied']);
    const effect=JSON.parse(await run(`select ${apply};`));
    assert.equal(effect.status,'applied');
    assert.equal(await query(`select count(*)=2 and count(*) filter(where id='${effect.revisionId}' and revision=2 and body='H02 draft')=1 from outreach_draft_revisions where outreach_id=${oid} and stage=1;`),'t');
    assert.equal(await query(`select revision_id='${effect.revisionId}' and first_body='H02 draft' and not approved and send_revision is null from followup_sequences where id=${seq};`),'t');
    assert.equal(await query(`select count(*)=1 from ai_business_applications where id='${app}' and execution_id=${c.executionId} and state='applied' and effect_revision_id='${effect.revisionId}';`),'t');
    assert.equal(await query(snapshot),before);
    assert.equal(await query(`select count(*)=1 from usage_events where startup_id=${sid} and allowance_category='ai';`),'t');
    console.log('PASS P05 H02 single durable effect and unchanged accounting');
    return;
  }
  await race('B3 intent before delivery reservation',`select ${prep} is not null;`,
    `do $$ begin assert followup_action(${scope},${seq},'approve',jsonb_build_object('stage',1,'revisionId',${rid}))='approve'; end $$;
    select followup_action(${scope},${seq},'send',jsonb_build_object('stage',1,'revisionId',${rid},'estimate',0,'confirm',true));`,['t','send']);
  const claim=`claim_ai_execution(${scope},'${op}','outreach.generate','1','fixture',repeat('a',64),repeat('b',32))`;
  const blocked=`do $$ begin perform ${claim}; raise exception 'Ineligible claim';
    exception when invalid_parameter_value then if sqlerrm<>'Invalid business context' then raise; end if; end $$; select 'blocked';`;
  await race('B3 reply trigger before binding',
    `insert into mail_observations(message_id,event_key,kind) values(${mid},'b3','REPLIED') returning kind;`,
    blocked,['REPLIED','blocked']);
  assert.equal(await run(`select status='replied' and send_revision is null from followup_sequences where id=${seq};`),'t');
  assert.equal(await run(`select outcome='failed' and units=0 from usage_events where startup_id=${sid} and operation_key='mail:'||${rid};`),'t');
  await race('B3 trial cancellation before binding',`select (cancel_founder_subscription(${scope})).status;`,
    `select ${claim}->>'status';`,['cancelled','SUBSCRIPTION_REQUIRED']);
  assert.equal(await run(`select count(*) from usage_events where startup_id=${sid} and allowance_category='ai';`),'0');
}
