-- BC03-B1. usage_events.id is the execution ID. No historical row is dispatchable.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if public.bluecode_schema_version() is distinct from 35 then raise exception 'Expected schema 35'; end if;
end $$;

-- Existing operation uniqueness, actor, immutable period and reservation constraints still apply.
-- Reserve and claim commit together. Pending + dispatch timestamp means possibly sent.
alter table public.usage_events
 add column ai_request_hash text,
 add column ai_claim_hash bytea,
 add column ai_trace_id text,
 add column ai_claimed_at timestamptz,
 add column ai_dispatched_at timestamptz,
 add constraint ai_ownership_shape check (
   (ai_request_hash is null and ai_claim_hash is null and ai_trace_id is null
    and ai_claimed_at is null and ai_dispatched_at is null)
   or (allowance_category='ai' and user_id is not null and runtime_ai is not null
       and runtime_ai->>'provider'='ollama' and runtime_ai ?& array['workflow','promptVersion','model']
       and ai_request_hash ~ '^[0-9a-f]{64}$' and octet_length(ai_claim_hash)=32
       and ai_trace_id ~ '^[0-9a-f]{32}$' and ai_claimed_at is not null
       and ((ai_dispatched_at is null and outcome in ('pending','failed'))
            or ai_dispatched_at>=ai_claimed_at)) is true
 );

-- Invoker guard: the service role has table DML for other workflows. Only the
-- migration owner's narrowly scoped definer RPCs can write managed executions.
create function public.guard_ai_ownership() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op='DELETE' then
   if old.allowance_category='ai' or old.runtime_ai is not null or old.ai_run is not null then raise exception 'Retain AI execution' using errcode='23514'; end if;
   return old;
 end if;
 if tg_op='UPDATE' and old.runtime_ai is not null and
    (old.runtime_ai-'receipt',old.user_id) is distinct from (new.runtime_ai-'receipt',new.user_id) then
   raise exception 'Immutable AI identity' using errcode='23514';
 end if;
 -- Include the initial allowance INSERT before runtime_ai is attached. Protect
 -- both sides of UPDATE so an application role cannot promote a non-AI row.
 if new.allowance_category='ai' or new.runtime_ai is not null or new.ai_run is not null
    or (tg_op='UPDATE' and (old.allowance_category='ai' or old.runtime_ai is not null or old.ai_run is not null)) then
   if current_user <> pg_get_userbyid((select proowner from pg_proc
       where oid='public.guard_ai_ownership()'::regprocedure)) then
     raise exception 'AI ownership RPC required' using errcode='42501';
   end if;
   if tg_op='UPDATE' and old.ai_request_hash is not null and (
     new.ai_request_hash is distinct from old.ai_request_hash or
     (old.ai_dispatched_at is not null and
       (new.ai_dispatched_at,new.ai_claimed_at,new.ai_claim_hash,new.ai_trace_id) is distinct from
       (old.ai_dispatched_at,old.ai_claimed_at,old.ai_claim_hash,old.ai_trace_id))
   ) then raise exception 'Immutable AI dispatch' using errcode='23514'; end if;
 end if;
 return new;
end $$;
create trigger ai_ownership before insert or update or delete on public.usage_events
 for each row execute function public.guard_ai_ownership();
revoke all on function public.guard_ai_ownership() from public,anon,authenticated,service_role;
revoke truncate, trigger on public.usage_events from public,anon,authenticated,service_role;

-- The definer RPCs still call the invoker helpers as their owner. Historical
-- runtime_ai reconciliation is owner-only via settle_ai_execution on an existing
-- actor-bound row. No application path can create a new legacy reservation.
revoke all on function public.reserve_ai_execution(uuid,uuid,text,text,text,text),
 public.settle_ai_execution(uuid,uuid,text,text,jsonb),
 public.reserve_ai_run(uuid,uuid,text,jsonb,integer),
 public.finish_ai_run(uuid,uuid,text,jsonb,text,integer) from public,anon,authenticated,service_role;

