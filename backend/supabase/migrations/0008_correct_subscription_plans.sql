-- Align persisted plan catalog values with the approved subscription cards.
alter table public.plans
  add column if not exists max_qualified_leads integer,
  add column if not exists max_initial_emails integer,
  add column if not exists max_first_follow_ups integer,
  add column if not exists max_second_follow_ups integer;
  
update public.plans
set max_qualified_leads = case code
      when 'trial' then 200 when 'starter' then 100 when 'growth' then 200 when 'pro' then 400 end,
    max_dm_searches = case code
      when 'trial' then 200 when 'starter' then 100 when 'growth' then 200 when 'pro' then 400 end,
    max_initial_emails = case code
      when 'trial' then 200 when 'starter' then 100 when 'growth' then 200 when 'pro' then 400 end,
    max_first_follow_ups = case code
      when 'trial' then 200 when 'starter' then 100 when 'growth' then 200 when 'pro' then 400 end,
    max_second_follow_ups = case code
      when 'trial' then 200 when 'starter' then 100 when 'growth' then 200 when 'pro' then 400 end,
    price_inr = case code
      when 'trial' then 0 when 'starter' then 5000 when 'growth' then 10000 when 'pro' then 15000 end,
    max_prospects = case code
      when 'trial' then 400 when 'starter' then 200 when 'growth' then 400 when 'pro' then 800 end,
    max_emails = case code
      when 'trial' then 600 when 'starter' then 300 when 'growth' then 600 when 'pro' then 1200 end,
    max_users = 1,
    max_icps = case code
      when 'trial' then 3 when 'starter' then 1 when 'growth' then 3 when 'pro' then 10 end,
    api_cost_cap_inr = case code
      when 'trial' then 2000 when 'starter' then 1000 when 'growth' then 2000 when 'pro' then 5000 end
where code in ('trial', 'starter', 'growth', 'pro');

alter table public.plans
  alter column max_qualified_leads set not null,
  alter column max_initial_emails set not null,
  alter column max_first_follow_ups set not null,
  alter column max_second_follow_ups set not null;

create or replace function public.bluecode_schema_version() returns integer
language sql stable as $$ select 8 $$;
revoke all on function public.bluecode_schema_version() from public, anon, authenticated;
grant execute on function public.bluecode_schema_version() to service_role;
