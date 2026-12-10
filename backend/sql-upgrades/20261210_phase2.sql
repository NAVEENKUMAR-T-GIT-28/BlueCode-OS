-- Apply once after the retention permissions upgrade. Any mismatch aborts the transaction.
begin;
alter table public.users add constraint users_id_tenant_key unique (id, startup_id);
alter table public.decision_makers add constraint decision_makers_id_prospect_tenant_key unique (id, prospect_id, startup_id);
alter table public.mail_messages add constraint mail_messages_id_outreach_tenant_key unique (id, outreach_id, startup_id);

alter table public.usage_events
  drop constraint usage_events_user_id_fkey,
  add constraint usage_events_user_id_fkey foreign key (user_id, startup_id) references public.users (id, startup_id) on delete set null (user_id);

alter table public.activities
  drop constraint activities_user_id_fkey,
  add constraint activities_user_id_fkey foreign key (user_id, startup_id) references public.users (id, startup_id) on delete set null (user_id);

alter table public.legal_acceptances
  drop constraint legal_acceptances_user_id_fkey,
  add constraint legal_acceptances_user_id_fkey foreign key (user_id, startup_id) references public.users (id, startup_id) on delete cascade;
alter table public.campaign_templates
  drop constraint campaign_templates_founder_id_fkey,
  add constraint campaign_templates_founder_id_fkey foreign key (founder_id, startup_id) references public.users (id, startup_id);
alter table public.outreach
  drop constraint outreach_decision_maker_id_startup_id_fkey,
  add constraint outreach_decision_maker_id_startup_id_fkey foreign key (decision_maker_id, prospect_id, startup_id) references public.decision_makers (id, prospect_id, startup_id) on delete set null (decision_maker_id);
alter table public.followup_sequences
  drop constraint followup_sequences_original_id_fkey,
  add constraint followup_sequences_original_id_fkey foreign key (original_id, outreach_id, startup_id) references public.mail_messages (id, outreach_id, startup_id) on delete cascade;

-- Carry the tenant through both delivery parents, including older RPC inserts.
alter table public.campaign_templates add constraint campaign_templates_id_tenant_key unique (id, startup_id);
alter table public.campaign_deliveries add column startup_id uuid;
do $$
begin
  if exists (select from public.campaign_deliveries d
    join public.campaign_templates t on t.id=d.template_id
    join public.prospects p on p.id=d.prospect_id where t.startup_id <> p.startup_id)
  then raise exception 'Campaign delivery parents disagree on tenant'; end if;
end $$;
update public.campaign_deliveries d set startup_id=t.startup_id
from public.campaign_templates t where t.id=d.template_id;
alter table public.campaign_deliveries alter column startup_id set not null;
create function public.fill_campaign_delivery_tenant() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.startup_id is null then
    select startup_id into new.startup_id from public.campaign_templates where id=new.template_id;
  end if;
  return new;
end $$;
revoke execute on function public.fill_campaign_delivery_tenant() from public, anon, authenticated;
create trigger campaign_delivery_tenant before insert on public.campaign_deliveries
for each row execute function public.fill_campaign_delivery_tenant();
alter table public.campaign_deliveries
  drop constraint campaign_deliveries_template_id_fkey,
  add constraint campaign_deliveries_template_id_fkey foreign key (template_id,startup_id)
    references public.campaign_templates(id,startup_id) on delete cascade,
  drop constraint campaign_deliveries_prospect_id_fkey,
  add constraint campaign_deliveries_prospect_id_fkey foreign key (prospect_id,startup_id)
    references public.prospects(id,startup_id) on delete cascade;

alter table public.plans add constraint plans_nonnegative_limits check (
  price_inr >= 0
  and max_users >= 0
  and max_icps >= 0
  and max_prospects >= 0
  and max_qualified_leads >= 0
  and max_dm_searches >= 0
  and max_initial_emails >= 0
  and max_first_follow_ups >= 0
  and max_second_follow_ups >= 0
  and max_emails >= 0
  and api_cost_cap_inr >= 0
  and duration_days >= 0
);
alter table public.usage_events add constraint usage_events_nonnegative check (units >= 0 and cost_inr >= 0 and cost_inr <> 'NaN'::numeric);

commit;
