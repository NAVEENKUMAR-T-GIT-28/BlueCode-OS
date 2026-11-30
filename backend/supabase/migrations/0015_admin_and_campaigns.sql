-- Administration, Hunter discovery, campaign quotas and retention.
-- Fresh Supabase installations only. See DATABASE_SCHEMA.md before applying to an existing project.
begin;

-- Admin dashboard preview data is synthetic and only served in development.
create table if not exists admin_mock_datasets (
  dataset_key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
alter table admin_mock_datasets enable row level security;

create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'BlueCode Administrator',
  email text not null,
  password_hash text not null,
  role text not null default 'super_admin' check (role = 'super_admin'),
  is_active boolean not null default true,
  token_version integer not null default 1,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists admin_users_email_key on public.admin_users (lower(email));

create table if not exists public.admin_sessions (
  id uuid primary key,
  admin_user_id uuid not null references public.admin_users(id) on delete cascade,
  token_version integer not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  ip inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists admin_sessions_user_expiry_idx on public.admin_sessions (admin_user_id, expires_at desc);

create table if not exists public.admin_audit_events (
  id bigint generated always as identity primary key,
  admin_user_id uuid references public.admin_users(id) on delete set null,
  action text not null,
  resource_type text,
  resource_id text,
  details jsonb not null default '{}'::jsonb,
  ip inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_events_created_idx on public.admin_audit_events (created_at desc);
create index if not exists admin_audit_events_user_idx on public.admin_audit_events (admin_user_id, created_at desc);

create trigger admin_users_set_updated_at before update on public.admin_users
for each row execute function public.set_updated_at();

alter table public.admin_users enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.admin_audit_events enable row level security;
revoke all on public.admin_users, public.admin_sessions, public.admin_audit_events from public, anon, authenticated;
grant all on public.admin_users, public.admin_sessions, public.admin_audit_events to service_role;
grant usage, select on sequence public.admin_audit_events_id_seq to service_role;

-- Hunter allowances survive prospect deletion and expire on subscription anniversaries.
create table hunter_allowances (
  startup_id uuid not null references startups on delete cascade,
  cycle timestamptz not null, kind text not null, item_hash text not null,
  primary key(startup_id,cycle,kind,item_hash)
);
create table hunter_requests (
 id bigint generated always as identity primary key, startup_id uuid not null references startups on delete cascade,
 operation text not null, requested_at timestamptz not null default now(), http_status int, reported_credits numeric
);
alter table hunter_requests enable row level security;
create table hunter_suppressions(domain text primary key);
alter table hunter_allowances enable row level security;
alter table hunter_suppressions enable row level security;

create function billing_cycle_start(anchor_at timestamptz, at_time timestamptz)
returns timestamptz language sql stable set timezone='UTC' as $$
  with m as (select (extract(year from at_time)::int-extract(year from anchor_at)::int)*12
    +extract(month from at_time)::int-extract(month from anchor_at)::int as n)
  select anchor_at + make_interval(months => n - (anchor_at + make_interval(months=>n) > at_time)::int) from m
$$;

create function hunter_charge(sid uuid, period_start timestamptz, metric text, item text, allowance int)
returns void language plpgsql set search_path=public as $$
begin
  insert into hunter_allowances values(sid,period_start,metric,md5(item)) on conflict do nothing;
  if found and (select count(*) from hunter_allowances where startup_id=sid and cycle=period_start and kind=metric)>allowance
  then raise exception 'allowance exhausted'; end if;
end $$;

create function hunter_save(p_sid uuid,p_icp uuid,p_company jsonb,p_contact jsonb)
returns jsonb language plpgsql set search_path=public as $$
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
   perform hunter_charge(p_sid,cycle_start,'contact',d,plan.max_dm_searches);
   delete from decision_makers where prospect_id=p.id and provenance='Hunter';
   if exists(select from decision_makers where prospect_id=p.id and is_primary) then return null; end if;
   insert into decision_makers(startup_id,prospect_id,name,position,email,confidence,verification,provenance,is_primary,is_decision_maker,data_expires_at)
   values(p_sid,p.id,p_contact->>'name',p_contact->>'position',lower(p_contact->>'email'),(p_contact->>'confidence')::int,
     p_contact->>'verification','Hunter',true,true,now()+interval '30 days');
 end if;
 return to_jsonb(p);
end $$;

create function hunter_suppress(p_domain text) returns void language plpgsql set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(lower(p_domain),1));
 insert into hunter_suppressions values(lower(p_domain)) on conflict do nothing;
 delete from prospects where lower(domain)=lower(p_domain) and lower(source)='hunter';
end $$;
revoke all on function hunter_save(uuid,uuid,jsonb,jsonb),hunter_charge(uuid,timestamptz,text,text,int),hunter_suppress(text) from public,anon,authenticated;
grant execute on function hunter_save(uuid,uuid,jsonb,jsonb),hunter_charge(uuid,timestamptz,text,text,int),hunter_suppress(text) to service_role;

-- Operator-configured policy. Zero disables campaign activation until configured.
alter table plans add column monthly_template_approvals integer not null default 0 check(monthly_template_approvals>=0);
create table campaign_templates (
 id uuid primary key default gen_random_uuid(), startup_id uuid not null references startups on delete cascade,
 founder_id uuid not null references users, cycle timestamptz not null, subject text not null, body text not null,
 approved_at timestamptz not null default now()
);
create table campaign_deliveries (
 id uuid primary key default gen_random_uuid(),template_id uuid not null references campaign_templates on delete cascade,
 prospect_id uuid not null references prospects on delete cascade, created_at timestamptz not null default now(),
 status text not null default 'claimed',provider_id text, unique(template_id,prospect_id)
);
alter table campaign_templates enable row level security;
alter table campaign_deliveries enable row level security;
create function approve_campaign_template(sid uuid, founder uuid, title text, content text)
returns uuid language plpgsql set search_path=public as $$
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
revoke all on function approve_campaign_template(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function approve_campaign_template(uuid,uuid,text,text) to service_role;
-- Each sender is provisioned by an operator after SES identity verification.
create table campaign_senders(startup_id uuid primary key references startups on delete cascade, address text not null);
alter table campaign_senders enable row level security;

create function claim_campaign_delivery() returns jsonb language plpgsql set search_path=public as $$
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
revoke all on function claim_campaign_delivery() from public,anon,authenticated;
grant execute on function claim_campaign_delivery() to service_role;
create extension if not exists pg_cron;
select cron.schedule('hunter-retention','* * * * *','select public.purge_expired_provider_data()');

commit;
