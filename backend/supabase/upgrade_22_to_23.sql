-- BC-03 Sprint 3A.3 review. Existing evaluations are untouched by this upgrade.
begin;
set local search_path = pg_catalog, public, pg_temp;
do $$
begin
 if public.bluecode_schema_version() is distinct from 22 then
   raise exception 'Expected schema 22';
 end if;
 if to_regprocedure('public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text)') is null
    or to_regprocedure('public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,timestamptz,text,jsonb)') is not null
    or to_regprocedure('public.finish_fit_evaluation(uuid,uuid,uuid,jsonb)') is null
    or to_regprocedure('public.reserve_ai_execution(uuid,uuid,text,text,text,text)') is null
    or not exists (select from pg_trigger where tgrelid='public.icps'::regclass
                   and tgname='trg_icps_upd_revision' and tgfoid='public.advance_icp_revision()'::regprocedure
                   and tgenabled in ('O','A')) then
   raise exception 'Expected schema 22 qualification functions and ICP revision trigger';
 end if;
end $$;

create or replace function public.finish_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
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
 s:=result->>'status';
 op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed')
    or not (result ? 'fitScore') or jsonb_typeof(result->'fitScore') not in ('number','null')
    or jsonb_typeof(result->'confidence') not in ('number','null')
    or jsonb_typeof(result->'components') <> 'object' then
   raise exception 'Invalid result';
 end if;
 fit:=(result->>'fitScore')::numeric;
 if fit not between 0 and 100 or (result->>'confidence')::numeric not between 0 and 100
    or (fit is null and result->>'confidence' is not null)
    or (s='fit_passed' and (fit is null or fit<70))
    or (s='fit_failed' and fit>=70)
    or (s in ('insufficient_data','failed') and fit is not null)
    or (fit is null and result #>> '{components,relevance}' is not null)
    or exists (select from jsonb_each(result->'components') c
               where case jsonb_typeof(c.value)
                 when 'null' then false
                 when 'number' then c.value::numeric not between 0 and 100
                 else true end) then
   raise exception 'Invalid result';
 end if;

 -- Only a confirmed, deterministic exclusion can fail fit without a score.
 if s='fit_failed' and fit is null then
   if result->>'reason' is distinct from 'confirmed_exclusion' or result->>'aiReceipt' is not null
      or jsonb_typeof(result->'excluded') is distinct from 'array' then
     raise exception 'Invalid exclusion';
   end if;
   if jsonb_array_length(result->'excluded')=0 or exists (
     select from jsonb_array_elements_text(result->'excluded') as x(field)
     where field is null or field not in ('industry','geography','size','type')
        or not exists (
          select from jsonb_array_elements_text(e.criteria_snapshot->'exclusions'->field) as v(label)
          where lower(normalize(btrim(label),NFKC)) =
                lower(normalize(btrim(e.criteria_snapshot->'company'->>field),NFKC))
        )
   ) then raise exception 'Invalid exclusion'; end if;
 elsif result ? 'excluded' or result->>'reason'='confirmed_exclusion' then
   raise exception 'Invalid exclusion';
 end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is null then
   raise exception 'Missing company type evidence';
 end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 perform 1 from icps where id=e.icp_id and startup_id=sid and is_approved
   and approved_at=updated_at and approved_at=e.icp_revision for share;
 if not found then
   -- Keep the original input and accounting link. Never publish stale model output.
   update prospect_evaluations
      set status='failed', reason='STALE_ICP_REVISION', qualification_blocked_reason=null,
          fit_score=null, exact_fit_score=null, final_score=null, confidence=null,
          components='{}', evidence='[]', operation_key=coalesce(op,e.operation_key),
          completed_at=clock_timestamp()
    where id=eid and startup_id=sid;
   return 'failed';
 end if;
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
revoke all on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 23 $$;
commit;
