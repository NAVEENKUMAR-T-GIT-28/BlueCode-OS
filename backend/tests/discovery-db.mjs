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
assert.equal(await query("select bluecode_schema_version()=46 and inet_server_addr()='127.0.0.1'::inet;"),'t');
assert.equal(await query("select has_function_privilege('service_role','public.discovery_step(uuid,uuid,uuid,uuid,text,jsonb)','EXECUTE') and not has_function_privilege('anon','public.discovery_step(uuid,uuid,uuid,uuid,text,jsonb)','EXECUTE') and not has_function_privilege('authenticated','public.discovery_step(uuid,uuid,uuid,uuid,text,jsonb)','EXECUTE');"),'t');
assert.equal(await query("select has_table_privilege('service_role','public.gmail_oauth_states','SELECT,INSERT,DELETE') and not has_table_privilege('anon','public.gmail_oauth_states','SELECT') and not has_table_privilege('authenticated','public.gmail_oauth_states','SELECT');"),'t');
const run=sql=>query('set role service_role; '+sql);
if(!process.argv.includes('--email-only'))await (await import('./controlled-dm-db.mjs')).verifyControlledDM({run,query,database});
if(process.argv.includes('--dm-only'))process.exit(0);
await (await import('./email-db.mjs')).verifyEmail({query,run,database});
await (await import('./password-recovery-db.mjs')).verifyRecovery({query,run,database});
if(process.argv.includes('--email-only'))process.exit(0);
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
const objects=['payload','result','receipt','validated_result','target','generation_settings','selection','plans','plan'];
const ids=['actor','sid','jid','token','job','iid','pid','eid','claim_token','worker_token','application_id','request_id'];
const db={rpc:async(name,args)=>{
 const params=Object.entries(args).map(([k,v])=>k+'=>'+(v===null?'null':objects.includes(k)?json(v):"'"+v+"'"+(ids.includes(k)?'::uuid':k==='execution_id'?'::bigint':'')));
 const result=await run('select to_jsonb(public.'+name+'('+params.join(',')+'));');
 return {data:result?JSON.parse(result):null};
}};
const calls=[];
const engine=createEngine({accounting:createAccounting({db}),observability:{record:async()=> 'delivered'},
 provider:{name:'ollama',model:'fixture',generate:async()=>{
 calls.push('AI');
 return {provider:'ollama',model:'fixture',usage:{inputTokens:12,outputTokens:3},
 content:{status:'evaluated',confidence:88,businessRelevanceScore:75,reasoning:'Relevant testing',
 evidenceReferences:['company_description','founder_offering'],missingInformation:[]}};
 }}});
