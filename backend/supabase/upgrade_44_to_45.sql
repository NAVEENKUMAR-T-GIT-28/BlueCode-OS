-- Phase 10A.8: one Hunter account, independent of customer billing periods.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 44 then raise exception 'Expected schema 44'; end if; end $$;
lock table public.usage_events, public.hunter_requests in share row exclusive mode;

-- Each successful opening or renewal is its own immutable audit entry.
-- No implicit first period. A verified provider statement is required even on the free plan.
create table public.hunter_credit_periods(
 period_id uuid primary key,
 starts_at timestamptz not null unique,
 expires_at timestamptz not null,
 capacity integer not null check(capacity>=0),
 opening_consumed integer not null check(opening_consumed between 0 and capacity),
 verification_ref text not null check(length(btrim(verification_ref)) between 1 and 200),
 recorded_at timestamptz not null default clock_timestamp(),
 recorded_by name not null default current_user,
 login_role name not null default session_user,
 check(isfinite(starts_at) and isfinite(expires_at) and starts_at<expires_at)
);
alter table public.hunter_credit_periods enable row level security;
revoke all on public.hunter_credit_periods from public,anon,authenticated,service_role;
create function public.guard_hunter_period_history() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 raise exception 'Hunter period history is immutable' using errcode='42501';
end $$;
revoke all on function public.guard_hunter_period_history() from public,anon,authenticated,service_role;
create trigger immutable_hunter_periods before update or delete or truncate on public.hunter_credit_periods
 for each statement execute function public.guard_hunter_period_history();

create table public.hunter_credit_pool(
 singleton boolean primary key default true check(singleton),
 current_period uuid references public.hunter_credit_periods(period_id),
 revision bigint not null default 0
);
insert into public.hunter_credit_pool default values;
-- Independent of customer deletion or renewal. A held request always costs one slot.
create table public.hunter_credit_reservations(
 startup_id uuid not null, operation_key text not null,
 state text not null check(state in ('held','spent','released')),
 created_at timestamptz not null default clock_timestamp(),
 settled_at timestamptz,
 period_id uuid references public.hunter_credit_periods(period_id),
 primary key(startup_id,operation_key),
 check((state='held')=(settled_at is null))
);
alter table public.hunter_credit_pool enable row level security;
alter table public.hunter_credit_reservations enable row level security;
revoke all on public.hunter_credit_pool,public.hunter_credit_reservations from public,anon,authenticated,service_role;
create index hunter_allocated_credits on public.hunter_credit_reservations(state,period_id) where state<>'released';

-- Preserve measured use and hold ambiguous historical calls. No changes to the BC07 ledger.
with history as (
 select h.startup_id, coalesce(h.discovery_op,'historical:'||h.id) op,h.requested_at,
 case when u.outcome in ('confirmed','failed') and h.reported_credits=1 then 'spent'
      when u.outcome in ('confirmed','failed') and h.reported_credits=0 then 'released'
      else 'held' end verdict
 from public.hunter_requests h left join public.usage_events u
 on u.startup_id=h.startup_id and u.operation_key=h.discovery_op and u.allowance_category='dm'
 where h.operation='domain-search'
)
insert into public.hunter_credit_reservations(startup_id,operation_key,state,created_at,settled_at)
 select startup_id,op,verdict,requested_at,case when verdict<>'held' then clock_timestamp() end from history;
insert into public.hunter_credit_reservations(startup_id,operation_key,state,created_at)
 select startup_id,operation_key,'held',created_at from public.usage_events
 where allowance_category='dm' and operation_key like 'hunter:%'
 on conflict do nothing;

-- SQL owner only. A stable UUID is the idempotency key; a repeated key cannot change
-- terms or reactivate an earlier period. Renewal and reservations serialize on the same row.
create function public.renew_hunter_period(
 request_id uuid, period_start timestamptz, period_end timestamptz,
 credit_limit integer, verified_consumed integer, evidence_ref text
) returns text language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare active_id uuid; prior public.hunter_credit_periods; t timestamptz;
begin
 if current_user<>pg_get_userbyid((select relowner from pg_class where oid='public.hunter_credit_periods'::regclass))
 then raise exception 'Hunter period owner required' using errcode='42501'; end if;
 select current_period into strict active_id from public.hunter_credit_pool where singleton for update;
 select * into prior from public.hunter_credit_periods where period_id=request_id;
 if found then
   if (prior.starts_at,prior.expires_at,prior.capacity,prior.opening_consumed,prior.verification_ref)
      is distinct from (period_start,period_end,credit_limit,verified_consumed,evidence_ref)
   then raise exception 'Hunter renewal conflict' using errcode='22023'; end if;
   return 'duplicate';
 end if;
 t:=clock_timestamp();
 if (request_id is not null and isfinite(period_start) and isfinite(period_end)
     and period_start<=t and t<period_end and credit_limit>=0 and verified_consumed between 0 and credit_limit
     and length(btrim(evidence_ref)) between 1 and 200) is not true
 then raise exception 'Invalid verified Hunter period' using errcode='22023'; end if;
 if exists(select from public.hunter_credit_periods where expires_at>period_start)
 then raise exception 'Overlapping Hunter period' using errcode='22023'; end if;
 -- A first opening includes known pre-migration spend for this billing interval.
 -- Unresolved claims are charged separately against every period until settled.
 if active_id is null and verified_consumed < (select count(*) from public.hunter_credit_reservations
     where period_id is null and state='spent' and created_at>=period_start)
 then raise exception 'Opening consumption below known usage' using errcode='22023'; end if;
 insert into public.hunter_credit_periods(period_id,starts_at,expires_at,capacity,opening_consumed,verification_ref)
 values(request_id,period_start,period_end,credit_limit,verified_consumed,evidence_ref);
 update public.hunter_credit_pool set current_period=request_id,revision=revision+1 where singleton;
 return 'opened';
