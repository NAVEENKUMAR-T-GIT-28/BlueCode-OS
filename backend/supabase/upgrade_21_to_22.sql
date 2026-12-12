-- BC-03 Sprint 3A.3. Apply once to schema 21 after review.
begin;
set local search_path = pg_catalog, public, pg_temp;
do $$
begin
 if public.bluecode_schema_version() is distinct from 21 then
   raise exception 'Expected schema 21';
 end if;
 if to_regprocedure('public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text)') is null
    or to_regprocedure('public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,timestamptz,text,jsonb)') is not null
    or to_regprocedure('public.finish_fit_evaluation(uuid,uuid,uuid,jsonb)') is null
    or to_regprocedure('public.reserve_ai_execution(uuid,uuid,text,text,text,text)') is null
    or not exists (select from pg_trigger where tgrelid='public.icps'::regclass
                   and tgname='trg_icps_upd' and tgfoid='public.set_updated_at()'::regprocedure
                   and tgenabled in ('O','A')) then
   raise exception 'Expected schema 21 qualification functions and ICP timestamp trigger';
 end if;
end $$;

-- trg_icps_upd uses transaction time. Distinct writes in the same transaction
-- must not share a reviewed revision. This trigger runs after it by name.
create function public.advance_icp_revision() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
begin
 new.updated_at := old.updated_at + interval '1 microsecond';
 if new.is_approved and not old.is_approved and new.approved_at = now() then
   new.approved_at := new.updated_at;
 end if;
 return new;
end $$;
revoke all on function public.advance_icp_revision() from public,anon,authenticated;
create trigger trg_icps_upd_revision before update on public.icps
 for each row when (new.updated_at <= old.updated_at) execute function public.advance_icp_revision();

create or replace function public.begin_fit_evaluation(sid uuid, actor uuid, pid uuid, iid uuid, job uuid, req text) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare w startups; p prospects; i icps; eid uuid; snapshot jsonb; blocked text; offering text;
begin
 select * into w from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if not exists(select 1 from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 -- BC-02 has no authoritative persisted job revision contract yet.
 if job is not null then raise exception 'Invalid evaluation context'; end if;
 select * into i from icps where id=iid and startup_id=sid
   and is_approved and approved_at=updated_at for share;
 if not found then raise exception 'Invalid evaluation context'; end if;
 select * into p from prospects where id=pid and startup_id=sid and (data_expires_at is null or data_expires_at>clock_timestamp()) for share;
 if not found or not exists(select 1 from prospect_icps where startup_id=sid and prospect_id=pid and icp_id=iid) then raise exception 'Invalid evaluation context'; end if;
 if req is null or length(btrim(req)) not between 1 and 120 or length(req)>120 then raise exception 'Invalid request'; end if;
 if exists(select 1 from prospect_evaluations where startup_id=sid and (request_key=req or (prospect_id=pid and icp_id=iid and icp_revision=i.approved_at and scoring_version='1' and prompt_version='1' and mode='icp_fit_only'))) then raise exception 'Duplicate evaluation'; end if;
 offering:=concat_ws(E'\n',nullif(btrim(w.product),''),nullif(btrim(w.problem_solved),''));
 if nullif(btrim(i.exclusions),'') is not null then blocked:='UNMAPPED_EXCLUSIONS';
 elsif nullif(btrim(w.product),'') is null or nullif(btrim(w.problem_solved),'') is null or length(offering)>600 then blocked:='INCOMPLETE_OFFERING';
 elsif cardinality(i.industries)>10 or exists(select 1 from unnest(i.industries) v where v is null or length(btrim(v)) not between 1 and 200) or length(coalesce(i.target_company_types,''))>200 or length(coalesce(p.description,''))>1200 then blocked:='UNMAPPED_EVIDENCE'; end if;
 snapshot:=jsonb_build_object('criteria',jsonb_build_object('industry',to_jsonb(i.industries),'geography',jsonb_build_array(btrim(i.geography)),'size',jsonb_build_array(btrim(i.company_size)),'type',case when nullif(btrim(i.target_company_types),'') is null then '[]'::jsonb else jsonb_build_array(btrim(i.target_company_types)) end),
 'company',jsonb_build_object('industry',nullif(btrim(p.industry),''),'geography',nullif(btrim(p.location),''),'size',nullif(btrim(p.company_size),''),'type',null,'description',case when length(p.description)<=1200 then nullif(btrim(p.description),'') end),
 'offering',offering,'exclusions',jsonb_build_object('industry','[]'::jsonb,'geography','[]'::jsonb,'size','[]'::jsonb,'type','[]'::jsonb));
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,icp_revision)
 values(sid,pid,iid,job,snapshot||jsonb_build_object('mappingBlockedReason',blocked),'1','1','icp_fit_only','fit_processing',req,i.approved_at) returning id into eid;
 return jsonb_build_object('evaluationId',eid,'input',snapshot,'blockedReason',blocked);
