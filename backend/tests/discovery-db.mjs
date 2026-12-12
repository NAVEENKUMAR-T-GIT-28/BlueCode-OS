import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';

const [port,database,dir]=process.argv.slice(2);
assert.match(dir,/[\\/]bc03-3a3-[a-f0-9]{32}[\\/]data$/);
assert.match(port,/^\d+$/);
assert.ok(['upgrade_test','fresh_test'].includes(database));
async function query(sql){
 const p=promisify(execFile)('psql',['-X','-qAtw','-h','127.0.0.1','-p',port,'-U','bc03_local','-d',database,'-v','ON_ERROR_STOP=1','-f','-'],{timeout:20000});
 p.child.stdin.end(sql+'\n');
 return (await p).stdout.trim();
}
assert.equal(resolve(await query('show data_directory')),resolve(dir));
assert.equal(await query("select bluecode_schema_version()=25 and inet_server_addr()='127.0.0.1'::inet;"),'t');
assert.equal(await query("select has_function_privilege('service_role','public.discovery_step(uuid,uuid,uuid,uuid,text,jsonb)','EXECUTE') and not has_function_privilege('anon','public.discovery_step(uuid,uuid,uuid,uuid,text,jsonb)','EXECUTE') and not has_function_privilege('authenticated','public.discovery_step(uuid,uuid,uuid,uuid,text,jsonb)','EXECUTE');"),'t');
const run=sql=>query('set role service_role; '+sql);
const sid=randomUUID(),actor=randomUUID(),iid=randomUUID(),key=randomUUID();
const identity="'"+sid+"','"+actor+"'";
const submit=(batch=50,k=key)=>"select submit_discovery("+identity+",'"+iid+"',"+batch+",'"+k+"');";
await run(`
 insert into startups(id,company_name,setup_complete,onboarding_completed_at,product,problem_solved)
 values('${sid}','Fixture',true,now(),'Testing','Slow tests');
 insert into users(id,startup_id,name,email,password_hash) values('${actor}','${sid}','Test','${sid}@example.invalid','unused');
 insert into subscriptions(startup_id,plan_code,ends_at) values('${sid}','trial',now()+interval '1 day');
 insert into icps(id,startup_id,industries,roles,geography,company_size,target_company_types,pain_points)
 values('${iid}','${sid}',array['Software Development'],array['CEO'],'India','11-50','privately held','Slow tests');`);
await assert.rejects(run(submit()),/APPROVED_ICP_REQUIRED/);
await run(`select founder_manage_icp(${identity},'${iid}',null,updated_at) from icps where id='${iid}';`);
await assert.rejects(run(submit().replace(actor,randomUUID())),/ONBOARDING_REQUIRED/);
await assert.rejects(run(submit(20)),/INVALID_BATCH/);
assert.equal(await run(`select reserve_allowance(${identity},'prior','prospects',365,0);`),'reserved');
const [a,b]=await Promise.all([run('begin; '+submit()+'select pg_sleep(0.3); commit;'),run(submit())]);
assert.deepEqual(JSON.parse(a),JSON.parse(b));
const job=JSON.parse(a);
assert.equal(job.effectiveCount,35);
assert.equal(job.status,'queued');
await assert.rejects(run(submit(25)),/REQUEST_CONFLICT/);
await assert.rejects(run(submit(100,randomUUID())),/ACTIVE_DISCOVERY/);
assert.equal(await run(`select discovery_progress('${randomUUID()}','${actor}','${job.jobId}');`),'');
await assert.rejects(run(`update discovery_jobs set criteria_snapshot='{}' where id='${job.jobId}';`),/Immutable/);
assert.equal(await run(`select count(*) from usage_events where startup_id='${sid}';`),'1');
console.log('PASS',database,'approved snapshot, tenant, concurrent submission, idempotency, capped batch, no dispatch');

