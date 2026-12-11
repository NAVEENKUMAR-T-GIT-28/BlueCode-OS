begin;
-- DB-03: legacy unkeyed rows retain their original units, timestamps and raw costs.
alter table public.usage_events
  add column operation_key text,
  add column outcome text not null default 'confirmed',
  alter column cost_inr drop not null,
  alter column cost_inr drop default,
  add constraint usage_operation_unique unique(startup_id,operation_key),
  add constraint usage_operation_state check (
    outcome in ('pending','confirmed','failed','uncertain') and
    (operation_key is not null or outcome='confirmed') and
    (operation_key is null or length(trim(operation_key)) between 1 and 200) and
    (outcome='confirmed' or units=0));

create function public.guard_usage_transition() returns trigger
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
  if tg_op='INSERT' then
    if new.operation_key is not null and new.outcome<>'pending' then
      raise exception 'Reserve the operation before dispatch' using errcode='23514';
    end if;
  elsif new.operation_key is distinct from old.operation_key or
    (old.operation_key is not null and (
      (new.id,new.startup_id,new.kind,new.created_at) is distinct from (old.id,old.startup_id,old.kind,old.created_at)
      or (new.user_id is distinct from old.user_id and new.user_id is not null)
      or (old.outcome in ('confirmed','failed') and (old.outcome,old.units) is distinct from (new.outcome,new.units))
      or (old.outcome='uncertain' and new.outcome='pending')
      or (old.cost_inr is not null and new.cost_inr is distinct from old.cost_inr))) then
    raise exception 'Invalid usage operation transition' using errcode='23514';
  end if;
  return new;
end $$;
create trigger usage_transition before insert or update on public.usage_events
for each row execute function public.guard_usage_transition();

create view public.usage_accounting with (security_invoker=true) as
select id,startup_id,user_id,kind,units,created_at,operation_key,outcome,
  case when operation_key is null and cost_inr=0 then null else cost_inr end as cost_inr
from public.usage_events;
revoke all on public.usage_accounting from public,anon,authenticated;
grant select on public.usage_accounting to service_role;

-- Hunter records carry a cycle anchor, not an operation timestamp.
create function public.allowance_usage(tenant uuid, since_at timestamptz, until_at timestamptz)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
 select jsonb_build_object(
  'users',(select count(*) from users where tenant is null or startup_id=tenant),
  'prospects',h.prospects,'qualifiedLeads',h.leads,'decisionMakers',h.contacts,
  'initialEmails',m.initials,'firstFollowUps',m.firsts,'secondFollowUps',m.seconds)
 from (select count(*) filter(where kind='prospect') prospects,count(*) filter(where kind='lead') leads,
  count(*) filter(where kind='contact') contacts from hunter_allowances
  where (tenant is null or startup_id=tenant) and cycle>=since_at and cycle<until_at) h
 cross join (select count(*) filter(where request_key like 'outreach:%') initials,
  count(*) filter(where request_key like 'followup:%:1') firsts,count(*) filter(where request_key like 'followup:%:2') seconds
  from mail_messages where (tenant is null or startup_id=tenant) and submission='SUBMITTED'
  and created_at>=since_at and created_at<until_at) m
