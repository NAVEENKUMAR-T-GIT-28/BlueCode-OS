-- BC06: conservative analytics projections; no historical backfill.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 40 then raise exception 'Expected schema 40'; end if; end $$;
create or replace view public.founder_pipeline_rows with (security_invoker=true) as
select c.startup_id,c.id,c.company,c.industry,c.person,c.score,c.status,r.intent,
 null::boolean as "meetingBooked", evidence.booking as "bookingLinkSent",(evidence.due and not evidence.stopped and r.intent is null) as "followUpDue",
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
  where o.startup_id=c.startup_id and o.prospect_id=c.id and f.status='due' and f.next_at<=now() and (f.retry_at is null or f.retry_at<=now()) and (f.lease_until is null or f.lease_until<=now()) and not f.sync_blocked and f.send_revision is null and f.stage in (1,2)) due,
 exists(select from hunter_suppressions where domain=lower(c.domain)) or exists(select from outreach_restrictions where startup_id=c.startup_id and domain=lower(c.domain) and state='suppressed') stopped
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

create or replace function public.founder_pipeline_counts(p_startup uuid) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select jsonb_build_object('positiveReplies',count(*) filter(where intent='positive' and stage<>'Not interested'),
    'bookingLinksSent',count(*) filter(where "bookingLinkSent"),'meetingsBooked',null,
    'followUpsNeeded',count(*) filter(where "followUpDue"),'stages',jsonb_build_object(
    'Ready to contact',count(*) filter(where stage='Ready to contact'),
    'Contacted',count(*) filter(where stage='Contacted'),
    'Interested',count(*) filter(where stage='Interested'),
    'Booking link sent',count(*) filter(where stage='Booking link sent'),
    'Meeting booked',null,
    'Not interested',count(*) filter(where stage='Not interested')))
  from founder_pipeline_rows where startup_id=p_startup
$$;

create or replace function public.founder_report(p_startup uuid,p_from timestamptz,p_to timestamptz) returns jsonb
language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
 with companies as (select id from prospects where startup_id=p_startup and source not ilike 'Illustrative mock record%'),
 o as (select * from outreach where startup_id=p_startup and prospect_id in (select id from companies)),
 sent as (select m.*,o.prospect_id from mail_messages m join o on m.outreach_id=o.id where m.startup_id=p_startup and m.submission='SUBMITTED' and m.accepted_at>=p_from and m.accepted_at<p_to),
 replies as (select distinct on(o.prospect_id) o.prospect_id,r.intent from o join outreach_replies r on r.outreach_id=o.id and r.startup_id=p_startup
 where r.received_at>=p_from and r.received_at<p_to order by o.prospect_id,r.received_at desc,r.id),
 evaluated as (select distinct on(prospect_id) prospect_id,status,exact_fit_score from prospect_evaluations
 where startup_id=p_startup and prospect_id in (select id from companies) and created_at>=p_from and created_at<p_to and exact_fit_score is not null and status not in ('failed','fit_processing')
 order by prospect_id,created_at desc,id),
 observations as (select x.* from mail_observations x join mail_messages m on m.id=x.message_id join o on o.id=m.outreach_id where m.startup_id=p_startup and m.submission='SUBMITTED' and x.observed_at>=p_from and x.observed_at<p_to)
 select jsonb_build_object(
 'total',(select count(distinct prospect_id) from discovery_items where startup_id=p_startup and prospect_id in (select id from companies) and observed_at>=p_from and observed_at<p_to),
 'qualified',(select count(*) from evaluated where status='qualified'),
 'fitRate',(select round(100.0*count(*) filter(where exact_fit_score>=70)/nullif(count(*),0),1) from evaluated),
 'decisionMakers',(select count(*) from decision_makers where startup_id=p_startup and prospect_id in (select id from companies) and created_at>=p_from and created_at<p_to),
 'drafts',null,
 'queued',null,
 'submitted',(select count(*) from sent),'contacted',(select count(distinct prospect_id) from sent where request_key='outreach:'||outreach_id),
 'opened',(select count(distinct message_id) from observations where kind='OPENED'),
 'clicked',(select count(distinct message_id) from observations where kind='CLICKED'),
 'replies',count(*),'positive',count(*) filter(where intent='positive'),'negative',count(*) filter(where intent='negative'),
 'neutral',count(*) filter(where intent='neutral'),'unknown',count(*) filter(where intent='unknown'),'requested',null,'booked',null)
 from replies