const claim=async()=>JSON.parse(await run('select claim_discovery();')||'null');
const json=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
const step=(j,action,data={})=>run(`select discovery_step(${identity},'${j.id}','${j.lease_token}','${action}',${json(data)});`);
const claims=await Promise.all([claim(),claim()]);
assert.equal(claims.filter(Boolean).length,1);
let current=claims.find(Boolean);
const expire=()=>run(`update discovery_jobs set lease_until=now()-interval '1 second' where id='${current.id}';`);
await expire();
const old=current;
current=await claim();
await assert.rejects(step(old,'next'),/Lease lost/);
await step(current,'renew');
const page=JSON.parse(await step(current,'next'));
assert.equal(page.limit,35);
await assert.rejects(step(current,'next'),/Reconciliation required/);
await expire();
assert.equal(await claim(),null);
assert.equal(await run(`select last_error from discovery_jobs where id='${current.id}';`),'RECONCILE_PROVIDER');
const item={domain:'fixture.example',company:'Fixture',industry:'Software Development',location:'India',company_size:'11-50',description:'Testing software'};
const receipt={state:'confirmed',http:200,op:page.op,cost:0,items:[item,item],more:false};
await step(current,'receipt',receipt);
await assert.rejects(step(current,'receipt',receipt),/Wrong receipt/);
assert.equal(await run(`select units from usage_events where startup_id='${sid}' and operation_key='${page.op}';`),'1');
assert.equal(await run(`select count(*) from discovery_items where job_id='${current.id}' and company_type is null;`),'1');
console.log('PASS',database,'lease fencing, blocked duplicate, recovery and deduplication');

const {processDiscovery}=await import('../src/modules/prospects/services/discovery-worker.js');
const {createEngine}=await import('../src/ai/runtime/engine.js');
const {createAccounting}=await import('../src/ai/runtime/accounting.js');
const objects=['payload','result','receipt'];
const ids=['actor','sid','jid','token','job','iid','pid','eid'];
const db={rpc:async(name,args)=>{
 const params=Object.entries(args).map(([k,v])=>k+'=>'+(objects.includes(k)?json(v):"'"+v+"'"+(ids.includes(k)?'::uuid':'')));
 const result=await run('select to_jsonb(public.'+name+'('+params.join(',')+'));');
 return {data:result?JSON.parse(result):null};
}};
const calls=[];
const engine=createEngine({accounting:createAccounting({db}),observability:{record:async()=> 'delivered'},
 provider:{model:'fixture',generate:async()=>{
 calls.push('AI');
 return {provider:'ollama',model:'fixture',usage:{inputTokens:12,outputTokens:3},
 content:{status:'evaluated',confidence:88,businessRelevanceScore:75,reasoning:'Relevant testing',
 evidenceReferences:['company_description','founder_offering'],missingInformation:[]}};
 }}});
const worker={db,engine,pricing:{maxInr:2,actual:c=>c},send:async task=>{
 calls.push(task.kind);
 if(task.kind==='discover')return Response.json({data:[{...item,domain:'SECOND.example',organization:'Second',country:'IN',company_type:'privately held'}]});
 assert.equal(task.kind,'domain-search');
 assert.equal(await run(`select status from prospect_evaluations where startup_id='${sid}' order by created_at desc limit 1;`),'qualified');
 return Response.json({data:{domain:task.domain,emails:[{type:'personal',value:'test@example.invalid',first_name:'Test',position:'CEO',confidence:80,seniority:'executive'}]}},{headers:{'X-Credits-Used':'1','X-Credits-Unit':'search'}});
}};
await processDiscovery(worker);
assert.deepEqual(calls,[]);
assert.equal(await run(`select status from prospect_evaluations where startup_id='${sid}';`),'insufficient_data');
const next=JSON.parse(await run(submit(25,randomUUID())));
await processDiscovery(worker);
assert.deepEqual(calls,['discover','AI','domain-search']);
const progress=async id=>JSON.parse(await run(`select discovery_progress(${identity},'${id}');`));
assert.equal((await progress(next.jobId)).status,'completed');
assert.equal(await run(`select count(*) from decision_makers where startup_id='${sid}' and is_primary;`),'1');
assert.equal(await run(`select sum(units) from usage_events where startup_id='${sid}' and allowance_category in ('qualified','dm');`),'2');
console.log('PASS',database,'real runtime with synthetic evidence, missing type, fit then DM, single settlement');

