begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 31 then raise exception 'Expected schema 31'; end if; end $$;
-- Use message receipts and verified evaluation status instead of UI flags.
create or replace view public.founder_pipeline_rows with (security_invoker=true) as
select c.startup_id,c.id,c.company,c.industry,c.person,c.score,c.status,r.intent,
 null::boolean as "meetingBooked", evidence.booking as "bookingLinkSent",evidence.due as "followUpDue",
 case when r.intent='negative' or evidence.stopped then 'Not interested'
 when evidence.booking then 'Booking link sent' when r.intent='positive' then 'Interested'
 when evidence.sent then 'Contacted' else 'Ready to contact' end as stage
from founder_prospect_cards c join startups w on w.id=c.startup_id
left join lateral (
 select rr.intent from outreach o join outreach_replies rr on rr.startup_id=o.startup_id and rr.outreach_id=o.id
 where o.startup_id=c.startup_id and o.prospect_id=c.id order by rr.received_at desc,rr.id limit 1
) r on true
cross join lateral (
 select exists(select from outreach o join mail_messages m on m.startup_id=o.startup_id and m.outreach_id=o.id
  where o.startup_id=c.startup_id and o.prospect_id=c.id and m.submission='SUBMITTED' and m.request_key='outreach:'||o.id) sent,
 exists(select from outreach o join mail_messages m on m.startup_id=o.startup_id and m.outreach_id=o.id
  where o.startup_id=c.startup_id and o.prospect_id=c.id and m.submission='SUBMITTED' and w.booking_url is not null
   and (m.links ? w.booking_url or w.booking_url=any(regexp_split_to_array(m.body,'[[:space:]]+')))) booking,
 exists(select from outreach o join followup_sequences f on f.startup_id=o.startup_id and f.outreach_id=o.id
  where o.startup_id=c.startup_id and o.prospect_id=c.id and f.status='due' and f.send_revision is null and f.stage in (1,2)) due,
 exists(select from hunter_suppressions where domain=lower(c.domain)) stopped
) evidence
where evidence.sent or (not evidence.stopped and not exists(select from outreach_restrictions where startup_id=c.startup_id and domain=lower(c.domain))
 and exists(select from prospect_evaluations e join icps i on i.id=e.icp_id and i.startup_id=e.startup_id
 join discovery_items di on di.job_id=e.discovery_job_id and di.prospect_id=e.prospect_id
 join decision_makers dm on dm.startup_id=e.startup_id and dm.prospect_id=e.prospect_id and dm.id=any(di.contact_ids)
 where e.startup_id=c.startup_id and e.prospect_id=c.id and e.status='qualified' and e.qualification_blocked_reason is null
 and i.is_approved and i.approved_at=i.updated_at and e.icp_revision=i.approved_at
 and di.observed_at+interval '30 days'>now() and di.observation->>'domain'=lower(c.domain)
 and dm.email is not null and (dm.data_expires_at is null or dm.data_expires_at>now())
 and exists(select from unnest(i.roles) role where lower(trim(role))=lower(trim(dm.position)))));

create or replace function public.founder_report(p_startup uuid,p_from timestamptz,p_to timestamptz) returns jsonb
language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
 with companies as (select id from prospects where startup_id=p_startup and source not ilike 'Illustrative mock record%'),
 o as (select * from outreach where startup_id=p_startup and prospect_id in (select id from companies)),
 sent as (select m.*,o.prospect_id from mail_messages m join o on m.outreach_id=o.id where m.startup_id=p_startup and m.submission='SUBMITTED' and m.accepted_at>=p_from and m.accepted_at<p_to),
 replies as (select distinct on(o.prospect_id) o.prospect_id,r.intent from o join outreach_replies r on r.outreach_id=o.id and r.startup_id=p_startup
 where r.received_at>=p_from and r.received_at<p_to order by o.prospect_id,r.received_at desc,r.id),
 evaluated as (select distinct on(prospect_id) prospect_id,status,exact_fit_score from prospect_evaluations
 where startup_id=p_startup and created_at>=p_from and created_at<p_to and exact_fit_score is not null and status not in ('failed','fit_processing')
 order by prospect_id,created_at desc,id),
 observations as (select x.* from mail_observations x join mail_messages m on m.id=x.message_id where m.startup_id=p_startup and m.submission='SUBMITTED' and x.observed_at>=p_from and x.observed_at<p_to)
 select jsonb_build_object(
 'total',(select count(distinct prospect_id) from discovery_items where startup_id=p_startup and observed_at>=p_from and observed_at<p_to),
 'qualified',(select count(*) from evaluated where status='qualified'),
 'fitRate',(select round(100.0*count(*) filter(where exact_fit_score>=70)/nullif(count(*),0),1) from evaluated),
 'decisionMakers',(select count(*) from decision_makers where startup_id=p_startup and created_at>=p_from and created_at<p_to),
 'drafts',(select count(distinct prospect_id) from o where draft_generated_at>=p_from and draft_generated_at<p_to and draft_provider<>'mock'),
 'queued',(select count(*) from usage_events where startup_id=p_startup and email_operation is not null and created_at>=p_from and created_at<p_to),
 'submitted',(select count(*) from sent),'contacted',(select count(distinct prospect_id) from sent where request_key='outreach:'||outreach_id),
 'opened',(select count(distinct message_id) from observations where kind='OPENED'),
 'clicked',(select count(distinct message_id) from observations where kind='CLICKED'),
 'replies',count(*),'positive',count(*) filter(where intent='positive'),'negative',count(*) filter(where intent='negative'),
 'neutral',count(*) filter(where intent='neutral'),'unknown',count(*) filter(where intent='unknown'),'requested',null,'booked',null)
 from replies