$$;
revoke all on function public.allowance_usage(uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.allowance_usage(uuid,timestamptz,timestamptz) to service_role;


create or replace function founder_usage(p_startup uuid,p_since timestamptz,p_until timestamptz)
returns table(kind text,units bigint,cost numeric) language sql stable security invoker set search_path=public,pg_temp as $$
  select u.kind,sum(u.units),sum(u.cost_inr) from usage_accounting u
  where u.startup_id=p_startup and u.created_at>=p_since and (p_until is null or u.created_at<p_until)
  group by u.kind
$$;

create or replace function public.admin_metrics(section text, since_at timestamptz, until_at timestamptz, tenant uuid default null)
returns jsonb language plpgsql stable set search_path=pg_catalog,public,pg_temp as $$
declare result jsonb='{}';
begin
 if section in ('dashboard','workspace') then
  select jsonb_build_object('registered_workspaces',count(*),'active_workspaces',count(*) filter(where status='active'),'suspended_workspaces',count(*) filter(where status='suspended')) into result from startups where tenant is null or id=tenant;
  result=result||jsonb_build_object('registered_founders',(select count(*) from users where tenant is null or startup_id=tenant),
   'icps',(select count(*) from icps where tenant is null or startup_id=tenant),
   'subscription_status_counts',(select coalesce(jsonb_object_agg(status,n),'{}') from (select status,count(*) n from subscriptions where tenant is null or startup_id=tenant group by status) s));
 end if;
 if section in ('dashboard','workspace','prospects') then
  result=result||(select jsonb_build_object('current_prospects',count(*),'qualified',count(*) filter(where icp_fit_score>=70),
   'hot',count(*) filter(where icp_fit_score>=90),'high',count(*) filter(where icp_fit_score between 70 and 89),'medium',count(*) filter(where icp_fit_score between 50 and 69),'low',count(*) filter(where icp_fit_score between 0 and 49),'unscored',count(*) filter(where icp_fit_score is null)) from prospects where tenant is null or startup_id=tenant)
   ||jsonb_build_object('current_contacts',(select count(*) from decision_makers where tenant is null or startup_id=tenant),'current_signals',(select count(*) from prospect_signals where tenant is null or startup_id=tenant));
 end if;
 if section in ('dashboard','workspace','usage','prospects') then
  result=result||(select jsonb_build_object('research_units',coalesce(sum(units) filter(where kind='ai_prospect'),0),'discovery_units',coalesce(sum(units) filter(where kind='dm_search'),0),'draft_generation_units',coalesce(sum(units) filter(where kind='email_draft'),0),'recorded_cost_inr',sum(cost_inr)) from usage_accounting where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at);
 end if;
 if section in ('dashboard','workspace','provider') then
  result=result||(select jsonb_build_object('hunter_requests',count(*),'requests_reporting_credits',count(reported_credits),'reported_hunter_credits',sum(reported_credits),'recorded_http_errors',count(*) filter(where http_status>=400)) from hunter_requests where (tenant is null or startup_id=tenant) and requested_at>=since_at and requested_at<until_at);
 end if;
 if section in ('dashboard','workspace','email') then
  result=result||(select jsonb_build_object('initial_submissions',count(*) filter(where submission='SUBMITTED' and request_key like 'outreach:%'),'followup_submissions',count(*) filter(where submission='SUBMITTED' and request_key like 'followup:%'),'failed_submissions',count(*) filter(where submission='SEND_FAILED')) from mail_messages where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at)
  ||jsonb_build_object('recorded_replies',(select count(*) from outreach_replies where (tenant is null or startup_id=tenant) and received_at>=since_at and received_at<until_at),
  'recorded_delivery_events',(select count(*) from email_events where event_type='delivered' and (tenant is null or startup_id=tenant) and occurred_at>=since_at and occurred_at<until_at),
  'approved_outreach',(select count(*) from outreach where (tenant is null or startup_id=tenant) and approved_at>=since_at and approved_at<until_at),
  'recorded_bounced_messages',(select count(distinct m.id) from mail_messages m join mail_observations o on o.message_id=m.id where o.kind='BOUNCED' and (tenant is null or m.startup_id=tenant) and o.observed_at>=since_at and o.observed_at<until_at));
 end if;
 if section in ('dashboard','workspace','usage') then
  result=result||jsonb_build_object('recorded_ai_operations',(select coalesce(sum(units),0) from usage_accounting where kind in ('ai_prospect','ai_evaluation','email_draft') and (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at));
 end if;
 if section='provider' then
  result=result||jsonb_build_object('provider','Hunter','health',null,'invoice_cost',null,
   'allowance_items_by_cycle_start',(select count(*) from hunter_allowances where (tenant is null or startup_id=tenant) and cycle>=since_at and cycle<until_at));
 end if;
 if section='followups' then
  select coalesce(jsonb_object_agg(status,n),'{}') into result from (select status,count(*) n from followup_sequences where tenant is null or startup_id=tenant group by status) s;
 elsif section in ('activity','features') then
  select jsonb_build_object('recorded_activities',count(*),'active_utc_days',count(distinct (created_at at time zone 'UTC')::date),'last_activity',max(created_at)) into result from activities where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at;
  result=result||(select jsonb_build_object('features',coalesce(jsonb_object_agg(kind,n),'{}'),'most_used_feature',(array_agg(kind order by n desc,kind))[1]) from (select kind,count(*) n from activities where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at group by kind) s);
 elsif section='trends' then
  select jsonb_build_object('days',coalesce(jsonb_agg(to_jsonb(d) order by day),'[]')) into result from (select (created_at at time zone 'UTC')::date as day,sum(units) units,sum(cost_inr) recorded_cost_inr from usage_accounting where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at group by 1) d;
 end if;
 if section in ('dashboard','workspace','prospects','email') then
  result=result||jsonb_build_object('allowance_usage',allowance_usage(tenant,since_at,until_at));
 end if;
 return result;
end $$;

create or replace function public.admin_user_usage(actor uuid, since_at timestamptz, until_at timestamptz)
returns jsonb language sql stable set search_path=pg_catalog,public,pg_temp as $$
 select jsonb_build_object('recorded_cost_inr',sum(cost_inr),'units_by_kind',coalesce(jsonb_object_agg(kind,units),'{}')) from
 (select kind,sum(units) units,sum(cost_inr) cost_inr from usage_accounting where user_id=actor and created_at>=since_at and created_at<until_at group by kind) u
$$;

create or replace function bluecode_schema_version() returns integer
language sql stable security definer set search_path = public, pg_temp as $$ select 11 $$;
commit;
