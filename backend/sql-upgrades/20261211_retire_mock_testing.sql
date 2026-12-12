-- Operator-gated. Confirm external consumers and verified export before applying.
begin;
set local lock_timeout='5s';
lock table public.plans,public.subscriptions in share row exclusive mode;
do $$
begin
 if exists(select from public.subscriptions where plan_code='testing') then raise exception 'Referenced Testing Plan: retirement blocked'; end if;
 if to_regclass('public.admin_mock_datasets') is not null then
  lock table public.admin_mock_datasets in access exclusive mode;
  if exists(select from public.admin_mock_datasets) then raise exception 'Nonempty mock table: retirement blocked'; end if;
 end if;
end $$;
drop table if exists public.admin_mock_datasets restrict;
delete from public.plans where code='testing';
commit;
