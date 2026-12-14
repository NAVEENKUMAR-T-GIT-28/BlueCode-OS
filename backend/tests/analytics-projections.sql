-- BC06: disposable, rollback-only analytics contract.
begin;
set local plpgsql.check_asserts=on;
do $$ begin
 if current_database() not in ('upgrade_test','fresh_test') or session_user<>'bc03_local'
 or inet_server_addr() is distinct from '127.0.0.1'::inet then raise exception 'Disposable local fixture required'; end if;
end $$;
set local role service_role;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); ua uuid:=gen_random_uuid(); ub uuid:=gen_random_uuid(); r jsonb;
begin
 assert bluecode_schema_version()=46;
 assert has_function_privilege('service_role','public.followup_actionable(public.followup_sequences)','EXECUTE');
 assert not has_function_privilege('anon','public.followup_actionable(public.followup_sequences)','EXECUTE');
 assert not has_function_privilege('authenticated','public.followup_actionable(public.followup_sequences)','EXECUTE');
 assert not has_function_privilege('anon','public.founder_report(uuid,timestamptz,timestamptz)','EXECUTE');
 assert not has_function_privilege('authenticated','public.email_overview(uuid,uuid,text)','EXECUTE');
 insert into startups(id,company_name,product,problem_solved,setup_complete) values(a,'Analytics A','A','A',true),(b,'Analytics B','B','B',true);
 insert into users(id,startup_id,name,email,password_hash) values(ua,a,'A',ua||'@example.invalid','unused'),(ub,b,'B',ub||'@example.invalid','unused');
 insert into prospects(startup_id,company,domain,source) values(b,'Other tenant','other.example.invalid','manual'),(a,'Mock','mock.example.invalid','Illustrative mock record');
 r:=email_overview(a,ua,'dashboard');
 assert r#>>'{counts,total}'='0' and r#>>'{counts,contactedStage}'='0';
 assert r->'pilot'='null'::jsonb;
 r:=founder_report(a,now()-interval '1 day',now());
 assert r->'queued'='null'::jsonb and r->'drafts'='null'::jsonb and r->'booked'='null'::jsonb;
 assert r->'fitRate'='null'::jsonb and r->>'contacted'='0';
 r:=founder_pipeline_counts(a);
 assert r->'meetingsBooked'='null'::jsonb and r->>'followUpsNeeded'='0';
 r:=email_overview(a,ua,'pilot');
 assert r#>>'{eligibility,pilotReportReady}'='false' and not (r ? 'summary');
 begin
  perform email_overview(a,ub,'dashboard');
  raise exception 'Cross-tenant read accepted' using errcode='XX000';
 exception when raise_exception then
  if sqlerrm<>'Denied' then raise; end if;
 end;
 raise notice 'PASS BC06 empty, mock, tenant, unavailable and report gate';
end $$;
-- Privileged fixture setup only; the actual read runs as service_role.
reset role;
do $$
declare sid uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid(); iid uuid:=gen_random_uuid(); pid uuid; n int; r jsonb; expected jsonb;
begin
 insert into startups(id,company_name,product,problem_solved,setup_complete) values(sid,'Ranking fixture','A','A',true);
 insert into users(id,startup_id,name,email,password_hash) values(actor,sid,'Owner',actor||'@example.invalid','unused');
 insert into icps(id,startup_id,is_approved,approved_at,updated_at) values(iid,sid,true,now(),now());
 for n in 1..5 loop
  pid:=('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
  insert into prospects(id,startup_id,company,domain,source) values(pid,sid,'Rank '||n,'rank'||n||'.example.invalid','manual');
  insert into prospect_evaluations(startup_id,prospect_id,icp_id,icp_revision,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,exact_fit_score,final_score)
   values(sid,pid,iid,now(),'{}','1','1',case when n=5 then 'icp_fit_only' else 'full' end,'qualified','rank-'||n,case when n=5 then 100 when n=1 then 99 when n in (2,3) then 98 else 90 end,90+n);
 end loop;
 execute 'set local role service_role';
 r:=read_discovery(sid,actor,'{"view":"leads","development":false,"priority":"Hot","sort":"exactFit","page":1,"limit":3}');
 select jsonb_agg(x->>'company' order by ord) into expected from jsonb_array_elements(r->'items') with ordinality as t(x,ord);
 assert expected is not distinct from '["Rank 1","Rank 2","Rank 3"]'::jsonb, 'Exact-fit ranking or stable tie order incorrect';
 assert r->>'total'='4', 'Production provisional exclusion incorrect';
 r:=read_discovery(sid,actor,'{"view":"leads","development":false,"priority":"Hot","page":1,"limit":3}');
 select jsonb_agg(x->>'company' order by ord) into expected from jsonb_array_elements(r->'items') with ordinality as t(x,ord);
 assert expected is not distinct from '["Rank 4","Rank 3","Rank 2"]'::jsonb, 'Legacy final-score ordering changed';
 raise notice 'PASS BC06 populated priority ranking, ties, production exclusion and legacy order';
end $$;
rollback;
