-- Existing RC2 baseline. Read-only snapshot; results contain counts and catalog metadata.
begin transaction isolation level repeatable read read only;
select 'usage_events actor' as check_name, count(*) as findings
from public.usage_events c join public.users u on u.id=c.user_id where c.startup_id is not null and c.startup_id<>u.startup_id;
select 'legal_acceptances actor' as check_name, count(*) as findings
from public.legal_acceptances c join public.users u on u.id=c.user_id where c.startup_id is not null and c.startup_id<>u.startup_id;
select 'activities actor' as check_name, count(*) as findings
from public.activities c join public.users u on u.id=c.user_id where c.startup_id is not null and c.startup_id<>u.startup_id;
select 'audit_events actor' as check_name, count(*) as findings
from public.audit_events c join public.users u on u.id=c.user_id where c.startup_id is not null and c.startup_id<>u.startup_id;
select 'activity linked prospect' as check_name, count(*) as findings
from public.activities c join public.prospects p on p.id=c.prospect_id where c.startup_id<>p.startup_id;
select 'historical missing activity prospect' as check_name, count(*) as findings
from public.activities c where c.prospect_id is not null and not exists(select from public.prospects p where p.id=c.prospect_id);
select 'outreach contact' as check_name, count(*) as findings
from public.outreach o join public.decision_makers d on d.id=o.decision_maker_id where (d.prospect_id,d.startup_id) is distinct from (o.prospect_id,o.startup_id);
select 'campaign founder' as check_name, count(*) as findings
from public.campaign_templates c join public.users u on u.id=c.founder_id where u.startup_id<>c.startup_id;
select 'campaign parents' as check_name, count(*) as findings
from public.campaign_deliveries d join public.campaign_templates t on t.id=d.template_id join public.prospects p on p.id=d.prospect_id where t.startup_id<>p.startup_id;
select 'followup original' as check_name, count(*) as findings
from public.followup_sequences s join public.mail_messages m on m.id=s.original_id where (m.startup_id,m.outreach_id) is distinct from (s.startup_id,s.outreach_id);
select 'usage negative or NaN' as check_name, count(*) as findings
from public.usage_events where units<0 or cost_inr<0 or cost_inr='NaN'::numeric;
select 'negative plan field' as check_name, count(*) as findings
from public.plans where least(price_inr,max_users,max_icps,max_prospects,max_qualified_leads,max_dm_searches,max_initial_emails,max_first_follow_ups,max_second_follow_ups,max_emails,api_cost_cap_inr,duration_days,monthly_template_approvals)<0;
select code,name,price_inr,max_users,max_icps,max_prospects,max_qualified_leads,max_dm_searches,max_initial_emails,max_first_follow_ups,max_second_follow_ups,max_emails,api_cost_cap_inr,duration_days,monthly_template_approvals from public.plans where code='testing';
select count(*) as overlapping_current_candidates from (
 select startup_id from public.subscriptions where status in ('active','trialing') and started_at<=now() and (ends_at is null or ends_at>now()) group by startup_id having count(*)>1
) conflicts;
select count(*) as unscoped_audit_actors from public.audit_events where user_id is not null and startup_id is null;
select count(*) as mock_rows from public.admin_mock_datasets;
select deptype,pg_describe_object(classid,objid,objsubid) as dependent from pg_depend where refclassid='pg_class'::regclass and refobjid='public.admin_mock_datasets'::regclass;
commit;
