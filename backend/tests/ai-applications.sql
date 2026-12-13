-- Disposable synthetic fixtures only. Test both the service ACL and owner-side invariants.
begin;
set local plpgsql.check_asserts=on;
do $$
declare p text;
begin
 assert public.bluecode_schema_version()=38;
 assert (select relrowsecurity from pg_class where oid='public.ai_business_applications'::regclass);
 foreach p in array array['anon','authenticated','service_role'] loop
   assert not has_table_privilege(p,'public.outreach_batches','insert,update,delete,truncate,trigger');
   assert (select count(*)=6 and bool_and(has_function_privilege(p,oid,'execute')=
     (p='service_role' and proname in ('outreach_generation','apply_outreach_application')))
     from pg_proc where pronamespace='public'::regnamespace and proname in
      ('outreach_generation','apply_outreach_application','guard_initial_draft','outreach_input','review_initial_revision','refresh_initial_batch'));
   assert not has_table_privilege(p,'public.prospect_evaluations','insert,update,delete,truncate,trigger');
   assert (select count(*)=6 and bool_and(has_function_privilege(p,oid,'execute')=
      (p='service_role' and proname in ('apply_fit_application','recover_discovery_fit')))
     from pg_proc where pronamespace='public'::regnamespace and proname in
      ('apply_fit_application','recover_discovery_fit','write_fit_evaluation','derive_fit_result','reserve_fit_snapshot','guard_fit_allowance'));
   assert not has_table_privilege(p,'public.ai_business_applications','select,insert,update,delete,truncate,trigger,references');
   assert (select count(*)=6 and bool_and(proconfig @> array['search_path=pg_catalog, pg_temp']
      and has_function_privilege(p,oid,'execute')=(p='service_role' and proname in ('prepare_ai_application','read_ai_application')))
    from pg_proc where pronamespace='public'::regnamespace and proname in
    ('prepare_ai_application','read_ai_application','ai_application_source','guard_ai_application','bind_ai_application','guard_managed_business_write'));
 end loop;
 if current_database()='upgrade_test' then
   assert exists(select from usage_events where operation_key='pending37' and outcome='pending');
   assert exists(select from usage_events u join ai_execution_results r on r.execution_id=u.id where operation_key='history37');
   assert not exists(select from ai_business_applications);
 end if;
 raise notice 'PASS B3 schema, RLS, exact roles, private helpers and historical compatibility';
end $$;
set local role service_role;
do $$
declare
 sid uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); foreign_actor uuid:=gen_random_uuid();
 pid uuid:=gen_random_uuid(); iid uuid:=gen_random_uuid(); eid uuid:=gen_random_uuid(); jid uuid:=gen_random_uuid();
 person uuid:=gen_random_uuid(); batch uuid:=gen_random_uuid(); oid uuid:=gen_random_uuid(); rev uuid:=gen_random_uuid();
 seq uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); fit_pid uuid:=gen_random_uuid();
 target jsonb; changed jsonb; op text; app uuid; second uuid; c jsonb; xid bigint; result jsonb;
 hash text:=repeat('a',64); trace text:=repeat('b',32); wf text:='outreach.generate';
 receipt jsonb:='{"inputTokens":2,"outputTokens":5,"totalTokens":7,"latencyMs":42}';
 output jsonb:='{"subject":"Fixture","body":"Private draft","personalizationReason":"Fixture","evidenceReferences":[],"callToAction":"reply","warnings":[]}';
