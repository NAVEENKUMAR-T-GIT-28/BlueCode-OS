// Uses the verified disposable harness and its independent-session lock barrier.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {generateBatch} from '../src/modules/outreach/services/batches.js';
import {generationRequest,draftEngine} from '../src/ai/runtime/outreach.js';

const json=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
export async function seedDrafts({query,run},count=2){
 const [sid,actor,iid,jid,key,other,foreign]=Array.from({length:7},()=>randomUUID());
 const scope=`'${sid}','${actor}'`, user={startupId:sid,id:actor};
 const selections=Array.from({length:count},()=>({evaluationId:randomUUID(),contactId:randomUUID()}));
 const request={requestKey:key,selections};
 const {requestKey,selections:targets,...settings}=generationRequest.parse(request);
 await query(`
   insert into startups(id,company_name,setup_complete,onboarding_completed_at,product,problem_solved)
    values('${sid}','Drafts',true,now(),'Product','Problem'),('${other}','Other',true,now(),'Product','Problem');
   insert into users(id,startup_id,name,email,password_hash) values('${actor}','${sid}','Founder','${actor}@example.invalid','unused'),
    ('${foreign}','${other}','Other','${foreign}@example.invalid','unused');
   insert into subscriptions(startup_id,plan_code,ends_at) values('${sid}','trial',now()+interval '1 day'),('${other}','trial',now()+interval '1 day');
   insert into icps(id,startup_id,industries,roles,company_size,geography,pain_points,target_company_types)
    values('${iid}','${sid}',array['IT'],array['Owner'],'11-50','India','Time','B2B');
   select founder_manage_icp(${scope},'${iid}',null,updated_at) from icps where id='${iid}';
   insert into discovery_jobs(id,startup_id,founder_id,icp_id,revision,criteria_snapshot,request_key,requested_count,effective_count,status)
     select '${jid}',${scope},id,approved_at,'{}','test',25,25,'completed' from icps where id='${iid}';
   ${selections.map(({evaluationId,contactId},i)=>{
    const pid=randomUUID(),domain='draft'+i+'.example';
    return `insert into prospects(id,startup_id,company,domain) values('${pid}','${sid}','Draft ${i}','${domain}');
     insert into prospect_icps(startup_id,prospect_id,icp_id) values('${sid}','${pid}','${iid}');
     insert into decision_makers(id,startup_id,prospect_id,name,email,position)
       values('${contactId}','${sid}','${pid}','Owner','owner@${domain}','Owner');
     insert into discovery_items(startup_id,job_id,prospect_id,observation,contact_ids)
       values('${sid}','${jid}','${pid}','{"domain":"${domain}","company":"Draft ${i}"}',array['${contactId}']::uuid[]);
     insert into prospect_evaluations(id,startup_id,prospect_id,icp_id,icp_revision,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key)
       select '${evaluationId}','${sid}','${pid}',id,approved_at,'${jid}','{}','1','1','icp_fit_only','qualified','draft${i}' from icps where id='${iid}';`;
   }).join('\n')}`);
 const data=async expr=>JSON.parse(await run('select '+expr+';'));
 const plan=(id,chosen=targets,config=settings,items=null)=>`outreach_generation(${scope},'${id}',${json(chosen)},${json(config)},true,${items?json(items):'null'})`;
 const preview=await data(plan(key));
 assert.equal(preview.registered,false);
 const describe=({input})=>({input,...draftEngine({},input.context,{provider:{name:'ollama',model:'fixture'},observability:{}}).describe()});
 const items=preview.items.map(describe);
 return {sid,actor,key,other,foreign,scope,user,request,targets,settings,data,plan,items,describe};
}
export async function verifyDrafts({query,run,race,database}){
 const {sid,actor,key,other,foreign,scope,user,request,targets,settings,data,plan,items,describe}=await seedDrafts({query,run});
 const invalid=structuredClone(items);
 invalid[1].input.context.product='Changed';
 await assert.rejects(data(plan(key,targets,settings,invalid)),e=>e.stderr.includes('Changed input'));
 assert.equal(await query(`select count(*) from ai_business_applications where startup_id='${sid}';`),'0');
 const register=`select ${plan(key,targets,settings,items)}->>'registered';`;
 await race('P04 duplicate batch registration',register,register,['true','true']);
 // Force a competing different selection to wait for the same request identity.
 await race('P07 conflicting batch selection',register,
   `do $$ begin
      perform ${plan(key,[...targets].reverse())};
      raise exception 'Conflicting selection accepted';
    exception when check_violation then
      if sqlerrm<>'Conflicting generation request' then raise; end if;
    end $$; select 'rejected';`,['true','rejected']);
 const batch=await data(plan(key));
 assert.equal(batch.items.length,2);
 assert.equal(await query(`select count(*) from ai_business_applications where batch_id='${batch.batchId}';`),'2');
 await assert.rejects(data(plan(key,[...targets].reverse())),e=>e.stderr.includes('Conflicting generation'));
 await assert.rejects(data(plan(key,targets,{...settings,tone:'direct'})),e=>e.stderr.includes('Conflicting batch'));
 const output={subject:'Original',body:'Hello',personalizationReason:'Fact',evidenceReferences:['company'],warnings:[],callToAction:'discovery_conversation'};
 const settle=async(item,hash,uncertain=false)=>{
   const op=`'${item.operationKey}'`;
   const grant=await data(`claim_ai_execution(${scope},${op},'outreach.generate','1','fixture','${hash}',repeat('b',32))`);
   assert.equal(grant.status,'claimed');
   const args=`${scope},${op},'${grant.token}'`;
   assert.equal(await run(`select dispatch_ai_execution(${args});`),'dispatching');
   const receipt='\'{"inputTokens":2,"outputTokens":5,"totalTokens":7,"latencyMs":42}\'';
   const end=uncertain?`settle_claimed_ai(${args},'uncertain',${receipt})`:`complete_ai_execution(${args},${receipt},${json(output)})`;
   assert.equal(await run('select '+end+';'),'settled');
   return `apply_outreach_application(${scope},'${item.applicationId}',${grant.executionId})`;
 };
 const apply=await settle(batch.items[0],items[0].requestHash);
 const history=()=>query(`select to_jsonb(u) from usage_events u where operation_key='${batch.items[0].operationKey}';`);
 const original=await history();
 await assert.rejects(data(apply.replace(scope,`'${other}','${foreign}'`)),e=>e.stderr.includes('no rows'));
 await assert.rejects(data(apply.replace(/,\d+\)$/,',-1)')),e=>e.stderr.includes('Invalid draft execution'));
 await assert.rejects(run(`begin; update subscriptions set status='expired' where startup_id='${sid}'; select ${apply}; commit;`),
   e=>e.stderr.includes('SUBSCRIPTION_REQUIRED'));
 await assert.rejects(query(`begin;
   create function pg_temp.refuse() returns trigger language plpgsql as $$ begin raise exception 'Draft marker fault'; end $$;
   create trigger refuse before update on ai_business_applications for each row execute function pg_temp.refuse();
   set local role service_role; select ${apply}; commit;`),e=>/ERROR:\s+Draft marker fault/.test(e.stderr));
 assert.equal(await query(`select count(*) from outreach where startup_id='${sid}';`),'0');
 assert.equal(await query(`select count(*) from outreach_draft_revisions where startup_id='${sid}';`),'0');
 assert.equal((await data(plan(key))).items[0].status,'recover');
 const save=`select ${apply}->>'status';`;
 await race('P04 concurrent draft recovery',save,save,['draft','draft']);
 // Replay is read-only. Check serialization on a still-unapplied regeneration below.
 const first=await data(apply);
 assert.equal(await history(),original);
 assert.equal(await run(`select count(*) from outreach_draft_revisions where startup_id='${sid}';`),'1');
 console.log('PASS',database,'P04 atomic registration, tenant, expiry, marker rollback and immutable accounting');

 // One committed effect, one unstarted item. Resume from the same Founder request.
 let calls=0;
 const db={rpc:async(name,args)=>{
   const params=Object.entries(args).map(([k,v])=>k+'=>'+(v===null?'null':typeof v==='object'?json(v):"'"+String(v).replaceAll("'","''")+"'"));
   return {data:await data(`to_jsonb(${name}(${params.join(',')}))`)};
 }};
 const resumed=await generateBatch(db,user,request,{observability:{record:async()=> 'delivered'},
   provider:{name:'ollama',model:'fixture',generate:async()=>{
     calls++;
     return {provider:'ollama',model:'fixture',usage:{inputTokens:3,outputTokens:2},content:output};
   }}});
 assert.equal(resumed.status,'completed');
 assert.deepEqual(resumed.items[0],first);
 assert.equal(calls,1);
 assert.equal(await run(`select status from outreach_batches where id='${batch.batchId}';`),'completed');
 assert.deepEqual(await generateBatch(db,user,request,{get provider(){throw Error('No provider');}}),resumed);
 const revision=(action,rid,extra={})=>`outreach_revision(${scope},'${action}',${json({revisionId:rid,development:true,...extra})})`;
 const regen=async(source,uncertain=false)=>{
   const id=randomUUID(), chosen={revisionId:source.revisionId,outreachId:source.id};
   const view=await data(plan(id,chosen,{}));
   const [spec]=view.items.map(describe);
   const registered=await data(plan(id,chosen,{},[spec]));
   return {apply:await settle(registered.items[0],spec.requestHash,uncertain),lookup:plan(id,chosen,{})};
 };
 await assert.rejects(run(`update outreach set draft_provider='fabricated' where id='${first.id}';`),
   e=>e.stderr.includes('Initial draft RPC required'));
 await assert.rejects(run(`insert into outreach(startup_id,prospect_id,draft_provider)
   select startup_id,prospect_id,'ollama' from outreach where id='${first.id}';`),
   e=>e.stderr.includes('Initial draft RPC required'));
 const stale=await regen(first);
 await assert.rejects(run(`begin; insert into hunter_suppressions values('draft0.example');select ${stale.apply};rollback;`),
   e=>/Invalid contact|Invalid business context|no rows/.test(e.stderr));
 const edit=await data(revision('edit',first.revisionId,{subject:'Manual',body:'Preserve'}));
 await assert.rejects(data(stale.apply),e=>e.stderr.includes('Stale revision'));
 const approved=await regen(edit);
 await data(revision('approve',edit.revisionId));
 await assert.rejects(data(approved.apply),e=>e.stderr.includes('Invalid regeneration'));
 assert.equal(await run(`select status='approved' and subject='Manual' and body='Preserve' from outreach where id='${first.id}';`),'t');
 await assert.rejects(run(`update outreach_draft_revisions set body='Changed' where id='${edit.revisionId}';`),e=>e.stderr.includes('Revision RPC required'));
 assert.deepEqual(await data(apply),first);
 const late=await regen(resumed.items[1]);
 const ledger=()=>query(`select jsonb_agg(u order by id) from usage_events u where startup_id='${sid}';`);
 const beforeRenewal=await ledger();
 const renewed=randomUUID();
 await run(`update subscriptions set status='expired',started_at=now()-interval '2 days',ends_at=now()-interval '1 day' where startup_id='${sid}';
   insert into subscriptions(id,startup_id,plan_code,status,ends_at) values('${renewed}','${sid}','starter','active',now()+interval '1 month');`);
 await assert.rejects(data(late.apply),e=>e.stderr.includes('SUBSCRIPTION_REQUIRED'));
 const active=(await data(late.lookup)).items[0];
 assert.equal(active.recoveryPeriod,renewed);
 const authorized=late.apply.slice(0,-1)+`,'${active.recoveryPeriod}')`;
 await race('P06 regenerated draft before tenant suppression',`select ${authorized}->>'status';`,
   `insert into outreach_restrictions(startup_id,domain,state) values('${sid}','draft1.example','suppressed') returning state;`,
   ['draft','suppressed']);
 const renewedDraft=await data(authorized);
 await run(`delete from outreach_restrictions where startup_id='${sid}' and domain='draft1.example';`);
 assert.equal(await ledger(),beforeRenewal);
 assert.equal(renewedDraft.id,resumed.items[1].id);
 assert.notEqual(renewedDraft.revisionId,resumed.items[1].revisionId);
 console.log('PASS',database,'P04 explicit renewal only and unchanged historical ledger');
 const held=await regen(renewedDraft,true);
 assert.equal((await data(held.lookup)).items[0].status,'pending');
 await assert.rejects(data(held.apply),e=>e.stderr.includes('Invalid draft execution'));
 assert.equal(await run(`select count(*) from mail_messages where startup_id='${sid}';`),'0');
 assert.equal(await run(`select count(*) from usage_events where startup_id='${sid}' and allowance_category<>'ai';`),'0');
 console.log('PASS',database,'P04 interrupted batch, no repeat generation, edit/approval fencing and uncertain hold');
}