$$;
create or replace function public.email_overview(sid uuid,actor uuid,kind text)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; pilot subscriptions; p plans; eligibility jsonb; usage jsonb; summary jsonb;
begin
 if not exists(select from users where id=actor and startup_id=sid and role='owner') then raise exception 'Denied'; end if;
 select * into pilot from subscriptions where startup_id=sid and plan_code='trial';
 if kind='dashboard' then
  return jsonb_build_object('counts',jsonb_build_object(
   'total',(select count(distinct id) from founder_prospect_cards where startup_id=sid),
   'qualified',(select count(distinct e.prospect_id) from prospect_evaluations e join icps i on i.id=e.icp_id and i.startup_id=sid where e.startup_id=sid and e.status='qualified' and e.qualification_blocked_reason is null and i.is_approved and i.updated_at=i.approved_at and e.icp_revision=i.approved_at),
   'highFit',(select count(distinct e.prospect_id) from prospect_evaluations e join icps i on i.id=e.icp_id and i.startup_id=sid join founder_prospect_cards c on c.id=e.prospect_id and c.startup_id=sid where e.startup_id=sid and e.status='qualified' and e.exact_fit_score>=70 and e.qualification_blocked_reason is null and i.is_approved and i.updated_at=i.approved_at and e.icp_revision=i.approved_at),
   'contactedStage',(select count(distinct o.prospect_id) from outreach o join mail_messages m on m.startup_id=sid and m.outreach_id=o.id where o.startup_id=sid and m.submission='SUBMITTED' and m.request_key='outreach:'||o.id and exists(select from founder_prospect_cards c where c.startup_id=sid and c.id=o.prospect_id)),
   'followUpsDue',(select count(distinct id) from founder_pipeline_rows where startup_id=sid and "followUpDue")),
   'pilot',case when pilot.id is not null and pilot.started_at<=now() and pilot.ends_at>pilot.started_at then founder_report(sid,pilot.started_at,least(now(),pilot.ends_at)) end,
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
create or replace function public.read_discovery(sid uuid,actor uuid,options jsonb)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
 with params as (
   select (options->>'icpId')::uuid iid,(options->>'prospectId')::uuid pid,
     (options->>'evaluationId')::uuid eid,coalesce(options->>'q','') term,
     least(100,greatest(1,(options->>'limit')::int)) size,greatest(1,(options->>'page')::int) page,
     options->>'view' kind
 ), candidates as (
   select p.id,coalesce(e.observation->>'company',p.company) company,p.domain,
    case when e.id is null then p.description else e.criteria_snapshot#>>'{company,description}' end description,
    case when e.id is null then p.industry else e.criteria_snapshot#>>'{company,industry}' end industry,
    case when e.id is null then p.location else e.criteria_snapshot#>>'{company,geography}' end location,
    case when e.id is null then p.company_size else e.criteria_snapshot#>>'{company,size}' end company_size,
    p.created_at,coalesce(e.observation->>'source',p.source) source,e.observed_at,e.discovery_job_id,p.data_expires_at,
    e.contact_ids,e.preferred_id,e.target_roles,
    e.id evaluation_id,e.icp_id,e.icp_revision,e.mode,e.status,e.exact_fit_score,e.final_score,e.confidence,
    e.evidence,e.reason,e.components,e.qualification_blocked_reason,e.created_at evaluated_at,e.current_revision,
    e.company_type,e.issues,
    case when e.exact_fit_score is null then 'Unscored' when e.exact_fit_score>=90 then 'Hot'
      when e.exact_fit_score>=70 then 'High' when e.exact_fit_score>=50 then 'Medium' else 'Low' end priority
   from params x cross join prospects p
   left join lateral (
     select a.*,i.roles target_roles,d.observation,d.observed_at,d.contact_ids,d.preferred_id,coalesce(i.is_approved and i.updated_at=i.approved_at and i.approved_at=a.icp_revision,false) current_revision,
       a.criteria_snapshot#>>'{company,type}' company_type,d.issue issues
     from prospect_evaluations a join icps i on i.id=a.icp_id and i.startup_id=sid
     left join discovery_items d on d.job_id=a.discovery_job_id and d.prospect_id=p.id
     where a.startup_id=sid and a.prospect_id=p.id and (x.iid is null or a.icp_id=x.iid)
      and (a.discovery_job_id is null or (d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>now()))
      and (x.kind<>'contacts' or exists(select from decision_makers m where m.id=any(d.contact_ids)
         and m.prospect_id=p.id and m.startup_id=sid and exists(select from unnest(i.roles) r where lower(btrim(r))=lower(btrim(m.position))) and (m.data_expires_at is null or m.data_expires_at>now())))
      and (x.eid is null or a.id=x.eid)
      and (x.kind not in ('leads','contacts') or (a.status='qualified' and a.qualification_blocked_reason is null
        and i.is_approved and i.updated_at=i.approved_at and i.approved_at=a.icp_revision
        and (a.mode='full' or (options->>'development')::boolean)))
     order by current_revision desc,a.created_at desc,a.id limit case when x.kind='history' then null else 1 end
   ) e on true
   where p.startup_id=sid and exists(select from users where id=actor and startup_id=sid)
     and (p.data_expires_at is null or p.data_expires_at>now())
     and not exists(select from hunter_suppressions where domain=lower(p.domain))
     and (x.pid is null or p.id=x.pid) and (x.iid is null or exists(select from prospect_icps where prospect_id=p.id and icp_id=x.iid and startup_id=sid))
     and (x.kind='prospects' or e.id is not null)
     and strpos(lower(concat_ws(' ',coalesce(e.observation->>'company',p.company),p.domain)),lower(x.term))>0
 ), filtered as (
   select * from candidates where (options->>'priority' is null or priority=options->>'priority')
    and (options->>'status' is null or status=options->>'status')
 ), page_rows as (
   select f.*,coalesce((select jsonb_agg(jsonb_build_object('type',s.signal_type,'description',s.description,'confidence',s.confidence) order by s.created_at desc) from prospect_signals s where s.startup_id=sid and s.prospect_id=f.id),'[]') signals,
    coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'email',m.email,'position',m.position,
    'confidence',m.confidence,'primary',coalesce(m.id=f.preferred_id,false),'verification',m.verification,'linkedin',m.linkedin_url)
    order by (m.id=f.preferred_id) desc,m.id) from decision_makers m where m.id=any(f.contact_ids) and m.startup_id=sid and m.prospect_id=f.id
    and exists(select from unnest(f.target_roles) r where lower(btrim(r))=lower(btrim(m.position)))
    and f.status='qualified' and f.current_revision and (f.mode='full' or (options->>'development')::boolean)
    and (m.data_expires_at is null or m.data_expires_at>now())),'[]') contacts
   from filtered f order by case when options->>'view'='history' then evaluated_at end desc,
     case when (options->>'development')::boolean or options->>'sort'='exactFit' then exact_fit_score else final_score end desc nulls last,
     case when options->>'sort'='exactFit' then id end,
     created_at desc,id,evaluation_id
   limit (select size from params) offset (select (page-1)*size from params)
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page_rows)-'target_roles'-'contact_ids'-'preferred_id' order by case when options->>'view'='history' then evaluated_at end desc, case when (options->>'development')::boolean or options->>'sort'='exactFit' then exact_fit_score else final_score end desc nulls last, case when options->>'sort'='exactFit' then id end, created_at desc,id,evaluation_id) from page_rows),'[]'),
  'total',(select count(*) from filtered),'page',x.page,'limit',x.size,
  'latestJob',(select discovery_progress(sid,actor,j.id) from discovery_jobs j where j.startup_id=sid and j.founder_id=actor
    and j.icp_id=x.iid order by j.created_at desc,j.id limit 1)) from params x
$$;

create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 41 $$;
commit;
