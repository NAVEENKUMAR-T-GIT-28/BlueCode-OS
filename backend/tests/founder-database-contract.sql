-- Run only against a disposable fresh or upgraded database after the plan seed.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  plan_status text;
  retained uuid;
  expired uuid;
begin
  if exists (
    select 1 from pg_constraint c
    where c.connamespace = 'public'::regnamespace and not c.convalidated
  ) then raise exception 'Unvalidated application constraint'; end if;
  if exists (
    select 1 from pg_constraint c
    where c.connamespace = 'public'::regnamespace and c.contype = 'f'
      and (select count(*) from pg_trigger t where t.tgconstraint = c.oid
           and t.tgenabled in ('O','A')) <> 4
  ) then raise exception 'Foreign-key enforcement triggers missing or disabled'; end if;
  if has_function_privilege('anon','public.purge_expired_provider_data()','EXECUTE')
     or has_function_privilege('authenticated','public.purge_expired_provider_data()','EXECUTE')
     or not has_function_privilege('service_role','public.purge_expired_provider_data()','EXECUTE')
  then raise exception 'Retention role permissions differ from the backend contract'; end if;
  insert into startups(id) values (tenant);
  insert into subscriptions(startup_id,plan_code) values (tenant,'trial');
  foreach plan_status in array array['active','expired','cancelled'] loop
    update subscriptions set status = plan_status where startup_id = tenant;
  end loop;
  begin
    update subscriptions set status = 'invalid' where startup_id = tenant;
    raise exception 'Invalid subscription status accepted';
  exception when check_violation then null; end;
  insert into prospects(startup_id,company,source,data_expires_at)
    values(tenant,'Manual fixture','manual',now()-interval '1 day') returning id into retained;
  insert into prospects(startup_id,company,source,data_expires_at)
    values(tenant,'Expired fixture','hunter',now()-interval '1 day') returning id into expired;
  perform public.purge_expired_provider_data();
  if exists(select 1 from prospects where id=expired)
    or not exists(select 1 from prospects where id=retained)
  then raise exception 'Retention source or expiration filter failed'; end if;
end $$;
rollback;
