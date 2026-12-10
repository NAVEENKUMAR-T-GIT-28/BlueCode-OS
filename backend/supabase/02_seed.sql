-- Reference catalog for fresh installations.
insert into plans (code, name, price_inr, max_users, max_icps, max_prospects, max_qualified_leads, max_dm_searches, max_initial_emails, max_first_follow_ups, max_second_follow_ups, max_emails, api_cost_cap_inr, duration_days) values
 ('trial',   '15-Day Free Trial', 0,     1, 3, 400, 200, 200, 200, 200, 200, 600, 2000, 15),
 ('starter', 'Starter',           5000,  1, 1, 200, 100, 100, 100, 100, 100, 300, 1000, null),
 ('growth',  'Growth',            10000, 1, 3, 400, 200, 200, 200, 200, 200, 600, 2000, null),
 ('pro',     'Pro',               15000, 1,10,800, 400, 400, 400, 400, 400, 1200, 5000, null)
on conflict do nothing;

begin;
insert into public.plans (code, name, price_inr, max_users, max_icps, max_prospects, max_qualified_leads, max_dm_searches, max_initial_emails, max_first_follow_ups, max_second_follow_ups, max_emails, api_cost_cap_inr, duration_days, monthly_template_approvals)
values ('testing', 'Testing Plan', 0, 1, 1, 10, 5, 10, 10, 20, 20, 50, 100, 7, 0)
on conflict (code) do nothing;

do $$
begin
  if not exists (
    select from public.plans where (code, name, price_inr, max_users, max_icps, max_prospects, max_qualified_leads, max_dm_searches, max_initial_emails, max_first_follow_ups, max_second_follow_ups, max_emails, api_cost_cap_inr, duration_days, monthly_template_approvals)
      is not distinct from row('testing', 'Testing Plan', 0, 1, 1, 10, 5, 10, 10, 20, 20, 50, 100, 7, 0)
  ) then raise exception 'Testing Plan conflicts with the requested catalog. Review existing values.'; end if;
end $$;
commit;