$$;
create function public.email_overview(sid uuid,actor uuid,kind text)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; pilot subscriptions; p plans; eligibility jsonb; usage jsonb; summary jsonb;
begin
 if not exists(select from users where id=actor and startup_id=sid and role='owner') then raise exception 'Denied'; end if;
 select * into pilot from subscriptions where startup_id=sid and plan_code='trial';
 if kind='dashboard' then
  return jsonb_build_object('counts',jsonb_build_object(
   'total',(select count(*) from founder_prospect_cards where startup_id=sid),
   'qualified',(select count(distinct e.prospect_id) from prospect_evaluations e join icps i on i.id=e.icp_id and i.startup_id=sid where e.startup_id=sid and e.status='qualified' and e.qualification_blocked_reason is null and i.is_approved and i.updated_at=i.approved_at and e.icp_revision=i.approved_at),
   'contactedStage',(select count(distinct o.prospect_id) from outreach o join mail_messages m on m.startup_id=sid and m.outreach_id=o.id where o.startup_id=sid and m.submission='SUBMITTED' and m.request_key='outreach:'||o.id),
   'followUpsDue',(select count(*) from founder_pipeline_rows where startup_id=sid and "followUpDue")),
   'pilot',case when pilot.id is not null then founder_report(sid,pilot.started_at,least(now(),pilot.ends_at)) end,
   'messages',(select jsonb_build_object('accepted',count(*) filter(where submission='SUBMITTED'),'failed',count(*) filter(where submission='SEND_FAILED'),
    'uncertain',count(*) filter(where submission='DELIVERY_UNKNOWN'),'pending',count(*) filter(where submission='SENDING')) from mail_messages where startup_id=sid),
   'usage',founder_allowance_usage(sid,actor));
 end if;
 eligibility:=jsonb_build_object('pilotReportReady',coalesce(pilot.status<>'cancelled' and pilot.cancelled_at is null and pilot.ends_at<=now() and pilot.ends_at=pilot.started_at+interval '360 hours',false),
  'monthlyReportReady',false,'monthlyReason','Verified completed paid cycle required.');
 if kind='pilot' and (eligibility->>'pilotReportReady')::boolean then sub:=pilot; end if;
 if sub.id is null then return jsonb_build_object('eligibility',eligibility,'period','{}'::jsonb); end if;
 select * into strict p from plans where code=sub.plan_code;
 select jsonb_build_object('users',(select count(*) from users where startup_id=sid),
 'prospects',coalesce(sum(units) filter(where allowance_category='prospects'),0),
 'qualifiedLeads',coalesce(sum(units) filter(where allowance_category='qualified'),0),
 'decisionMakers',coalesce(sum(units) filter(where allowance_category='dm'),0),
 'initialEmails',coalesce(sum(units) filter(where allowance_category='initial'),0),
 'firstFollowUps',coalesce(sum(units) filter(where allowance_category='first'),0),
 'secondFollowUps',coalesce(sum(units) filter(where allowance_category='second'),0),
 'emails',coalesce(sum(units) filter(where allowance_category in ('initial','first','second','reply')),0)) into usage
 from usage_events where startup_id=sid and subscription_id=sub.id and outcome='confirmed';
 return jsonb_build_object('eligibility',eligibility,'selectedPlan',sub.plan_code,'usage',usage,'period',jsonb_build_object('from',sub.started_at,'to',sub.ends_at),
 'summary',founder_report(sid,sub.started_at,sub.ends_at),'quota',jsonb_build_object('name',p.name,'users',p.max_users,'prospects',p.max_prospects,
 'qualifiedLeads',p.max_qualified_leads,'decisionMakers',p.max_dm_searches,'initialEmails',p.max_initial_emails,
 'firstFollowUps',p.max_first_follow_ups,'secondFollowUps',p.max_second_follow_ups,'emails',p.max_emails));
end $$;
revoke all on function public.email_overview(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.email_overview(uuid,uuid,text) to service_role;
-- Only a never-claimed follow-up can be released by a stop event.
create function public.release_stopped_followup() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e usage_events;
begin
 select * into e from usage_events where startup_id=new.startup_id and operation_key='mail:'||old.send_revision
  and outcome='pending' and email_operation is not null and not (email_operation ? 'claim') for update;
 if found then
  perform settle_allowance(e.startup_id,e.user_id,e.operation_key,'failed',0,0);
  new.send_revision:=null;
  new.approved:=false;
 end if;
 return new;
end $$;
revoke all on function public.release_stopped_followup() from public,anon,authenticated;
create trigger release_stopped_followup before update of status on public.followup_sequences
 for each row when (old.send_revision is not null and new.status in ('cancelled','replied'))
 execute function public.release_stopped_followup();
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 32 $$;
commit;