const read=async(view,extra={})=>JSON.parse(await run(`select read_discovery(${identity},${json({view,icpId:iid,page:1,limit:25,development:true,...extra})});`));
const leads=await read('leads');
assert.equal(leads.total,1);
assert.equal(leads.items[0].contacts[0].primary,true);
assert.equal(leads.items[0].exact_fit_score,95);
assert.equal((await read('prospects',{limit:1})).items.length,1);
assert.equal((await read('prospects',{q:'Second'})).total,1);
assert.equal((await read('leads',{development:false})).total,0);
assert.equal(await run(`select choose_primary(${identity},'${leads.items[0].contacts[0].id}',true,'${leads.items[0].evaluation_id}');`),'t');
const cancel=JSON.parse(await run(submit(100,randomUUID())));
await run(`select discovery_step(${identity},'${cancel.jobId}',null,'cancel','{}');`);
assert.equal((await progress(cancel.jobId)).status,'cancelled');
assert.equal(await claim(),null);
assert.equal(await run(`select reserve_allowance(${identity},'rest','prospects',33,0);`),'reserved');
await assert.rejects(run(submit(25,randomUUID())),/ALLOWANCE_EXHAUSTED/);
await run(`select settle_allowance(${identity},'rest','failed',0,0);`);
assert.equal(await run(`select reserve_allowance(${identity},'cost','ai',0,1999);`),'reserved');
await assert.rejects(run(submit(25,randomUUID())),/SERVICE_LIMIT_REACHED/);
await run(`select settle_allowance(${identity},'cost','failed',0,0);`);
const held=JSON.parse(await run(submit(25,randomUUID())));
let attempts=0;
const interrupted={...worker,send:async()=>{attempts++;throw Error('transport');}};
await processDiscovery(interrupted);
assert.equal((await progress(held.jobId)).reason,'RECONCILE_PROVIDER');
assert.equal(await processDiscovery(interrupted),false);
assert.equal(attempts,1);
const pending=JSON.parse(await run(`select to_jsonb(j) from discovery_jobs j where id='${held.jobId}';`));
await step(pending,'receipt',{op:pending.pending_op,state:'failed',http:400,cost:0});
assert.equal((await progress(held.jobId)).status,'failed');
// Re-observe the same domains under a different ICP without borrowing old facts or contacts.
const second=randomUUID();
await run(`insert into icps(id,startup_id,industries,roles,geography,company_size,target_company_types,pain_points)
 select '${second}',startup_id,industries,array['CTO'],geography,company_size,target_company_types,pain_points from icps where id='${iid}';
 select founder_manage_icp(${identity},'${second}',null,updated_at) from icps where id='${second}';`);