begin
 insert into startups(id,company_name,setup_complete,onboarding_completed_at,product,problem_solved)
 values(sid,'Fixture',true,now(),'Product','Problem'),(other,'Other',true,now(),'Other','Problem');
 insert into users(id,startup_id,name,email,password_hash) values(actor,sid,'Owner',actor||'@example.invalid','unused'),
   (foreign_actor,other,'Owner',foreign_actor||'@example.invalid','unused');
 insert into subscriptions(startup_id,plan_code,ends_at) values(sid,'trial',now()+interval '1 day'),(other,'trial',now()+interval '1 day');
 insert into icps(id,startup_id,industries,roles,company_size,geography,pain_points,target_company_types)
 values(iid,sid,array['IT'],array['Owner'],'11-50','India','Time','B2B');
 perform founder_manage_icp(sid,actor,iid,null,updated_at) from icps where id=iid;
 insert into prospects(id,startup_id,company,domain) values(pid,sid,'Company','company.invalid'),(fit_pid,sid,'Fit','fit.invalid');
 insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,pid,iid),(sid,fit_pid,iid);
 insert into discovery_jobs(id,startup_id,founder_id,icp_id,revision,criteria_snapshot,request_key,requested_count,effective_count,status)
 select jid,sid,actor,iid,approved_at,'{}','job',25,25,'completed' from icps where id=iid;
 insert into decision_makers(id,startup_id,prospect_id,name,email,position) values(person,sid,pid,'Fixture','owner@company.invalid','Owner');
 insert into discovery_items(startup_id,job_id,prospect_id,observation,contact_ids)
 values(sid,jid,pid,'{"domain":"company.invalid","company":"Fixture"}',array[person]);
 execute 'reset role';
   insert into prospect_evaluations(id,startup_id,prospect_id,icp_id,icp_revision,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key)
 select eid,sid,pid,iid,approved_at,jid,'{}','1','1','icp_fit_only','qualified','initial' from icps where id=iid;
 insert into outreach_batches(id,startup_id,user_id,request_key,requested_count,status) values(batch,sid,actor,'initial',1,'generating');
 execute 'set local role service_role';
 target:=jsonb_build_object('batchId',batch,'evaluationId',eid,'contactId',person,'itemIndex',1);
 op:='outreach:'||batch||':'||pid;
 begin
   perform prepare_ai_application(other,foreign_actor,op,'initial',wf,'1','fixture',hash,target,'{}',true);
   raise exception 'Cross-tenant target accepted';
 exception when invalid_parameter_value then null; end;
 begin
   perform prepare_ai_application(sid,foreign_actor,op,'initial',wf,'1','fixture',hash,target,'{}',true);
   raise exception 'Wrong actor accepted';
 exception when insufficient_privilege then null; end;
 begin
   perform prepare_ai_application(sid,actor,op,'initial','intelligence.icp_fit','1','fixture',hash,target,'{}',true);
   raise exception 'Wrong workflow accepted';
 exception when check_violation then null; end;
 begin
   perform prepare_ai_application(sid,actor,op,'initial',wf,'1','fixture',hash,target||'{"stage":2}','{}',true);
   raise exception 'Wrong fields accepted';
 exception when invalid_parameter_value then null; end;
 begin
   perform prepare_ai_application(sid,actor,op,'initial',wf,'1','fixture',hash,target,'{}',true);
   raise exception 'rollback' using errcode='P0038';
 exception when sqlstate 'P0038' then null; end;
 begin
   perform read_ai_application(sid,actor,gen_random_uuid(),op);
   raise exception 'Rolled back intent readable';
 exception when insufficient_privilege then null; end;
 app:=prepare_ai_application(sid,actor,op,'initial',wf,'1','fixture',hash,target,'{}',true);
 assert app=prepare_ai_application(sid,actor,op,'initial',wf,'1','fixture',hash,target,'{}',true);
 assert read_ai_application(sid,actor,app,op)->>'state'='intent';
 foreach changed in array array[target||jsonb_build_object('contactId',gen_random_uuid()),target||'{"itemIndex":2}'] loop
   begin
     perform prepare_ai_application(sid,actor,op,'initial',wf,'1','fixture',hash,changed,'{}',true);
     raise exception 'Conflicting target accepted';
   exception when check_violation then null; end;
 end loop;
 begin
   perform prepare_ai_application(sid,actor,op,'initial',wf,'1','fixture',hash,target,'{"tone":"changed"}',true);
   raise exception 'Conflicting settings accepted';
 exception when check_violation then null; end;
 begin
   perform prepare_ai_application(sid,actor,op,'initial',wf,'1','fixture',trace||trace,target,'{}',true);
   raise exception 'Conflicting fingerprint accepted';
 exception when check_violation then null; end;
 raise notice 'PASS B3 authorized initial intent, identity, invalid fields, conflicting request, replay';
 begin
   perform claim_ai_execution(sid,actor,op,wf,'1','wrong',hash,trace);
   raise exception 'Wrong model bound';
 exception when check_violation then null; end;
 begin
   perform claim_ai_execution(sid,actor,op,wf,'1','fixture',trace||trace,trace);
   raise exception 'Wrong fingerprint bound';
 exception when check_violation then null; end;
 begin
   c:=claim_ai_execution(sid,actor,op,wf,'1','fixture',hash,trace);
   assert read_ai_application(sid,actor,app,op)->>'executionId'=c->>'executionId';
   raise exception 'rollback' using errcode='P0038';
 exception when sqlstate 'P0038' then null; end;
 assert read_ai_application(sid,actor,app,op)->>'state'='intent';
 assert not exists(select from usage_events where startup_id=sid and operation_key=op);
 c:=claim_ai_execution(sid,actor,op,wf,'1','fixture',hash,trace);
 xid:=(c->>'executionId')::bigint;
 assert read_ai_application(sid,actor,app,op,xid)#>>'{execution,status}'='pending';
 assert claim_ai_execution(sid,actor,op,wf,'1','fixture',hash,trace)->>'executionId'=xid::text;
 begin
   perform read_ai_application(sid,actor,app,op,xid+1);
   raise exception 'Wrong execution accepted';
 exception when insufficient_privilege then null; end;
 begin
   perform read_ai_application(other,foreign_actor,app,op,xid);
   raise exception 'Cross-tenant retrieval accepted';
 exception when insufficient_privilege then null; end;
 begin
   perform read_ai_application(sid,foreign_actor,app,op,xid);
   raise exception 'Cross-founder retrieval accepted';
 exception when insufficient_privilege then null; end;
 begin
   update decision_makers set email='changed@company.invalid' where id=person;
   perform dispatch_ai_execution(sid,actor,op,(c->>'token')::uuid);
   raise exception 'Changed contact dispatched';
 exception when check_violation then null; end;
 assert dispatch_ai_execution(sid,actor,op,(c->>'token')::uuid)='dispatching';
 assert complete_ai_execution(sid,actor,op,(c->>'token')::uuid,receipt,output)='settled';
 result:=read_ai_application(sid,actor,app,op,xid);
 assert result->'execution'=jsonb_build_object('status','completed','executionId',xid::text,'result',output,'traceId',trace,'receipt',receipt);
 assert not (read_ai_application(sid,actor,app,op) ? 'execution');
 assert dispatch_ai_execution(sid,actor,op,(c->>'token')::uuid)='denied';
 begin
   perform outreach_revision(sid,actor,'create',jsonb_build_object('batch',batch,'evaluation',eid,'contact',person,
     'recipient','owner@company.invalid','development',true,'provider','ollama','model','fixture','subject','Wrong','body','Wrong'));
   raise exception 'Managed result accepted in legacy writer';
 exception when insufficient_privilege then null; end;
 assert not exists(select from outreach where batch_id=batch);
 raise notice 'PASS B3 claim rollback, authoritative B2 retrieval, stale target fencing, no receipt-only creation';
 begin
   update subscriptions set ends_at=clock_timestamp()-interval '1 second',started_at=clock_timestamp()-interval '1 day' where startup_id=sid;
   perform read_ai_application(sid,actor,app,op,xid);
   raise exception 'Expired entitlement recovered private result';
 exception when raise_exception then if sqlerrm<>'SUBSCRIPTION_REQUIRED' then raise; end if; end;
 begin
   update startups set status='suspended' where id=sid;
   perform read_ai_application(sid,actor,app,op,xid);
   raise exception 'Suspended workspace recovered result';
 exception when insufficient_privilege then null; end;
 assert read_ai_application(sid,actor,app,op,xid)=result;
 begin
   update ai_business_applications set state='applied';
   raise exception 'Direct state mutation';
 exception when insufficient_privilege then null; end;
 begin
   truncate ai_business_applications;
   raise exception 'Direct truncate';
 exception when insufficient_privilege then null; end;
 begin
   delete from ai_business_applications;
   raise exception 'Direct deletion';
 exception when insufficient_privilege then null; end;
 raise notice 'PASS B3 entitlement, suspension and service role write denial';

 execute 'reset role';
 insert into outreach(id,startup_id,prospect_id,decision_maker_id,evaluation_id,subject,body) values(oid,sid,pid,person,eid,'Subject','Body');
 insert into outreach_draft_revisions(id,startup_id,outreach_id,revision,subject,recipient,body,content_hash,context_snapshot)
 values(rev,sid,oid,1,'Subject','owner@company.invalid','Body','fixture','{"domain":"company.invalid"}');
 execute 'set local role service_role';
 op:='outreach-regenerate:'||oid||':'||req;
 target:=jsonb_build_object('requestId',req,'outreachId',oid,'revisionId',rev);
 second:=prepare_ai_application(sid,actor,op,'regenerate',wf,'1','fixture',hash,target,'{}',true);
 begin
   perform prepare_ai_application(sid,actor,op,'regenerate',wf,'1','fixture',hash,target||jsonb_build_object('revisionId',gen_random_uuid()),'{}',true);
   raise exception 'Source reassignment';
 exception when check_violation then null; end;
 perform outreach_revision(sid,actor,'approve',jsonb_build_object('revisionId',rev,'development',true));
 begin
   perform claim_ai_execution(sid,actor,op,wf,'1','fixture',hash,trace);
   raise exception 'Approved revision replaced';
 exception when raise_exception then if sqlerrm<>'Invalid regeneration' then raise; end if; end;
 assert read_ai_application(sid,actor,second,op)->>'state'='intent';
 update outreach set status='sent' where id=oid;
 insert into mail_messages(id,startup_id,request_key,outreach_id,sender,recipient,subject,body,thread_id,gmail_id,tracking_token,submission)
 values(mid,sid,'outreach:'||oid,oid,'sender@example.invalid','owner@company.invalid','Subject','Sent','thread','gmail',gen_random_uuid(),'SUBMITTED');
 insert into followup_sequences(id,startup_id,outreach_id,original_id,original_sent_at,status,first_body,final_body)
 values(seq,sid,oid,mid,now(),'due','','');
 req:=gen_random_uuid();
 op:='followup-draft:'||seq||':'||req;
 target:=jsonb_build_object('sequenceId',seq,'stage',1,'requestId',req,'revisionId',null);
 second:=prepare_ai_application(sid,actor,op,'followup',wf,'1','fixture',hash,target,'{"callToAction":"reply"}');
 c:=claim_ai_execution(sid,actor,op,wf,'1','fixture',hash,trace);
 assert dispatch_ai_execution(sid,actor,op,(c->>'token')::uuid)='dispatching';
 assert complete_ai_execution(sid,actor,op,(c->>'token')::uuid,receipt,output)='settled';
 begin
   perform followup_action(sid,actor,seq,'generate',jsonb_build_object('operationKey',op,'stage',1,'body','Wrong'));
   raise exception 'Managed follow-up receipt used directly';
 exception when insufficient_privilege then null; end;
 assert not exists(select from outreach_draft_revisions where outreach_id=oid and stage>0);
 req:=gen_random_uuid();
 op:='followup-draft:'||seq||':'||req;
 target:=target||jsonb_build_object('requestId',req);
 perform claim_ai_execution(sid,actor,op,wf,'1','fixture',hash,trace);
 begin
   perform prepare_ai_application(sid,actor,op,'followup',wf,'1','fixture',hash,target,'{"callToAction":"reply"}');
   raise exception 'Adopted pre-existing execution';
 exception when check_violation then null; end;
 raise notice 'PASS B3 regeneration and follow-up targets, approval fence, legacy receipt and adoption rejected';

 execute 'reset role';
   insert into prospect_evaluations(startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key)
 select sid,fit_pid,iid,approved_at,'{"mappingBlockedReason":null,"company":{"type":"B2B"}}','1','1','icp_fit_only','fit_processing','fit'
 from icps where id=iid returning id into eid;
   execute 'set local role service_role';
 op:='fit:'||eid;
 target:=jsonb_build_object('evaluationId',eid);
 second:=prepare_ai_application(sid,actor,op,'fit','intelligence.icp_fit','1','fixture',hash,target,'{}',true);
 c:=claim_ai_execution(sid,actor,op,'intelligence.icp_fit','1','fixture',hash,trace);
 assert read_ai_application(sid,actor,second,op)->>'executionId'=c->>'executionId';
 begin
   perform finish_fit_evaluation(sid,actor,eid,'{"status":"insufficient_data","fitScore":null}');
   raise exception 'Legacy evaluation writer accepted';
 exception when insufficient_privilege then null; end;
 assert dispatch_ai_execution(sid,actor,op,(c->>'token')::uuid)='dispatching';
 assert settle_claimed_ai(sid,actor,op,(c->>'token')::uuid,'uncertain',receipt)='settled';
 assert read_ai_application(sid,actor,second,op,(c->>'executionId')::bigint)->'execution'='{"status":"uncertain"}';
 raise notice 'PASS B3 fit binding and uncertain hold, legacy finish denied';
end $$;
reset role;
do $$
begin
 assert (select count(*)=4 and count(execution_id)=3 from ai_business_applications);
 begin
   update ai_business_applications set prospect_id=gen_random_uuid() where kind='initial';
   raise exception 'Mutable target';
 exception when check_violation then null; end;
 begin
   update ai_business_applications set source_revision_id=gen_random_uuid() where kind='regenerate';
   raise exception 'Mutable source';
 exception when check_violation then null; end;
 begin
   update ai_business_applications set state='applied',applied_at=now() where kind='fit';
   raise exception 'Arbitrary application';
 exception when check_violation then null; end;
 begin
   update ai_business_applications set execution_id=(select execution_id from ai_business_applications where kind='initial'),
     state='bound',bound_at=now() where kind='regenerate';
   raise exception 'Execution reassigned';
 exception when check_violation then null; end;
 begin
   truncate ai_business_applications;
   raise exception 'Truncation';
 exception when check_violation then null; end;
 raise notice 'PASS B3 immutable identity and state transitions including privileged mutation attempts';
end $$;
rollback;
