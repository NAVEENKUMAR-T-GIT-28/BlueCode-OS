-- Sprint 3A.4. Two unrelated synthetic Founders. All test writes roll back.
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
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 ua uuid:=gen_random_uuid(); ub uuid:=gen_random_uuid();
 pa uuid:=gen_random_uuid(); pb uuid:=gen_random_uuid();
 ia icps; ib icps; ev uuid; op text; r jsonb; test_case record; granted jsonb; fence uuid;
 criteria jsonb:='{"name":"Tenant test","industries":["IT"],"roles":["Owner"],"company_size":"11-50",
   "geography":"India","pain_points":"Time","target_company_types":"B2B",
   "objective":"Book qualified discovery conversations"}';
 receipt jsonb:='{"inputTokens":1,"outputTokens":1,"totalTokens":2,"latencyMs":1}';
 finish jsonb:='{"status":"insufficient_data","fitScore":null}';
begin
 assert current_user='service_role' and bluecode_schema_version()=38;
 assert not exists(select from pg_class where oid in ('public.icps'::regclass,
   'public.prospects'::regclass,'public.prospect_icps'::regclass,'public.prospect_evaluations'::regclass,
   'public.usage_events'::regclass) and (not relrowsecurity
     or has_table_privilege('anon',oid,'SELECT, INSERT, UPDATE, DELETE')
     or has_table_privilege('authenticated',oid,'SELECT, INSERT, UPDATE, DELETE')));
 insert into startups(id,company_name,product,problem_solved,setup_complete)
   values(a,'A','Private A','Problem A',true),(b,'B','Private B','Problem B',true);
 insert into users(id,startup_id,name,email,password_hash)
   values(ua,a,'A',ua||'@example.invalid','unused'),(ub,b,'B',ub||'@example.invalid','unused');
 ia:=founder_manage_icp(a,ua,null,criteria,null);
 ib:=founder_manage_icp(b,ub,null,criteria,null);
 ia:=founder_manage_icp(a,ua,ia.id,null,ia.updated_at);
 ib:=founder_manage_icp(b,ub,ib.id,null,ib.updated_at);
 insert into prospects(id,startup_id,company,description)
   values(pa,a,'A','Evidence A'),(pb,b,'B','Evidence B');
 begin
   insert into prospect_icps(startup_id,prospect_id,icp_id) values(a,pb,ia.id);
   assert false, 'Cross-tenant prospect association accepted';
 exception when foreign_key_violation then null; end;
 begin
   insert into prospect_icps(startup_id,prospect_id,icp_id) values(a,pa,ib.id);
   assert false, 'Cross-tenant ICP association accepted';
 exception when foreign_key_violation then null; end;
 insert into prospect_icps(startup_id,prospect_id,icp_id) values(a,pa,ia.id),(b,pb,ib.id);
 begin
   perform begin_fit_evaluation(a,ua,pa,ia.id,null,'before-trial');
   assert false, 'Unclaimed trial accepted';
 exception when raise_exception then assert sqlerrm='SUBSCRIPTION_REQUIRED'; end;
 insert into subscriptions(startup_id,plan_code,ends_at)
   values(a,'trial',now()+interval '1 day'),(b,'trial',now()+interval '1 day');
 for test_case in select * from (values
    (b,ua,pb,ib.id,'Denied'),(a,ub,pa,ia.id,'Denied'),(a,null,pa,ia.id,'Denied'),
    (a,ua,pb,ia.id,'Invalid evaluation context'),(a,ua,pa,ib.id,'Invalid evaluation context'),
    (a,ua,pb,ib.id,'Invalid evaluation context')
 ) as t(workspace,actor,prospect,icp,expected) loop
   begin
     perform begin_fit_evaluation(test_case.workspace,test_case.actor,test_case.prospect,test_case.icp,null,'shared');
     assert false, 'Unauthorized evaluation accepted';
   exception when raise_exception then assert sqlerrm=test_case.expected,sqlerrm; end;
 end loop;
 update startups set status='suspended' where id=a;
 begin
   perform begin_fit_evaluation(a,ua,pa,ia.id,null,'suspended');
   assert false, 'Suspended workspace accepted';
 exception when raise_exception then assert sqlerrm='Denied'; end;
 update startups set status='active' where id=a;
 update prospects set data_expires_at=now()-interval '1 hour' where id=pa;
 begin
   perform begin_fit_evaluation(a,ua,pa,ia.id,null,'expired-evidence');
   assert false, 'Expired evidence accepted';
 exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
 update prospects set data_expires_at=null where id=pa;
 update subscriptions set started_at=now()-interval '2 days',ends_at=now()-interval '1 day' where startup_id=a;
 begin
   perform begin_fit_evaluation(a,ua,pa,ia.id,null,'expired');
   assert false, 'Expired period accepted';
 exception when raise_exception then assert sqlerrm='SUBSCRIPTION_REQUIRED'; end;
 update subscriptions set ends_at=now()+interval '1 day' where startup_id=a;
 assert not exists(select from prospect_evaluations where startup_id in (a,b));

 -- Same request key is independent across workspaces.
 r:=begin_fit_evaluation(a,ua,pa,ia.id,null,'shared');
 assert r #>> '{input,offering}'=E'Private A\nProblem A' and r #>> '{input,company,description}'='Evidence A';
 ev:=(r->>'evaluationId')::uuid;
 r:=begin_fit_evaluation(b,ub,pb,ib.id,null,'shared');
 assert r #>> '{input,offering}'=E'Private B\nProblem B' and r #>> '{input,company,description}'='Evidence B';
 begin
   perform finish_fit_evaluation(b,ub,ev,finish);
   assert false, 'Foreign evaluation completed';
 exception when no_data_found then null; end;
 begin
   perform finish_fit_evaluation(a,ub,ev,finish);
   assert false, 'Foreign actor completed evaluation';
 exception when insufficient_privilege then assert sqlerrm='Denied'; end;
 assert finish_fit_evaluation(a,ua,ev,finish)='insufficient_data';
 assert finish_fit_evaluation(b,ub,(r->>'evaluationId')::uuid,finish)='insufficient_data';

 -- Separate complete ledger fixture to reach reservation and settlement guards.
 insert into prospects(startup_id,company) values(a,'Ledger control') returning id into pa;
 insert into prospect_icps(startup_id,prospect_id,icp_id) values(a,pa,ia.id);
 execute 'reset role';
   insert into prospect_evaluations(startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,scoring_version,
    prompt_version,mode,status,request_key)
 select a,pa,ia.id,ia.approved_at,jsonb_set(criteria_snapshot,'{company,type}','"B2B"'),
    '1','1','icp_fit_only','fit_processing','ledger' from prospect_evaluations where id=ev returning id into ev;
   execute 'set local role service_role';
 op:='fit:'||ev;
 begin
   perform claim_ai_execution(b,ub,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
   assert false, 'Foreign evaluation reserved';
 exception when raise_exception then assert sqlerrm='Invalid evaluation context'; end;
 begin
   perform claim_ai_execution(a,ub,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
   assert false, 'Foreign actor reserved usage';
 exception when insufficient_privilege then assert sqlerrm='Denied'; end;
 assert not exists(select from usage_events where startup_id in (a,b));
 update startups set onboarding_completed_at=now() where id=a;
 perform prepare_ai_application(a,ua,op,'fit','intelligence.icp_fit','1','fixture',repeat('a',64),jsonb_build_object('evaluationId',ev),'{}',true);
 granted:=claim_ai_execution(a,ua,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32));
   assert granted->>'status'='claimed';
   fence:=(granted->>'token')::uuid;
   assert dispatch_ai_execution(a,ua,op,fence)='dispatching';
 begin
   perform complete_ai_execution(a,ub,op,fence,receipt,'{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}');
   assert false, 'Foreign actor settled usage';
 exception when insufficient_privilege then assert sqlerrm='Denied'; end;
 begin
   perform complete_ai_execution(b,ub,op,fence,receipt,'{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}');
   assert false, 'Foreign tenant settled usage';
 exception when insufficient_privilege then assert sqlerrm='Denied'; end;
 assert (select outcome='pending' from usage_events where startup_id=a and operation_key=op);
 assert claim_ai_execution(a,ua,op,'intelligence.icp_fit','1','fixture',repeat('a',64),repeat('b',32))->>'status'='duplicate';
 perform cancel_founder_trial(a,ua);
 assert complete_ai_execution(a,ua,op,fence,receipt,'{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}')='settled';
 assert complete_ai_execution(a,ua,op,fence,receipt,'{"status":"evaluated","businessRelevanceScore":80,"confidence":85,"reasoning":"Model rationale","evidenceReferences":["company_description","founder_offering"],"missingInformation":[]}')='duplicate';
 begin
   perform apply_fit_application(b,ub,ev,null,(granted->>'executionId')::bigint);
   assert false,'Cross-tenant application';
 exception when insufficient_privilege then null; end;
 begin
   perform apply_fit_application(a,ua,ev,null,(granted->>'executionId')::bigint);
   assert false,'Expired entitlement';
 exception when raise_exception then assert sqlerrm='SUBSCRIPTION_REQUIRED'; end;
 assert (select status='fit_processing' and exact_fit_score is null and completed_at is null from prospect_evaluations where id=ev);
 assert (select count(*)=1 and bool_and(startup_id=a and outcome='confirmed' and user_id=ua
   and allowance_category='ai' and runtime_ai->'receipt'=receipt) from usage_events where startup_id in (a,b));
 raise notice 'PASS %: two Founders, composite ownership, entitlements, cancellation, actor-bound settlement',current_database();
end $$;
rollback;