const again=JSON.parse(await run(submit(25,randomUUID()).replace(iid,second)));
let searches=0;
await processDiscovery({...worker,send:async task=>{
 if(task.kind==='discover')return Response.json({data:[
  {...item,organization:'Incomplete',country:'IN',description:null,company_type:'privately held'},
  {...item,organization:'Updated',domain:'second.example',description:'New observation',country:'IN',company_type:'privately held'}
 ]});
 searches++;
 assert.equal(task.domain,'second.example');
 return Response.json({data:{domain:task.domain,emails:[{type:'personal',value:'cto@example.invalid',first_name:'Tech',position:'CTO'}]}},
 {headers:{'X-Credits-Used':'1','X-Credits-Unit':'search'}});
}});
assert.equal(searches,1);
assert.equal((await progress(again.jobId)).evaluated,2);
const incomplete=(await read('prospects',{icpId:second,q:'Incomplete'})).items[0];
assert.equal(incomplete.status,'insufficient_data');
assert.equal(incomplete.description,null);
const other=(await read('contacts',{icpId:second})).items[0];
assert.equal(other.description,'New observation');
assert.equal(other.discovery_job_id,again.jobId);
assert.ok(other.observed_at);
assert.deepEqual(other.contacts.map(m=>m.position),['CTO']);
assert.equal(other.contacts[0].primary,true);
assert.equal(await run(`select choose_primary(${identity},'${leads.items[0].contacts[0].id}',true,'${other.evaluation_id}');`),'f');
await run(`update prospects set description='Shared edit' where id='${other.id}';`);
const original=(await read('leads')).items[0];
assert.equal(original.description,item.description);
assert.deepEqual(original.contacts.map(m=>m.position),['CEO']);
assert.equal(original.contacts[0].primary,true);
assert.equal((await read('leads',{icpId:second})).items[0].description,'New observation');
assert.equal(calls.length,4);
console.log('PASS',database,'job evidence isolation, missing observation, distinct roles and scoped primary');
await assert.rejects(run(`update discovery_items set observation='{}' where job_id='${again.jobId}';`),/permission denied/);
// A delayed receipt must not extend the original observation window.
const late=JSON.parse(await run(submit(25,randomUUID())));
const lateClaim=await claim();
const latePage=JSON.parse(await step(lateClaim,'next'));
await run(`update hunter_requests set requested_at=now()-interval '31 days' where discovery_op='${latePage.op}';`);
await step(lateClaim,'receipt',{...receipt,op:latePage.op});
assert.equal((await progress(late.jobId)).discovered,0);
assert.equal((await progress(late.jobId)).status,'paused');
console.log('PASS',database,'protected observations and expired late receipt');
const stale=JSON.parse(await run(submit(25,randomUUID())));
await run(`update icps set geography='Other' where id='${iid}';`);
await processDiscovery(worker);
assert.equal((await progress(stale.jobId)).reason,'CONTEXT_CHANGED');
assert.equal((await read('leads')).total,0);
assert.equal((await read('history',{prospectId:leads.items[0].id})).items[0].current_revision,false);
assert.equal(calls.length,4);
await assert.rejects(run(submit(25,randomUUID())),/APPROVED_ICP_REQUIRED/);
assert.equal((await read('contacts')).total,0);
assert.equal((await read('contacts',{icpId:second})).total,1);
console.log('PASS',database,'persisted views, primary, cancellation, caps, stale job and history');

// Oversized discovery receipts must respect the job item ceiling even when every
// company is already in the shared prospects table (those do not consume new-prospect units).
const capSid=randomUUID(),capActor=randomUUID(),capIcp=randomUUID();
await run(`
 insert into startups(id,company_name,setup_complete,onboarding_completed_at,product,problem_solved)
 values('${capSid}','Cap fixture',true,now(),'Synthetic','Test only');
 insert into users(id,startup_id,name,email,password_hash) values('${capActor}','${capSid}','Test','${capSid}@example.invalid','unused');
 insert into subscriptions(startup_id,plan_code,ends_at) values('${capSid}','trial',now()+interval '1 day');
 insert into icps(id,startup_id,industries,roles,geography,company_size,target_company_types,pain_points)
 values('${capIcp}','${capSid}',array['Software'],array['CEO'],'India','11-50','privately held','Synthetic');
 select founder_manage_icp('${capSid}','${capActor}','${capIcp}',null,updated_at) from icps where id='${capIcp}';
`);
const capJob=JSON.parse(await run(`select submit_discovery('${capSid}','${capActor}','${capIcp}',25,'${randomUUID()}');`));
const capClaim=JSON.parse(await run('select claim_discovery();'));
assert.equal(capClaim.id,capJob.jobId);
const capPage=JSON.parse(await run(`select discovery_step('${capSid}','${capActor}','${capClaim.id}','${capClaim.lease_token}','next','{"dmBound":null}');`));
assert.equal(capPage.limit,capJob.effectiveCount);
const reused=[];
for(let index=0;index<capJob.effectiveCount+7;index++){
 const domain=`reuse-${index}.example`;
 reused.push({domain,company:`Reuse ${index}`,industry:'Software',location:'India',company_size:'11-50',description:'Synthetic',company_type:'privately held'});
}
await run(`insert into prospects(startup_id,company,domain,industry,location,company_size,description)
 select '${capSid}',x->>'company',x->>'domain',x->>'industry',x->>'location',x->>'company_size',x->>'description'
 from jsonb_array_elements(${json(reused)}) as rows(x);`);
