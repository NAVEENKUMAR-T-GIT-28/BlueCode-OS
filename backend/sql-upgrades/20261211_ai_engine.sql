begin;
-- AI-01A, additive to schema 11. Limits belong to the subscription row.
-- NULL and zero both deny positive budgets. No automatic expiry or reset.
alter table public.subscriptions add column ai_token_limit bigint check (ai_token_limit >= 0);
alter table public.usage_events add column ai_run jsonb;
create index usage_ai_subscription_idx on public.usage_events (startup_id,(ai_run->>'subscriptionId')) where ai_run is not null;
create unique index usage_ai_run_idx on public.usage_events ((ai_run->>'runId')) where ai_run is not null;

-- DB-03 guards ledger identity, terminal outcomes and units. Protect the
-- reservation and receipts as well, including against generic ledger updates.
create function public.guard_ai_run() returns trigger
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare
  run jsonb := new.ai_run;
  receipt jsonb := run->'receipt';
  field text;
begin
  if tg_op='UPDATE' then
    if (old.ai_run-'receipt'-'completedAt') is distinct from (run-'receipt'-'completedAt')
       or (old.ai_run is not null and old.outcome in ('confirmed','failed') and old.ai_run is distinct from run) then
      raise exception 'Immutable AI reservation' using errcode='23514';
    end if;
    foreach field in array array['inputTokens','outputTokens','totalTokens'] loop
      if old.ai_run->'receipt'->>field is not null and
         old.ai_run->'receipt'->field is distinct from receipt->field then
        raise exception 'Immutable reported tokens' using errcode='23514';
      end if;
    end loop;
  end if;
  if run is null then return new; end if;
  if new.kind<>'email_draft' or new.operation_key is null or new.units not in (0,1)
     or (new.outcome='pending' and (receipt is not null or run?'completedAt'))
     or (new.outcome<>'pending' and (receipt is null or not run?'completedAt'))
     or new.units<>(case when new.outcome='confirmed' and run->>'provider'='ollama'
                       and receipt->>'fallback'='false' then 1 else 0 end) then
    raise exception 'Invalid AI business units or receipt' using errcode='23514';
  end if;
  return new;
end $$;
create trigger ai_run_guard before insert or update on public.usage_events
for each row execute function public.guard_ai_run();

-- AI-01C begin. Existing v12 databases can apply just this CREATE OR REPLACE
-- in a transaction. No table, grant, signature or schema readiness change.
-- Cycle attribution is fixed at reservation. The token limit remains per
-- subscription ID across cycles, including all unresolved reservations.
create or replace function public.reserve_ai_run(sid uuid, actor uuid, op_key text, metadata jsonb, budget integer)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
  sub subscriptions;
  used numeric;
  run_id uuid;
  subscription_id uuid;
begin
  if sid is null or actor is null or op_key is null or length(btrim(op_key)) not between 1 and 200
     or budget is null or budget<0 or jsonb_typeof(metadata) is distinct from 'object'
     or not metadata ?& array['runId','subscriptionId','workflow','provider','model','promptVersion']
     or metadata-array['runId','subscriptionId','workflow','provider','model','promptVersion'] <> '{}'::jsonb
     or metadata->>'workflow' is distinct from 'outreach.generate'
     or jsonb_typeof(metadata->'promptVersion') is distinct from 'string'
     or length(btrim(metadata->>'promptVersion')) not between 1 and 64
     or not coalesce((metadata->>'provider'='mock' and budget=0 and metadata->'model'='null'::jsonb)
        or (metadata->>'provider'='ollama' and budget>0 and jsonb_typeof(metadata->'model')='string'
            and length(btrim(metadata->>'model')) between 1 and 100),false) then
    raise exception 'Invalid AI reservation' using errcode='22023';
  end if;
  run_id := (metadata->>'runId')::uuid;
  subscription_id := (metadata->>'subscriptionId')::uuid;
  if run_id is null or subscription_id is null or run_id='00000000-0000-0000-0000-000000000000'
     or run_id::text<>metadata->>'runId' or subscription_id::text<>metadata->>'subscriptionId' then
    raise exception 'Invalid run or subscription identifier' using errcode='22023';
  end if;
  if not exists(select from users where id=actor and startup_id=sid) then return 'denied'; end if;
  select * into sub from subscriptions where startup_id=sid order by created_at desc,id desc limit 1 for update;
  if not found or sub.id<>subscription_id or sub.status not in ('active','trialing') or
    sub.started_at>now() or sub.ends_at<=now() then return 'denied'; end if;
  if exists(select from usage_events where startup_id=sid and operation_key=op_key) then return 'duplicate'; end if;
  if budget>0 then
    if coalesce(sub.ai_token_limit,0)=0 then return 'limit'; end if;
    select coalesce(sum(case when outcome in ('pending','uncertain') or ai_run->'receipt'->>'totalTokens' is null
       then greatest((ai_run->>'reservedTokens')::bigint,
                     coalesce((ai_run->'receipt'->>'inputTokens')::bigint,0)+coalesce((ai_run->'receipt'->>'outputTokens')::bigint,0))
       else (ai_run->'receipt'->>'totalTokens')::bigint end),0)
      into used from usage_events where startup_id=sid and ai_run is not null and ai_run->>'subscriptionId'=sub.id::text;
    if used+budget>sub.ai_token_limit then return 'limit'; end if;
  end if;
  insert into usage_events(startup_id,user_id,kind,units,operation_key,outcome,ai_run)
    values(sid,actor,'email_draft',0,op_key,'pending',metadata||jsonb_build_object('reservedTokens',budget,
      'cycleStart',billing_cycle_start(sub.started_at,now())))
    on conflict do nothing;
  if not found then return 'duplicate'; end if;
  return 'reserved';
