-- BC03-B2-P01: separate immutable validated output from accounting.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if public.bluecode_schema_version() is distinct from 36 then raise exception 'Expected schema 36'; end if;
end $$;
create table public.ai_execution_results (
 execution_id bigint primary key references public.usage_events(id) on delete restrict,
 result jsonb not null check (jsonb_typeof(result)='object' and result <> '{}'::jsonb and octet_length(result::text)<=262144),
 created_at timestamptz not null default clock_timestamp()
);
alter table public.ai_execution_results enable row level security;
revoke all on public.ai_execution_results from public,anon,authenticated,service_role;

-- Only the trusted backend submits workflow-validated output. No provider or
-- browser can write results directly. Reuse B1 locks and receipt validation.
create function public.complete_ai_execution(sid uuid,actor uuid,op text,claim_token uuid,receipt jsonb,validated_result jsonb)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; prior jsonb; status text;
begin
 e:=public.lock_ai_execution(sid,actor,op);
 if e.ai_dispatched_at is null or e.ai_claim_hash is distinct from sha256(uuid_send(claim_token)) then
   raise exception 'Denied' using errcode='42501';
 end if;
 if validated_result is null or jsonb_typeof(validated_result) is distinct from 'object' or validated_result='{}'::jsonb
    or octet_length(validated_result::text)>262144 then
   raise exception 'Invalid AI result' using errcode='22023';
 end if;
 select r.result into prior from public.ai_execution_results r where r.execution_id=e.id;
 if found then
   if prior is distinct from validated_result then raise exception 'Conflicting AI result' using errcode='23514'; end if;
   return public.settle_ai_execution(sid,actor,op,'confirmed',receipt);
 end if;
 -- Never fabricate output for a previously finalized B1 execution.
 if e.outcome not in ('pending','uncertain') then raise exception 'Already settled without result' using errcode='23514'; end if;
 status:=public.settle_ai_execution(sid,actor,op,'confirmed',receipt);
 if status is distinct from 'settled' then raise exception 'Unexpected AI settlement'; end if;
 insert into public.ai_execution_results(execution_id,result) values(e.id,validated_result);
 return status;
end $$;
revoke all on function public.complete_ai_execution(uuid,uuid,text,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.complete_ai_execution(uuid,uuid,text,uuid,jsonb,jsonb) to service_role;
-- BC03-B2-P02: internal, identity-bound result retrieval; no accounting writes.
create function public.retrieve_ai_execution_result(sid uuid,actor uuid,op text,execution_id bigint,
 workflow text,version text,model text,request_hash text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; payload jsonb;
begin
 if execution_id is null or execution_id<=0 or request_hash is null or request_hash !~ '^[0-9a-f]{64}$'
    or workflow is null or version is null or model is null or op is null then
   raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 if e.id is null then return jsonb_build_object('status','not_found'); end if;
 if e.id is distinct from execution_id then raise exception 'Denied' using errcode='42501'; end if;
 if e.ai_request_hash is null then return jsonb_build_object('status','historical'); end if;
 if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
    is distinct from (request_hash,workflow,version,model) then
   raise exception 'Denied' using errcode='42501'; end if;
 if e.outcome='confirmed' then
   select r.result into payload from public.ai_execution_results r where r.execution_id=e.id;
   if not found then return jsonb_build_object('status','historical'); end if;
   return jsonb_build_object('status','completed','executionId',e.id::text,'result',payload,'receipt',e.runtime_ai->'receipt','traceId',e.ai_trace_id);
 end if;
 return jsonb_build_object('status',e.outcome);
end $$;
revoke all on function public.retrieve_ai_execution_result(uuid,uuid,text,bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.retrieve_ai_execution_result(uuid,uuid,text,bigint,text,text,text,text) to service_role;
create or replace function public.settle_claimed_ai(sid uuid,actor uuid,op text,claim_token uuid,final_state text,receipt jsonb)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events;
begin
 e:=public.lock_ai_execution(sid,actor,op);
 if e.ai_dispatched_at is null or e.ai_claim_hash is distinct from sha256(uuid_send(claim_token)) then
   raise exception 'Denied' using errcode='42501';
 end if;
 if final_state is null or final_state not in ('failed','uncertain') then
   raise exception 'Atomic completion required' using errcode='42501';
 end if;
 return public.settle_ai_execution(sid,actor,op,final_state,receipt);
end $$;
create or replace function public.bluecode_schema_version() returns integer
 language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 37 $$;
commit;