await run(`select discovery_step('${capSid}','${capActor}','${capClaim.id}','${capClaim.lease_token}','receipt',${json({state:'confirmed',http:200,op:capPage.op,cost:0,items:reused,more:false})});`);
const capItems=Number(await run(`select count(*) from discovery_items where job_id='${capJob.jobId}';`));
assert.ok(capItems<=capJob.effectiveCount,`discovery item cap exceeded: ${capItems}/${capJob.effectiveCount}`);
assert.equal(await run(`select units from usage_events where startup_id='${capSid}' and operation_key='${capPage.op}';`),'0');
console.log('PASS',database,'effective discovery ceiling for oversized existing-company receipts');

// A settled AI call whose worker dies before finish is held for reconciliation;
// a new lease cannot redispatch inference or spend the qualified allowance.
await run(`update discovery_jobs set lease_until=now()-interval '1 second' where id='${capJob.jobId}';`);
let recovery=await claim();
assert.equal(recovery.id,capJob.jobId);
const fit=JSON.parse(await run(`select discovery_step('${capSid}','${capActor}','${recovery.id}','${recovery.lease_token}','next','{}');`));
assert.equal(fit.kind,'fit');
const reservation=JSON.parse(await run(`select begin_fit_evaluation('${capSid}','${capActor}','${fit.pid}','${capIcp}','${capJob.jobId}','${recovery.lease_token}:${fit.pid}');`));
const aiOp=`fit:${reservation.evaluationId}`;
assert.equal(await run(`select reserve_ai_execution('${capSid}','${capActor}','${aiOp}','intelligence.icp_fit','1','fixture');`),'reserved');
assert.equal(await run(`select settle_ai_execution('${capSid}','${capActor}','${aiOp}','confirmed','{"inputTokens":12,"outputTokens":3,"totalTokens":15,"latencyMs":1}');`),'settled');
await run(`update discovery_jobs set lease_until=now()-interval '1 second' where id='${capJob.jobId}';`);
recovery=await claim();
assert.equal(recovery.id,capJob.jobId);
assert.equal(await run(`select discovery_step('${capSid}','${capActor}','${recovery.id}','${recovery.lease_token}','next','{}');`),'');
assert.equal(await run(`select status||':'||last_error from discovery_jobs where id='${capJob.jobId}';`),'paused:RECONCILE_AI');
assert.equal(await run(`select status from prospect_evaluations where id='${reservation.evaluationId}';`),'fit_processing');
assert.equal(await run(`select count(*) from usage_events where startup_id='${capSid}' and operation_key='${aiOp}' and outcome='confirmed';`),'1');
assert.equal(await run(`select count(*) from usage_events where startup_id='${capSid}' and operation_key='qualified:'||(select prospect_id::text from prospect_evaluations where id='${reservation.evaluationId}');`),'0');
assert.equal(await run(`select count(*) from usage_events where startup_id='${capSid}' and operation_key='${aiOp}';`),'1');
console.log('PASS',database,'interrupted settled AI is fenced for reconciliation without redispatch or qualification charge');
