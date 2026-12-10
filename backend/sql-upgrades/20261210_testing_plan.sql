-- Re-runnable catalog upgrade. Conflicting values abort.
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