create or replace function public.settle_ai_execution(sid uuid, actor uuid, op text, final_state text, receipt jsonb) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e usage_events; result text; field text; v numeric;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 select * into strict e from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and runtime_ai is not null for update;
 if final_state is null or final_state not in ('confirmed','failed','uncertain') or jsonb_typeof(receipt) is distinct from 'object' or not receipt ?& array['inputTokens','outputTokens','totalTokens','latencyMs'] or receipt-array['inputTokens','outputTokens','totalTokens','latencyMs'] <> '{}'::jsonb then raise exception 'Invalid AI receipt' using errcode='22023'; end if;
 foreach field in array array['inputTokens','outputTokens','totalTokens','latencyMs'] loop
 if jsonb_typeof(receipt->field) not in ('number','null') then raise exception 'Invalid AI receipt'; end if;
 v:=(receipt->>field)::numeric;
 if v<0 or v>9007199254740991 or (field<>'latencyMs' and v<>trunc(v)) then raise exception 'Invalid AI receipt'; end if;
 end loop;
 if (receipt->>'totalTokens')::numeric is distinct from ((receipt->>'inputTokens')::numeric+(receipt->>'outputTokens')::numeric) then raise exception 'Invalid token total'; end if;
 if e.outcome in ('confirmed','failed') and e.runtime_ai->'receipt' is distinct from receipt then raise exception 'Receipt already settled' using errcode='23514'; end if;
 -- A second report may fill missing measurements, never revise or erase evidence.
 if e.outcome='uncertain' then
   foreach field in array array['inputTokens','outputTokens','totalTokens','latencyMs'] loop
     if e.runtime_ai->'receipt'->>field is not null and
        e.runtime_ai->'receipt'->field is distinct from receipt->field then
       raise exception 'Conflicting AI measurement' using errcode='23514';
     end if;
   end loop;
   if final_state='uncertain' and e.runtime_ai->'receipt'=receipt then return 'duplicate'; end if;
 end if;
 result:=settle_allowance(sid,actor,op,final_state,0,0);
 if result='settled' then update usage_events set runtime_ai=runtime_ai||jsonb_build_object('receipt',receipt) where id=e.id; end if;
 return result;
end $$;

-- Owner-only helper. Lock workspace first, then the exact Founder and operation.
-- Late receipts do not require a currently active workspace or subscription.
create function public.lock_ai_execution(sid uuid,actor uuid,op text) returns public.usage_events
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events;
begin
 perform 1 from public.startups where id=sid for update;
 perform 1 from public.users where startup_id=sid and id=actor and role='owner' for share;
 if not found then raise exception 'Denied' using errcode='42501'; end if;
 select * into e from public.usage_events where startup_id=sid and operation_key=op for update;
 if found and (e.user_id is distinct from actor or e.allowance_category is distinct from 'ai') then
   raise exception 'Denied' using errcode='42501';
 end if;
 return e;
end $$;
revoke all on function public.lock_ai_execution(uuid,uuid,text) from public,anon,authenticated,service_role;

-- Recheck the ORIGINAL period and budget before dispatch, including after reclaim.
create function public.ai_dispatch_denial(e public.usage_events) returns text
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare sub public.subscriptions; t timestamptz;
begin
 select * into sub from public.subscriptions where startup_id=e.startup_id and id=e.subscription_id for share;
 t:=clock_timestamp();
 if not found or sub.status not in ('trialing','active') or sub.started_at>t or sub.ends_at is null or sub.ends_at<=t
    or not exists(select from public.startups where id=e.startup_id and status='active') then
   return 'SUBSCRIPTION_REQUIRED';
 end if;
 if (select count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)>0
     or coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0))
                          else cost_inr end),0) > (select api_cost_cap_inr from public.plans where code=sub.plan_code)
     from public.usage_events where startup_id=e.startup_id and subscription_id=e.subscription_id) then
   return 'SERVICE_LIMIT_REACHED';
 end if;
 return null;
end $$;
revoke all on function public.ai_dispatch_denial(public.usage_events) from public,anon,authenticated,service_role;

