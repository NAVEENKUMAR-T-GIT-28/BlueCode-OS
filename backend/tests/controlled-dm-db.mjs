// Only called after discovery-db verifies the disposable PostgreSQL data directory.
import assert from 'node:assert/strict';
import {receive} from '../src/modules/prospects/services/discovery-worker.js';
import {randomUUID} from 'node:crypto';
export async function verifyControlledDM({run,query,database}){
 await verifyCapacity({query,run,database});
 const signature='public.controlled_domain_search(uuid,uuid,uuid,uuid,text,jsonb,uuid,jsonb)';
 assert.equal(await query(`select has_function_privilege('service_role','${signature}','EXECUTE') and not has_function_privilege('anon','${signature}','EXECUTE') and not has_function_privilege('authenticated','${signature}','EXECUTE');`),'t');
 const sid=randomUUID(),actor=randomUUID(),iid=randomUUID(),jid=randomUUID();
 await query(`
 insert into startups(id,company_name,setup_complete,onboarding_completed_at,product,problem_solved)
 values('${sid}','Lookup fixture',true,now(),'Synthetic','Test only');
 insert into users(id,startup_id,name,email,password_hash) values('${actor}','${sid}','Test','${sid}@example.invalid','unused');
 insert into subscriptions(startup_id,plan_code,ends_at) values('${sid}','trial',now()+interval '1 day');
 insert into icps(id,startup_id,industries,roles,geography,company_size,target_company_types,pain_points)
 values('${iid}','${sid}',array['Software'],array['CEO','Founder','HR Manager','CTO'],'India','11-50','privately held','Synthetic');
 select founder_manage_icp('${sid}','${actor}','${iid}',null,updated_at) from icps where id='${iid}';
 insert into discovery_jobs(id,startup_id,founder_id,icp_id,revision,status,request_key,requested_count,effective_count,criteria_snapshot)
 select '${jid}','${sid}','${actor}',id,approved_at-interval '1 day','partial','fixture',25,25,jsonb_build_object('icp',jsonb_set(to_jsonb(i),'{roles}', '["CTO"]'::jsonb)) from icps i where id='${iid}';
 `);
 const json=x=>"'"+JSON.stringify(x).replaceAll("'","''")+"'::jsonb";
 for(const scenario of ['confirmed','unknown','over','stale','suppressed','removed']){
   const pid=randomUUID(),eid=randomUUID(),domain=pid+'.example',op='hunter:dm:'+eid;
   await query(`
     insert into prospects(id,startup_id,company,domain) values('${pid}','${sid}','Fixture','${domain}');
     insert into prospect_icps(startup_id,prospect_id,icp_id) values('${sid}','${pid}','${iid}');
     insert into discovery_items(startup_id,job_id,prospect_id,observation) values('${sid}','${jid}','${pid}',${json({domain})});
     insert into prospect_evaluations(id,startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,scoring_version,prompt_version,mode,status,exact_fit_score,completed_at)
       select '${eid}','${sid}','${pid}',id,approved_at,${json({originalJob:jid})},'1','1','icp_fit_only','qualified',90,now() from icps where id='${iid}';
   `);
   const policy={rate:'1.25',unit:scenario==='confirmed'?'domain_search_credit':'fixture',maxInr:'1.25'};
   const call=(ticket,receipt)=>`select controlled_domain_search('${sid}','${actor}','${pid}','${eid}','${domain}',${json(policy)}${ticket?",'"+ticket+"',"+json(receipt):''});`;
   const lookup=async(...args)=>JSON.parse(await run(call(...args)));
   if(scenario==='confirmed'){
     const stale=await query(`begin;update icps set is_approved=false,approved_at=null where id='${iid}';set role service_role;${call()}rollback;`);
     assert.equal(JSON.parse(stale).status,'ineligible');
     assert.equal(JSON.parse(await query(`begin;update prospect_evaluations set status='insufficient_data' where id='${eid}';set role service_role;${call()}rollback;`)).status,'ineligible');
     for(const id of [actor,sid,pid,eid])await assert.rejects(run(call().replace(id,randomUUID())),/Denied/);
     assert.equal(JSON.parse(await run(call().replace(domain,'another.example'))).status,'ineligible');
     await assert.rejects(run(call().replaceAll('1.25','0')),/DM_COST_UNVERIFIED/);
   }
   if(scenario==='confirmed'){
     await assert.rejects(query(`begin;set role service_role;select reserve_allowance('${sid}','${actor}','hunter:probe:'||n,'dm',1,2.50) from generate_series(1,7) as n;${call()}commit;`),/HUNTER_CAPACITY_EXHAUSTED/);
     assert.equal(await query(`select count(*) from usage_events where startup_id='${sid}' and operation_key='${op}';`),'0');
   }
   const claims=await Promise.all([lookup(),lookup()]);
   assert.deepEqual(claims.map(x=>x.status).sort(),['reserved','uncertain']);
   const {ticket,roles}=claims.find(x=>x.status==='reserved');
   assert.deepEqual(roles,['CEO','Founder','HR Manager']);
   const receipt={op,state:'confirmed',http:200,unit:policy.unit,credits:'1',returned:3,items:
    ['CEO','CTO','HR Manager'].map((position,index)=>({name:'Fixture',position,email:index+'@'+(index===2?'other.example':domain),primary:index===0}))};
   if(scenario==='unknown')receipt.credits=null;
   if(scenario==='over')receipt.credits='2';
   if(scenario==='removed')Object.assign(receipt,{http:451,state:'failed',credits:'0'});
   if(scenario==='stale')await query(`update prospects set data_expires_at=now()-interval '1 hour' where id='${pid}';`);
   if(scenario==='suppressed')await query(`insert into hunter_suppressions(domain) values('${domain}');`);
   if(scenario==='confirmed'){
     // Use the real decoder and SQL settlement together, without a network or a second claim.
     for(const pool of ['credit','search','verification']){
       const body={data:{domain,emails:['CEO','Deputy CEO',null].map((position,i)=>({
         position,first_name:'Fixture',type:'personal',value:'candidate'+i+'@'+domain,confidence:95}))},
         meta:{results:35,limit:10,offset:0,params:{domain,type:'personal'}}};
       const normalized=await receive({kind:'domain-search',controlled:true,creditUnit:policy.unit,limit:10,domain,op},
         null,{roles},async()=>Response.json(body,{headers:{'X-Credits-Used':'1','X-Credits-Unit':pool}}),null,false);
       const output=await query(`begin;set role service_role;${call(ticket,normalized)}reset role;
         select outcome||'/'||state||'/'||units||'/'||coalesce(cost_inr::text,'unknown') from usage_events
         join hunter_credit_reservations using(startup_id,operation_key)
         where startup_id='${sid}' and operation_key='${op}';rollback;`);
       const [answer,ledger]=output.split(/\r?\n/);
       if(pool==='verification'){
         assert.deepEqual(JSON.parse(answer),{count:0,status:'uncertain',issue:'DM_UNIT_MISMATCH'});
         assert.equal(ledger,'uncertain/held/0/unknown');
       }else{
         assert.deepEqual(JSON.parse(answer),{count:1,status:'confirmed',issue:null,billingSource:'header',returned:3,available:35,approximate:null});
         assert.equal(ledger,'confirmed/spent/1/1.25');
       }
     }
     console.log('PASS',database,'Hunter v2 pools and mismatched-unit diagnostics through schema 46');
     for(const [source,credits,returned,items] of [['unmetered',null,3,receipt.items],['empty','0',0,[]],['header','0',3,receipt.items]]){
       const payload={...receipt,billingSource:source,credits,returned,available:returned?42:0,items};
       const output=await query(`begin;set role service_role;${call(ticket,payload)}reset role;
         select outcome||'/'||state from usage_events join hunter_credit_reservations using(startup_id,operation_key)
         where startup_id='${sid}' and operation_key='${op}';rollback;`);
       const [answer,ledger]=output.split(/\r?\n/);
       const row=JSON.parse(answer);
       assert.deepEqual([row.returned,row.available,row.count],[returned,payload.available,returned?1:0]);
       assert.equal(ledger,credits===null?'uncertain/held':'confirmed/released');
     }
     await assert.rejects(run(`select settle_allowance('${sid}','${actor}','${op}','confirmed',1,0);`),/Controlled Hunter receipt required/);
     await assert.rejects(run(`delete from hunter_requests where dm_evaluation='${eid}';`),/Controlled Hunter receipt required|permission denied/);
     await assert.rejects(run(`begin;${call(ticket,receipt)}select 1/0;commit;`),/division by zero/);
     assert.equal(await query(`select count(*) from decision_makers where prospect_id='${pid}';`),'0');
     assert.equal((await lookup()).status,'uncertain');
   }
   await assert.rejects(lookup(randomUUID(),receipt),/Wrong receipt/);
   const [a,b]=await Promise.all([lookup(ticket,receipt),lookup(ticket,receipt)]);
   assert.deepEqual(a,b);assert.deepEqual(await lookup(),a);
   await assert.rejects(lookup(ticket,{...receipt,credits:'3'}),/Receipt conflict/);
   const state=({confirmed:'confirmed',unknown:'uncertain',over:'uncertain',stale:'stale',suppressed:'stale',removed:'failed'})[scenario];
   assert.equal(a.status,state);assert.equal(a.count,scenario==='confirmed'?1:0);
   const charge=['confirmed','stale'].includes(state);
   assert.equal(await query(`select count(*)=1 and bool_and(outcome='${charge?'confirmed':state}' and reserved_units=1 and units=${charge?1:0}
     and cost_inr is not distinct from ${charge?'1.25':state==='failed'?'0':'null'}) from usage_events where startup_id='${sid}' and operation_key='${op}';`),'t');
   assert.equal(await query(`select count(*) from hunter_requests where dm_evaluation='${eid}' and dm_reserved_credits=1;`),'1');
   if(scenario==='removed')assert.equal(await query(`select count(*) from hunter_suppressions where domain='${domain}';`),'1');
   if(scenario==='confirmed'){
     const row=JSON.parse(await run(`select read_discovery('${sid}','${actor}',${json({view:'contacts',icpId:iid,development:true})});`)).items[0];
     assert.equal(row.evaluation_id,eid);assert.equal(row.contacts.length,1);
   }
   assert.equal(await query(`select state from hunter_credit_reservations where startup_id='${sid}' and operation_key='${op}';`),
     state==='uncertain'?'held':state==='failed'?'released':'spent');
   if(scenario==='unknown'){
     const requested=await query(`select requested_at from hunter_requests where dm_evaluation='${eid}';`);
     const reconcile=`select reconcile_hunter_dm_debit('${sid}','${op}','${domain}','${requested}','dashboard-fixture',50,49);`;
     for(const role of ['anon','authenticated','service_role'])
       await assert.rejects(query(`set role ${role};${reconcile}`),/permission denied/);
     await assert.rejects(query(reconcile.replace(sid,randomUUID())),/no rows/);
     await assert.rejects(query(reconcile.replace('50,49','50,48')),/Invalid debit/);
     await assert.rejects(query(`begin;${reconcile}select 1/0;commit;`),/division by zero/);
     assert.equal((await lookup()).status,'uncertain');
     assert.deepEqual((await Promise.all([query(reconcile),query(reconcile)])).sort(),['duplicate','reconciled']);
     await assert.rejects(query(reconcile.replace('dashboard-fixture','other-source')),/evidence conflict/);
     assert.equal(await query(`select count(*) from hunter_dm_reconciliations a join usage_events u using(startup_id,operation_key)
       join hunter_credit_reservations c using(startup_id,operation_key)
       where a.operation_key='${op}' and a.previous_result->>'status'='uncertain' and c.state='spent'
         and u.outcome='confirmed' and u.units=1 and u.cost_inr=1.25 and a.provider_period=c.period_id;`),'1');
     await assert.rejects(query('delete from hunter_dm_reconciliations;'),/immutable/);
     assert.equal((await lookup(ticket,receipt)).issue,'RESPONSE_UNAVAILABLE');
     assert.equal(await query(`select count(*) from decision_makers where prospect_id='${pid}';`),'0');
     console.log('PASS',database,'owner-only debit reconciliation, rollback, parallel replay, no contact reconstruction');
   }
   console.log('PASS',database,'controlled DM',scenario);
 }


}