end $$;
revoke all on function public.renew_hunter_period(uuid,timestamptz,timestamptz,integer,integer,text)
 from public,anon,authenticated,service_role;

-- The caller already holds the tenant and subscription locks. Taking the global lock
-- last avoids acquiring other tenant locks. A failed reservation rolls back both ledgers.
create function public.reserve_hunter_credit() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare active_id uuid; billing public.hunter_credit_periods; t timestamptz;
begin
 if new.reserved_units is distinct from 1 or new.outcome is distinct from 'pending'
    or new.reserved_cost is null or new.reserved_cost<=0 then raise exception 'Invalid Hunter reservation'; end if;
 update public.hunter_credit_pool set revision=revision+1 where singleton returning current_period into strict active_id;
 select * into billing from public.hunter_credit_periods where period_id=active_id;
 t:=clock_timestamp();
 if active_id is null or not found or t<billing.starts_at or t>=billing.expires_at then
   raise exception 'HUNTER_PERIOD_INACTIVE' using errcode='P0045';
 end if;
 if (select count(*) from public.hunter_credit_reservations
     where state='held' or (state='spent' and period_id=active_id))>=billing.capacity-billing.opening_consumed
   then raise exception 'HUNTER_CAPACITY_EXHAUSTED' using errcode='P0045'; end if;
 insert into public.hunter_credit_reservations(startup_id,operation_key,state,period_id)
 values(new.startup_id,new.operation_key,'held',active_id);
 return new;
end $$;
create trigger reserve_hunter_credit after insert on public.usage_events
 for each row when (new.allowance_category='dm' and new.operation_key like 'hunter:%')
 execute function public.reserve_hunter_credit();

-- Block unmetered legacy Domain Search inserts. Free Discover has no credit hold.
create function public.require_hunter_credit() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if not exists(select from public.hunter_credit_reservations c join public.usage_events u
   using(startup_id,operation_key) where c.startup_id=new.startup_id and c.operation_key=new.discovery_op
   and exists(select from public.hunter_credit_pool pool join public.hunter_credit_periods period
     on period.period_id=pool.current_period where pool.singleton and c.period_id=period.period_id
       and period.starts_at<=clock_timestamp() and clock_timestamp()<period.expires_at)
   and c.state='held' and u.outcome='pending' and u.allowance_category='dm' and u.reserved_units=1)
 then raise exception 'Missing Hunter credit reservation' using errcode='42501'; end if;
 return new;
end $$;
create trigger require_hunter_credit before insert on public.hunter_requests
 for each row when (new.operation='domain-search') execute function public.require_hunter_credit();

-- The discovery worker writes the receipt before BC07 settlement. Controlled lookups
-- write it afterwards. Run at the final write in each transaction, never on a claim.
create function public.settle_hunter_credit() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare sid uuid; op text; final_state text; used numeric; charge numeric; status_code integer;
begin
 if tg_table_name='hunter_requests' then
   sid:=new.startup_id; op:=new.discovery_op;
 else
   sid:=new.startup_id; op:=new.operation_key;
 end if;
 select u.outcome,h.reported_credits,u.cost_inr,h.http_status
 into final_state,used,charge,status_code from public.usage_events u join public.hunter_requests h
 on h.startup_id=u.startup_id and h.discovery_op=u.operation_key
 where u.startup_id=sid and u.operation_key=op and u.allowance_category='dm' and h.operation='domain-search';
 if not found or final_state not in ('confirmed','failed') or charge is null
    or used is null or used not in (0,1) or status_code is null
    or (final_state='confirmed' and status_code<>200)
    or (final_state='failed' and status_code not in (400,401,403,422,429,451))
 then return new; end if;
 update public.hunter_credit_reservations
 set state=case when used=1 then 'spent' else 'released' end,settled_at=clock_timestamp()
 where startup_id=sid and operation_key=op and state='held';
 return new;
end $$;
create trigger settle_controlled_hunter_credit after update of dm_result on public.hunter_requests
 for each row when (new.dm_evaluation is not null and new.dm_result is not null)
 execute function public.settle_hunter_credit();
create trigger settle_worker_hunter_credit after update of outcome on public.usage_events
 for each row when (new.allowance_category='dm' and new.operation_key like 'hunter:%' and new.operation_key not like 'hunter:dm:%')
 execute function public.settle_hunter_credit();
revoke all on function public.reserve_hunter_credit(),public.require_hunter_credit(),public.settle_hunter_credit()
 from public,anon,authenticated,service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 45 $$;
notify pgrst,'reload schema';
commit;
