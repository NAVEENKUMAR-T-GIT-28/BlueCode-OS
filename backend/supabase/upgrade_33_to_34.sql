begin;
do $$ begin if public.bluecode_schema_version() is distinct from 33 then raise exception 'Expected schema 33'; end if; end $$;
alter table public.subscriptions add column payment_reference text unique,
 add constraint subscription_payment_reference_valid check(payment_reference is null or (plan_code<>'trial' and length(payment_reference) between 1 and 200 and payment_reference=btrim(payment_reference)));
-- Internal trusted confirmation only. No HTTP route calls this function.
create function public.activate_paid_period(sid uuid, actor uuid, paid_plan text, payment_ref text) returns public.subscriptions
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare result public.subscriptions; t timestamptz;
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from public.users where id=actor and startup_id=sid and role='owner') then raise exception 'Denied' using errcode='42501'; end if;
 if paid_plan is null or paid_plan not in ('starter','growth','pro') or payment_ref is null or length(payment_ref) not between 1 and 200 or payment_ref<>btrim(payment_ref) then raise exception 'Invalid confirmation' using errcode='22023'; end if;
 select * into result from public.subscriptions where payment_reference=payment_ref;
 if found then
  if result.startup_id<>sid or result.plan_code<>paid_plan then raise exception 'Confirmation conflict' using errcode='23505'; end if;
  return result;
 end if;
 t:=clock_timestamp();
 if exists(select 1 from public.subscriptions where startup_id=sid and ends_at>t) then raise exception 'Existing subscription period'; end if;
 update public.subscriptions set status='expired' where startup_id=sid and status in ('active','trialing') and ends_at<=t;
 insert into public.subscriptions(startup_id,plan_code,status,started_at,ends_at,payment_reference)
 values(sid,paid_plan,'active',t,((t at time zone 'UTC')+interval '1 month') at time zone 'UTC',payment_ref) returning * into result;
 return result;
end $$;
create function public.cancel_founder_subscription(sid uuid, actor uuid) returns public.subscriptions
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare result public.subscriptions; t timestamptz;
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from public.users where id=actor and startup_id=sid and role='owner') then raise exception 'Denied' using errcode='42501'; end if;
 t:=clock_timestamp();
 select * into result from public.subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=t and ends_at>t for update;
 if not found then raise exception 'No cancellable subscription'; end if;
 if result.plan_code='trial' then
  update public.subscriptions set status='cancelled',cancelled_at=t,ends_at=greatest(t,started_at+interval '1 microsecond') where id=result.id returning * into result;
 else
  update public.subscriptions set cancel_at_period_end=true,cancelled_at=coalesce(cancelled_at,t) where id=result.id returning * into result;
 end if;
 return result;
end $$;
revoke all on function public.activate_paid_period(uuid,uuid,text,text), public.cancel_founder_subscription(uuid,uuid) from public,anon,authenticated;
grant execute on function public.activate_paid_period(uuid,uuid,text,text), public.cancel_founder_subscription(uuid,uuid) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 34 $$;
commit;