async function verifyCapacity({query,run,database}){
 const tenants=[];
 for(const plan of ['trial','growth']){
   const sid=randomUUID(),actor=randomUUID(),op='hunter:'+randomUUID()+':contact';
   await query(`
     insert into startups(id,company_name) values('${sid}','Credit test');
     insert into users(id,startup_id,name,email,password_hash) values('${actor}','${sid}','Test','${sid}@example.invalid','unused');
     insert into subscriptions(startup_id,plan_code,status,ends_at) values('${sid}','${plan}','${plan==='trial'?'trialing':'active'}',now()+interval '1 day');`);
   const identity=`'${sid}','${actor}','${op}'`;
   tenants.push({sid,actor,op,identity,reserve:`select reserve_allowance(${identity},'dm',1,2.50);`});
 }
 const [a,b]=tenants;
 assert.equal(await query("select string_agg(code||':'||max_dm_searches,',' order by code) from plans;"),'growth:200,pro:400,starter:100,trial:200');
 const firstId=randomUUID(),secondId=randomUUID();
 const signature='public.renew_hunter_period(uuid,timestamptz,timestamptz,integer,integer,text)';
 assert.equal(await query("select current_period is null from hunter_credit_pool;"),'t');
 await assert.rejects(run(a.reserve),/HUNTER_PERIOD_INACTIVE/);
 for(const role of ['anon','authenticated','service_role']){
   assert.equal(await query(`select has_function_privilege('${role}','${signature}','execute');`),'f');
   await assert.rejects(query(`set role ${role};select renew_hunter_period('${firstId}',now(),now()+interval '1 day',50,0,'fixture');`),/permission denied/);
 }
 await assert.rejects(run("update hunter_credit_pool set current_period=null;"),/permission denied/);
 await assert.rejects(run("delete from hunter_credit_reservations;"),/permission denied/);
 for(const terms of ["50,null,'statement'","50,51,'statement'","50,0,' '","50,-1,'invalid'"]){
   await assert.rejects(query(`select renew_hunter_period('${firstId}',now(),now()+interval '1 day',${terms});`),/Invalid verified/);
 }
 const attempt=t=>`insert into hunter_requests(startup_id,operation,discovery_op,dispatched_domain)
   values('${t.sid}','domain-search','${t.op}','test.example');`;
 const prior=a.op+'-spent';
 // One measured charge and 48 opening credits leave just one slot.
 assert.equal(await query(`select renew_hunter_period('${firstId}',clock_timestamp()-interval '1 day',
   clock_timestamp()+interval '12 seconds',50,48,'statement-1');`),'opened');
 await run(`${a.reserve.replace(a.op,prior)}${attempt({...a,op:prior})}
   update hunter_requests set http_status=200,reported_credits=1 where discovery_op='${prior}';
   select settle_allowance(${a.identity.replace(a.op,prior)},'confirmed',1,2.50);`);
 // Separate psql processes. A must see B blocked by its transaction before committing.
 const wait=condition=>`do $$ begin for n in 1..1500 loop
   if ${condition} then return;end if;perform pg_sleep(0.005);
   end loop;raise exception 'No concurrent session';end $$;`;
 const [first,second]=await Promise.allSettled([
   run(`begin;${a.reserve}select pg_advisory_xact_lock(710045);
     ${wait('exists(select from pg_stat_activity where pg_backend_pid()=any(pg_blocking_pids(pid)))')}commit;`),
   run(`begin;${wait("exists(select from pg_locks where locktype='advisory' and objid=710045 and granted)")}
     ${b.reserve}commit;`)
 ]);
 if(first.status==='rejected')throw first.reason;
 assert.equal(first.value,'reserved');
 assert.equal(second.status,'rejected');assert.match(second.reason.message,/HUNTER_CAPACITY_EXHAUSTED/);
 assert.equal(await query(`select count(*) from usage_events where startup_id='${b.sid}';`),'0');
 assert.equal(await run(a.reserve),'duplicate');
 await assert.rejects(run(b.reserve),/HUNTER_CAPACITY_EXHAUSTED/);
 await run(`${attempt(a)}update hunter_requests set http_status=400,reported_credits=0 where discovery_op='${a.op}';
   select settle_allowance(${a.identity},'failed',0,0);`);
 assert.equal(await run(b.reserve),'reserved');
 await run(`${attempt(b)}select settle_allowance(${b.identity},'uncertain',0,null);`);
 assert.equal(await query(`select state from hunter_credit_reservations where operation_key='${b.op}';`),'held');
 await assert.rejects(run(a.reserve.replace(a.op,a.op+'-new')),/HUNTER_CAPACITY_EXHAUSTED/);
 const boundary=await query(`select expires_at from hunter_credit_periods where period_id='${firstId}';`);
 await query(`select pg_sleep_until('${boundary}'::timestamptz);`);
 const fresh=a.reserve.replace(a.op,a.op+'-new');
 await assert.rejects(run(fresh),/HUNTER_PERIOD_INACTIVE/);
 assert.equal(await query(`select count(*) from usage_events where operation_key='${a.op}-new';`),'0');
 assert.equal(await query(`select current_period='${firstId}' from hunter_credit_pool;`),'t');
 const renew=`select renew_hunter_period('${secondId}','${boundary}','${boundary}'::timestamptz+interval '1 day',50,43,'statement-2');`;
 await assert.rejects(query(renew.replace(",'"+boundary+"',",",now()-interval '1 hour',")),/Overlapping Hunter period/);
 const responses=await Promise.all([query(renew),query(renew)]);
 assert.deepEqual(responses.sort(),['duplicate','opened']);
 await assert.rejects(query(renew.replace('50,43','50,0')),/Hunter renewal conflict/);
 await assert.rejects(query(renew.replace(secondId,randomUUID())),/Overlapping Hunter period/);
 await assert.rejects(query('delete from hunter_credit_periods;'),/immutable/);
 assert.equal(await query("select count(*) from hunter_credit_periods where recorded_by=current_user and recorded_at is not null;"),'2');
 assert.equal(await query(`select renew_hunter_period(period_id,starts_at,expires_at,capacity,opening_consumed,verification_ref)
   from hunter_credit_periods where period_id='${firstId}';`),'duplicate');
 assert.equal(await query(`select current_period='${secondId}' from hunter_credit_pool;`),'t');
 // A previous hold consumes a slot across renewal. Spent history stays in its original period.
 const fill=n=>`begin;select reserve_allowance('${a.sid}','${a.actor}','hunter:period-probe:'||v,'dm',1,2.50)
   from generate_series(1,${n}) v;rollback;`;
 await run(fill(6));
 await assert.rejects(run(fill(7)),/HUNTER_CAPACITY_EXHAUSTED/);
 await run(`update hunter_requests set http_status=200,reported_credits=1 where discovery_op='${b.op}';
   select settle_allowance(${b.identity},'confirmed',1,2.50);`);
 assert.equal(await query(`select count(*) from hunter_credit_reservations where state='spent' and period_id='${firstId}';`),'2');
 await run(fill(7));
 await assert.rejects(run(fill(8)),/HUNTER_CAPACITY_EXHAUSTED/);
 console.log('PASS',database,'verified opening, expiry, owner-only audited renewal, immutable replay, cross-period hold and late settlement');
 console.log('PASS',database,'cross-tenant last credit, independent sessions, replay, rollback, release, uncertain hold and plan entitlements');
}