create function public.claim_ai_execution(sid uuid,actor uuid,op text,workflow text,version text,
 model text,request_hash text,trace_id text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; result text; token uuid; state text;
begin
 if request_hash is null or request_hash !~ '^[0-9a-f]{64}$' or trace_id is null
    or trace_id !~ '^[0-9a-f]{32}$' then raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 if e.id is not null then
   -- Missing dispatch evidence on a historical row is not evidence of non-dispatch.
   if e.ai_request_hash is null then
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state','legacy','outcome',e.outcome);
   end if;
   if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
       is distinct from (request_hash,workflow,version,model) then
     return jsonb_build_object('status','incompatible');
   end if;
   if e.outcome<>'pending' or e.ai_dispatched_at is not null
      or e.ai_claimed_at+interval '60 seconds'>clock_timestamp() then
     state:=case when e.outcome<>'pending' then e.outcome
                 when e.ai_dispatched_at is not null then 'dispatching' else 'claimed' end;
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state',state,'outcome',e.outcome);
   end if;
   result:=public.ai_dispatch_denial(e);
   if result is not null then
     perform public.settle_allowance(sid,actor,op,'failed',0,0);
     return jsonb_build_object('status',result);
   end if;
 else
   result:=public.reserve_ai_execution(sid,actor,op,workflow,version,model);
   if result<>'reserved' then return jsonb_build_object('status',result); end if;
   select * into strict e from public.usage_events where startup_id=sid and user_id=actor and operation_key=op for update;
 end if;
 token:=gen_random_uuid();
 update public.usage_events set ai_request_hash=request_hash,ai_trace_id=trace_id,
   ai_claim_hash=sha256(uuid_send(token)),ai_claimed_at=clock_timestamp() where id=e.id;
 return jsonb_build_object('status','claimed','executionId',e.id::text,'token',token);
end $$;

create function public.dispatch_ai_execution(sid uuid,actor uuid,op text,claim_token uuid) returns text
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; denial text; t timestamptz; fit public.prospect_evaluations;
 job public.discovery_jobs;
begin
 e:=public.lock_ai_execution(sid,actor,op);
 if e.ai_claim_hash is null or e.ai_claim_hash is distinct from sha256(uuid_send(claim_token))
    or e.outcome<>'pending' or e.ai_dispatched_at is not null
    or e.ai_claimed_at+interval '60 seconds'<=clock_timestamp() then return 'denied'; end if;
 denial:=public.ai_dispatch_denial(e);
 -- The subscription lock may itself have consumed the remaining claim window.
 if e.ai_claimed_at+interval '60 seconds'<=clock_timestamp() then return 'denied'; end if;
 if denial is not null then
   perform public.settle_allowance(sid,actor,op,'failed',0,0);
   return denial;
 end if;
 -- Workspace lock serializes discovery_step, begin/finish and accounting.
 -- claim_discovery takes only the job lock (SKIP LOCKED). Hold that row through
 -- commit and validate the current owner after any wait, before reading evidence.
 if e.runtime_ai->>'workflow'='intelligence.icp_fit' then
   select * into strict fit from public.prospect_evaluations
     where startup_id=sid and id=substring(op from 5)::uuid for share;
   if fit.discovery_job_id is not null then
     select * into job from public.discovery_jobs where id=fit.discovery_job_id and startup_id=sid for update;
     if not found or job.founder_id is distinct from actor or job.stopped or job.status<>'qualifying'
        or job.icp_id<>fit.icp_id or job.revision is distinct from fit.icp_revision
        or job.lease_token is null or fit.request_key is distinct from job.lease_token::text||':'||fit.prospect_id
        or job.lease_until is null or job.lease_until<=clock_timestamp() then return 'denied'; end if;
   end if;
   -- Reuse the approved revision, suppression and evidence checks. The existing
   -- operation must resolve as a duplicate without reserving new usage.
   if public.reserve_ai_execution(sid,actor,op,'intelligence.icp_fit',e.runtime_ai->>'promptVersion',
                                 e.runtime_ai->>'model') is distinct from 'duplicate' then
     raise exception 'Invalid AI reservation';
   end if;
 end if;
 t:=clock_timestamp();
 if e.ai_claimed_at+interval '60 seconds'<=t then return 'denied'; end if;
 if not exists(select from public.subscriptions where id=e.subscription_id and ends_at>t) then
   perform public.settle_allowance(sid,actor,op,'failed',0,0);
   return 'SUBSCRIPTION_REQUIRED';
 end if;
 t:=clock_timestamp();
 if e.ai_claimed_at+interval '60 seconds'<=t or (job.id is not null and job.lease_until<=t) then
   return 'denied';
 end if;
 update public.usage_events set ai_dispatched_at=t where id=e.id;
 return 'dispatching';
end $$;

create function public.settle_claimed_ai(sid uuid,actor uuid,op text,claim_token uuid,final_state text,receipt jsonb)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events;
begin
 e:=public.lock_ai_execution(sid,actor,op);
 if e.ai_dispatched_at is null or e.ai_claim_hash is distinct from sha256(uuid_send(claim_token)) then
   raise exception 'Denied' using errcode='42501';
 end if;
 return public.settle_ai_execution(sid,actor,op,final_state,receipt);
end $$;

revoke all on function public.claim_ai_execution(uuid,uuid,text,text,text,text,text,text),
 public.dispatch_ai_execution(uuid,uuid,text,uuid), public.settle_claimed_ai(uuid,uuid,text,uuid,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.claim_ai_execution(uuid,uuid,text,text,text,text,text,text),
 public.dispatch_ai_execution(uuid,uuid,text,uuid), public.settle_claimed_ai(uuid,uuid,text,uuid,text,jsonb)
 to service_role;
create or replace function public.bluecode_schema_version() returns integer
 language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 36 $$;
commit;