end $$;
revoke all on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) to service_role;

create or replace function public.reserve_ai_execution(sid uuid, actor uuid, op text, workflow text, version text, model text) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare result text;
begin
 if workflow is null or workflow not in ('intelligence.icp_fit','outreach.generate') or version is null or length(version) not between 1 and 64 or model is null or length(model) not between 1 and 100 then raise exception 'Invalid AI metadata' using errcode='22023'; end if;
 -- Recheck under the same workspace lock immediately before reserving fit usage.
 if workflow='intelligence.icp_fit' then
   perform 1 from startups where id=sid for update;
   perform 1 from prospect_evaluations e join icps i on i.startup_id=e.startup_id and i.id=e.icp_id
    where e.startup_id=sid and e.id=substring(op from 5)::uuid and op='fit:'||e.id::text
      and e.status='fit_processing' and e.request_key is not null and e.discovery_job_id is null
      and e.prompt_version=version and e.mode='icp_fit_only'
      and e.criteria_snapshot->'mappingBlockedReason'='null'::jsonb
      and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is not null
      and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
    for share of i,e;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 result:=reserve_allowance(sid,actor,op,'ai',0,0);
 if result='reserved' then
 update usage_events set runtime_ai=jsonb_build_object('workflow',workflow,'promptVersion',version,'provider','ollama','model',model) where startup_id=sid and operation_key=op;
 end if;
 return result;
end $$;

create or replace function public.finish_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb) returns text language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text; blocked text; current_cycle uuid;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 if e.discovery_job_id is not null or not (e.criteria_snapshot ? 'mappingBlockedReason') then
   raise exception 'Invalid evaluation context';
 end if;
 if e.criteria_snapshot->>'mappingBlockedReason' is not null and result->>'status' is distinct from 'insufficient_data' then raise exception 'Snapshot mapping blocked'; end if;
 s:=result->>'status'; fit:=(result->>'fitScore')::numeric; op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed') or (s='fit_passed' and (fit is null or fit<70 or fit>100)) or (s='fit_failed' and fit>=70) or (s in ('insufficient_data','failed') and fit is not null) then raise exception 'Invalid result'; end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is null then
   raise exception 'Missing company type evidence';
 end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 perform 1 from icps where id=e.icp_id and startup_id=sid and is_approved
   and approved_at=updated_at and approved_at=e.icp_revision for share;
 if not found then s:='failed'; fit:=null; end if;
 if s='fit_passed' then
 select id into current_cycle from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp();
 q:='qualified:'||e.prospect_id::text;
 if current_cycle is null then blocked:='SUBSCRIPTION_REQUIRED';
 elsif exists(select 1 from usage_events where startup_id=sid and operation_key=q and subscription_id is distinct from current_cycle) then blocked:='REQUALIFICATION_POLICY_UNRESOLVED';
 elsif not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1 and subscription_id=current_cycle) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r<>'reserved' then blocked:=r; else
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 end if;
 if blocked is null then s:='qualified'; end if;
 end if;
 update prospect_evaluations set status=s,qualification_blocked_reason=blocked,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return coalesce(blocked,s);
end $$;
revoke all on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb),public.reserve_ai_execution(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb),public.reserve_ai_execution(uuid,uuid,text,text,text,text) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 22 $$;
commit;
