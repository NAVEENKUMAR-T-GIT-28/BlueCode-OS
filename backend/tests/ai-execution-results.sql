-- Disposable database only; rollback all fixtures.
begin;
do $$
declare sid uuid; actor uuid; c jsonb; tok uuid; eid bigint; r jsonb:='{"inputTokens":1,"outputTokens":2,"totalTokens":3,"latencyMs":4}'; payload jsonb:='{"draft":"fixture"}'; period uuid; other uuid; foreign_actor uuid; same_actor uuid; before_row jsonb; state_row jsonb; state_id bigint; state_token uuid; mismatch text[];
begin
 assert public.bluecode_schema_version()=40;
 assert not has_table_privilege('service_role','public.ai_execution_results','INSERT');
 assert not has_table_privilege('service_role','public.ai_execution_results','SELECT');
 assert not has_function_privilege('authenticated','public.complete_ai_execution(uuid,uuid,text,uuid,jsonb,jsonb)','EXECUTE');
 raise notice 'PASS B2 result permissions';
 insert into public.startups(company_name) values('B2 fixture') returning id into sid;
 insert into public.users(startup_id,name,email,password_hash) values(sid,'Fixture',sid||'@example.invalid','unused') returning id into actor;
 insert into public.subscriptions(startup_id,plan_code,ends_at) values(sid,'trial',now()+interval '1 day') returning id into period;
 c:=public.claim_ai_execution(sid,actor,'b2-fixture','outreach.generate','1','fixture',repeat('a',64),repeat('b',32));
 assert c->>'status'='claimed'; tok:=(c->>'token')::uuid; eid:=(c->>'executionId')::bigint;
 begin
 perform public.complete_ai_execution(sid,actor,'b2-fixture',tok,r,payload);
 raise exception 'Undispatched completion accepted'; exception when insufficient_privilege then null; end;
 assert public.dispatch_ai_execution(sid,actor,'b2-fixture',tok)='dispatching';
 select to_jsonb(u) into before_row from public.usage_events u where id=eid;
 begin
 perform public.settle_claimed_ai(sid,actor,'b2-fixture',tok,'confirmed',r);
 raise exception 'Successful settlement bypass accepted'; exception when insufficient_privilege then null; end;
 assert (select to_jsonb(u)=before_row from public.usage_events u where id=eid);
 assert not exists(select 1 from public.ai_execution_results where execution_id=eid);
 raise notice 'PASS B2 P03 legacy successful settlement denied without mutation';
 begin
 perform public.complete_ai_execution(sid,actor,'b2-fixture',gen_random_uuid(),r,payload);
 raise exception 'Wrong token accepted'; exception when insufficient_privilege then null; end;
 begin
 perform public.complete_ai_execution(sid,actor,'b2-fixture',tok,r,'[]');
 raise exception 'Invalid output accepted'; exception when invalid_parameter_value then null; end;
 assert (select outcome='pending' from public.usage_events where id=eid);
 assert not exists(select 1 from public.ai_execution_results where execution_id=eid);
 -- Exercise the exact JSONB text limit without changing the main fixture.
 state_row:=jsonb_build_object('fit',true,'body',repeat('x',262144-octet_length('{"fit": true, "body": ""}')));
 assert octet_length(state_row::text)=262144;
 begin
   perform public.complete_ai_execution(sid,actor,'b2-fixture',tok,r,jsonb_set(state_row,'{body}',to_jsonb((state_row->>'body')||'x')));
   raise exception 'Oversized result accepted';
 exception when invalid_parameter_value then null; end;
 begin
   assert public.complete_ai_execution(sid,actor,'b2-fixture',tok,r,state_row)='settled';
   raise exception 'Roll back boundary fixture' using errcode='P0037';
 exception when sqlstate 'P0037' then null; end;
 raise notice 'PASS B2 JSONB 262144 accepted, 262145 rejected';
 raise notice 'PASS B2 dispatch, token and invalid result guards';
 insert into public.startups(company_name) values('Foreign') returning id into other;
 insert into public.users(startup_id,name,email,password_hash) values(other,'Foreign',other||'@example.invalid','unused') returning id into foreign_actor;
 -- Production currently permits one user per startup. Relax only in this
 -- rolled-back fixture to exercise the independent same-tenant owner guard.
 drop index public.users_one_user_per_startup_key;
 insert into public.users(startup_id,name,email,password_hash) values(sid,'Alternate',gen_random_uuid()||'@example.invalid','unused') returning id into same_actor;
 begin
 perform public.complete_ai_execution(sid,same_actor,'b2-fixture',tok,r,payload);
 raise exception 'Wrong founder accepted'; exception when insufficient_privilege then null; end;
 begin
 perform public.complete_ai_execution(other,foreign_actor,'b2-fixture',tok,r,payload);
 raise exception 'Wrong tenant accepted'; exception when insufficient_privilege then null; end;
 raise notice 'PASS B2 tenant and founder isolation';
 select to_jsonb(u) into before_row from public.usage_events u where id=eid;
 begin
 perform public.complete_ai_execution(sid,actor,'b2-fixture',tok,r,null);
 raise exception 'NULL result accepted'; exception when invalid_parameter_value then null; end;
 assert (select to_jsonb(u)=before_row from public.usage_events u where id=eid);
 -- Force the result insert to fail after settlement using a temporary constraint.
 alter table public.ai_execution_results add constraint b2_fixture_failure check (result <> '{"draft":"fixture"}'::jsonb);
 begin
 perform public.complete_ai_execution(sid,actor,'b2-fixture',tok,r,payload);
 raise exception 'Injected failure accepted'; exception when check_violation then null; end;
 alter table public.ai_execution_results drop constraint b2_fixture_failure;
 assert (select to_jsonb(u)=before_row from public.usage_events u where id=eid);
 assert not exists(select 1 from public.ai_execution_results where execution_id=eid);
 raise notice 'PASS B2 atomic rollback after settlement';
 assert public.complete_ai_execution(sid,actor,'b2-fixture',tok,r,payload)='settled';
 assert public.complete_ai_execution(sid,actor,'b2-fixture',tok,r,payload)='duplicate';
 begin
 perform public.complete_ai_execution(sid,actor,'b2-fixture',tok,r,'{"draft":"changed"}');
 raise exception 'Conflicting result accepted'; exception when check_violation then null; end;
 begin
 perform public.complete_ai_execution(sid,actor,'b2-fixture',tok,'{"inputTokens":2,"outputTokens":2,"totalTokens":4,"latencyMs":4}',payload);
 raise exception 'Conflicting receipt accepted'; exception when check_violation then null; end;
 raise notice 'PASS B2 conflicting result and receipt rejected';
 assert (select result=payload from public.ai_execution_results where execution_id=eid);
 assert (select outcome='confirmed' and subscription_id=period and runtime_ai->'receipt'=r from public.usage_events where id=eid);
 raise notice 'PASS B2 atomic commit and identical replay';
 assert not has_function_privilege('anon','public.retrieve_ai_execution_result(uuid,uuid,text,bigint,text,text,text,text)','EXECUTE');
 assert not has_function_privilege('authenticated','public.retrieve_ai_execution_result(uuid,uuid,text,bigint,text,text,text,text)','EXECUTE');
 assert has_function_privilege('service_role','public.retrieve_ai_execution_result(uuid,uuid,text,bigint,text,text,text,text)','EXECUTE');
 select to_jsonb(u) into before_row from public.usage_events u where id=eid;
 assert public.retrieve_ai_execution_result(sid,actor,'b2-fixture',eid,'outreach.generate','1','fixture',repeat('a',64))=jsonb_build_object('status','completed','executionId',eid::text,'result',payload,'receipt',r,'traceId',repeat('b',32));
 assert public.retrieve_ai_execution_result(sid,actor,'absent',eid,'outreach.generate','1','fixture',repeat('a',64))->>'status'='not_found';
 begin
 perform public.retrieve_ai_execution_result(sid,actor,'b2-fixture',eid,'outreach.generate','1','fixture',repeat('c',64));
 raise exception 'Wrong fingerprint accepted'; exception when insufficient_privilege then null; end;
 begin
 perform public.retrieve_ai_execution_result(sid,actor,'b2-fixture',eid+1,'outreach.generate','1','fixture',repeat('a',64));
 raise exception 'Wrong execution accepted'; exception when insufficient_privilege then null; end;
 begin
 perform public.retrieve_ai_execution_result(sid,foreign_actor,'b2-fixture',eid,'outreach.generate','1','fixture',repeat('a',64));
 raise exception 'Wrong founder accepted'; exception when insufficient_privilege then null; end;
 assert (select to_jsonb(u)=before_row from public.usage_events u where id=eid);
 raise notice 'PASS B2 P02 authorized retrieval without accounting mutation';
 -- Each identity dimension must independently fail closed.
 foreach mismatch slice 1 in array array[['intelligence.icp_fit','1','fixture'],['outreach.generate','2','fixture'],['outreach.generate','1','other-model']] loop
   begin
   perform public.retrieve_ai_execution_result(sid,actor,'b2-fixture',eid,mismatch[1],mismatch[2],mismatch[3],repeat('a',64));
   raise exception 'Mismatched metadata accepted'; exception when insufficient_privilege then null; end;
 end loop;
 begin
 perform public.retrieve_ai_execution_result(sid,same_actor,'b2-fixture',eid,'outreach.generate','1','fixture',repeat('a',64));
 raise exception 'Alternate owner accepted'; exception when insufficient_privilege then null; end;
 assert public.retrieve_ai_execution_result(other,foreign_actor,'b2-fixture',eid,'outreach.generate','1','fixture',repeat('a',64))=jsonb_build_object('status','not_found');
 assert (select to_jsonb(u)=before_row from public.usage_events u where id=eid);
 raise notice 'PASS B2 P02 independent identity and alternate owner guards';
 -- Historical B1 success: valid identity but no persisted result.
 c:=public.claim_ai_execution(sid,actor,'b2-historical','outreach.generate','1','fixture',repeat('a',64),repeat('b',32));
 assert c->>'status'='claimed'; state_id:=(c->>'executionId')::bigint; state_token:=(c->>'token')::uuid;
 assert public.dispatch_ai_execution(sid,actor,'b2-historical',state_token)='dispatching';
 assert public.settle_ai_execution(sid,actor,'b2-historical','confirmed',r)='settled';
 select to_jsonb(u) into state_row from public.usage_events u where id=state_id;
 assert public.retrieve_ai_execution_result(sid,actor,'b2-historical',state_id,'outreach.generate','1','fixture',repeat('a',64))=jsonb_build_object('status','historical');
 assert (select to_jsonb(u)=state_row from public.usage_events u where id=state_id);
 assert not exists(select 1 from public.ai_execution_results where execution_id=state_id);
 -- Pre-B1 historical execution has no fingerprint or dispatch ownership.
 assert public.reserve_ai_execution(sid,actor,'b2-pre-b1','outreach.generate','1','fixture')='reserved';
 assert public.settle_ai_execution(sid,actor,'b2-pre-b1','confirmed',r)='settled';
 select id,to_jsonb(u) into state_id,state_row from public.usage_events u where startup_id=sid and operation_key='b2-pre-b1' and ai_request_hash is null;
 assert state_id is not null;
 c:=public.claim_ai_execution(sid,actor,'b2-pre-b1','outreach.generate','1','fixture',repeat('c',64),repeat('d',32));
 assert c->>'status'='duplicate' and c->>'state'='legacy' and c->>'executionId'=state_id::text and not (c ? 'token');
 assert public.retrieve_ai_execution_result(sid,actor,'b2-pre-b1',state_id,'outreach.generate','1','fixture',repeat('c',64))=jsonb_build_object('status','historical');
 assert (select to_jsonb(u)=state_row from public.usage_events u where id=state_id);
 assert not exists(select 1 from public.ai_execution_results where execution_id=state_id);
 raise notice 'PASS B2 P04 historical missing fingerprint cannot replay';
 -- Both general usage projections must exclude the private result.
 assert not exists(select 1 from public.founder_usage(sid,'epoch'::timestamptz,null) u where to_jsonb(u) ?| array['result','draft','runtime_ai','receipt']);
 assert not (public.founder_allowance_usage(sid,actor)::text like '%"draft"%');
 assert not (public.founder_allowance_usage(sid,actor)::text like '%"result"%');
 assert not (select to_jsonb(u) ? 'result' from public.usage_events u where id=eid);
 raise notice 'PASS B2 P04 general usage projections exclude private result';
 -- Pending and uncertain results must not expose output or mutate accounting.
 c:=public.claim_ai_execution(sid,actor,'b2-state','outreach.generate','1','fixture',repeat('a',64),repeat('b',32));
 assert c->>'status'='claimed'; state_id:=(c->>'executionId')::bigint; state_token:=(c->>'token')::uuid;
 select to_jsonb(u) into state_row from public.usage_events u where id=state_id;
 assert public.retrieve_ai_execution_result(sid,actor,'b2-state',state_id,'outreach.generate','1','fixture',repeat('a',64))=jsonb_build_object('status','pending');
 assert (select to_jsonb(u)=state_row from public.usage_events u where id=state_id);
 assert public.dispatch_ai_execution(sid,actor,'b2-state',state_token)='dispatching';
 assert public.settle_claimed_ai(sid,actor,'b2-state',state_token,'uncertain',r)='settled';
 select to_jsonb(u) into state_row from public.usage_events u where id=state_id;
 assert public.retrieve_ai_execution_result(sid,actor,'b2-state',state_id,'outreach.generate','1','fixture',repeat('a',64))=jsonb_build_object('status','uncertain');
 assert (select to_jsonb(u)=state_row from public.usage_events u where id=state_id);
 assert not exists(select 1 from public.ai_execution_results where execution_id=state_id);
 assert public.dispatch_ai_execution(sid,actor,'b2-state',state_token)='denied';
 raise notice 'PASS B2 P02 historical pending uncertain recovery without mutation';
end $$;
rollback;
