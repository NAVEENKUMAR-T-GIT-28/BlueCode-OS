--
-- PostgreSQL database dump
--

\restrict lcdKvY9q4ZCdTD5vWd5iZR4oodUQWmHRdqDOpqI5RfneC4qA0enPdvclAZJmbN3

-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: pg_database_owner
--

CREATE SCHEMA public;


ALTER SCHEMA public OWNER TO pg_database_owner;

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: pg_database_owner
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: approve_campaign_template(uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.approve_campaign_template(sid uuid, founder uuid, title text, content text) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare s subscriptions; template uuid; cycle_start timestamptz; cap int;
begin
 perform pg_advisory_xact_lock(hashtextextended(sid::text,2));
 select * into s from subscriptions where startup_id=sid order by created_at desc limit 1;
 if s.id is null or s.status not in ('active','trialing') or s.ends_at<=now()
 or not exists(select from users where id=founder and startup_id=sid) then raise exception 'search no longer eligible'; end if;
 cycle_start:=billing_cycle_start(s.started_at,now());
 select id into template from campaign_templates where startup_id=sid and cycle=cycle_start and subject=title and body=content;
 if template is not null then return template; end if;
 select monthly_template_approvals into strict cap from plans where code=s.plan_code;
 if (select count(*) from campaign_templates where startup_id=sid and cycle=cycle_start)>=cap then raise exception 'allowance exhausted'; end if;
 insert into campaign_templates(startup_id,founder_id,cycle,subject,body) values(sid,founder,cycle_start,title,content) returning id into template;
 return template;
end $$;


ALTER FUNCTION public.approve_campaign_template(sid uuid, founder uuid, title text, content text) OWNER TO fixture_owner;

--
-- Name: billing_cycle_start(timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.billing_cycle_start(anchor_at timestamp with time zone, at_time timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    SET "TimeZone" TO 'UTC'
    AS $$
  with m as (select (extract(year from at_time)::int-extract(year from anchor_at)::int)*12
    +extract(month from at_time)::int-extract(month from anchor_at)::int as n)
  select anchor_at + make_interval(months => n - (anchor_at + make_interval(months=>n) > at_time)::int) from m
$$;


ALTER FUNCTION public.billing_cycle_start(anchor_at timestamp with time zone, at_time timestamp with time zone) OWNER TO fixture_owner;

--
-- Name: bluecode_schema_version(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.bluecode_schema_version() RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$ select 10 $$;


ALTER FUNCTION public.bluecode_schema_version() OWNER TO fixture_owner;

--
-- Name: claim_campaign_delivery(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.claim_campaign_delivery() RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare x record; job uuid;
begin
 perform pg_advisory_xact_lock(77132019);
 for x in
 select p.id prospect_id,p.startup_id,p.company,d.email,d.name,t.id template_id,t.subject,t.body,
   ev.description evidence,ev.evidence_url,sender.address, billing_cycle_start(s.started_at,now()) cycle_start,pl.max_initial_emails
 from prospects p
 join startups st on st.id=p.startup_id and st.status='active'
 join campaign_senders sender on sender.startup_id=p.startup_id
 join lateral (select * from subscriptions where startup_id=p.startup_id order by created_at desc limit 1) s on true
 join plans pl on pl.code=s.plan_code
 join lateral (select * from campaign_templates where startup_id=p.startup_id and cycle=billing_cycle_start(s.started_at,now())
   order by approved_at desc limit 1) t on true
 join decision_makers d on d.prospect_id=p.id and d.is_primary and d.provenance='Hunter'
 join lateral (select description,evidence_url from prospect_signals where prospect_id=p.id and confidence='verified'
   and evidence_url like 'https://%' order by observed_at desc nulls last limit 1) ev on true
 where s.status in ('active','trialing') and (s.ends_at is null or s.ends_at>now()) and p.icp_fit_score>=70
 and exists(select from icps where id=p.icp_id and is_approved)
 and p.data_expires_at>now() and d.data_expires_at>now() and d.verification='valid' and d.email is not null
 and not exists(select from hunter_suppressions where domain=p.domain)
 and not exists(select from outreach where prospect_id=p.id and status in ('sent','replied','closed'))
 and not exists(select from hunter_allowances a where a.startup_id=p.startup_id and a.kind='initial_email' and a.item_hash=md5(lower(d.email)))
 and (select count(*) from hunter_allowances a where a.startup_id=p.startup_id and a.kind='initial_email' and a.cycle=t.cycle)<pl.max_initial_emails
 order by t.approved_at,p.id limit 1
 loop
   perform hunter_charge(x.startup_id,x.cycle_start,'initial_email',lower(x.email),x.max_initial_emails);
   insert into campaign_deliveries(template_id,prospect_id) values(x.template_id,x.prospect_id) returning id into job;
   return to_jsonb(x)||jsonb_build_object('id',job);
 end loop;
 return null;
end $$;


ALTER FUNCTION public.claim_campaign_delivery() OWNER TO fixture_owner;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: followup_sequences; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.followup_sequences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    outreach_id uuid NOT NULL,
    original_id uuid NOT NULL,
    original_sent_at timestamp with time zone NOT NULL,
    stage smallint DEFAULT 1 NOT NULL,
    status text DEFAULT 'new'::text NOT NULL,
    approved boolean DEFAULT false NOT NULL,
    first_body text NOT NULL,
    final_body text NOT NULL,
    first_sent_at timestamp with time zone,
    second_sent_at timestamp with time zone,
    next_at timestamp with time zone,
    retry_at timestamp with time zone,
    lease_until timestamp with time zone,
    lease_id uuid,
    available_at timestamp with time zone GENERATED ALWAYS AS (GREATEST(next_at, retry_at, lease_until)) STORED,
    last_error text,
    history jsonb DEFAULT '[]'::jsonb NOT NULL,
    review_until timestamp with time zone,
    parent_message_header text,
    CONSTRAINT followup_sequences_stage_check CHECK (((stage >= 1) AND (stage <= 3))),
    CONSTRAINT followup_sequences_status_check CHECK ((status = ANY (ARRAY['new'::text, 'waiting'::text, 'due'::text, 'paused'::text, 'cancelled'::text, 'replied'::text, 'completed_no_reply'::text])))
);


ALTER TABLE public.followup_sequences OWNER TO fixture_owner;

--
-- Name: claim_due_followup(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.claim_due_followup() RETURNS SETOF public.followup_sequences
    LANGUAGE sql
    SET search_path TO 'public', 'pg_temp'
    AS $$
 with candidate as (
 select id from followup_sequences where status in ('new','waiting','due') and next_at<=now()
 and (retry_at is null or retry_at<=now()) and (lease_until is null or lease_until<=now())
 order by next_at,id limit 1 for update skip locked
 )
 update followup_sequences s set lease_id=gen_random_uuid(), lease_until=now()+interval '3 minutes'
 from candidate where s.id=candidate.id returning s.*
$$;


ALTER FUNCTION public.claim_due_followup() OWNER TO fixture_owner;

--
-- Name: claim_gmail_thread(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.claim_gmail_thread() RETURNS jsonb
    LANGUAGE sql
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with due as (
    select m.id from mail_messages m
    join mailbox_connections c on c.startup_id=m.startup_id and c.provider='google' and c.connected and c.email=m.sender
    join startups s on s.id=m.startup_id and s.status='active'
    where m.thread_id is not null and m.next_check_at <= now() and m.created_at >= now() - interval '30 days'
    order by m.next_check_at, m.id limit 1 for update of m skip locked
  ), leased as (
    update mail_messages m set next_check_at=now()+interval '15 minutes' from due where m.id=due.id returning m.*
  ) select to_jsonb(leased) from leased
$$;


ALTER FUNCTION public.claim_gmail_thread() OWNER TO fixture_owner;

--
-- Name: followup_history(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.followup_history() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
 if tg_op='INSERT' or (old.status,old.stage,old.approved) is distinct from (new.status,new.stage,new.approved) then
  new.history := new.history || jsonb_build_array(jsonb_build_object('at',now(),'status',new.status,'stage',new.stage,'approved',new.approved));
 end if;
 return new;
end $$;


ALTER FUNCTION public.followup_history() OWNER TO fixture_owner;

--
-- Name: founder_contact_counts(uuid); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.founder_contact_counts(p_startup uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object('total',count(*),'primaryContacts',count(*) filter(where "isPrimary"),
    'verified',count(*) filter(where lower(verification) in ('valid','verified')))
  from founder_contacts where startup_id=p_startup
$$;


ALTER FUNCTION public.founder_contact_counts(p_startup uuid) OWNER TO fixture_owner;

--
-- Name: founder_counts(uuid); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.founder_counts(p_startup uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object('total',count(*),'qualified',count(*) filter(where score>=70),
    'hot',count(*) filter(where priority='Hot'),
    'high',count(*) filter(where priority='High'),
    'medium',count(*) filter(where priority='Medium'),
    'low',count(*) filter(where priority='Low'),
    'unscored',count(*) filter(where priority='Unscored'),
    'contactedStage',count(*) filter(where status in ('Contacted','Interested','Meeting requested','Meeting booked') or status ilike '%follow-up%'),
    'followUpStage',count(*) filter(where status ilike '%follow-up%'),
    'withDraft',(select count(distinct o.prospect_id) from outreach o join prospects p on p.startup_id=o.startup_id and p.id=o.prospect_id
    where o.startup_id=p_startup and p.source not ilike 'Illustrative mock record%'))
  from founder_prospect_cards where startup_id=p_startup
$$;


ALTER FUNCTION public.founder_counts(p_startup uuid) OWNER TO fixture_owner;

--
-- Name: founder_pipeline_counts(uuid); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.founder_pipeline_counts(p_startup uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object('positiveReplies',count(*) filter(where intent='positive'),
    'bookingLinksSent',count(*) filter(where "bookingLinkSent"),'meetingsBooked',count(*) filter(where "meetingBooked"),
    'followUpsNeeded',count(*) filter(where "followUpDue"),'stages',jsonb_build_object(
    'Ready to contact',count(*) filter(where stage='Ready to contact'),
    'Contacted',count(*) filter(where stage='Contacted'),
    'Interested',count(*) filter(where stage='Interested'),
    'Booking link sent',count(*) filter(where stage='Booking link sent'),
    'Meeting booked',count(*) filter(where stage='Meeting booked'),
    'Not interested',count(*) filter(where stage='Not interested')))
  from founder_pipeline_rows where startup_id=p_startup
$$;


ALTER FUNCTION public.founder_pipeline_counts(p_startup uuid) OWNER TO fixture_owner;

--
-- Name: founder_profile_compat(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.founder_profile_compat() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  profile jsonb := coalesce(new.ui->'profile','{}'::jsonb);
  previous jsonb := coalesce(old.ui->'profile','{}'::jsonb);
  mapping jsonb := '{"industry":"industry","customIndustry":"custom_industry","companySize":"company_size","country":"country","businessAddress":"business_address","website":"website","problemSolved":"problem_solved","portfolioUrl":"portfolio_url","portfolioLinkName":"portfolio_link_name","senderEmail":"sender_email","sendingDomain":"sending_domain"}';
  entry record;
  changed jsonb := '{}';
begin
  for entry in select key, value from jsonb_each_text(mapping) loop
    if jsonb_typeof(profile->entry.key) = 'string'
       and profile->entry.key is distinct from previous->entry.key then
      changed := changed || jsonb_build_object(entry.value, profile->entry.key);
    elsif to_jsonb(new)->entry.value is distinct from to_jsonb(old)->entry.value then
      profile := profile || jsonb_build_object(entry.key, to_jsonb(new)->entry.value);
    end if;
  end loop;
  new := jsonb_populate_record(new,changed);
  new.ui := jsonb_set(new.ui,'{profile}',profile);
  return new;
end $$;


ALTER FUNCTION public.founder_profile_compat() OWNER TO fixture_owner;

--
-- Name: founder_report(uuid, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.founder_report(p_startup uuid, p_from timestamp with time zone, p_to timestamp with time zone) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  with p as (select id,created_at,icp_fit_score,pipeline_status,status_changed_at from prospects
    where startup_id=p_startup and source not ilike 'Illustrative mock record%'),
  o as (select o.id,o.prospect_id,o.created_at,o.sent_at,o.status from outreach o join p on p.id=o.prospect_id where o.startup_id=p_startup),
  replies as (select distinct o.prospect_id,r.intent from o join outreach_replies r on r.outreach_id=o.id
    where r.startup_id=p_startup and r.received_at>=p_from and r.received_at<p_to),
  sent as (select prospect_id from o where sent_at>=p_from and sent_at<p_to union
    select o.prospect_id from o join mail_messages m on m.outreach_id=o.id and m.startup_id=p_startup
    where m.submission='SUBMITTED' and m.created_at>=p_from and m.created_at<p_to)
  select jsonb_build_object(
    'total',count(*) filter(where created_at>=p_from and created_at<p_to),
    'qualified',count(*) filter(where created_at>=p_from and created_at<p_to and icp_fit_score>=70),
    'drafts',(select count(*) from o where created_at>=p_from and created_at<p_to),
    'queued',(select count(*) from o where created_at>=p_from and created_at<p_to and lower(status) in ('queued','scheduled','approved')),
    'decisionMakers',(select count(*) from decision_makers d join p on p.id=d.prospect_id where d.startup_id=p_startup and d.created_at>=p_from and d.created_at<p_to),
    'contacted',(select count(*) from sent),'replies',(select count(distinct prospect_id) from replies),
    'positive',(select count(*) from replies where intent='positive'),
    'neutral',(select count(*) from replies where intent='neutral'),
    'negative',(select count(*) from replies where intent='negative'),
    'booked',count(*) filter(where lower(pipeline_status)='meeting booked' and status_changed_at>=p_from and status_changed_at<p_to),
    'requested',count(*) filter(where lower(pipeline_status) in ('meeting requested','meeting booked') and status_changed_at>=p_from and status_changed_at<p_to))
  from p
$$;


ALTER FUNCTION public.founder_report(p_startup uuid, p_from timestamp with time zone, p_to timestamp with time zone) OWNER TO fixture_owner;

--
-- Name: founder_save_profile(uuid, uuid, jsonb, jsonb, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.founder_save_profile(p_startup uuid, p_user uuid, p_account jsonb, p_company jsonb, p_preferences jsonb, p_documents jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  change jsonb;
  doc jsonb;
  existing uuid;
begin
  perform 1 from startups where id=p_startup for update;
  perform 1 from users where id=p_user and startup_id=p_startup;
  if not found then raise no_data_found; end if;
  if p_company <> '{}' then
    update startups set
      company_name = case when p_company ? 'companyName' then p_company->>'companyName' else company_name end,
      industry = case when p_company ? 'industry' then p_company->>'industry' else industry end,
      custom_industry = case when p_company ? 'customIndustry' then p_company->>'customIndustry' else custom_industry end,
      company_size = case when p_company ? 'companySize' then p_company->>'companySize' else company_size end,
      country = case when p_company ? 'country' then p_company->>'country' else country end,
      business_address = case when p_company ? 'businessAddress' then p_company->>'businessAddress' else business_address end,
      website = case when p_company ? 'website' then p_company->>'website' else website end,
      product = case when p_company ? 'product' then p_company->>'product' else product end,
      problem_solved = case when p_company ? 'problemSolved' then p_company->>'problemSolved' else problem_solved end,
      customers = case when p_company ? 'customers' then p_company->>'customers' else customers end,
      geography = case when p_company ? 'geography' then p_company->>'geography' else geography end,
      portfolio_url = case when p_company ? 'portfolioUrl' then p_company->>'portfolioUrl' else portfolio_url end,
      portfolio_link_name = case when p_company ? 'portfolioLinkName' then p_company->>'portfolioLinkName' else portfolio_link_name end,
      sender_email = case when p_company ? 'senderEmail' then p_company->>'senderEmail' else sender_email end,
      sending_domain = case when p_company ? 'sendingDomain' then p_company->>'sendingDomain' else sending_domain end,
      booking_url = case when p_company ? 'bookingUrl' then p_company->>'bookingUrl' else booking_url end,
      setup_complete = coalesce((p_company->>'setupComplete')::boolean,setup_complete)
    where id=p_startup;
  end if;
  if p_account <> '{}' or p_preferences <> '{}' then
    update users set
      name = coalesce(p_account->>'name',name),
      designation = coalesce(p_account->>'designation',designation),
      mobile_number = coalesce(p_account->>'mobileNumber',mobile_number),
      contact_email = coalesce(p_account->>'contactEmail',contact_email),
      notification_preferences = notification_preferences || p_preferences
    where id=p_user and startup_id=p_startup;
  end if;
  for change in select value from jsonb_array_elements(p_documents) loop
    doc := change->'document';
    if change->>'op' = 'add' then
      insert into documents(startup_id,client_ref,name,category,mime_type,size_bytes,content_data)
      values(p_startup,doc->>'id',doc->>'name',doc->>'category',doc->>'type',(doc->>'size')::int,doc->>'dataUrl')
      on conflict(startup_id,client_ref) do nothing;
      if not found and not exists(select 1 from documents where startup_id=p_startup and client_ref=doc->>'id'
        and content_data=doc->>'dataUrl' and name=doc->>'name' and category=doc->>'category' and mime_type=doc->>'type') then
        raise unique_violation;
      end if;
    else
      existing := (change->>'id')::uuid;
      if change->>'op'='remove' then
        delete from documents where id=existing and startup_id=p_startup;
      elsif change->>'op'='replace' then
        update documents set name=doc->>'name',category=doc->>'category',mime_type=doc->>'type',
          size_bytes=(doc->>'size')::int,content_data=doc->>'dataUrl', uploaded_at=now()
        where id=existing and startup_id=p_startup;
        if not found then raise no_data_found; end if;
      else raise invalid_parameter_value; end if;
    end if;
  end loop;
  if jsonb_array_length(p_documents)>0 and exists (
    select 1 from documents where startup_id=p_startup having count(*)>10 or sum(size_bytes)>1572864
  ) then raise exception using errcode='22023', message='Document limit exceeded'; end if;
end $$;


ALTER FUNCTION public.founder_save_profile(p_startup uuid, p_user uuid, p_account jsonb, p_company jsonb, p_preferences jsonb, p_documents jsonb) OWNER TO fixture_owner;

--
-- Name: founder_usage(uuid, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.founder_usage(p_startup uuid, p_since timestamp with time zone, p_until timestamp with time zone) RETURNS TABLE(kind text, units bigint, cost numeric)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select u.kind,sum(u.units),sum(u.cost_inr) from usage_events u
  where u.startup_id=p_startup and u.created_at>=p_since and (p_until is null or u.created_at<p_until)
  group by u.kind
$$;


ALTER FUNCTION public.founder_usage(p_startup uuid, p_since timestamp with time zone, p_until timestamp with time zone) OWNER TO fixture_owner;

--
-- Name: hunter_charge(uuid, timestamp with time zone, text, text, integer); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.hunter_charge(sid uuid, period_start timestamp with time zone, metric text, item text, allowance integer) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  insert into hunter_allowances values(sid,period_start,metric,md5(item)) on conflict do nothing;
  if found and (select count(*) from hunter_allowances where startup_id=sid and cycle=period_start and kind=metric)>allowance
  then raise exception 'allowance exhausted'; end if;
end $$;


ALTER FUNCTION public.hunter_charge(sid uuid, period_start timestamp with time zone, metric text, item text, allowance integer) OWNER TO fixture_owner;

--
-- Name: hunter_save(uuid, uuid, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.hunter_save(p_sid uuid, p_icp uuid, p_company jsonb, p_contact jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
 d text:=lower(p_company->>'domain'); s subscriptions; plan plans; p prospects;
 cycle_start timestamptz; score int:=(p_company->>'score')::int;
begin
 perform pg_advisory_xact_lock(hashtextextended(d,1));
 perform pg_advisory_xact_lock(hashtextextended(p_sid::text,2));
 if exists(select 1 from hunter_suppressions where domain=d) then return null; end if;
 select * into s from subscriptions where startup_id=p_sid order by created_at desc limit 1;
 if s.id is null or s.status not in ('active','trialing') or s.ends_at<=now()
 or not exists(select from icps where id=p_icp and startup_id=p_sid and is_approved)
 then raise exception 'search no longer eligible'; end if;
 select * into strict plan from plans where code=s.plan_code;
 cycle_start:=billing_cycle_start(s.started_at,now());
 select * into p from prospects where startup_id=p_sid and lower(domain)=d;
 if p.id is not null and lower(p.source)<>'hunter' then
   if p_contact is not null then return null; end if;
   return to_jsonb(p);
 end if;
 if p.id is null then
   perform hunter_charge(p_sid,cycle_start,'prospect',d,plan.max_prospects);
   insert into prospects(startup_id,company,domain,source) values(p_sid,p_company->>'company',d,'Hunter') returning * into p;
 end if;
 if score>=70 then perform hunter_charge(p_sid,cycle_start,'lead',d,plan.max_qualified_leads); end if;
 if p.data_expires_at>now() and p.icp_fit_score>0 and score=0 and p.icp_id=p_icp and p_contact is null then return to_jsonb(p); end if;
 update prospects set industry=nullif(p_company->>'industry',''),location=nullif(p_company->>'country',''),
   company_size=nullif(p_company->>'size',''),icp_id=p_icp,website='https://'||d,
   icp_fit_score=score,fit_reasons=array(select jsonb_array_elements_text(p_company->'fit')),
   icp_evaluated=true,score_source='hunter-icp',data_expires_at=now()+interval '30 days'
 where id=p.id returning * into p;
 if p_contact is not null then
   if score<70 then raise exception 'search no longer eligible'; end if;
   if exists(select from decision_makers where prospect_id=p.id and provenance is distinct from 'Hunter'
      and (is_primary or lower(email)=lower(p_contact->>'email'))) then return null; end if;
   perform hunter_charge(p_sid,cycle_start,'contact',d,plan.max_dm_searches);
   update decision_makers set is_primary=false where prospect_id=p.id and provenance='Hunter'
     and is_primary and lower(email) is distinct from lower(p_contact->>'email');
   insert into decision_makers(startup_id,prospect_id,name,position,email,confidence,verification,provenance,is_primary,is_decision_maker,data_expires_at)
   values(p_sid,p.id,p_contact->>'name',p_contact->>'position',lower(p_contact->>'email'),(p_contact->>'confidence')::int,
     p_contact->>'verification','Hunter',true,true,now()+interval '30 days')
   on conflict (prospect_id,lower(email)) where email is not null do update set
     name=excluded.name, position=excluded.position, confidence=excluded.confidence,
     verification=excluded.verification, is_primary=true, is_decision_maker=true,
     data_expires_at=excluded.data_expires_at;
 end if;
 return to_jsonb(p);
end $$;


ALTER FUNCTION public.hunter_save(p_sid uuid, p_icp uuid, p_company jsonb, p_contact jsonb) OWNER TO fixture_owner;

--
-- Name: hunter_suppress(text); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.hunter_suppress(p_domain text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
 perform pg_advisory_xact_lock(hashtextextended(lower(p_domain),1));
 insert into hunter_suppressions values(lower(p_domain)) on conflict do nothing;
 delete from prospects where lower(domain)=lower(p_domain) and lower(source)='hunter';
end $$;


ALTER FUNCTION public.hunter_suppress(p_domain text) OWNER TO fixture_owner;

--
-- Name: purge_expired_provider_data(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.purge_expired_provider_data() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  delete from decision_makers
    where lower(coalesce(provenance, '')) = 'hunter'
      and data_expires_at is not null and data_expires_at < now();
  delete from prospects
    where lower(coalesce(source, '')) = 'hunter'
      and data_expires_at is not null and data_expires_at < now();
end;
$$;


ALTER FUNCTION public.purge_expired_provider_data() OWNER TO fixture_owner;

--
-- Name: queue_gmail_followup(uuid, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.queue_gmail_followup(mid uuid, submitted timestamp with time zone) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'pg_temp'
    AS $$
 insert into followup_sequences(startup_id,outreach_id,original_id,original_sent_at,next_at,first_body,final_body)
 select m.startup_id,o.id,m.id,submitted,submitted,
 'Hello, I wanted to follow up on my earlier email about ' || p.company || '. Would a brief conversation be useful?',
 'Hello, one final follow-up on my earlier note about ' || p.company || '. If the timing is not right, I will leave it here. Thank you for your time.'
 from mail_messages m join outreach o on o.id=m.outreach_id and o.startup_id=m.startup_id
 join prospects p on p.id=o.prospect_id
 where m.id=mid and m.submission='SUBMITTED' and m.thread_id is not null and m.gmail_id is not null and m.request_key='outreach:'||o.id
 and not exists(select from follow_ups f where f.outreach_id=o.id and f.status in ('sent','recorded','cancelled'))
 and not exists(select from outreach_replies r where r.outreach_id=o.id)
 on conflict(outreach_id) do nothing
$$;


ALTER FUNCTION public.queue_gmail_followup(mid uuid, submitted timestamp with time zone) OWNER TO fixture_owner;

--
-- Name: queue_submitted_outreach(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.queue_submitted_outreach() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin perform public.queue_gmail_followup(new.id,now()); return new; end $$;


ALTER FUNCTION public.queue_submitted_outreach() OWNER TO fixture_owner;

--
-- Name: users; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    role text DEFAULT 'owner'::text NOT NULL,
    last_login_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    designation text,
    mobile_number text,
    contact_email text,
    notification_preferences jsonb DEFAULT '{"campaignCompletion": true, "subscriptionReminders": true}'::jsonb NOT NULL,
    CONSTRAINT users_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'member'::text])))
);


ALTER TABLE public.users OWNER TO fixture_owner;

--
-- Name: register_startup_user(text, text, text, timestamp with time zone, jsonb, text, text); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.register_startup_user(p_name text, p_email text, p_password_hash text, p_trial_ends_at timestamp with time zone, p_legal_consents jsonb DEFAULT '[]'::jsonb, p_ip text DEFAULT NULL::text, p_user_agent text DEFAULT NULL::text) RETURNS SETOF public.users
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_startup_id uuid;
  v_user users%rowtype;
  v_session_id uuid := gen_random_uuid();
  v_count integer;
begin
  if jsonb_typeof(coalesce(p_legal_consents, '[]'::jsonb)) <> 'array' then
    raise exception 'Legal consents must be an array' using errcode = '22023';
  end if;

  select count(distinct consent->>'documentId') into v_count
  from jsonb_array_elements(coalesce(p_legal_consents, '[]'::jsonb)) as items(consent)
  where consent->>'accepted' = 'true'
    and consent->>'version' = 'demo-2026-11-06'
    and consent->>'documentId' in ('terms', 'privacy', 'ai', 'email');
  if jsonb_array_length(coalesce(p_legal_consents, '[]'::jsonb)) not in (0, 4)
     or (jsonb_array_length(coalesce(p_legal_consents, '[]'::jsonb)) = 4 and v_count <> 4) then
    raise exception 'All current legal agreements must be accepted' using errcode = '22023';
  end if;

  insert into startups default values returning id into v_startup_id;

  insert into users (startup_id, name, email, password_hash, role)
  values (v_startup_id, trim(p_name), lower(trim(p_email)), p_password_hash, 'owner')
  returning * into v_user;

  insert into subscriptions (startup_id, plan_code, status, ends_at)
  values (v_startup_id, 'trial', 'trialing', p_trial_ends_at);

  insert into mailbox_connections (startup_id, provider)
  values (v_startup_id, 'google'), (v_startup_id, 'microsoft');

  if jsonb_array_length(coalesce(p_legal_consents, '[]'::jsonb)) = 4 then
    insert into legal_acceptances (
      startup_id, user_id, document_id, document_title, document_version,
      accepted, opened_at, read_at, accepted_at, ip, user_agent, session_id
    )
    select v_startup_id, v_user.id, consent->>'documentId',
      left(coalesce(consent->>'documentTitle', consent->>'documentId'), 200),
      consent->>'version', true,
      nullif(consent->>'openedAt', '')::timestamptz,
      nullif(consent->>'readAt', '')::timestamptz,
      now(), nullif(p_ip, '')::inet, left(p_user_agent, 1000), v_session_id
    from jsonb_array_elements(p_legal_consents) as items(consent);
  end if;

  return next v_user;
  return;
end;
$$;


ALTER FUNCTION public.register_startup_user(p_name text, p_email text, p_password_hash text, p_trial_ends_at timestamp with time zone, p_legal_consents jsonb, p_ip text, p_user_agent text) OWNER TO fixture_owner;

--
-- Name: reserve_followup_message(uuid, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.reserve_followup_message(sequence_id uuid, lease uuid, payload jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare job followup_sequences;
begin
 select * into strict job from followup_sequences where id=sequence_id and lease_id=lease
 and lease_until>now() and approved and status in ('waiting','due') and stage in (1,2) for update;
 if payload->>'request_key' <> 'followup:'||job.outreach_id||':'||job.stage then
   raise exception 'Follow-up stage changed'; end if;
 insert into mail_messages(id,startup_id,outreach_id,request_key,tracking_token,sender,recipient,subject,links)
 values((payload->>'id')::uuid,job.startup_id,job.outreach_id,payload->>'request_key',
 (payload->>'tracking_token')::uuid,payload->>'sender',payload->>'recipient',payload->>'subject',payload->'links');
end $$;


ALTER FUNCTION public.reserve_followup_message(sequence_id uuid, lease uuid, payload jsonb) OWNER TO fixture_owner;

--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin new.updated_at = now(); return new; end $$;


ALTER FUNCTION public.set_updated_at() OWNER TO fixture_owner;

--
-- Name: stop_followup_observation(); Type: FUNCTION; Schema: public; Owner: fixture_owner
--

CREATE FUNCTION public.stop_followup_observation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
 update public.followup_sequences s set status=case when new.kind='REPLIED' then 'replied' else 'cancelled' end,
 next_at=null,lease_id=null,lease_until=null,last_error=null
 from public.mail_messages m where m.id=new.message_id and s.outreach_id=m.outreach_id
 and s.status in ('new','waiting','due','paused');
 return new;
end $$;


ALTER FUNCTION public.stop_followup_observation() OWNER TO fixture_owner;

--
-- Name: activities; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.activities (
    id bigint NOT NULL,
    startup_id uuid NOT NULL,
    user_id uuid,
    title text NOT NULL,
    detail text DEFAULT ''::text NOT NULL,
    kind text DEFAULT 'mail'::text NOT NULL,
    prospect_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    client_ref text
);


ALTER TABLE public.activities OWNER TO fixture_owner;

--
-- Name: activities_id_seq; Type: SEQUENCE; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.activities ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.activities_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: admin_audit_events; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.admin_audit_events (
    id bigint NOT NULL,
    admin_user_id uuid,
    action text NOT NULL,
    resource_type text,
    resource_id text,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    ip inet,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.admin_audit_events OWNER TO fixture_owner;

--
-- Name: admin_audit_events_id_seq; Type: SEQUENCE; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.admin_audit_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.admin_audit_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: admin_mock_datasets; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.admin_mock_datasets (
    dataset_key text NOT NULL,
    payload jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.admin_mock_datasets OWNER TO fixture_owner;

--
-- Name: admin_sessions; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.admin_sessions (
    id uuid NOT NULL,
    admin_user_id uuid NOT NULL,
    token_version integer NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    ip inet,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.admin_sessions OWNER TO fixture_owner;

--
-- Name: admin_users; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.admin_users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text DEFAULT 'BlueCode Administrator'::text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    role text DEFAULT 'super_admin'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    token_version integer DEFAULT 1 NOT NULL,
    last_login_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT admin_users_role_check CHECK ((role = 'super_admin'::text))
);


ALTER TABLE public.admin_users OWNER TO fixture_owner;

--
-- Name: audit_events; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.audit_events (
    id bigint NOT NULL,
    startup_id uuid,
    user_id uuid,
    action text NOT NULL,
    meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.audit_events OWNER TO fixture_owner;

--
-- Name: audit_events_id_seq; Type: SEQUENCE; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.audit_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.audit_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: campaign_deliveries; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.campaign_deliveries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_id uuid NOT NULL,
    prospect_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'claimed'::text NOT NULL,
    provider_id text
);


ALTER TABLE public.campaign_deliveries OWNER TO fixture_owner;

--
-- Name: campaign_senders; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.campaign_senders (
    startup_id uuid NOT NULL,
    address text NOT NULL
);


ALTER TABLE public.campaign_senders OWNER TO fixture_owner;

--
-- Name: campaign_templates; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.campaign_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    founder_id uuid NOT NULL,
    cycle timestamp with time zone NOT NULL,
    subject text NOT NULL,
    body text NOT NULL,
    approved_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.campaign_templates OWNER TO fixture_owner;

--
-- Name: decision_makers; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.decision_makers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    prospect_id uuid NOT NULL,
    first_name text,
    last_name text,
    name text NOT NULL,
    email text,
    "position" text,
    department text,
    seniority text,
    is_decision_maker boolean DEFAULT false NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    confidence integer,
    verification text,
    provenance text,
    sources jsonb DEFAULT '[]'::jsonb NOT NULL,
    data_expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT decision_makers_confidence_check CHECK (((confidence >= 0) AND (confidence <= 100)))
);


ALTER TABLE public.decision_makers OWNER TO fixture_owner;

--
-- Name: documents; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    client_ref text NOT NULL,
    name text NOT NULL,
    category text NOT NULL,
    mime_type text NOT NULL,
    size_bytes bigint NOT NULL,
    content_data text NOT NULL,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT documents_size_bytes_check CHECK (((size_bytes >= 0) AND (size_bytes <= 1048576)))
);


ALTER TABLE public.documents OWNER TO fixture_owner;

--
-- Name: email_events; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.email_events (
    id bigint NOT NULL,
    startup_id uuid NOT NULL,
    outreach_id uuid NOT NULL,
    event_type text NOT NULL,
    provider_id text,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    raw jsonb,
    CONSTRAINT email_events_event_type_check CHECK ((event_type = ANY (ARRAY['sent'::text, 'delivered'::text, 'open'::text, 'click'::text, 'bounce'::text, 'complaint'::text, 'reply'::text])))
);


ALTER TABLE public.email_events OWNER TO fixture_owner;

--
-- Name: email_events_id_seq; Type: SEQUENCE; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.email_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.email_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: follow_ups; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.follow_ups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    outreach_id uuid NOT NULL,
    sequence_no integer NOT NULL,
    subject text,
    body text,
    status text DEFAULT 'pending'::text NOT NULL,
    due_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT follow_ups_sequence_no_check CHECK ((sequence_no = ANY (ARRAY[1, 2]))),
    CONSTRAINT follow_ups_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'recorded'::text, 'sent'::text, 'cancelled'::text])))
);


ALTER TABLE public.follow_ups OWNER TO fixture_owner;

--
-- Name: prospects; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.prospects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    icp_id uuid,
    company text NOT NULL,
    domain text,
    website text,
    industry text,
    location text,
    company_size text,
    description text,
    source text DEFAULT 'manual'::text NOT NULL,
    icp_fit_score integer,
    priority text GENERATED ALWAYS AS (
CASE
    WHEN (icp_fit_score IS NULL) THEN NULL::text
    WHEN (icp_fit_score >= 90) THEN 'Hot'::text
    WHEN (icp_fit_score >= 70) THEN 'High'::text
    WHEN (icp_fit_score >= 50) THEN 'Medium'::text
    ELSE 'Low'::text
END) STORED,
    score_source text,
    icp_evaluated boolean DEFAULT false NOT NULL,
    fit_reasons text[] DEFAULT '{}'::text[] NOT NULL,
    evaluation jsonb,
    pipeline_status text DEFAULT 'Target'::text NOT NULL,
    status_changed_at timestamp with time zone DEFAULT now() NOT NULL,
    why_now text,
    data_expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    client_ref text,
    ui jsonb DEFAULT '{}'::jsonb NOT NULL,
    sync_hash text,
    sort_order bigint DEFAULT 0 NOT NULL,
    CONSTRAINT prospects_icp_fit_score_check CHECK (((icp_fit_score >= 0) AND (icp_fit_score <= 100)))
);


ALTER TABLE public.prospects OWNER TO fixture_owner;

--
-- Name: founder_contacts; Type: VIEW; Schema: public; Owner: fixture_owner
--

CREATE VIEW public.founder_contacts WITH (security_invoker='true') AS
 SELECT d.startup_id,
    d.id,
    d.prospect_id AS "prospectId",
    p.company,
    p.industry,
    d.name AS person,
    d."position" AS role,
    d.email,
    p.icp_fit_score AS score,
    d.is_primary AS "isPrimary",
    d.verification
   FROM (public.decision_makers d
     JOIN public.prospects p ON (((p.startup_id = d.startup_id) AND (p.id = d.prospect_id))))
  WHERE (p.source !~~* 'Illustrative mock record%'::text);


ALTER VIEW public.founder_contacts OWNER TO fixture_owner;

--
-- Name: founder_prospect_cards; Type: VIEW; Schema: public; Owner: fixture_owner
--

CREATE VIEW public.founder_prospect_cards WITH (security_invoker='true') AS
 SELECT p.startup_id,
    p.id,
    p.company,
    p.industry,
    p.location,
    p.company_size AS size,
    p.domain,
    p.icp_fit_score AS score,
    COALESCE(p.priority, 'Unscored'::text) AS priority,
    p.pipeline_status AS status,
    p.fit_reasons[1:2] AS fit,
    p.why_now AS "whyNow",
    d.name AS person,
    d."position" AS role
   FROM (public.prospects p
     LEFT JOIN public.decision_makers d ON (((d.startup_id = p.startup_id) AND (d.prospect_id = p.id) AND d.is_primary)))
  WHERE (p.source !~~* 'Illustrative mock record%'::text);


ALTER VIEW public.founder_prospect_cards OWNER TO fixture_owner;

--
-- Name: mail_messages; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.mail_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    request_key text NOT NULL,
    outreach_id uuid,
    sender text NOT NULL,
    recipient text NOT NULL,
    subject text NOT NULL,
    gmail_id text,
    thread_id text,
    next_check_at timestamp with time zone DEFAULT now() NOT NULL,
    tracking_token uuid DEFAULT gen_random_uuid() NOT NULL,
    links jsonb DEFAULT '[]'::jsonb NOT NULL,
    submission text DEFAULT 'SENDING'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mail_messages_submission_check CHECK ((submission = ANY (ARRAY['SENDING'::text, 'SUBMITTED'::text, 'SEND_FAILED'::text, 'DELIVERY_UNKNOWN'::text])))
);


ALTER TABLE public.mail_messages OWNER TO fixture_owner;

--
-- Name: outreach; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.outreach (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    prospect_id uuid NOT NULL,
    decision_maker_id uuid,
    subject text DEFAULT ''::text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    approved_at timestamp with time zone,
    sent_at timestamp with time zone,
    draft_provider text,
    draft_model text,
    draft_generated_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    client_ref text,
    ui jsonb DEFAULT '{}'::jsonb NOT NULL,
    sync_hash text,
    sort_order bigint DEFAULT 0 NOT NULL
);


ALTER TABLE public.outreach OWNER TO fixture_owner;

--
-- Name: outreach_replies; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.outreach_replies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    outreach_id uuid NOT NULL,
    body text NOT NULL,
    intent text DEFAULT 'unknown'::text NOT NULL,
    intent_reason text,
    intent_source text,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    response_subject text,
    response_body text,
    response_saved boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    provider_message_id text,
    CONSTRAINT outreach_replies_intent_check CHECK ((intent = ANY (ARRAY['positive'::text, 'neutral'::text, 'negative'::text, 'unknown'::text])))
);


ALTER TABLE public.outreach_replies OWNER TO fixture_owner;

--
-- Name: founder_pipeline_rows; Type: VIEW; Schema: public; Owner: fixture_owner
--

CREATE VIEW public.founder_pipeline_rows WITH (security_invoker='true') AS
 SELECT c.startup_id,
    c.id,
    c.company,
    c.industry,
    c.person,
    c.score,
    c.status,
    r.intent,
    evidence.booked AS "meetingBooked",
    evidence.booking AS "bookingLinkSent",
    evidence.due AS "followUpDue",
        CASE
            WHEN evidence.booked THEN 'Meeting booked'::text
            WHEN ((r.intent = 'negative'::text) OR (lower(c.status) = ANY (ARRAY['not interested'::text, 'rejected'::text, 'do not contact'::text]))) THEN 'Not interested'::text
            WHEN evidence.booking THEN 'Booking link sent'::text
            WHEN ((r.intent = 'positive'::text) OR (lower(c.status) = 'interested'::text)) THEN 'Interested'::text
            WHEN (evidence.sent OR (r.intent IS NOT NULL) OR (lower(c.status) = 'contacted'::text)) THEN 'Contacted'::text
            ELSE 'Ready to contact'::text
        END AS stage
   FROM (((public.founder_prospect_cards c
     JOIN public.prospects p ON (((p.id = c.id) AND (p.startup_id = c.startup_id))))
     LEFT JOIN LATERAL ( SELECT rr.intent
           FROM (public.outreach o
             JOIN public.outreach_replies rr ON (((rr.startup_id = o.startup_id) AND (rr.outreach_id = o.id))))
          WHERE ((o.startup_id = c.startup_id) AND (o.prospect_id = c.id))
          ORDER BY rr.received_at DESC, rr.id
         LIMIT 1) r ON (true))
     CROSS JOIN LATERAL ( SELECT ((lower(c.status) = ANY (ARRAY['booked'::text, 'meeting booked'::text])) OR (COALESCE((p.ui ->> 'meetingBooked'::text), ''::text) = 'true'::text) OR (NULLIF((p.ui ->> 'meetingBookedAt'::text), ''::text) IS NOT NULL)) AS booked,
            ((lower(c.status) = ANY (ARRAY['booking link sent'::text, 'link sent'::text])) OR (COALESCE((p.ui ->> 'bookingLinkSent'::text), ''::text) = 'true'::text) OR (NULLIF((p.ui ->> 'bookingLinkSentAt'::text), ''::text) IS NOT NULL)) AS booking,
            (EXISTS ( SELECT 1
                   FROM (public.outreach o
                     JOIN public.follow_ups f ON (((f.startup_id = o.startup_id) AND (f.outreach_id = o.id))))
                  WHERE ((o.startup_id = c.startup_id) AND (o.prospect_id = c.id) AND (f.status = 'pending'::text) AND (f.due_at <= now())))) AS due,
            (EXISTS ( SELECT 1
                   FROM public.outreach o
                  WHERE ((o.startup_id = c.startup_id) AND (o.prospect_id = c.id) AND ((o.sent_at IS NOT NULL) OR (EXISTS ( SELECT 1
                           FROM public.mail_messages m
                          WHERE ((m.startup_id = o.startup_id) AND (m.outreach_id = o.id) AND (m.submission = 'SUBMITTED'::text)))))))) AS sent) evidence);


ALTER VIEW public.founder_pipeline_rows OWNER TO fixture_owner;

--
-- Name: hunter_allowances; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.hunter_allowances (
    startup_id uuid NOT NULL,
    cycle timestamp with time zone NOT NULL,
    kind text NOT NULL,
    item_hash text NOT NULL
);


ALTER TABLE public.hunter_allowances OWNER TO fixture_owner;

--
-- Name: hunter_requests; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.hunter_requests (
    id bigint NOT NULL,
    startup_id uuid NOT NULL,
    operation text NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    http_status integer,
    reported_credits numeric
);


ALTER TABLE public.hunter_requests OWNER TO fixture_owner;

--
-- Name: hunter_requests_id_seq; Type: SEQUENCE; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.hunter_requests ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.hunter_requests_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: hunter_suppressions; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.hunter_suppressions (
    domain text NOT NULL
);


ALTER TABLE public.hunter_suppressions OWNER TO fixture_owner;

--
-- Name: icps; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.icps (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    name text DEFAULT 'Primary ICP'::text NOT NULL,
    industries text[] DEFAULT '{}'::text[] NOT NULL,
    company_size text DEFAULT ''::text NOT NULL,
    geography text DEFAULT ''::text NOT NULL,
    roles text[] DEFAULT '{}'::text[] NOT NULL,
    pain_points text DEFAULT ''::text NOT NULL,
    exclusions text DEFAULT ''::text NOT NULL,
    objective text DEFAULT 'Book qualified discovery conversations'::text NOT NULL,
    is_approved boolean DEFAULT false NOT NULL,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    target_company_types text,
    CONSTRAINT icps_objective_check CHECK ((objective = 'Book qualified discovery conversations'::text))
);


ALTER TABLE public.icps OWNER TO fixture_owner;

--
-- Name: legal_acceptances; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.legal_acceptances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    user_id uuid NOT NULL,
    document_id text NOT NULL,
    document_title text NOT NULL,
    document_version text NOT NULL,
    accepted boolean NOT NULL,
    opened_at timestamp with time zone,
    read_at timestamp with time zone,
    accepted_at timestamp with time zone DEFAULT now() NOT NULL,
    ip inet,
    user_agent text,
    session_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT legal_acceptances_accepted_check CHECK (accepted),
    CONSTRAINT legal_acceptances_document_id_check CHECK ((document_id = ANY (ARRAY['terms'::text, 'privacy'::text, 'ai'::text, 'email'::text])))
);


ALTER TABLE public.legal_acceptances OWNER TO fixture_owner;

--
-- Name: mail_observations; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.mail_observations (
    message_id uuid NOT NULL,
    event_key text NOT NULL,
    kind text NOT NULL,
    excerpt text,
    reply_header text,
    provider_message_id text,
    observed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mail_observations_kind_check CHECK ((kind = ANY (ARRAY['OPENED'::text, 'CLICKED'::text, 'REPLIED'::text, 'BOUNCED'::text, 'ADDRESS_NOT_FOUND'::text])))
);


ALTER TABLE public.mail_observations OWNER TO fixture_owner;

--
-- Name: mailbox_connections; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.mailbox_connections (
    startup_id uuid NOT NULL,
    provider text NOT NULL,
    connected boolean DEFAULT false NOT NULL,
    email text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    gmail_refresh_cipher text,
    CONSTRAINT mailbox_connections_provider_check CHECK ((provider = ANY (ARRAY['google'::text, 'microsoft'::text])))
);


ALTER TABLE public.mailbox_connections OWNER TO fixture_owner;

--
-- Name: plans; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.plans (
    code text NOT NULL,
    name text NOT NULL,
    price_inr integer DEFAULT 0 NOT NULL,
    max_users integer NOT NULL,
    max_icps integer NOT NULL,
    max_prospects integer NOT NULL,
    max_qualified_leads integer NOT NULL,
    max_dm_searches integer NOT NULL,
    max_initial_emails integer NOT NULL,
    max_first_follow_ups integer NOT NULL,
    max_second_follow_ups integer NOT NULL,
    max_emails integer NOT NULL,
    api_cost_cap_inr integer NOT NULL,
    duration_days integer,
    monthly_template_approvals integer DEFAULT 0 NOT NULL,
    CONSTRAINT plans_monthly_template_approvals_check CHECK ((monthly_template_approvals >= 0))
);


ALTER TABLE public.plans OWNER TO fixture_owner;

--
-- Name: prospect_signals; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.prospect_signals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    prospect_id uuid NOT NULL,
    signal_type text NOT NULL,
    description text NOT NULL,
    evidence text,
    evidence_url text,
    confidence text,
    observed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT prospect_signals_confidence_check CHECK ((confidence = ANY (ARRAY['verified'::text, 'likely'::text, 'unverified'::text]))),
    CONSTRAINT prospect_signals_signal_type_check CHECK ((signal_type = ANY (ARRAY['trigger'::text, 'buying_signal'::text, 'intent'::text])))
);


ALTER TABLE public.prospect_signals OWNER TO fixture_owner;

--
-- Name: startups; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.startups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_name text DEFAULT ''::text NOT NULL,
    product text DEFAULT ''::text NOT NULL,
    geography text DEFAULT 'India'::text NOT NULL,
    customers text DEFAULT ''::text NOT NULL,
    sales_objective text DEFAULT 'Book qualified discovery conversations'::text NOT NULL,
    booking_url text,
    setup_complete boolean DEFAULT false NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    ui jsonb DEFAULT '{}'::jsonb NOT NULL,
    industry text,
    custom_industry text,
    company_size text,
    country text,
    business_address text,
    website text,
    problem_solved text,
    portfolio_url text,
    portfolio_link_name text,
    sender_email text,
    sending_domain text,
    CONSTRAINT startups_booking_url_check CHECK (((booking_url IS NULL) OR (booking_url ~* '^https://\S+$'::text))),
    CONSTRAINT startups_sales_objective_check CHECK ((sales_objective = 'Book qualified discovery conversations'::text)),
    CONSTRAINT startups_status_check CHECK ((status = ANY (ARRAY['active'::text, 'suspended'::text])))
);


ALTER TABLE public.startups OWNER TO fixture_owner;

--
-- Name: subscriptions; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    startup_id uuid NOT NULL,
    plan_code text NOT NULL,
    status text DEFAULT 'trialing'::text NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ends_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscriptions_status_check CHECK ((status = ANY (ARRAY['trialing'::text, 'active'::text, 'expired'::text, 'cancelled'::text])))
);


ALTER TABLE public.subscriptions OWNER TO fixture_owner;

--
-- Name: usage_events; Type: TABLE; Schema: public; Owner: fixture_owner
--

CREATE TABLE public.usage_events (
    id bigint NOT NULL,
    startup_id uuid NOT NULL,
    user_id uuid,
    kind text NOT NULL,
    units integer DEFAULT 1 NOT NULL,
    cost_inr numeric(10,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT usage_events_kind_check CHECK ((kind = ANY (ARRAY['ai_prospect'::text, 'dm_search'::text, 'email_draft'::text, 'ai_evaluation'::text, 'email_sent'::text, 'follow_up'::text])))
);


ALTER TABLE public.usage_events OWNER TO fixture_owner;

--
-- Name: usage_events_id_seq; Type: SEQUENCE; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.usage_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.usage_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: activities activities_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_pkey PRIMARY KEY (id);


--
-- Name: admin_audit_events admin_audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.admin_audit_events
    ADD CONSTRAINT admin_audit_events_pkey PRIMARY KEY (id);


--
-- Name: admin_mock_datasets admin_mock_datasets_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.admin_mock_datasets
    ADD CONSTRAINT admin_mock_datasets_pkey PRIMARY KEY (dataset_key);


--
-- Name: admin_sessions admin_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.admin_sessions
    ADD CONSTRAINT admin_sessions_pkey PRIMARY KEY (id);


--
-- Name: admin_users admin_users_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.admin_users
    ADD CONSTRAINT admin_users_pkey PRIMARY KEY (id);


--
-- Name: audit_events audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_pkey PRIMARY KEY (id);


--
-- Name: campaign_deliveries campaign_deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.campaign_deliveries
    ADD CONSTRAINT campaign_deliveries_pkey PRIMARY KEY (id);


--
-- Name: campaign_deliveries campaign_deliveries_template_id_prospect_id_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.campaign_deliveries
    ADD CONSTRAINT campaign_deliveries_template_id_prospect_id_key UNIQUE (template_id, prospect_id);


--
-- Name: campaign_senders campaign_senders_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.campaign_senders
    ADD CONSTRAINT campaign_senders_pkey PRIMARY KEY (startup_id);


--
-- Name: campaign_templates campaign_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.campaign_templates
    ADD CONSTRAINT campaign_templates_pkey PRIMARY KEY (id);


--
-- Name: decision_makers decision_makers_id_startup_id_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.decision_makers
    ADD CONSTRAINT decision_makers_id_startup_id_key UNIQUE (id, startup_id);


--
-- Name: decision_makers decision_makers_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.decision_makers
    ADD CONSTRAINT decision_makers_pkey PRIMARY KEY (id);


--
-- Name: documents documents_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_pkey PRIMARY KEY (id);


--
-- Name: documents documents_startup_id_client_ref_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_startup_id_client_ref_key UNIQUE (startup_id, client_ref);


--
-- Name: email_events email_events_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.email_events
    ADD CONSTRAINT email_events_pkey PRIMARY KEY (id);


--
-- Name: follow_ups follow_ups_outreach_id_sequence_no_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.follow_ups
    ADD CONSTRAINT follow_ups_outreach_id_sequence_no_key UNIQUE (outreach_id, sequence_no);


--
-- Name: follow_ups follow_ups_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.follow_ups
    ADD CONSTRAINT follow_ups_pkey PRIMARY KEY (id);


--
-- Name: followup_sequences followup_sequences_outreach_id_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.followup_sequences
    ADD CONSTRAINT followup_sequences_outreach_id_key UNIQUE (outreach_id);


--
-- Name: followup_sequences followup_sequences_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.followup_sequences
    ADD CONSTRAINT followup_sequences_pkey PRIMARY KEY (id);


--
-- Name: hunter_allowances hunter_allowances_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.hunter_allowances
    ADD CONSTRAINT hunter_allowances_pkey PRIMARY KEY (startup_id, cycle, kind, item_hash);


--
-- Name: hunter_requests hunter_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.hunter_requests
    ADD CONSTRAINT hunter_requests_pkey PRIMARY KEY (id);


--
-- Name: hunter_suppressions hunter_suppressions_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.hunter_suppressions
    ADD CONSTRAINT hunter_suppressions_pkey PRIMARY KEY (domain);


--
-- Name: icps icps_id_startup_id_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.icps
    ADD CONSTRAINT icps_id_startup_id_key UNIQUE (id, startup_id);


--
-- Name: icps icps_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.icps
    ADD CONSTRAINT icps_pkey PRIMARY KEY (id);


--
-- Name: legal_acceptances legal_acceptances_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.legal_acceptances
    ADD CONSTRAINT legal_acceptances_pkey PRIMARY KEY (id);


--
-- Name: legal_acceptances legal_acceptances_user_id_document_id_document_version_sess_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.legal_acceptances
    ADD CONSTRAINT legal_acceptances_user_id_document_id_document_version_sess_key UNIQUE (user_id, document_id, document_version, session_id);


--
-- Name: mail_messages mail_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.mail_messages
    ADD CONSTRAINT mail_messages_pkey PRIMARY KEY (id);


--
-- Name: mail_messages mail_messages_startup_id_request_key_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.mail_messages
    ADD CONSTRAINT mail_messages_startup_id_request_key_key UNIQUE (startup_id, request_key);


--
-- Name: mail_messages mail_messages_tracking_token_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.mail_messages
    ADD CONSTRAINT mail_messages_tracking_token_key UNIQUE (tracking_token);


--
-- Name: mail_observations mail_observations_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.mail_observations
    ADD CONSTRAINT mail_observations_pkey PRIMARY KEY (message_id, event_key);


--
-- Name: mailbox_connections mailbox_connections_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.mailbox_connections
    ADD CONSTRAINT mailbox_connections_pkey PRIMARY KEY (startup_id, provider);


--
-- Name: outreach outreach_id_startup_id_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.outreach
    ADD CONSTRAINT outreach_id_startup_id_key UNIQUE (id, startup_id);


--
-- Name: outreach outreach_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.outreach
    ADD CONSTRAINT outreach_pkey PRIMARY KEY (id);


--
-- Name: outreach_replies outreach_replies_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.outreach_replies
    ADD CONSTRAINT outreach_replies_pkey PRIMARY KEY (id);


--
-- Name: plans plans_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.plans
    ADD CONSTRAINT plans_pkey PRIMARY KEY (code);


--
-- Name: prospect_signals prospect_signals_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.prospect_signals
    ADD CONSTRAINT prospect_signals_pkey PRIMARY KEY (id);


--
-- Name: prospects prospects_id_startup_id_key; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.prospects
    ADD CONSTRAINT prospects_id_startup_id_key UNIQUE (id, startup_id);


--
-- Name: prospects prospects_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.prospects
    ADD CONSTRAINT prospects_pkey PRIMARY KEY (id);


--
-- Name: startups startups_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.startups
    ADD CONSTRAINT startups_pkey PRIMARY KEY (id);


--
-- Name: subscriptions subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);


--
-- Name: usage_events usage_events_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.usage_events
    ADD CONSTRAINT usage_events_pkey PRIMARY KEY (id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: activities_client_ref_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX activities_client_ref_key ON public.activities USING btree (startup_id, client_ref) WHERE (client_ref IS NOT NULL);


--
-- Name: activities_feed_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX activities_feed_idx ON public.activities USING btree (startup_id, created_at DESC);


--
-- Name: admin_audit_events_created_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX admin_audit_events_created_idx ON public.admin_audit_events USING btree (created_at DESC);


--
-- Name: admin_audit_events_user_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX admin_audit_events_user_idx ON public.admin_audit_events USING btree (admin_user_id, created_at DESC);


--
-- Name: admin_sessions_user_expiry_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX admin_sessions_user_expiry_idx ON public.admin_sessions USING btree (admin_user_id, expires_at DESC);


--
-- Name: admin_users_email_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX admin_users_email_key ON public.admin_users USING btree (lower(email));


--
-- Name: decision_makers_tenant_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX decision_makers_tenant_idx ON public.decision_makers USING btree (startup_id, prospect_id);


--
-- Name: dm_email_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX dm_email_key ON public.decision_makers USING btree (prospect_id, lower(email)) WHERE (email IS NOT NULL);


--
-- Name: dm_one_primary_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX dm_one_primary_idx ON public.decision_makers USING btree (prospect_id) WHERE is_primary;


--
-- Name: dm_prospect_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX dm_prospect_idx ON public.decision_makers USING btree (prospect_id);


--
-- Name: documents_startup_order_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX documents_startup_order_idx ON public.documents USING btree (startup_id, uploaded_at, id);


--
-- Name: email_events_idem_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX email_events_idem_key ON public.email_events USING btree (provider_id, event_type) WHERE (provider_id IS NOT NULL);


--
-- Name: followup_sequences_deadline; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX followup_sequences_deadline ON public.followup_sequences USING btree (available_at) WHERE (status = ANY (ARRAY['new'::text, 'waiting'::text, 'due'::text]));


--
-- Name: followup_sequences_queue; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX followup_sequences_queue ON public.followup_sequences USING btree (startup_id, stage, status, next_at);


--
-- Name: followup_sequences_work; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX followup_sequences_work ON public.followup_sequences USING btree (next_at) WHERE (status = ANY (ARRAY['new'::text, 'waiting'::text, 'due'::text]));


--
-- Name: followups_due_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX followups_due_idx ON public.follow_ups USING btree (startup_id, status, due_at);


--
-- Name: icps_one_active_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX icps_one_active_idx ON public.icps USING btree (startup_id) WHERE is_approved;


--
-- Name: icps_startup_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX icps_startup_idx ON public.icps USING btree (startup_id);


--
-- Name: legal_acceptances_startup_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX legal_acceptances_startup_idx ON public.legal_acceptances USING btree (startup_id, accepted_at DESC);


--
-- Name: mail_messages_due; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX mail_messages_due ON public.mail_messages USING btree (next_check_at) WHERE (thread_id IS NOT NULL);


--
-- Name: mail_messages_recent; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX mail_messages_recent ON public.mail_messages USING btree (startup_id, created_at DESC);


--
-- Name: outreach_client_ref_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX outreach_client_ref_key ON public.outreach USING btree (startup_id, client_ref) WHERE (client_ref IS NOT NULL);


--
-- Name: outreach_prospect_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX outreach_prospect_idx ON public.outreach USING btree (startup_id, prospect_id);


--
-- Name: outreach_replies_provider_message_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX outreach_replies_provider_message_key ON public.outreach_replies USING btree (startup_id, provider_message_id);


--
-- Name: outreach_status_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX outreach_status_idx ON public.outreach USING btree (startup_id, status);


--
-- Name: prospect_signals_tenant_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX prospect_signals_tenant_idx ON public.prospect_signals USING btree (startup_id, prospect_id);


--
-- Name: prospects_client_ref_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX prospects_client_ref_key ON public.prospects USING btree (startup_id, client_ref) WHERE (client_ref IS NOT NULL);


--
-- Name: prospects_domain_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX prospects_domain_key ON public.prospects USING btree (startup_id, lower(domain)) WHERE (domain IS NOT NULL);


--
-- Name: prospects_expiry_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX prospects_expiry_idx ON public.prospects USING btree (data_expires_at);


--
-- Name: prospects_rank_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX prospects_rank_idx ON public.prospects USING btree (startup_id, icp_fit_score DESC);


--
-- Name: prospects_status_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX prospects_status_idx ON public.prospects USING btree (startup_id, pipeline_status);


--
-- Name: replies_outreach_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX replies_outreach_idx ON public.outreach_replies USING btree (outreach_id, received_at DESC);


--
-- Name: signals_prospect_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX signals_prospect_idx ON public.prospect_signals USING btree (prospect_id, signal_type);


--
-- Name: subscriptions_startup_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX subscriptions_startup_idx ON public.subscriptions USING btree (startup_id, status);


--
-- Name: usage_startup_kind_idx; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE INDEX usage_startup_kind_idx ON public.usage_events USING btree (startup_id, kind, created_at);


--
-- Name: users_email_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX users_email_key ON public.users USING btree (lower(email));


--
-- Name: users_one_user_per_startup_key; Type: INDEX; Schema: public; Owner: fixture_owner
--

CREATE UNIQUE INDEX users_one_user_per_startup_key ON public.users USING btree (startup_id);


--
-- Name: admin_users admin_users_set_updated_at; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER admin_users_set_updated_at BEFORE UPDATE ON public.admin_users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: followup_sequences followup_history; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER followup_history BEFORE INSERT OR UPDATE ON public.followup_sequences FOR EACH ROW EXECUTE FUNCTION public.followup_history();


--
-- Name: mail_messages followup_start; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER followup_start AFTER UPDATE OF submission ON public.mail_messages FOR EACH ROW WHEN (((new.submission = 'SUBMITTED'::text) AND (old.submission <> new.submission))) EXECUTE FUNCTION public.queue_submitted_outreach();


--
-- Name: mail_observations followup_stop; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER followup_stop AFTER INSERT ON public.mail_observations FOR EACH ROW WHEN ((new.kind = ANY (ARRAY['REPLIED'::text, 'BOUNCED'::text, 'ADDRESS_NOT_FOUND'::text]))) EXECUTE FUNCTION public.stop_followup_observation();


--
-- Name: startups founder_profile_sync; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER founder_profile_sync BEFORE UPDATE OF ui, industry, custom_industry, company_size, country, business_address, website, problem_solved, portfolio_url, portfolio_link_name, sender_email, sending_domain ON public.startups FOR EACH ROW EXECUTE FUNCTION public.founder_profile_compat();


--
-- Name: documents trg_documents_upd; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER trg_documents_upd BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: icps trg_icps_upd; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER trg_icps_upd BEFORE UPDATE ON public.icps FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: outreach trg_outreach_upd; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER trg_outreach_upd BEFORE UPDATE ON public.outreach FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: prospects trg_prospects_upd; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER trg_prospects_upd BEFORE UPDATE ON public.prospects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: startups trg_startups_upd; Type: TRIGGER; Schema: public; Owner: fixture_owner
--

CREATE TRIGGER trg_startups_upd BEFORE UPDATE ON public.startups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: activities activities_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: activities activities_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: admin_audit_events admin_audit_events_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.admin_audit_events
    ADD CONSTRAINT admin_audit_events_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES public.admin_users(id) ON DELETE SET NULL;


--
-- Name: admin_sessions admin_sessions_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.admin_sessions
    ADD CONSTRAINT admin_sessions_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES public.admin_users(id) ON DELETE CASCADE;


--
-- Name: audit_events audit_events_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE SET NULL;


--
-- Name: audit_events audit_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: campaign_deliveries campaign_deliveries_prospect_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.campaign_deliveries
    ADD CONSTRAINT campaign_deliveries_prospect_id_fkey FOREIGN KEY (prospect_id) REFERENCES public.prospects(id) ON DELETE CASCADE;


--
-- Name: campaign_deliveries campaign_deliveries_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.campaign_deliveries
    ADD CONSTRAINT campaign_deliveries_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.campaign_templates(id) ON DELETE CASCADE;


--
-- Name: campaign_senders campaign_senders_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.campaign_senders
    ADD CONSTRAINT campaign_senders_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: campaign_templates campaign_templates_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.campaign_templates
    ADD CONSTRAINT campaign_templates_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id);


--
-- Name: campaign_templates campaign_templates_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.campaign_templates
    ADD CONSTRAINT campaign_templates_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: decision_makers decision_makers_prospect_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.decision_makers
    ADD CONSTRAINT decision_makers_prospect_id_startup_id_fkey FOREIGN KEY (prospect_id, startup_id) REFERENCES public.prospects(id, startup_id) ON DELETE CASCADE;


--
-- Name: documents documents_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: email_events email_events_outreach_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.email_events
    ADD CONSTRAINT email_events_outreach_id_startup_id_fkey FOREIGN KEY (outreach_id, startup_id) REFERENCES public.outreach(id, startup_id) ON DELETE CASCADE;


--
-- Name: follow_ups follow_ups_outreach_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.follow_ups
    ADD CONSTRAINT follow_ups_outreach_id_startup_id_fkey FOREIGN KEY (outreach_id, startup_id) REFERENCES public.outreach(id, startup_id) ON DELETE CASCADE;


--
-- Name: followup_sequences followup_sequences_original_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.followup_sequences
    ADD CONSTRAINT followup_sequences_original_id_fkey FOREIGN KEY (original_id) REFERENCES public.mail_messages(id) ON DELETE CASCADE;


--
-- Name: followup_sequences followup_sequences_outreach_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.followup_sequences
    ADD CONSTRAINT followup_sequences_outreach_id_startup_id_fkey FOREIGN KEY (outreach_id, startup_id) REFERENCES public.outreach(id, startup_id) ON DELETE CASCADE;


--
-- Name: hunter_allowances hunter_allowances_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.hunter_allowances
    ADD CONSTRAINT hunter_allowances_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: hunter_requests hunter_requests_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.hunter_requests
    ADD CONSTRAINT hunter_requests_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: icps icps_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.icps
    ADD CONSTRAINT icps_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: legal_acceptances legal_acceptances_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.legal_acceptances
    ADD CONSTRAINT legal_acceptances_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: legal_acceptances legal_acceptances_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.legal_acceptances
    ADD CONSTRAINT legal_acceptances_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: mail_messages mail_messages_outreach_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.mail_messages
    ADD CONSTRAINT mail_messages_outreach_id_startup_id_fkey FOREIGN KEY (outreach_id, startup_id) REFERENCES public.outreach(id, startup_id) ON DELETE SET NULL (outreach_id);


--
-- Name: mail_messages mail_messages_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.mail_messages
    ADD CONSTRAINT mail_messages_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: mail_observations mail_observations_message_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.mail_observations
    ADD CONSTRAINT mail_observations_message_id_fkey FOREIGN KEY (message_id) REFERENCES public.mail_messages(id) ON DELETE CASCADE;


--
-- Name: mailbox_connections mailbox_connections_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.mailbox_connections
    ADD CONSTRAINT mailbox_connections_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: outreach outreach_decision_maker_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.outreach
    ADD CONSTRAINT outreach_decision_maker_id_startup_id_fkey FOREIGN KEY (decision_maker_id, startup_id) REFERENCES public.decision_makers(id, startup_id) ON DELETE SET NULL (decision_maker_id);


--
-- Name: outreach outreach_prospect_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.outreach
    ADD CONSTRAINT outreach_prospect_id_startup_id_fkey FOREIGN KEY (prospect_id, startup_id) REFERENCES public.prospects(id, startup_id) ON DELETE CASCADE;


--
-- Name: outreach_replies outreach_replies_outreach_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.outreach_replies
    ADD CONSTRAINT outreach_replies_outreach_id_startup_id_fkey FOREIGN KEY (outreach_id, startup_id) REFERENCES public.outreach(id, startup_id) ON DELETE CASCADE;


--
-- Name: prospect_signals prospect_signals_prospect_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.prospect_signals
    ADD CONSTRAINT prospect_signals_prospect_id_startup_id_fkey FOREIGN KEY (prospect_id, startup_id) REFERENCES public.prospects(id, startup_id) ON DELETE CASCADE;


--
-- Name: prospects prospects_icp_id_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.prospects
    ADD CONSTRAINT prospects_icp_id_startup_id_fkey FOREIGN KEY (icp_id, startup_id) REFERENCES public.icps(id, startup_id) ON DELETE SET NULL (icp_id);


--
-- Name: prospects prospects_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.prospects
    ADD CONSTRAINT prospects_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: subscriptions subscriptions_plan_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_plan_code_fkey FOREIGN KEY (plan_code) REFERENCES public.plans(code);


--
-- Name: subscriptions subscriptions_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: usage_events usage_events_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.usage_events
    ADD CONSTRAINT usage_events_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: usage_events usage_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.usage_events
    ADD CONSTRAINT usage_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: users users_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: fixture_owner
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: activities; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;

--
-- Name: admin_audit_events; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.admin_audit_events ENABLE ROW LEVEL SECURITY;

--
-- Name: admin_mock_datasets; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.admin_mock_datasets ENABLE ROW LEVEL SECURITY;

--
-- Name: admin_sessions; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: admin_users; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_events; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

--
-- Name: campaign_deliveries; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.campaign_deliveries ENABLE ROW LEVEL SECURITY;

--
-- Name: campaign_senders; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.campaign_senders ENABLE ROW LEVEL SECURITY;

--
-- Name: campaign_templates; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.campaign_templates ENABLE ROW LEVEL SECURITY;

--
-- Name: decision_makers; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.decision_makers ENABLE ROW LEVEL SECURITY;

--
-- Name: documents; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

--
-- Name: email_events; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.email_events ENABLE ROW LEVEL SECURITY;

--
-- Name: follow_ups; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;

--
-- Name: followup_sequences; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.followup_sequences ENABLE ROW LEVEL SECURITY;

--
-- Name: hunter_allowances; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.hunter_allowances ENABLE ROW LEVEL SECURITY;

--
-- Name: hunter_requests; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.hunter_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: hunter_suppressions; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.hunter_suppressions ENABLE ROW LEVEL SECURITY;

--
-- Name: icps; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.icps ENABLE ROW LEVEL SECURITY;

--
-- Name: legal_acceptances; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.legal_acceptances ENABLE ROW LEVEL SECURITY;

--
-- Name: mail_messages; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.mail_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: mail_observations; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.mail_observations ENABLE ROW LEVEL SECURITY;

--
-- Name: mailbox_connections; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.mailbox_connections ENABLE ROW LEVEL SECURITY;

--
-- Name: outreach; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.outreach ENABLE ROW LEVEL SECURITY;

--
-- Name: outreach_replies; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.outreach_replies ENABLE ROW LEVEL SECURITY;

--
-- Name: plans; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;

--
-- Name: prospect_signals; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.prospect_signals ENABLE ROW LEVEL SECURITY;

--
-- Name: prospects; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.prospects ENABLE ROW LEVEL SECURITY;

--
-- Name: startups; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.startups ENABLE ROW LEVEL SECURITY;

--
-- Name: subscriptions; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: usage_events; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;

--
-- Name: users; Type: ROW SECURITY; Schema: public; Owner: fixture_owner
--

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

--
-- Name: FUNCTION approve_campaign_template(sid uuid, founder uuid, title text, content text); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.approve_campaign_template(sid uuid, founder uuid, title text, content text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.approve_campaign_template(sid uuid, founder uuid, title text, content text) TO service_role;


--
-- Name: FUNCTION bluecode_schema_version(); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.bluecode_schema_version() FROM PUBLIC;
GRANT ALL ON FUNCTION public.bluecode_schema_version() TO service_role;


--
-- Name: FUNCTION claim_campaign_delivery(); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.claim_campaign_delivery() FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_campaign_delivery() TO service_role;


--
-- Name: TABLE followup_sequences; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.followup_sequences TO service_role;


--
-- Name: FUNCTION claim_due_followup(); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.claim_due_followup() FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_due_followup() TO service_role;


--
-- Name: FUNCTION claim_gmail_thread(); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.claim_gmail_thread() FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_gmail_thread() TO service_role;


--
-- Name: FUNCTION founder_contact_counts(p_startup uuid); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.founder_contact_counts(p_startup uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.founder_contact_counts(p_startup uuid) TO service_role;


--
-- Name: FUNCTION founder_counts(p_startup uuid); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.founder_counts(p_startup uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.founder_counts(p_startup uuid) TO service_role;


--
-- Name: FUNCTION founder_pipeline_counts(p_startup uuid); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.founder_pipeline_counts(p_startup uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.founder_pipeline_counts(p_startup uuid) TO service_role;


--
-- Name: FUNCTION founder_report(p_startup uuid, p_from timestamp with time zone, p_to timestamp with time zone); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.founder_report(p_startup uuid, p_from timestamp with time zone, p_to timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.founder_report(p_startup uuid, p_from timestamp with time zone, p_to timestamp with time zone) TO service_role;


--
-- Name: FUNCTION founder_save_profile(p_startup uuid, p_user uuid, p_account jsonb, p_company jsonb, p_preferences jsonb, p_documents jsonb); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.founder_save_profile(p_startup uuid, p_user uuid, p_account jsonb, p_company jsonb, p_preferences jsonb, p_documents jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.founder_save_profile(p_startup uuid, p_user uuid, p_account jsonb, p_company jsonb, p_preferences jsonb, p_documents jsonb) TO service_role;


--
-- Name: FUNCTION founder_usage(p_startup uuid, p_since timestamp with time zone, p_until timestamp with time zone); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.founder_usage(p_startup uuid, p_since timestamp with time zone, p_until timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.founder_usage(p_startup uuid, p_since timestamp with time zone, p_until timestamp with time zone) TO service_role;


--
-- Name: FUNCTION hunter_charge(sid uuid, period_start timestamp with time zone, metric text, item text, allowance integer); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.hunter_charge(sid uuid, period_start timestamp with time zone, metric text, item text, allowance integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hunter_charge(sid uuid, period_start timestamp with time zone, metric text, item text, allowance integer) TO service_role;


--
-- Name: FUNCTION hunter_save(p_sid uuid, p_icp uuid, p_company jsonb, p_contact jsonb); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.hunter_save(p_sid uuid, p_icp uuid, p_company jsonb, p_contact jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hunter_save(p_sid uuid, p_icp uuid, p_company jsonb, p_contact jsonb) TO service_role;


--
-- Name: FUNCTION hunter_suppress(p_domain text); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.hunter_suppress(p_domain text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hunter_suppress(p_domain text) TO service_role;


--
-- Name: FUNCTION purge_expired_provider_data(); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.purge_expired_provider_data() FROM PUBLIC;
GRANT ALL ON FUNCTION public.purge_expired_provider_data() TO service_role;


--
-- Name: FUNCTION queue_gmail_followup(mid uuid, submitted timestamp with time zone); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.queue_gmail_followup(mid uuid, submitted timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.queue_gmail_followup(mid uuid, submitted timestamp with time zone) TO service_role;


--
-- Name: TABLE users; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.users TO service_role;


--
-- Name: FUNCTION register_startup_user(p_name text, p_email text, p_password_hash text, p_trial_ends_at timestamp with time zone, p_legal_consents jsonb, p_ip text, p_user_agent text); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.register_startup_user(p_name text, p_email text, p_password_hash text, p_trial_ends_at timestamp with time zone, p_legal_consents jsonb, p_ip text, p_user_agent text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.register_startup_user(p_name text, p_email text, p_password_hash text, p_trial_ends_at timestamp with time zone, p_legal_consents jsonb, p_ip text, p_user_agent text) TO service_role;


--
-- Name: FUNCTION reserve_followup_message(sequence_id uuid, lease uuid, payload jsonb); Type: ACL; Schema: public; Owner: fixture_owner
--

REVOKE ALL ON FUNCTION public.reserve_followup_message(sequence_id uuid, lease uuid, payload jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reserve_followup_message(sequence_id uuid, lease uuid, payload jsonb) TO service_role;


--
-- Name: TABLE activities; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.activities TO service_role;


--
-- Name: SEQUENCE activities_id_seq; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON SEQUENCE public.activities_id_seq TO service_role;


--
-- Name: TABLE admin_audit_events; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.admin_audit_events TO service_role;


--
-- Name: SEQUENCE admin_audit_events_id_seq; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON SEQUENCE public.admin_audit_events_id_seq TO service_role;


--
-- Name: TABLE admin_mock_datasets; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.admin_mock_datasets TO service_role;


--
-- Name: TABLE admin_sessions; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.admin_sessions TO service_role;


--
-- Name: TABLE admin_users; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.admin_users TO service_role;


--
-- Name: TABLE audit_events; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.audit_events TO service_role;


--
-- Name: SEQUENCE audit_events_id_seq; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON SEQUENCE public.audit_events_id_seq TO service_role;


--
-- Name: TABLE campaign_deliveries; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.campaign_deliveries TO service_role;


--
-- Name: TABLE campaign_senders; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.campaign_senders TO service_role;


--
-- Name: TABLE campaign_templates; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.campaign_templates TO service_role;


--
-- Name: TABLE decision_makers; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.decision_makers TO service_role;


--
-- Name: TABLE documents; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.documents TO service_role;


--
-- Name: TABLE email_events; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.email_events TO service_role;


--
-- Name: SEQUENCE email_events_id_seq; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON SEQUENCE public.email_events_id_seq TO service_role;


--
-- Name: TABLE follow_ups; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.follow_ups TO service_role;


--
-- Name: TABLE prospects; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.prospects TO service_role;


--
-- Name: TABLE founder_contacts; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.founder_contacts TO service_role;


--
-- Name: TABLE founder_prospect_cards; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.founder_prospect_cards TO service_role;


--
-- Name: TABLE mail_messages; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.mail_messages TO service_role;


--
-- Name: TABLE outreach; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.outreach TO service_role;


--
-- Name: TABLE outreach_replies; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.outreach_replies TO service_role;


--
-- Name: TABLE founder_pipeline_rows; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.founder_pipeline_rows TO service_role;


--
-- Name: TABLE hunter_allowances; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.hunter_allowances TO service_role;


--
-- Name: TABLE hunter_requests; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.hunter_requests TO service_role;


--
-- Name: SEQUENCE hunter_requests_id_seq; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON SEQUENCE public.hunter_requests_id_seq TO service_role;


--
-- Name: TABLE hunter_suppressions; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.hunter_suppressions TO service_role;


--
-- Name: TABLE icps; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.icps TO service_role;


--
-- Name: TABLE legal_acceptances; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.legal_acceptances TO service_role;


--
-- Name: TABLE mail_observations; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.mail_observations TO service_role;


--
-- Name: TABLE mailbox_connections; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.mailbox_connections TO service_role;


--
-- Name: TABLE plans; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.plans TO service_role;


--
-- Name: TABLE prospect_signals; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.prospect_signals TO service_role;


--
-- Name: TABLE startups; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.startups TO service_role;


--
-- Name: TABLE subscriptions; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.subscriptions TO service_role;


--
-- Name: TABLE usage_events; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON TABLE public.usage_events TO service_role;


--
-- Name: SEQUENCE usage_events_id_seq; Type: ACL; Schema: public; Owner: fixture_owner
--

GRANT ALL ON SEQUENCE public.usage_events_id_seq TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: fixture_owner
--

ALTER DEFAULT PRIVILEGES FOR ROLE fixture_owner IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: fixture_owner
--

ALTER DEFAULT PRIVILEGES FOR ROLE fixture_owner IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict lcdKvY9q4ZCdTD5vWd5iZR4oodUQWmHRdqDOpqI5RfneC4qA0enPdvclAZJmbN3