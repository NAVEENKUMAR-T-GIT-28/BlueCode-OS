-- Enforce one founder/workspace user per startup at the database level.
-- Refuse to silently discard users if an existing database contains duplicates.
do $$
declare
  duplicate_startups text;
begin
  select string_agg(format('%s (%s users)', startup_id, user_count), ', ' order by startup_id)
    into duplicate_startups
  from (
    select startup_id, count(*) as user_count
    from public.users
    group by startup_id
    having count(*) > 1
  ) duplicates;

  if duplicate_startups is not null then
    raise exception 'Cannot enforce one user per startup; duplicate startups found: %', duplicate_startups
      using errcode = '23505',
            hint = 'Review and remove or reassign extra founder users for each listed startup, then reapply this migration.';
  end if;
end;
$$;

drop index if exists public.users_startup_idx;
create unique index if not exists users_one_user_per_startup_key on public.users (startup_id);

create or replace function public.bluecode_schema_version() returns integer
language sql stable as $$ select 7 $$;
revoke all on function public.bluecode_schema_version() from public, anon, authenticated;
grant execute on function public.bluecode_schema_version() to service_role;