const worker={db,engine,pricing:{maxInr:2,actual:c=>c},send:async task=>{
 calls.push(task.kind);
 if(task.kind==='discover')return Response.json({data:[{...item,domain:'SECOND.example',organization:'Second',country:'IN',company_type:'privately held'}]});
 assert.equal(task.kind,'domain-search');
 // Replay this pending operation in a rolled-back transaction. A 451 must
 // hold precisely the domain lock used by follow-up application until commit.
 const denied=json({op:task.op,state:'failed',http:451,cost:0,delay:0});
 assert.equal(await run(`begin;
   select discovery_step(${identity},id,lease_token,'receipt',${denied}) from discovery_jobs
     where startup_id='${sid}' and pending_op='${task.op}';
   select exists(select from hunter_suppressions where domain=lower(${json(task.domain)}#>>'{}'))
     and exists(select from pg_locks where pid=pg_backend_pid() and locktype='advisory' and granted
      and (classid::bigint<<32 | objid::bigint)=hashtextextended(lower(${json(task.domain)}#>>'{}'),1));
   rollback;`),'t');
 const probe=await run(`begin;
   update prospects set domain='changed.invalid' where startup_id='${sid}' and domain='${task.domain}';
   select discovery_step(${identity},id,lease_token,'receipt',${denied}) from discovery_jobs
     where startup_id='${sid}' and pending_op='${task.op}';
   select exists(select from hunter_suppressions where domain='${task.domain}')
     and not exists(select from hunter_suppressions where domain='changed.invalid');
   rollback;`);
 assert.equal(probe,'t');
 console.log('PASS 451 suppresses original domain after prospect mutation',database);
 await assert.rejects(run(`update hunter_requests set dispatched_domain='changed.invalid'
   where startup_id='${sid}' and discovery_op='${task.op}';`),/Immutable Hunter domain/);
 // Simulate a pre-40 request with no trustworthy domain, without backfilling it.
 assert.equal(await run(`begin;
   delete from hunter_requests where startup_id='${sid}' and discovery_op='${task.op}';
   insert into hunter_requests(startup_id,operation,discovery_op)
     values('${sid}','domain-search','${task.op}');
   select discovery_step(${identity},id,lease_token,'receipt',${denied}) from discovery_jobs
     where startup_id='${sid}' and pending_op='${task.op}';
   select exists(select from discovery_jobs where startup_id='${sid}' and pending_op='${task.op}'
     and status='paused' and last_error='RECONCILE_PROVIDER')
     and exists(select from usage_events where startup_id='${sid}' and operation_key='${task.op}' and outcome='uncertain')
     and not exists(select from hunter_suppressions where domain in ('${task.domain}','changed.invalid'));
   rollback;`),'t');
 console.log('PASS historical 451 without domain held for reconciliation',database);
 console.log('PASS A04 discovery 451 holds suppression domain lock',database);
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
{
 const lead=leads.items[0],person=lead.contacts[0],batch=randomUUID();
 const {generateBatch,regenerateInitial}=await import('../src/modules/outreach/services/batches.js');
 const founder={id:actor,startupId:sid};
 const request={requestKey:batch,selections:[{evaluationId:lead.evaluation_id,contactId:person.id}]};
 const revision=(action,payload)=>run(`select outreach_revision(${identity},'${action}',${json({...payload,development:true})});`).then(JSON.parse);
 await run(`insert into mailbox_connections(startup_id,provider,connected,email,gmail_refresh_cipher)
   values('${sid}','google',true,'sender@example.invalid','fixture');`);
 let generations=0, lost=0;
 const adapters={observability:{record:async()=> 'delivered'},provider:{name:'ollama',model:'fixture',
   generate:async({prompt})=>{
     assert.ok(!prompt.includes(person.email));
     generations++;
     return {provider:'ollama',model:'fixture',usage:{inputTokens:12,outputTokens:3},
       content:{subject:'Fixture '+generations,body:'Hello',personalizationReason:'Company',warnings:[],
         evidenceReferences:['company'],callToAction:'discovery_conversation'}};
   }}};
 const interruptedDb={rpc:async(name,args)=>{
   const result=await db.rpc(name,args);
   if(['complete_ai_execution','apply_outreach_application'].includes(name)){lost++;throw Error('Lost acknowledgement');}
   return result;
 }};
 const first=await generateBatch(interruptedDb,founder,request,adapters);
 assert.equal(first.status,'completed');
 assert.equal(lost,2);
 assert.equal(generations,1);
 const noProvider={get provider(){throw Error('Unexpected provider access');}};
 assert.deepEqual(await generateBatch(db,founder,request,noProvider),first);
 const source=first.items[0];
 const regeneration={requestId:randomUUID(),outreachId:source.id,revisionId:source.revisionId};
 const beforeApply={rpc:async(name,args)=>{
   if(name==='apply_outreach_application')throw Error('Interrupted before save');
   return db.rpc(name,args);
 }};
 await assert.rejects(regenerateInitial(beforeApply,founder,regeneration,adapters),/unconfirmed/);
 const created=await regenerateInitial(db,founder,regeneration,noProvider);
 assert.equal(created.id,source.id);
 assert.notEqual(created.revisionId,source.revisionId);
 assert.equal(generations,2);
 assert.equal(await run(`select subject='Fixture 2' and status='draft' and approved_at is null from outreach where id='${created.id}';`),'t');
 assert.equal(await run(`select count(*) from mail_messages where outreach_id='${created.id}';`),'0');
 await assert.rejects(revision('approve',source),/Stale revision/);
 const edited=await revision('edit',{revisionId:created.revisionId,body:'Updated'});
 assert.deepEqual(await regenerateInitial(db,founder,regeneration,noProvider),created);
 assert.equal(await run(`select body='Updated' and (select count(*) from outreach_draft_revisions where outreach_id='${created.id}')=3 from outreach where id='${created.id}';`),'t');
 console.log('PASS',database,'P04 real runtime, lost settlement and save, regeneration recovery and manual edit preserved');
 await assert.rejects(revision('approve',created),/Stale revision/);
 await assert.rejects(revision('enqueue',{...edited,confirm:true,estimate:0}),/Approval required/);
 await revision('approve',edited);
 await revision('enqueue',{...edited,confirm:true,estimate:0});
 const changed=await revision('revoke',edited);
 await revision('approve',changed);
 await revision('enqueue',{...changed,confirm:true,estimate:0});
 const payload={claim:randomUUID(),sender:'sender@example.invalid',cipher:'fixture',development:true,links:[],token:randomUUID()};
 const dispatch=(action,details)=>run(`select outreach_dispatch(${identity},'${changed.revisionId}','${action}',${json(details)});`);
 const tries=await Promise.allSettled([dispatch('claim',payload),dispatch('claim',payload)]);
 assert.equal(tries.filter(t=>t.value==='claimed').length,1);
 assert.equal(await dispatch('uncertain',{claim:payload.claim}),'settled');
 const proof={claim:payload.claim,gmail_id:'gmail',thread_id:'thread',cost:0};
 assert.equal(await dispatch('confirmed',proof),'settled');
 assert.equal(await dispatch('confirmed',proof),'duplicate');
 assert.equal(await run(`select count(*) from outreach_restrictions where startup_id='${sid}' and state='contacted';`),'1');
 console.log('PASS',database,'immutable approval, cancellation, concurrent send, uncertain receipt and domain restriction');
 const seq=await run(`select id from followup_sequences where startup_id='${sid}' and outreach_id='${changed.id}';`);
 assert.ok(seq);
 // PostgREST computed field, dashboard and pipeline read this same live sequence.
 const whereSeq=`startup_id='${sid}' and id='${seq}'`;
 async function due(expected,change=''){
  const sql=`select
    (select count(*) from followup_sequences f where f.startup_id='${sid}' and followup_actionable(f)),
    email_overview(${identity},'dashboard')#>>'{counts,followUpsDue}',
    founder_pipeline_counts('${sid}')->>'followUpsNeeded',
    (select count(*) from followup_sequences f where f.startup_id='${otherWorkspace}' and followup_actionable(f)),
    email_overview('${otherWorkspace}','${otherOwner}','dashboard')#>>'{counts,followUpsDue}',
    founder_pipeline_counts('${otherWorkspace}')->>'followUpsNeeded';`;
  assert.equal(await query(`begin; ${change} set local role service_role; ${sql} rollback;`),
   [expected,expected,expected,0,0,0].join('|'),change||'actionable count');
 }
 // Exercise the same two conflict keys as Gmail sync, on the actual submitted fixture.
 // Roll back each timing variant so both normal follow-up stages still run.
 const replyProbe=async sql=>(await run(sql)).replaceAll('\r\n','\n');
 const observeReply=`
   insert into mail_observations(message_id,event_key,kind,provider_message_id)
    values('${payload.claim}','incoming-1','REPLIED','incoming-1')
    on conflict(message_id,event_key) do nothing;
   insert into outreach_replies(startup_id,outreach_id,provider_message_id,body,intent)
    values('${sid}','${changed.id}','incoming-1','Thanks','positive')
    on conflict(startup_id,provider_message_id) do nothing;
   update outreach set status='replied' where startup_id='${sid}' and id='${changed.id}';`;
 const stopped=`select status='replied' and lease_id is null and lease_until is null and not followup_actionable(f)
   and (select count(*) from mail_observations where message_id='${payload.claim}' and kind='REPLIED')=1
   and (select count(*) from outreach_replies where startup_id='${sid}' and outreach_id='${changed.id}')=1
   and (email_overview(${identity},'dashboard')#>>'{counts,followUpsDue}')='0'
   and (founder_pipeline_counts('${sid}')->>'followUpsNeeded')='0'
   from followup_sequences f where ${whereSeq};`;
 assert.equal(await replyProbe(`begin;${observeReply}${observeReply}${stopped}
   select (founder_report('${sid}',now()-interval '1 hour',now()+interval '1 second')->>'replies')='1';
   rollback;`),'t\nt');
 const otherWorkspace=randomUUID(),otherOwner=randomUUID();
 await run(`insert into startups(id,company_name,product,problem_solved,setup_complete)
  values('${otherWorkspace}','Other workspace','Fixture','Only',true);
  insert into users(id,startup_id,name,email,password_hash)
  values('${otherOwner}','${otherWorkspace}','Other','${otherWorkspace}@example.invalid','unused');`);
 const {advance}=await import('../src/modules/followups/workflow.js');
 for(const stage of [1,2]){
  const inspected=await advance({stage,status:'waiting',next_at:new Date(0).toISOString(),approved:false},
   {inspect:async()=>({}),save:patch=>patch});
  assert.equal(inspected.status,'due');
  assert.ok(Date.parse(inspected.next_at)>Date.now());
  await run(`update followup_sequences set stage=${stage},first_sent_at=case when ${stage}=2 then now() end,
   status='${inspected.status}',next_at='${inspected.next_at}',send_revision=null,revision_id=null,
   approved=false,lease_until=null,lease_id=null where ${whereSeq};`);
  const act=(action,options={})=>run(`select followup_action(${identity},'${seq}','${action}',${json({stage,...options})});`);
  await due(1);
  if(stage===1){
   for(const patch of ["status='paused'","status='cancelled'","status='replied'","status='waiting'",
     "stage=3","stage=2,first_sent_at=now()","sync_blocked=true","lease_until=now()+interval '1 minute',lease_id=gen_random_uuid()",
     "retry_at=now()+interval '1 minute'"]){
    await due(0,`update followup_sequences set ${patch} where ${whereSeq};`);
   }
   await due(1,`update followup_sequences set next_at=now(),lease_until=now()-interval '1 minute' where ${whereSeq};`);
   await due(0,`update outreach_restrictions set state='suppressed' where startup_id='${sid}';`);
   await due(0,`insert into hunter_suppressions select lower(split_part(recipient,'@',2)) from mail_messages where id='${payload.claim}';`);
   await assert.rejects(run(`select email_overview('${otherWorkspace}','${actor}','dashboard');`),/Denied/);
   console.log('PASS',database,'AUD-02 same queue, dashboard and pipeline, future inspection and eligibility exclusions');
  }
  // Exercise both stages on the actual submitted thread, before the manual edit.
  const {runFollowupGeneration}=await import('../src/modules/followups/generation.js');
  const {draftEngine}=await import('../src/ai/runtime/outreach.js');
  const target={sequenceId:seq,stage,revisionId:null,requestId:randomUUID()};
  let attempts=0;
  const generate=engineFactory=>runFollowupGeneration(db,founder,target,{engineFactory,HttpError:Error,
    adapters:{observability:adapters.observability,provider:{name:'ollama',model:'fixture',generate:async({prompt})=>{
      attempts++;
      const context=JSON.parse(prompt.split('\n').at(-1));
      assert.equal(context.prior.length,stage);
      assert.ok(context.prior.some(m=>m.body==='Updated'));
      if(stage===2)assert.ok(context.prior.some(m=>m.body==='Reminder'));
      return {provider:'ollama',model:'fixture',usage:{inputTokens:7,outputTokens:4},
        content:{subject:'Reminder',body:'Generated '+stage,personalizationReason:'Company',warnings:[],
          evidenceReferences:['company'],callToAction:'reply'}};
    }}}});
  const generated=await generate(draftEngine);
  assert.equal(generated.status,'applied');
  const replay=await generate(()=>assert.fail('Provider accessed on replay'));
  assert.equal(replay.revisionId,generated.revisionId);
  assert.equal(attempts,1);
  assert.equal(await run(`select not approved and send_revision is null and revision_id='${generated.revisionId}'
    from followup_sequences where id='${seq}';`),'t');
  assert.equal(await query(`select count(*)=1 and bool_and(u.outcome='confirmed' and u.runtime_ai#>>'{receipt,totalTokens}'='11')
    from ai_business_applications a join usage_events u on u.id=a.execution_id where a.startup_id='${sid}'
    and a.sequence_id='${seq}' and a.stage=${stage} and a.effect_revision_id='${generated.revisionId}';`),'t');
  console.log('PASS',database,'generated stage',stage,'exact sent context, single receipt, provider-free replay, no approval or send');
  assert.equal(await act('edit',{body:'Reminder',revisionId:generated.revisionId}),'edit');
  const revisionId=await run(`select revision_id from followup_sequences where id='${seq}';`);
  assert.equal(await act('approve',{revisionId}),'approve');
  await due(1);
  assert.equal(await act('send',{revisionId,confirm:true,estimate:0}),'send');
  await due(0);
  const lease=randomUUID();
  await run(`update followup_sequences set lease_id='${lease}',lease_until=now()+interval '1 minute' where id='${seq}';`);
  const p={...payload,claim:randomUUID(),token:randomUUID(),lease,revision:revisionId,body:'Reminder',thread:'thread',header:'<original@example.invalid>'};
  const step=(action,data)=>run(`select followup_dispatch(${identity},'${seq}','${action}',${json(data)});`);
  const operation='mail:'+revisionId;
  assert.equal(await replyProbe(`begin;${observeReply}${stopped}
   select send_revision is null and not approved and exists(select from usage_events
     where startup_id='${sid}' and operation_key='${operation}' and outcome='failed' and units=0)
     from followup_sequences where ${whereSeq};rollback;`),'t\nt','reply after lease releases only unclaimed reservation');
  assert.equal(await step('claim',{...p,lease:randomUUID()}),'blocked');
  assert.equal(await step('claim',p),'claimed');
  assert.equal(await step('claim',p),'blocked');
  const settled={...proof,claim:p.claim,gmail_id:'late'+stage};
  const dispatchSql=(action,data)=>`select followup_dispatch(${identity},'${seq}','${action}',${json(data)});`;
  assert.equal(await replyProbe(`begin;${observeReply}${stopped}
    ${dispatchSql('claim',p)}
    ${dispatchSql('uncertain',{claim:p.claim})}
    select outcome from usage_events where startup_id='${sid}' and operation_key='${operation}';
    ${dispatchSql('confirmed',settled)}${dispatchSql('confirmed',settled)}
    ${stopped}
    select count(*)=1 and sum(units)=1 from usage_events where startup_id='${sid}'
      and operation_key='${operation}' and outcome='confirmed';rollback;`),
    ['t','blocked','settled','uncertain','settled','duplicate','t','t'].join('\n'));
  console.log('PASS',database,'stage',stage,'duplicate sync, reply before/after claim, uncertain hold and late settlement');
  if(stage===1){
   const pause=`update followup_sequences set status='paused',approved=false,send_revision=null,
    lease_id=null,lease_until=null,retry_at=null,last_error='Rejected'
    where ${whereSeq} and lease_id='${lease}' and send_revision='${revisionId}' returning status;`;
   await assert.rejects(run(pause),/Follow-up RPC required/);
   const failure={claim:p.claim,proof:'provider_rejection',cost:0};
   const ledger=`select subscription_id from usage_events where startup_id='${sid}' and operation_key='mail:${revisionId}';`;
   const cycle=await run(ledger);
   assert.equal(await step('failed',failure),'settled');
   assert.equal(await step('failed',failure),'duplicate');
   assert.equal(await run(pause.replace(lease,randomUUID())),'');
   await assert.rejects(run(`begin;update followup_sequences set lease_until=now()-interval '1 minute' where ${whereSeq};${pause}rollback;`),/Follow-up RPC required/);
   await assert.rejects(run(`begin;update mail_messages set submission='DELIVERY_UNKNOWN' where id='${p.claim}';${pause}rollback;`),/Follow-up RPC required/);
   assert.equal(await run(pause),'paused');
   assert.equal(await run(ledger),cycle);
   await due(0);
   assert.equal(await run(`select count(*) from usage_events where startup_id='${sid}' and operation_key='mail:${revisionId}'
       and outcome='failed' and units=0;`),'1');
   assert.equal(await run(`select submission='SEND_FAILED' and request_key like '%:rejected:%' from mail_messages where id='${p.claim}';`),'t');
   assert.equal(await run(`begin;select followup_action(${identity},'${seq}','cancel',${json({stage,revisionId})});rollback;`),'cancel');
   assert.equal(await act('resume',{revisionId}),'resume');
   const fresh=await run(`select revision_id from followup_sequences where ${whereSeq} and not approved and send_revision is null and last_error is null;`);
   assert.ok(fresh);assert.notEqual(fresh,revisionId);
   await run(`update followup_sequences set status='due' where ${whereSeq};`);
   assert.equal(await act('send',{revisionId:fresh,confirm:true,estimate:0}),'blocked');
   assert.equal(await act('approve',{revisionId}),'blocked');
   assert.equal(await act('approve',{revisionId:fresh}),'approve');
   assert.equal(await act('send',{revisionId:fresh,confirm:true,estimate:0}),'send');
   Object.assign(p,{claim:randomUUID(),token:randomUUID(),revision:fresh,lease:randomUUID()});
   await run(`update followup_sequences set lease_id='${p.lease}',lease_until=now()+interval '1 minute' where ${whereSeq};`);
   assert.equal(await step('claim',p),'claimed');
   assert.equal(await step('claim',p),'blocked');
   console.log('PASS',database,'AUD-01 rejection settlement, fenced pause, cancel, resume, new approval and claim');
  }
  assert.equal(await step('confirmed',{...proof,claim:p.claim,gmail_id:'stage'+stage}),'settled');
 }
 assert.equal(await run(`select sum(units) from usage_events where startup_id='${sid}' and allowance_category in ('initial','first','second');`),'3');
 console.log('PASS',database,'one initial and two separately authorized follow-ups, lease fencing and category settlement');
}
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
assert.equal(await run(`select reserve_allowance(${identity},'cost','dm',1,1999);`),'reserved');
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
// KI-001: fill only a missing observation field. Roll back before the later lifecycle checks.
{
 const stamp=new Date().toISOString();
 const staged={fields:{description:'Cited fact',industry:'Conflicting claim'},suppliedAt:stamp,suppliedBy:actor,
   sourceUrl:'https://fixture.invalid/about',status:'founder_supplied_unverified'};
 const saved=JSON.parse(await run(`begin;
 update prospects set ui=jsonb_set(coalesce(ui,'{}'),'{founderCompanyEvidence}',${json(staged)}) where id='${incomplete.id}';
 select begin_founder_fit(${identity},'${incomplete.id}','${second}','${incomplete.evaluation_id}',approved_at,'${stamp}',true)
 from icps where id='${second}';
 rollback;`));
 assert.equal(saved.input.company.description,'Cited fact');
 assert.equal(saved.input.company.industry,incomplete.industry);
 assert.equal(await run(`select count(*) from prospect_evaluations where id='${saved.evaluationId}';`),'0');
 console.log('PASS KI-001 original observation precedence and rollback',database);
}
// A delayed receipt must not extend the original observation window.
const late=JSON.parse(await run(submit(25,randomUUID())));
const lateClaim=await claim();
const latePage=JSON.parse(await step(lateClaim,'next'));
await run(`update hunter_requests set requested_at=now()-interval '31 days' where discovery_op='${latePage.op}';`);
await step(lateClaim,'receipt',{...receipt,op:latePage.op});
assert.equal((await progress(late.jobId)).discovered,0);
assert.equal((await progress(late.jobId)).status,'paused');
console.log('PASS',database,'protected observations and expired late receipt');
// Explicit rejection is retryable only after the server delay and under a new lease.
const retryJob=JSON.parse(await run(submit(25,randomUUID())));
const firstAttempt=await claim();
const deniedPage=JSON.parse(await step(firstAttempt,'next'));
await step(firstAttempt,'receipt',{op:deniedPage.op,http:429,state:'failed',cost:0,delay:60});
assert.equal(await claim(),null);
assert.equal(await run(`select retry_at>now()+interval '45 seconds' from discovery_jobs where id='${retryJob.jobId}';`),'t');
await run(`update discovery_jobs set retry_at=now()-interval '1 second' where id='${retryJob.jobId}';`);
const nextAttempt=await claim();
assert.notEqual(nextAttempt.lease_token,firstAttempt.lease_token);
await assert.rejects(step(firstAttempt,'next'),/Lease lost/);
const retried=JSON.parse(await step(nextAttempt,'next'));
assert.notEqual(retried.op,deniedPage.op);
const empty={op:retried.op,http:200,state:'confirmed',items:[],more:false,cost:0};
await run(`begin;select discovery_step(${identity},'${nextAttempt.id}','${nextAttempt.lease_token}','receipt',${json(empty)});rollback;`);
assert.equal(await run(`select outcome from usage_events where startup_id='${sid}' and operation_key='${retried.op}';`),'pending');
await step(nextAttempt,'receipt',empty);
await assert.rejects(step(nextAttempt,'receipt',empty),/Wrong receipt/);
await step(nextAttempt,'next');
assert.equal((await progress(retryJob.jobId)).status,'completed');
assert.equal((await progress(retryJob.jobId)).discovered,0);
assert.equal(await run(`select sum(units) from usage_events where startup_id='${sid}' and operation_key in ('${retried.op}','${deniedPage.op}');`),'0');
console.log('PASS',database,'429 backoff, fresh lease, rollback, zero-result settlement and replay denial');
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
const oauthSession=randomUUID(),oauthHash='a'.repeat(64),oauthExpiry="now()+interval '10 minutes'";
await run(`insert into gmail_oauth_states(startup_id,provider,founder_id,session_id,state_hash,origin,expires_at)
 values('${capSid}','google','${capActor}','${oauthSession}','${oauthHash}','http://localhost:5173',${oauthExpiry});`);
assert.equal(await run(`delete from gmail_oauth_states where startup_id='${capSid}' and founder_id='${randomUUID()}' and state_hash='${oauthHash}' returning state_hash;`),'');
assert.equal(await run(`delete from gmail_oauth_states where startup_id='${randomUUID()}' and founder_id='${capActor}' and state_hash='${oauthHash}' returning state_hash;`),'');
assert.equal(await run(`delete from gmail_oauth_states where startup_id='${capSid}' and founder_id='${capActor}' and session_id='${randomUUID()}' and state_hash='${oauthHash}' returning state_hash;`),'');
assert.equal(await run(`delete from gmail_oauth_states where startup_id='${capSid}' and founder_id='${capActor}' and state_hash='${oauthHash}' and expires_at>now() returning state_hash;`),oauthHash);
assert.equal(await run(`delete from gmail_oauth_states where startup_id='${capSid}' and founder_id='${capActor}' and state_hash='${oauthHash}' returning state_hash;`),'');
const expiredHash='c'.repeat(64);
await run(`insert into gmail_oauth_states(startup_id,provider,founder_id,session_id,state_hash,origin,expires_at)
 values('${capSid}','google','${capActor}','${oauthSession}','${expiredHash}','http://localhost:5173',now()-interval '1 second');`);
assert.equal(await run(`delete from gmail_oauth_states where startup_id='${capSid}' and state_hash='${expiredHash}' and expires_at>now() returning state_hash;`),'');
await run(`delete from gmail_oauth_states where startup_id='${capSid}' and state_hash='${expiredHash}';`);
const concurrentHash='b'.repeat(64);
await run(`insert into gmail_oauth_states(startup_id,provider,founder_id,session_id,state_hash,origin,expires_at)
 values('${capSid}','google','${capActor}','${oauthSession}','${concurrentHash}','http://localhost:5173',now()+interval '10 minutes');`);
const consumes=await Promise.all([run(`delete from gmail_oauth_states where startup_id='${capSid}' and provider='google' and state_hash='${concurrentHash}' returning state_hash;`),run(`delete from gmail_oauth_states where startup_id='${capSid}' and provider='google' and state_hash='${concurrentHash}' returning state_hash;`)]);
assert.equal(consumes.filter(Boolean).length,1);
await run(`delete from gmail_oauth_states where startup_id='${capSid}';`);
const concurrentInsert=await Promise.allSettled(['d','e'].map(char=>run(`insert into gmail_oauth_states(startup_id,provider,founder_id,session_id,state_hash,origin,expires_at)
 values('${capSid}','google','${capActor}','${oauthSession}','${char.repeat(64)}','http://localhost:5173',now()+interval '10 minutes');`)));
assert.equal(concurrentInsert.filter(result=>result.status==='fulfilled').length,1);
await run(`delete from gmail_oauth_states where startup_id='${capSid}';`);
const fencePayload=JSON.stringify({founder_id:capActor,session_id:randomUUID(),state_hash:'f'.repeat(64),origin:'http://localhost:5173'});
const transition=(action,payload=fencePayload)=>run(`select gmail_mailbox_transition('${capSid}','${action}','${payload}'::jsonb);`);
assert.equal(await transition('begin'),'t');
const fenceClaims=await Promise.all([transition('consume'),transition('consume')]);
assert.deepEqual(fenceClaims.sort(),['f','t']);
assert.equal(await transition('begin'),'f');
assert.equal(await transition('disconnect','{}'),'t');
assert.equal(await transition('finish'),'f');
assert.equal(await transition('begin'),'t');
assert.equal(await transition('cancel'),'t');
const binding={...JSON.parse(fencePayload),session_id:oauthSession};
await run(`insert into founder_sessions(id,startup_id,user_id,refresh_digest,expires_at)
 values('${oauthSession}','${capSid}','${capActor}','${randomUUID()}',now()+interval '1 hour');`);
const lifecycle=(action,extra={})=>transition(action,JSON.stringify({...binding,...extra}));
const mailboxGrant={email:'one@example.invalid',cipher:'fixture-one'};
assert.deepEqual((await Promise.all([lifecycle('begin'),lifecycle('begin')])).sort(),['f','t']);
assert.equal(await lifecycle('consume'),'t');
assert.equal(await lifecycle('finish',mailboxGrant),'t');
assert.equal(await lifecycle('finish',mailboxGrant),'f');
binding.state_hash='1'.repeat(64);
assert.equal(await lifecycle('begin'),'t');
assert.equal(await lifecycle('consume'),'t');
assert.equal(await lifecycle('finish',{...mailboxGrant,email:'two@example.invalid',expected_cipher:'fixture-one'}),'f');
assert.equal(await lifecycle('finish',{...mailboxGrant,expected_cipher:'old'}),'f');
await run(`update founder_sessions set revoked_at=now() where id='${oauthSession}';`);
assert.equal(await lifecycle('finish',{...mailboxGrant,expected_cipher:'fixture-one'}),'f');
await query(`update gmail_oauth_states set expires_at=now()-interval '1 second' where startup_id='${capSid}';`);
const abandoned={...binding};
binding.state_hash='2'.repeat(64);
assert.equal(await lifecycle('begin'),'t');
assert.equal(await lifecycle('cancel',abandoned),'f');
assert.equal(await lifecycle('cancel'),'t');
assert.equal(await run(`select email||':'||gmail_refresh_cipher from mailbox_connections where startup_id='${capSid}' and provider='google';`),'one@example.invalid:fixture-one');
console.log('PASS',database,'mailbox finalization, concurrent begin, identity, stale credential, revoked session and abandoned callback');
const operations=[randomUUID(),randomUUID()].map(operation=>({operation,expected_cipher:'fixture-one'}));
const winners=await Promise.all(operations.map(p=>lifecycle('refresh',p)));
assert.deepEqual([...winners].sort(),['f','t']);
const expiredRefresh=operations[winners.indexOf('t')];
assert.equal(await lifecycle('begin'),'f');
await query(`update mailbox_connections set refresh_until=now()-interval '1 second' where startup_id='${capSid}';`);
const renewed={...expiredRefresh,operation:randomUUID()};
assert.equal(await lifecycle('refresh',renewed),'t');
assert.equal(await lifecycle('rotate',{...renewed,cipher:'replacement'}),'t');
assert.equal(await lifecycle('invalid',expiredRefresh),'f');
assert.equal(await lifecycle('rotate',{...expiredRefresh,cipher:'expiredRefresh'}),'f');
const revoke={operation:randomUUID(),expected_cipher:'replacement'};
assert.equal(await lifecycle('disconnect',revoke),'t');
assert.equal(await lifecycle('disconnect',revoke),'f');
assert.equal(await lifecycle('begin'),'f');
assert.equal(await lifecycle('ack_revoke',expiredRefresh),'f');
const confirmRemoval=`select confirm_gmail_removal('${capSid}','${revoke.operation}');`;
assert.equal(await query(confirmRemoval),'f');
await assert.rejects(run(confirmRemoval),/permission denied/);
assert.equal(await lifecycle('ack_revoke',revoke),'t');
assert.equal(await lifecycle('begin'),'f');
assert.equal(await query(confirmRemoval),'t');
assert.equal(await query(confirmRemoval),'f');
assert.equal(await lifecycle('begin'),'t');
assert.equal(await lifecycle('cancel'),'t');
console.log('PASS',database,'refresh contention, abandoned lease, expiredRefresh success and failure, revocation fence');
assert.equal(await query("select has_function_privilege('service_role','public.gmail_mailbox_transition(uuid,text,jsonb)','EXECUTE') and not has_function_privilege('anon','public.gmail_mailbox_transition(uuid,text,jsonb)','EXECUTE') and not has_function_privilege('authenticated','public.gmail_mailbox_transition(uuid,text,jsonb)','EXECUTE');"),'t');

console.log('PASS',database,'OAuth state expiry, tenant/founder/session binding, replay and concurrent single-use consumption');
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

// Simulate a crash immediately after the engine commits the original result.
await run(`update discovery_jobs set lease_until=now()-interval '1 second' where id='${capJob.jobId}';`);
let recovery=await claim();
assert.equal(recovery.id,capJob.jobId);
const fit=JSON.parse(await run(`select discovery_step('${capSid}','${capActor}','${recovery.id}','${recovery.lease_token}','next','{}');`));
assert.equal(fit.kind,'fit');
const reservation=JSON.parse(await run(`select begin_fit_evaluation('${capSid}','${capActor}','${fit.pid}','${capIcp}','${capJob.jobId}','${recovery.lease_token}:${fit.pid}');`));
const aiOp=`fit:${reservation.evaluationId}`;
const completed=await engine.execute({user:{id:capActor,startupId:capSid},workflowId:'intelligence.icp_fit',
 operationKey:aiOp,input:reservation.input,application:{kind:'fit',target:{evaluationId:reservation.evaluationId},workerToken:recovery.lease_token}});
assert.ok(completed.executionId);
await run(`update discovery_jobs set lease_until=now()-interval '1 second' where id='${capJob.jobId}';`);
const sequence=[];
const replacement={rpc:async(name,args)=>{
 sequence.push(name);
 // Stop at the next independent item. No provider is available to this worker.
 if(name==='discovery_step'){
   assert.equal(args.action,'next');
   const next=await db.rpc(name,args);
   assert.equal(next.data.kind,'fit');
   assert.notEqual(next.data.pid,fit.pid);
   return {data:null};
 }
 const response=await db.rpc(name,args);
 if(name==='claim_discovery'){
   assert.equal(response.data.id,capJob.jobId);
   assert.notEqual(response.data.lease_token,recovery.lease_token);
 }
 if(name==='recover_discovery_fit')assert.equal(response.data,'qualified');
 return response;
}};
assert.equal(await processDiscovery({db:replacement,engine:{execute:assert.fail},send:assert.fail}),true);
assert.deepEqual(sequence,['claim_discovery','recover_discovery_fit','discovery_step']);
assert.equal(await run(`select status='qualified' and exact_fit_score=95 from prospect_evaluations where id='${reservation.evaluationId}';`),'t');
assert.equal(await run(`select count(*) from usage_events where startup_id='${capSid}' and operation_key='${aiOp}' and outcome='confirmed';`),'1');
assert.equal(await run(`select count(*) from usage_events where startup_id='${capSid}' and operation_key='qualified:${fit.pid}' and units=1 and outcome='confirmed';`),'1');
assert.equal(await run(`select count(*) from usage_events where startup_id='${capSid}' and operation_key='${aiOp}';`),'1');
// The replacement stops at the next item. Retire only this fixture before its
// third lease expires and claim_discovery picks it ahead of the ownership race.
assert.equal(await run(`select discovery_step('${capSid}','${capActor}','${capJob.jobId}',null,'cancel','{}')->>'status';`),'cancelled');
assert.equal(await run(`select stopped and pending_op is null and attempts=3 from discovery_jobs where id='${capJob.jobId}';`),'t');
console.log('PASS',database,'replacement worker recovers exact settled fit, single charge, no provider');

// KI-001: isolated evidence, concurrent reservation, original history and single application.
{
 const pid=randomUUID(), supplied=new Date().toISOString();
 const evidence={suppliedBy:capActor,suppliedAt:supplied,status:'founder_supplied_unverified',sourceUrl:'https://fixture.invalid/',
  fields:{industry:'Software',location:'India',company_size:'11-50',company_type:'privately held',description:'Software testing'}};
 const prefix="'"+capSid+"','"+capActor+"','"+pid+"','"+capIcp+"'";
 await run(`insert into prospects(id,startup_id,company,domain,ui) values('${pid}','${capSid}','Fixture','${pid}.invalid',${json({founderCompanyEvidence:evidence})});
 insert into prospect_icps(startup_id,prospect_id,icp_id) values('${capSid}','${pid}','${capIcp}');`);
 const original=JSON.parse(await run(`select begin_fit_evaluation(${prefix},null,'${pid}');`));
 assert.equal(original.input.company.industry,null);
 const previousId=original.evaluationId;
 await run(`select finish_fit_evaluation('${capSid}','${capActor}','${previousId}','{"status":"insufficient_data","fitScore":null,"components":{},"confidence":null}');`);
 const revision=await run(`select approved_at from icps where id='${capIcp}';`);
 const sql=`select begin_founder_fit(${prefix},'${previousId}','${revision}','${supplied}',true);`;
 await assert.rejects(run(sql.replace('true','false')),/Development only/);
 await assert.rejects(run(sql.replace(capActor,randomUUID())),/Denied|Invalid recovery context/);
 await assert.rejects(run(sql.replace(capSid,randomUUID())),/Denied/);
 const results=await Promise.all([run('begin;'+sql+'select pg_sleep(0.2);commit;'),run(sql)]);
 const eid=JSON.parse(results[0]).evaluationId;
 assert.equal(JSON.parse(results[1]).evaluationId,eid);
 const {qualifyProspect}=await import('../src/ai/runtime/qualification.js');
 const options={db,engine,user:{id:capActor,startupId:capSid,role:'owner'},icpId:capIcp,prospectId:pid,requestKey:previousId,founderRecovery:{previousId,revision,suppliedAt:supplied}};
 const count=calls.length;
 const pending=(await read('prospects',{icpId:capIcp,prospectId:pid})); // Other tenant cannot read this snapshot.
 assert.equal(pending.total,0);
 const projection=async()=>JSON.parse(await run(`select read_discovery('${capSid}','${capActor}',${json({view:'prospects',icpId:capIcp,prospectId:pid,development:true})});`)).items[0];
 assert.equal((await projection()).previous_evaluation_id,previousId);
 let application;
 const interrupted={rpc:async(name,args)=>{
   if(name==='apply_fit_application'){application=args;throw Error('Lost acknowledgement before apply');}
   return db.rpc(name,args);
 }};
 await assert.rejects(qualifyProspect({...options,db:interrupted}),/EVALUATION_RPC_UNCERTAIN/);
 assert.equal(application.eid,eid);
 const applied=await Promise.all([db.rpc('apply_fit_application',application),db.rpc('apply_fit_application',application)]);
 assert.deepEqual(applied.map(x=>x.data),['qualified','qualified']);
 const current=await projection();
 assert.equal(current.status,'qualified');
 assert.equal(current.founder_source_url,evidence.sourceUrl);
 assert.equal(current.final_score,null);
 assert.equal((await qualifyProspect({...options,engine:{execute:assert.fail}})).evaluationId,eid);
 assert.equal(calls.length,count+1);
 assert.equal(await run(`select count(*) from prospect_evaluations where prospect_id='${pid}' and final_score is null and
 ((id='${previousId}' and status='insufficient_data' and not criteria_snapshot?'founderEvidence') or (id='${eid}' and status='qualified' and exact_fit_score=95 and criteria_snapshot->'founderEvidence'=${json(evidence)}));`),'2');
 assert.equal(await run(`select count(*) from usage_events where startup_id='${capSid}' and operation_key in ('qualified:${pid}','fit:${eid}') and outcome='confirmed';`),'2');
 console.log('PASS KI-001 concurrent recovery, tenant isolation, immutable evidence and exactly-once accounting',database);
}
