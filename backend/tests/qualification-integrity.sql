-- Disposable databases created by verify-qualification.ps1 only.
begin;
set local plpgsql.check_asserts = on;
do $$
begin
 if current_database() not in ('upgrade_test','fresh_test') or session_user <> 'bc03_local'
    or inet_server_addr() is distinct from '127.0.0.1'::inet then
   raise exception 'Disposable local fixture required';
 end if;
end $$;
set local role service_role;
do $$
declare
 sid uuid; actor uuid; pid uuid; iid uuid; job uuid; eid uuid; other uuid;
 draft icps; approved timestamptz; r jsonb; snapshot jsonb; op text;
 finish jsonb := '{"status":"insufficient_data","fitScore":null}';
 receipt jsonb := '{"inputTokens":10,"outputTokens":5,"totalTokens":15,"latencyMs":25}';
 criteria jsonb := '{"name":"Test","industries":["IT"],"roles":["Owner"],"company_size":"11-50",
 "geography":"India","pain_points":"Time","target_company_types":"B2B","objective":"Book qualified discovery conversations"}';
 granted jsonb; fence uuid; renewed uuid; previous_pid uuid; fn regprocedure; bad jsonb; boundary numeric;
begin
 assert public.bluecode_schema_version()=40;
 assert to_regprocedure('public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,timestamptz,text,jsonb)') is null;
 foreach fn in array array['public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text)'::regprocedure,
   'public.finish_fit_evaluation(uuid,uuid,uuid,jsonb)'::regprocedure,
   'public.reserve_ai_execution(uuid,uuid,text,text,text,text)'::regprocedure] loop
   assert (select prosecdef=(fn<>'public.reserve_ai_execution(uuid,uuid,text,text,text,text)'::regprocedure) from pg_proc where oid=fn);
   assert has_function_privilege('service_role',fn,'execute')=(fn<>'public.reserve_ai_execution(uuid,uuid,text,text,text,text)'::regprocedure)
      and not has_function_privilege('anon',fn,'execute')
      and not has_function_privilege('authenticated',fn,'execute');
 end loop;
 assert (select jsonb_agg(jsonb_build_array(code,price_inr,max_icps,max_prospects,max_emails) order by price_inr) from plans)
    = '[["trial",0,3,400,600],["starter",5000,1,200,300],["growth",10000,3,400,600],["pro",15000,10,800,1200]]'::jsonb;
 if current_database()='upgrade_test' then
   select startup_id,prospect_id,icp_id,id into strict sid,pid,iid,eid from prospect_evaluations
    where request_key='stale' and status='fit_processing' and criteria_snapshot #>> '{criteria,geography,0}'='Edited';
   select id into strict actor from users where startup_id=sid;
   begin
     perform begin_fit_evaluation(sid,actor,pid,iid,null,'after-upgrade');
     assert false, 'Retained stale approval was accepted';
   exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
   assert finish_fit_evaluation(sid,actor,eid,finish)='failed';
   select id into strict iid from icps where startup_id=sid and name='Unchanged' and approved_at=updated_at;
   select id into strict eid from prospect_evaluations where startup_id=sid and request_key='prior-jobless';
   assert finish_fit_evaluation(sid,actor,eid,finish)='insufficient_data';
   select id into strict eid from prospect_evaluations where startup_id=sid and request_key='prior-linked';
   begin
     perform finish_fit_evaluation(sid,actor,eid,finish);
     assert false, 'Schema 21 job finished without verifiable revision';
   exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
   assert (select status='fit_processing' and completed_at is null from prospect_evaluations where id=eid);
   assert not exists(select from usage_events where startup_id=sid);
   insert into prospects(startup_id,company) values(sid,'Retained approval') returning id into other;
   insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,other,iid);
   r:=begin_fit_evaluation(sid,actor,other,iid,null,'retained');
   assert r #>> '{input,criteria,geography,0}'='India';
   assert finish_fit_evaluation(sid,actor,(r->>'evaluationId')::uuid,finish)='insufficient_data';
 end if;

 insert into startups(company_name,setup_complete,product,problem_solved) values('Synthetic',true,'Product','Problem') returning id into sid;
 insert into users(startup_id,name,email,password_hash) values(sid,'Test',sid||'@example.invalid','unused') returning id into actor;
 insert into subscriptions(startup_id,plan_code,ends_at) values(sid,'trial',now()+interval '1 day');
 -- Initial onboarding and selected-profile paths both round-trip the exact review token.
 draft:=founder_write_icp(sid,actor,criteria,null);
 draft:=founder_write_icp(sid,actor,null,(to_jsonb(draft)->>'updated_at')::timestamptz);
 approved:=draft.approved_at;
 assert draft.is_approved and approved=draft.updated_at;
 assert (founder_write_icp(sid,actor,null,approved)).approved_at=approved;
 draft:=founder_write_icp(sid,actor,criteria||'{"geography":"Edited"}',null);
 assert not draft.is_approved and draft.approved_at is null and draft.updated_at>approved;
 begin
   perform founder_write_icp(sid,actor,null,approved);
   assert false, 'Stale onboarding review accepted';
 exception when raise_exception then assert sqlerrm='Criteria changed. Reload the review.'; end;
 draft:=founder_write_icp(sid,actor,null,draft.updated_at);
 assert draft.is_approved and draft.approved_at=draft.updated_at and draft.approved_at>approved;
 insert into prospects(startup_id,company) values(sid,'Onboarding') returning id into other;
 insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,other,draft.id);
 -- Millisecond application timestamps cannot stand in for database approval time.
 update icps set approved_at='2020-01-02T03:04:05.678Z' where id=draft.id;
 begin
   perform begin_fit_evaluation(sid,actor,other,draft.id,null,'app-time');
   assert false, 'Application time accepted as a reviewed revision';
 exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
 draft:=founder_manage_icp(sid,actor,null,criteria,null);
 iid:=draft.id;
 insert into prospects(startup_id,company,industry,location,company_size,description)
 values(sid,'Synthetic','IT','India','11-50','B2B company') returning id into pid;
 insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,pid,iid);
 begin
   perform begin_fit_evaluation(sid,actor,pid,iid,null,'draft');
   assert false, 'Draft accepted';
 exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
 draft:=founder_manage_icp(sid,actor,iid,null,draft.updated_at);
 approved:=draft.approved_at;
 assert approved=draft.updated_at;
 assert (founder_manage_icp(sid,actor,iid,null,approved)).approved_at=approved;
 insert into discovery_jobs(startup_id,icp_id,criteria_snapshot,request_key,requested_count)
 values(sid,iid,criteria,'job',25) returning id into job;
 begin
   perform begin_fit_evaluation(sid,actor,pid,iid,job,'job');
   assert false, 'Unverifiable job accepted';
 exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
 assert not exists(select from prospect_evaluations where startup_id=sid);
 r:=begin_fit_evaluation(sid,actor,pid,iid,null,'first');
 eid:=(r->>'evaluationId')::uuid;
 select criteria_snapshot into strict snapshot from prospect_evaluations where id=eid and icp_revision=approved;
 assert snapshot = (r->'input') || jsonb_build_object('mappingBlockedReason',null);
 assert snapshot #> '{company,type}'='null'::jsonb and snapshot #>> '{criteria,type,0}'='B2B';
 assert snapshot->>'offering'=E'Product\nProblem' and snapshot #>> '{company,description}'='B2B company';
 update prospects set description='Changed' where id=pid;
 assert (select criteria_snapshot from prospect_evaluations where id=eid)=snapshot;
 for bad in select value from jsonb_array_elements('[
   {"status":"fit_failed","fitScore":-1},
   {"status":"fit_failed","fitScore":70},
   {"status":"fit_passed","fitScore":69.99},
   {"status":"fit_passed","fitScore":101},
   {"status":"fit_passed","fitScore":null},
   {"status":"fit_passed","fitScore":"95"},
   {"status":"fit_failed","fitScore":null},
   {"status":"fit_failed","fitScore":null,"reason":"confirmed_exclusion","excluded":["industry"]},
   {"status":"fit_failed","fitScore":5,"confidence":-1},
   {"status":"fit_passed","fitScore":85,"confidence":101},
   {"status":"fit_passed","fitScore":85,"components":{"size":101}},
   {"status":"fit_failed","fitScore":10,"components":{"industry":-1}},
   {"status":"failed","fitScore":0},
   {"status":"insufficient_data","fitScore":50},
   {"status":"insufficient_data","fitScore":null,"confidence":0},
   {"status":"insufficient_data"},
   {"status":"qualified","fitScore":100}
 ]'::jsonb) loop
   begin
     perform finish_fit_evaluation(sid,actor,eid,bad);
     assert false, 'Invalid result accepted: '||bad;
   exception when raise_exception then assert sqlerrm in ('Invalid result','Invalid exclusion'),sqlerrm; end;
 end loop;
 assert (select status='fit_processing' and completed_at is null from prospect_evaluations where id=eid);
 begin
   perform begin_fit_evaluation(sid,actor,pid,iid,null,'another-key');
   assert false, 'Duplicate logical evaluation accepted';
 exception when raise_exception then assert sqlerrm='Duplicate evaluation'; end;
 begin
   perform claim_ai_execution(sid,actor,'fit:'||eid,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
   assert false, 'Unknown type authorized AI';
 exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
 begin
   perform finish_fit_evaluation(sid,actor,eid,'{"status":"fit_passed","fitScore":95}');
   assert false, 'Unknown type authorized a score';
 exception when raise_exception then assert sqlerrm='Missing company type evidence'; end;
 assert finish_fit_evaluation(sid,actor,eid,finish)='insufficient_data';
 assert finish_fit_evaluation(sid,actor,eid,finish)='duplicate';
 assert not exists(select from usage_events where startup_id=sid);
 assert (select count(*) from prospect_evaluations where startup_id=sid)=1;

 -- Multiple writes in this transaction share now(). The old approval must still expire.
 update icps set geography='Edited' where id=iid returning * into draft;
 assert draft.updated_at>approved;
 begin
   perform begin_fit_evaluation(sid,actor,pid,iid,null,'edited');
   assert false, 'Edited ICP accepted';
 exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
 draft:=founder_manage_icp(sid,actor,iid,criteria||'{"exclusions":"Unknown"}',draft.updated_at);
 assert not draft.is_approved and draft.approved_at is null;
 begin
   perform founder_manage_icp(sid,actor,iid,null,approved);
   assert false, 'Stale review accepted';
 exception when raise_exception then assert sqlerrm='Criteria changed. Reload the review.'; end;
 draft:=founder_manage_icp(sid,actor,iid,null,draft.updated_at);
 assert draft.approved_at>approved;
 begin
   perform begin_fit_evaluation(sid,actor,pid,iid,null,'first');
   assert false, 'Reused request key accepted';
 exception when raise_exception then assert sqlerrm='Duplicate evaluation'; end;
 r:=begin_fit_evaluation(sid,actor,pid,iid,null,'new');
 assert r->>'blockedReason'='UNMAPPED_EXCLUSIONS';
 eid:=(r->>'evaluationId')::uuid;
 assert finish_fit_evaluation(sid,actor,eid,finish)='insufficient_data';
 assert not exists(select from usage_events where startup_id=sid);

 -- Ledger controls only. Insert independent synthetic complete evaluations.
 -- The real snapshot above stays unchanged. No provider or new evidence source.
 draft:=founder_manage_icp(sid,actor,iid,criteria||'{"exclusions":""}',draft.updated_at);
 draft:=founder_manage_icp(sid,actor,iid,null,draft.updated_at);
 -- A synthetic mapped exclusion is deterministic even with unknown company type.
 execute 'reset role';
   insert into prospect_evaluations(startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,
     scoring_version,prompt_version,mode,status,request_key)
 values(sid,pid,iid,draft.approved_at,jsonb_set(snapshot,'{exclusions,industry}','["it"]'),
     '1','1','icp_fit_only','fit_processing','excluded') returning id into eid;
   execute 'set local role service_role';
 assert finish_fit_evaluation(sid,actor,eid,
   '{"status":"fit_failed","fitScore":null,"reason":"confirmed_exclusion","excluded":["industry"],"aiReceipt":null}')='fit_failed';
 assert not exists(select from usage_events where startup_id=sid);
 update startups set onboarding_completed_at=now() where id=sid;
 snapshot:=jsonb_set(snapshot,'{company}','{"industry":"IT","size":"11-50","geography":"India","type":"B2B","description":"Example"}');
 for n in 1..5 loop
   insert into prospects(startup_id,company) values(sid,'Ledger fixture '||n) returning id into other;
   insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,other,iid);
   execute 'reset role';
   insert into prospect_evaluations(startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,scoring_version,
      prompt_version,mode,status,request_key,discovery_job_id)
   values(sid,other,iid,draft.approved_at,snapshot,'1','1','icp_fit_only','fit_processing','ledger-'||n,
      case when n=1 then job end) returning id into eid;
   execute 'set local role service_role';
   op:='fit:'||eid;
   if n=1 then
     begin
       perform claim_ai_execution(sid,actor,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
       assert false, 'Existing job authorized AI';
     exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
     begin
       perform finish_fit_evaluation(sid,actor,eid,finish);
       assert false, 'Existing job accepted';
     exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
     continue;
   end if;
   if n=5 then
     begin
       perform claim_ai_execution(sid,actor,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
       assert false, 'Stale revision authorized AI';
     exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
     continue;
   end if;
   perform prepare_ai_application(sid,actor,op,'fit','intelligence.icp_fit','1','fixture',repeat('a',64),jsonb_build_object('evaluationId',eid),'{}',true);
   granted:=claim_ai_execution(sid,actor,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
   assert granted->>'status'='claimed';
   fence:=(granted->>'token')::uuid;
   assert dispatch_ai_execution(sid,actor,op,fence)='dispatching';
   assert claim_ai_execution(sid,actor,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32))->>'status'='duplicate';
   assert complete_ai_execution(sid,actor,op,fence,receipt,'{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}')='settled';
   assert complete_ai_execution(sid,actor,op,fence,receipt,'{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}')='duplicate';
   if n=2 then previous_pid:=other; end if;
   if n=3 then
     assert reserve_allowance(sid,actor,'held','qualified',199,0)='reserved';
   end if;
   if n=4 then update icps set industries=array['Changed'] where id=iid; end if;
   r:=jsonb_build_object('status','fit_passed','fitScore',96,'aiReceipt',jsonb_build_object('operationKey',op),
     'confidence',85,'components','{"industry":100,"relevance":80}'::jsonb,
     'evidenceReferences','["company_description"]'::jsonb,'reason','Model rationale');
   begin
     perform finish_fit_evaluation(sid,actor,eid,r);
     assert false,'Receipt-only completion';
   exception when insufficient_privilege then assert sqlerrm='Managed AI application required'; end;
   for replay in 1..2 loop
     assert apply_fit_application(sid,actor,eid,null,(granted->>'executionId')::bigint)=(case n when 2 then 'qualified' when 3 then 'ALLOWANCE_EXHAUSTED' else 'failed' end);
   end loop;
   if n=3 then
     assert (select exact_fit_score=96 and status='fit_passed' and qualification_blocked_reason='ALLOWANCE_EXHAUSTED'
             from prospect_evaluations where id=eid);
     assert settle_allowance(sid,actor,'held','failed',0,0)='settled';
   end if;
   if n=4 then
     assert (select status='failed' and reason='STALE_ICP_REVISION' and exact_fit_score is null
       and fit_score is null and final_score is null and confidence is null and components='{}' and evidence='[]'
       and operation_key=op and criteria_snapshot=snapshot from prospect_evaluations where id=eid);
   end if;
 end loop;
 assert (select count(*) from usage_events where startup_id=sid)=5;
 assert (select count(*) from usage_events where startup_id=sid and allowance_category='ai'
         and outcome='confirmed' and runtime_ai->'receipt'=receipt and cost_inr=0)=3;
 assert (select count(*) from usage_events where startup_id=sid and allowance_category='qualified'
         and outcome='confirmed' and units=1)=1;

 -- Check inclusive score limits and the unrounded threshold with valid receipts.
 select * into strict draft from icps where id=iid;
 draft:=founder_manage_icp(sid,actor,iid,criteria,draft.updated_at);
 draft:=founder_manage_icp(sid,actor,iid,null,draft.updated_at);
 foreach boundary in array array[0,69.99,70,100] loop
   insert into prospects(startup_id,company) values(sid,'Boundary '||boundary) returning id into other;
   insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,other,iid);
   execute 'reset role';
   insert into prospect_evaluations(startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,
       scoring_version,prompt_version,mode,status,request_key)
   values(sid,other,iid,draft.approved_at,case when boundary=0 then jsonb_set(snapshot,'{company}','{"industry":"X","geography":"X","size":"X","type":"X","description":"Example"}')
      when boundary=100 then snapshot else jsonb_set(snapshot,'{company,geography}','"X"') end,'1','1','icp_fit_only','fit_processing','limit-'||boundary)
   returning id into eid;
   execute 'set local role service_role';
   op:='fit:'||eid;
   perform prepare_ai_application(sid,actor,op,'fit','intelligence.icp_fit','1','fixture',repeat('a',64),jsonb_build_object('evaluationId',eid),'{}',true);
   granted:=claim_ai_execution(sid,actor,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
   assert granted->>'status'='claimed';
   fence:=(granted->>'token')::uuid;
   assert dispatch_ai_execution(sid,actor,op,fence)='dispatching';
   assert complete_ai_execution(sid,actor,op,fence,receipt,jsonb_set('{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}'::jsonb,
      '{businessRelevanceScore}',to_jsonb(case when boundary in (0,100) then boundary else (boundary-60)*5 end)))='settled';
   assert apply_fit_application(sid,actor,eid,null,(granted->>'executionId')::bigint)=(case when boundary>=70 then 'qualified' else 'fit_failed' end);
   assert (select exact_fit_score=boundary from prospect_evaluations where id=eid);
 end loop;
 -- Verify the original period is retained and a renewed subscription never
 -- adopts the pending effect, even when there is fresh capacity.
 insert into prospects(startup_id,company) values(sid,'Expired before apply') returning id into other;
 insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,other,iid);
 execute 'reset role';
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,
    scoring_version,prompt_version,mode,status,request_key)
 values(sid,other,iid,draft.approved_at,snapshot,'1','1','icp_fit_only','fit_processing','cycle') returning id into eid;
 execute 'set local role service_role';
 op:='fit:'||eid;
 perform prepare_ai_application(sid,actor,op,'fit','intelligence.icp_fit','1','fixture',repeat('a',64),jsonb_build_object('evaluationId',eid),'{}',true);
 granted:=claim_ai_execution(sid,actor,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
 fence:=(granted->>'token')::uuid;
 assert dispatch_ai_execution(sid,actor,op,fence)='dispatching';
 update subscriptions set status='expired',started_at=now()-interval '2 days',ends_at=now()-interval '1 day' where startup_id=sid;
 insert into subscriptions(startup_id,plan_code,status,ends_at) values(sid,'starter','active',now()+interval '1 month') returning id into renewed;
 assert complete_ai_execution(sid,actor,op,fence,receipt,'{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}')='settled';
 begin
   perform apply_fit_application(sid,actor,eid,null,(granted->>'executionId')::bigint);
   assert false,'Expired fit transferred to new period';
 exception when raise_exception then assert sqlerrm='SUBSCRIPTION_REQUIRED'; end;
 assert (select status='fit_processing' and completed_at is null from prospect_evaluations where id=eid);
 assert exists(select from usage_events u join subscriptions s on u.subscription_id=s.id
    where u.startup_id=sid and u.operation_key=op and u.outcome='confirmed' and s.status='expired');
 assert not exists(select from usage_events where startup_id=sid and operation_key='qualified:'||other);
 begin
   perform apply_fit_application(sid,actor,eid,null,(granted->>'executionId')::bigint,gen_random_uuid());
   assert false,'Wrong recovery period';
 exception when raise_exception then assert sqlerrm='SUBSCRIPTION_REQUIRED'; end;
 assert apply_fit_application(sid,actor,eid,null,(granted->>'executionId')::bigint,renewed)='qualified';
 assert apply_fit_application(sid,actor,eid,null,(granted->>'executionId')::bigint,renewed)='qualified';
 assert exists(select from usage_events where startup_id=sid and operation_key='qualified:'||other
     and subscription_id=renewed and outcome='confirmed' and units=1);
 assert exists(select from usage_events where startup_id=sid and operation_key=op and subscription_id<>renewed
     and outcome='confirmed' and runtime_ai->'receipt'=receipt);

 -- A prior qualification on another revision in the old period still blocks
 -- spending for this prospect, even with an explicit current-period request.
 execute 'reset role';
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,
    scoring_version,prompt_version,mode,status,request_key)
 values(sid,previous_pid,iid,draft.approved_at,snapshot,'1','1','icp_fit_only','fit_processing','prior-cycle') returning id into eid;
 execute 'set local role service_role';
 op:='fit:'||eid;
 perform prepare_ai_application(sid,actor,op,'fit','intelligence.icp_fit','1','fixture',repeat('a',64),jsonb_build_object('evaluationId',eid),'{}',true);
 granted:=claim_ai_execution(sid,actor,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
 fence:=(granted->>'token')::uuid;
 assert dispatch_ai_execution(sid,actor,op,fence)='dispatching';
 assert complete_ai_execution(sid,actor,op,fence,receipt,'{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}')='settled';
 assert apply_fit_application(sid,actor,eid,null,(granted->>'executionId')::bigint,renewed)='REQUALIFICATION_POLICY_UNRESOLVED';
 update subscriptions set status='expired' where id=renewed;
 assert apply_fit_application(sid,actor,eid,null,(granted->>'executionId')::bigint)='REQUALIFICATION_POLICY_UNRESOLVED';
 assert (select count(*)=1 and bool_and(subscription_id<>renewed) from usage_events
   where startup_id=sid and operation_key='qualified:'||previous_pid);
 raise notice 'PASS %: original receipt, explicit renewal, cross-cycle hold, historical replay',current_database();
 raise notice 'PASS %: schema, grants, catalog, revisions, jobs, snapshots, duplicates, accounting', current_database();
end $$;
rollback;