end $$;

-- AI-01C end.

create function public.finish_ai_run(sid uuid, actor uuid, op_key text, result_meta jsonb, final_state text, consumed integer)
returns void language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
  event usage_events;
  field text;
  receipt jsonb;
begin
  if final_state is null or final_state not in ('confirmed','failed','uncertain')
    or consumed is null or consumed not in (0,1) or jsonb_typeof(result_meta) is distinct from 'object'
    or not result_meta ?& array['runId','subscriptionId','inputTokens','outputTokens','totalTokens','fallback']
    or result_meta-array['runId','subscriptionId','inputTokens','outputTokens','totalTokens','fallback','latencyMs','errorCode'] <> '{}'::jsonb
    or jsonb_typeof(result_meta->'fallback') is distinct from 'boolean'
    or (result_meta?'errorCode' and (jsonb_typeof(result_meta->'errorCode')<>'string' or result_meta->>'errorCode' !~ '^AI_[A-Z_]{1,64}$')) then
    raise exception 'Invalid AI settlement' using errcode='22023';
  end if;
  foreach field in array array['inputTokens','outputTokens','totalTokens','latencyMs'] loop
    if result_meta->>field is not null and (jsonb_typeof(result_meta->field)<>'number'
        or result_meta->>field !~ '^[0-9]{1,15}$') then
      raise exception 'Invalid AI measurement' using errcode='22023';
    end if;
  end loop;
  if (result_meta->>'totalTokens')::bigint is distinct from
    ((result_meta->>'inputTokens')::bigint+(result_meta->>'outputTokens')::bigint) then
    raise exception 'Inconsistent token totals' using errcode='22023';
  end if;
  select * into event from usage_events where startup_id=sid and user_id=actor and operation_key=op_key
    and ai_run->>'runId'=result_meta->>'runId' and ai_run->>'subscriptionId'=result_meta->>'subscriptionId' for update;
  if not found then raise exception 'AI reservation identity mismatch' using errcode='22023'; end if;
  receipt := result_meta-'runId'-'subscriptionId';
  if event.ai_run->>'provider'='mock' and (receipt->>'totalTokens' is distinct from '0' or receipt->>'fallback'='true') then
    raise exception 'Invalid mock usage' using errcode='22023';
  end if;
  if event.outcome=final_state and event.units=consumed and event.ai_run->'receipt'=receipt then return; end if;
  if event.outcome not in ('pending','uncertain') or event.outcome=final_state then
    raise exception 'Conflicting AI settlement' using errcode='23514';
  end if;
  update usage_events set outcome=final_state,units=consumed,
    ai_run=ai_run||jsonb_build_object('receipt',receipt,'completedAt',clock_timestamp())
    where id=event.id;
end $$;
revoke all on function public.reserve_ai_run(uuid,uuid,text,jsonb,integer),public.finish_ai_run(uuid,uuid,text,jsonb,text,integer) from public,anon,authenticated;
grant execute on function public.reserve_ai_run(uuid,uuid,text,jsonb,integer),public.finish_ai_run(uuid,uuid,text,jsonb,text,integer) to service_role;

create or replace function public.bluecode_schema_version() returns integer
language sql stable security definer set search_path=public,pg_temp as $$ select 12 $$;
commit;
