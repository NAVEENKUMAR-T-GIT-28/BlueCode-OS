-- BlueCode OS fresh Supabase initialization (PostgreSQL 15+).
-- Run only in a new project. All application DDL is transactional.
begin;
set local search_path = public, extensions, pg_catalog;
-- Fresh installation. Requires PostgreSQL 15+, Supabase roles, pgcrypto and pg_cron.
-- 0014_workspace.sql
-- Workspace, subscriptions, outreach drafts and founder registration.
-- Fresh Supabase installations only. Do not apply to an existing project.

create extension if not exists pgcrypto;

create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;


create table startups (
  id               uuid primary key default gen_random_uuid(),
  company_name     text not null default '',
  product          text not null default '',
  geography        text not null default 'India',
  customers        text not null default '',
  sales_objective  text not null default 'Book qualified discovery conversations' check (sales_objective = 'Book qualified discovery conversations'),
  booking_url      text check (booking_url is null or booking_url ~* '^https://\S+$'),
  setup_complete   boolean not null default false,
  status           text not null default 'active' check (status in ('active','suspended')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table users (
  id             uuid primary key default gen_random_uuid(),
  startup_id     uuid not null references startups(id) on delete cascade,
  name           text not null,
  email          text not null,
  password_hash  text not null,
  role           text not null default 'owner' check (role in ('owner','member')),
  last_login_at  timestamptz,
  created_at     timestamptz not null default now()
);
create unique index users_email_key on users (lower(email));
create unique index users_one_user_per_startup_key on users (startup_id);


create table plans (
  code                text primary key,            -- 'trial','starter','growth','pro'
  name                text not null,
  price_inr           int  not null default 0,
  max_users           int  not null,
  max_icps            int  not null,
  max_prospects       int  not null,               -- AI prospects per period
  max_qualified_leads int  not null,
  max_dm_searches     int  not null,
  max_initial_emails  int  not null,
  max_first_follow_ups int not null,
  max_second_follow_ups int not null,
  max_emails          int  not null,
  api_cost_cap_inr    int  not null,
  duration_days       int                          -- trial = 15, paid = null
);
-- Load the reference catalog using seed.sql after installation.

create table subscriptions (
  id            uuid primary key default gen_random_uuid(),
  startup_id    uuid not null references startups(id) on delete cascade,
  plan_code     text not null references plans(code),
  status        text not null default 'trialing' check (status in ('trialing','active','expired','cancelled')),
  started_at    timestamptz not null default now(),
  ends_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index subscriptions_startup_idx on subscriptions (startup_id, status);

create table usage_events (
  id           bigint generated always as identity primary key,
  startup_id   uuid not null references startups(id) on delete cascade,
  user_id      uuid references users(id) on delete set null,
  kind         text not null check (kind in ('ai_prospect','dm_search','email_draft','ai_evaluation','email_sent','follow_up')),
  units        int  not null default 1,
  cost_inr     numeric(10,2) not null default 0,
  created_at   timestamptz not null default now()
);
create index usage_startup_kind_idx on usage_events (startup_id, kind, created_at);


create table icps (
  id            uuid primary key default gen_random_uuid(),
  startup_id    uuid not null references startups(id) on delete cascade,
  name          text not null default 'Primary ICP',
  industries    text[] not null default '{}',
  company_size  text not null default '',
  geography     text not null default '',
  roles         text[] not null default '{}',
  pain_points   text not null default '',
  exclusions    text not null default '',
  objective     text not null default 'Book qualified discovery conversations' check (objective = 'Book qualified discovery conversations'),
  is_approved   boolean not null default false,
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, startup_id)
);
create index icps_startup_idx on icps (startup_id);


create table prospects (
  id                 uuid primary key default gen_random_uuid(),
  startup_id         uuid not null references startups(id) on delete cascade,
  icp_id             uuid,
  company            text not null,
  domain             text,
  website            text,
  industry           text,
  location           text,
  company_size       text,
  description        text,
  source             text not null default 'manual',      -- 'Hunter','manual','demo'
  icp_fit_score      int check (icp_fit_score between 0 and 100),
  priority           text generated always as (
                       case when icp_fit_score is null then null
                            when icp_fit_score >= 90 then 'Hot'
                            when icp_fit_score >= 70 then 'High'
                            when icp_fit_score >= 50 then 'Medium'
                            else 'Low' end) stored,
  score_source       text,                                 -- 'openrouter','heuristic'
  icp_evaluated      boolean not null default false,
  fit_reasons        text[] not null default '{}',
  evaluation         jsonb,                                -- raw AI evaluation (display only, never filtered on)
  pipeline_status    text not null default 'Target',
  status_changed_at  timestamptz not null default now(),
  why_now            text,
  data_expires_at    timestamptz,                         -- set only for provider-sourced records with an applicable retention term
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, startup_id),
  foreign key (icp_id, startup_id) references icps (id, startup_id) on delete set null (icp_id)
);
create unique index prospects_domain_key on prospects (startup_id, lower(domain)) where domain is not null;
create index prospects_rank_idx   on prospects (startup_id, icp_fit_score desc);
create index prospects_status_idx on prospects (startup_id, pipeline_status);
create index prospects_expiry_idx on prospects (data_expires_at);

-- Trigger / Buying signal / Intent, each with its evidence (per client feedback)
create table prospect_signals (
  id            uuid primary key default gen_random_uuid(),
  startup_id    uuid not null,
  prospect_id   uuid not null,
  signal_type   text not null check (signal_type in ('trigger','buying_signal','intent')),
  description   text not null,
  evidence      text,
  evidence_url  text,
  confidence    text check (confidence in ('verified','likely','unverified')),
  observed_at   timestamptz,
  created_at    timestamptz not null default now(),
  foreign key (prospect_id, startup_id) references prospects (id, startup_id) on delete cascade
);
create index signals_prospect_idx on prospect_signals (prospect_id, signal_type);

create table decision_makers (
  id                 uuid primary key default gen_random_uuid(),
  startup_id         uuid not null,
  prospect_id        uuid not null,
  first_name         text,
  last_name          text,
  name               text not null,
  email              text,
  position           text,
  department         text,
  seniority          text,
  is_decision_maker  boolean not null default false,
  is_primary         boolean not null default false,
  confidence         int check (confidence between 0 and 100),
  verification       text,
  provenance         text,
  sources            jsonb not null default '[]',
  data_expires_at    timestamptz,                         -- set only for provider-sourced records with an applicable retention term
  created_at         timestamptz not null default now(),
  unique (id, startup_id),
  foreign key (prospect_id, startup_id) references prospects (id, startup_id) on delete cascade
);
create index dm_prospect_idx on decision_makers (prospect_id);
create unique index dm_email_key on decision_makers (prospect_id, lower(email)) where email is not null;
create unique index dm_one_primary_idx on decision_makers (prospect_id) where is_primary;


create table outreach (
  id                 uuid primary key default gen_random_uuid(),
  startup_id         uuid not null,
  prospect_id        uuid not null,
  decision_maker_id  uuid,
  subject            text not null default '',
  body               text not null default '',
  status             text not null default 'draft', -- Workspace statuses include free-text labels.
  approved_at        timestamptz,
  sent_at            timestamptz,
  draft_provider     text,
  draft_model        text,
  draft_generated_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, startup_id),
  foreign key (prospect_id, startup_id) references prospects (id, startup_id) on delete cascade,
  foreign key (decision_maker_id, startup_id) references decision_makers (id, startup_id) on delete set null (decision_maker_id)
);
create index outreach_prospect_idx on outreach (startup_id, prospect_id);
create index outreach_status_idx   on outreach (startup_id, status);

create table outreach_replies (
  id                 uuid primary key default gen_random_uuid(),
  startup_id         uuid not null,
  outreach_id        uuid not null,
  body               text not null,
  intent             text not null default 'unknown' check (intent in ('positive','neutral','negative','unknown')),
  intent_reason      text,
  intent_source      text,                    -- 'openrouter','keyword'
  received_at        timestamptz not null default now(),
  response_subject   text,
  response_body      text,
  response_saved     boolean not null default false,
  created_at         timestamptz not null default now(),
  foreign key (outreach_id, startup_id) references outreach (id, startup_id) on delete cascade
);
create index replies_outreach_idx on outreach_replies (outreach_id, received_at desc);

create table follow_ups (
  id             uuid primary key default gen_random_uuid(),
  startup_id     uuid not null,
  outreach_id    uuid not null,
  sequence_no    int  not null check (sequence_no in (1,2)),
  subject        text,
  body           text,
  status         text not null default 'pending' check (status in ('pending','recorded','sent','cancelled')),
  due_at         timestamptz,
  completed_at   timestamptz,
  created_at     timestamptz not null default now(),
  foreign key (outreach_id, startup_id) references outreach (id, startup_id) on delete cascade,
  unique (outreach_id, sequence_no)
);
create index followups_due_idx on follow_ups (startup_id, status, due_at);

-- Future SES events (sent/delivered/open/click/bounce/complaint/reply) land here; unused in MVP
create table email_events (
  id           bigint generated always as identity primary key,
  startup_id   uuid not null,
  outreach_id  uuid not null,
  event_type   text not null check (event_type in ('sent','delivered','open','click','bounce','complaint','reply')),
  provider_id  text,
  occurred_at  timestamptz not null default now(),
  raw          jsonb,
  foreign key (outreach_id, startup_id) references outreach (id, startup_id) on delete cascade
);
create unique index email_events_idem_key on email_events (provider_id, event_type) where provider_id is not null;


create table activities (
  id           bigint generated always as identity primary key,
  startup_id   uuid not null references startups(id) on delete cascade,
  user_id      uuid references users(id) on delete set null,
  title        text not null,
  detail       text not null default '',
  kind         text not null default 'mail',
  prospect_id  uuid,
  created_at   timestamptz not null default now()
);
create index activities_feed_idx on activities (startup_id, created_at desc);

create table audit_events (
  id          bigint generated always as identity primary key,
  startup_id  uuid references startups(id) on delete set null,
  user_id     uuid references users(id) on delete set null,
  action      text not null,
  meta        jsonb not null default '{}',
  created_at  timestamptz not null default now()
);


create trigger trg_startups_upd  before update on startups  for each row execute function set_updated_at();
create trigger trg_icps_upd      before update on icps      for each row execute function set_updated_at();
create trigger trg_prospects_upd before update on prospects for each row execute function set_updated_at();
create trigger trg_outreach_upd  before update on outreach  for each row execute function set_updated_at();

-- Provider retention: only explicitly marked Hunter-sourced records are eligible.
-- Manually entered records have NULL data_expires_at and are never removed by this function.
create or replace function purge_expired_provider_data() returns void language plpgsql as $$
begin
  delete from decision_makers
    where lower(coalesce(provenance, '')) = 'hunter'
      and data_expires_at is not null and data_expires_at < now();
  delete from prospects
    where lower(coalesce(source, '')) = 'hunter'
      and data_expires_at is not null and data_expires_at < now();
end;
$$;

-- RLS on, no policies: the public/anon key can read nothing. Only the API (service role) accesses data.
alter table startups enable row level security;
alter table users enable row level security;
alter table plans enable row level security;
alter table subscriptions enable row level security;
alter table usage_events enable row level security;
alter table icps enable row level security;
alter table prospects enable row level security;
alter table prospect_signals enable row level security;
alter table decision_makers enable row level security;
alter table outreach enable row level security;
alter table outreach_replies enable row level security;
alter table follow_ups enable row level security;
alter table email_events enable row level security;
alter table activities enable row level security;
alter table audit_events enable row level security;



alter table startups add column ui jsonb not null default '{}';
alter table prospects add column client_ref text;
alter table prospects add column ui jsonb not null default '{}';
alter table prospects add column sync_hash text;
alter table prospects add column sort_order bigint not null default 0;
alter table outreach add column client_ref text;
alter table outreach add column ui jsonb not null default '{}';
alter table outreach add column sync_hash text;
alter table outreach add column sort_order bigint not null default 0;
alter table activities add column client_ref text;
create unique index prospects_client_ref_key on prospects(startup_id, client_ref) where client_ref is not null;
create unique index outreach_client_ref_key on outreach(startup_id, client_ref) where client_ref is not null;
create unique index activities_client_ref_key on activities(startup_id, client_ref) where client_ref is not null;
create index prospect_signals_tenant_idx on prospect_signals(startup_id, prospect_id);
create index decision_makers_tenant_idx on decision_makers(startup_id, prospect_id);

-- Store the small company documents supported by Startup Setup as tenant rows.
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  startup_id uuid not null references startups(id) on delete cascade,
  client_ref text not null,
  name text not null,
  category text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 0 and 1048576),
  content_data text not null,
  uploaded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (startup_id, client_ref)
);
create index if not exists documents_startup_order_idx on documents (startup_id, uploaded_at, id);
create trigger trg_documents_upd before update on documents for each row execute function set_updated_at();
alter table documents enable row level security;

create table if not exists legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  startup_id uuid not null references startups(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  document_id text not null check (document_id in ('terms', 'privacy', 'ai', 'email', 'billing')),
  document_title text not null,
  document_version text not null,
  accepted boolean not null check (accepted),
  opened_at timestamptz,
  read_at timestamptz,
  accepted_at timestamptz not null default now(),
  ip inet,
  user_agent text,
  session_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, document_id, document_version, session_id)
);
create index if not exists legal_acceptances_startup_idx
  on legal_acceptances (startup_id, accepted_at desc);
alter table legal_acceptances enable row level security;

create table if not exists mailbox_connections (
  startup_id uuid not null references startups(id) on delete cascade,
  provider text not null check (provider in ('google', 'microsoft')),
  connected boolean not null default false,
  email text,
  updated_at timestamptz not null default now(),
  primary key (startup_id, provider)
);
alter table mailbox_connections enable row level security;

create or replace function public.register_startup_user(
  p_name text,
  p_email text,
  p_password_hash text,
  p_trial_ends_at timestamptz,
  p_legal_consents jsonb default '[]'::jsonb,
  p_ip text default null,
  p_user_agent text default null
) returns setof users
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_startup_id uuid;
  v_user users%rowtype;
  v_session_id uuid := gen_random_uuid();
  v_count integer;
begin
  if jsonb_typeof(p_legal_consents) is distinct from 'array' then
    raise exception 'Legal consents must be an array' using errcode = '22023';
  end if;

  -- Mirrors backend/src/modules/auth/currentAgreements.js. Legacy rows remain valid history.
  select count(distinct doc.id) into v_count
  from jsonb_array_elements(p_legal_consents) as items(consent)
  join (values
    ('terms', 'Platform Terms, Acceptable Use & AI Usage Agreement', '1.0', '9b0fa370a341acded1aa45633a320d1ab5f3cbe870bf5bc3647b89bf3e261c8d'),
    ('privacy', 'Privacy Notice, Data Processing & Data Retention Agreement', '2026-12-02', 'cc8a35625914cf834cb492972f7ef3bc317b7ad3368b5aa8c43aba52f365f187'),
    ('email', 'Email Outreach Authorisation & Customer Declaration', '2026-12-02', 'e3e3f4dae5639a09b85c6722580758238ae1ce7987ca8bc5fb9da5a86e8ee594'),
    ('billing', 'Subscription, Billing, Cancellation, Refund & Third-Party Service Policy', '2026-12-02', '63dba098adc230af625cb27e4940f591f0fcee78b0b5298237fbfb708f6c78f4')
  ) as doc(id,title,version,sha256) on consent->>'documentId' = doc.id
    and consent->>'documentTitle' = doc.title
    and consent->'version' = to_jsonb(doc.version)
  where consent->'accepted' = 'true'::jsonb
    and (not (consent ? 'sha256') or consent->>'sha256' = doc.sha256)
    and consent ?& array['openedAt','readAt','acceptedAt']
    and consent->>'acceptedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$'
    and isfinite((consent->>'acceptedAt')::timestamptz)
    and not exists (
      select from (values (consent->'openedAt'), (consent->'readAt')) as stamp(value)
      where value <> 'null'::jsonb and not (
        jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$'
      )
    );
  if jsonb_array_length(p_legal_consents) <> 4 or v_count <> 4 then
    raise exception 'All current legal agreements must be accepted' using errcode = '22023';
  end if;

  insert into startups default values returning id into v_startup_id;

  insert into users (startup_id, name, email, password_hash, role)
  values (v_startup_id, trim(p_name), lower(trim(p_email)), p_password_hash, 'owner')
  returning * into v_user;

  -- Trial is claimed separately.

  insert into mailbox_connections (startup_id, provider)
  values (v_startup_id, 'google'), (v_startup_id, 'microsoft');

  insert into legal_acceptances (
    startup_id, user_id, document_id, document_title, document_version,
    accepted, opened_at, read_at, accepted_at, ip, user_agent, session_id
  )
  select v_startup_id, v_user.id, consent->>'documentId',
    consent->>'documentTitle',
    consent->>'version', true,
    nullif(consent->>'openedAt', '')::timestamptz,
    nullif(consent->>'readAt', '')::timestamptz,
    now(), nullif(p_ip, '')::inet, left(p_user_agent, 1000), v_session_id
  from jsonb_array_elements(p_legal_consents) as items(consent);

  return next v_user;
  return;
end;
$$;

revoke all on function register_startup_user(text, text, text, timestamptz, jsonb, text, text) from public, anon, authenticated;
grant execute on function register_startup_user(text, text, text, timestamptz, jsonb, text, text) to service_role;

-- 0015_admin_and_campaigns.sql
-- Administration, Hunter discovery, campaign quotas and retention.
-- Fresh Supabase installations only. Do not apply to an existing project.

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
-- No background jobs enabled during initialization.
-- Retention scheduling is deferred until provider retention policy is verified.

-- 0016_gmail_and_access.sql
-- Gmail delivery, tracking, schema readiness and service role privileges.
-- Fresh Supabase installations only. Do not apply to an existing project.

alter table mailbox_connections add column gmail_refresh_cipher text;

create table mail_messages (
  id uuid primary key default gen_random_uuid(),
  startup_id uuid not null references startups(id) on delete cascade,
  request_key text not null,
  outreach_id uuid,
  sender text not null,
  recipient text not null,
  subject text not null,
  gmail_id text,
  thread_id text,
  next_check_at timestamptz not null default now(),
  tracking_token uuid not null unique default gen_random_uuid(),
  links jsonb not null default '[]',
  submission text not null default 'SENDING' check (submission in ('SENDING','SUBMITTED','SEND_FAILED','DELIVERY_UNKNOWN')),
  created_at timestamptz not null default now(),
  unique(startup_id, request_key),
  foreign key (outreach_id, startup_id) references outreach(id, startup_id) on delete set null (outreach_id)
);
create index mail_messages_recent on mail_messages(startup_id, created_at desc);

create table mail_observations (
  message_id uuid not null references mail_messages(id) on delete cascade,
  event_key text not null,
  kind text not null check (kind in ('OPENED','CLICKED','REPLIED','BOUNCED','ADDRESS_NOT_FOUND')),
  excerpt text,
  reply_header text,
  provider_message_id text,
  observed_at timestamptz not null default now(),
  primary key(message_id, event_key)
);
alter table mail_messages enable row level security;
alter table mail_observations enable row level security;
revoke all on mail_messages, mail_observations, mailbox_connections from public, anon, authenticated;
grant select, insert, update, delete on mail_messages, mail_observations, mailbox_connections to service_role;
alter table outreach_replies add column provider_message_id text;
create unique index outreach_replies_provider_message_key on outreach_replies(startup_id, provider_message_id);
create index mail_messages_due on mail_messages(next_check_at) where thread_id is not null;
-- Lease one due Gmail conversation so parallel API instances share the polling work.
create function claim_gmail_thread() returns jsonb
language sql volatile set search_path = public, pg_temp as $$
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
revoke all on function claim_gmail_thread() from public, anon, authenticated;
grant execute on function claim_gmail_thread() to service_role;
create or replace function bluecode_schema_version() returns integer
language sql stable security definer set search_path = public, pg_temp as $$ select 11 $$;

revoke all on function public.bluecode_schema_version() from public, anon, authenticated;
grant execute on function public.bluecode_schema_version() to service_role;

-- The backend connects with the Supabase service-role key. RLS bypass does not
-- replace PostgreSQL object privileges, so grant access to its public schema.
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

-- Keep future migration-created tables and sequences accessible to the backend.
alter default privileges in schema public
  grant all privileges on tables to service_role;
alter default privileges in schema public
  grant all privileges on sequences to service_role;

-- 0017_followup_sequences.sql

-- One automation per real Gmail outreach. Legacy follow_ups remain historical records.
create table followup_sequences (
 id uuid primary key default gen_random_uuid(),
 startup_id uuid not null,
 outreach_id uuid not null unique,
 original_id uuid not null references mail_messages(id) on delete cascade,
 original_sent_at timestamptz not null,
 stage smallint not null default 1 check (stage between 1 and 3),
 status text not null default 'new' check (status in ('new','waiting','due','paused','cancelled','replied','completed_no_reply')),
 approved boolean not null default false,
 first_body text not null, final_body text not null,
 first_sent_at timestamptz, second_sent_at timestamptz,
 next_at timestamptz, retry_at timestamptz, lease_until timestamptz, lease_id uuid,
 available_at timestamptz generated always as (greatest(next_at,retry_at,lease_until)) stored,
 last_error text, history jsonb not null default '[]',
 foreign key(outreach_id,startup_id) references outreach(id,startup_id) on delete cascade
);
alter table followup_sequences enable row level security;
revoke all on followup_sequences from public,anon,authenticated;
grant select,insert,update,delete on followup_sequences to service_role;
create index followup_sequences_queue on followup_sequences(startup_id,stage,status,next_at);
create index followup_sequences_work on followup_sequences(next_at) where status in ('new','waiting','due');

create function followup_history() returns trigger language plpgsql as $$
begin
 if tg_op='INSERT' or (old.status,old.stage,old.approved) is distinct from (new.status,new.stage,new.approved) then
  new.history := new.history || jsonb_build_array(jsonb_build_object('at',now(),'status',new.status,'stage',new.stage,'approved',new.approved));
 end if;
 return new;
end $$;
create trigger followup_history before insert or update on followup_sequences for each row execute function followup_history();

create function queue_gmail_followup(mid uuid, submitted timestamptz) returns void language sql set search_path=public,pg_temp as $$
 insert into followup_sequences(startup_id,outreach_id,original_id,original_sent_at,next_at,first_body,final_body)
 select m.startup_id,o.id,m.id,submitted,submitted,
 '', ''
 from mail_messages m join outreach o on o.id=m.outreach_id and o.startup_id=m.startup_id
 join prospects p on p.id=o.prospect_id
 where m.id=mid and m.submission='SUBMITTED' and m.thread_id is not null and m.gmail_id is not null and m.request_key='outreach:'||o.id
 and not exists(select from follow_ups f where f.outreach_id=o.id and f.status in ('sent','recorded','cancelled'))
 and not exists(select from outreach_replies r where r.outreach_id=o.id)
 on conflict(outreach_id) do nothing
$$;
revoke all on function queue_gmail_followup(uuid,timestamptz) from public,anon,authenticated;
grant execute on function queue_gmail_followup(uuid,timestamptz) to service_role;
create function queue_submitted_outreach() returns trigger language plpgsql as $$
begin perform public.queue_gmail_followup(new.id,now()); return new; end $$;
create trigger followup_start after update of submission on mail_messages for each row
 when (new.submission='SUBMITTED' and old.submission <> new.submission)
 execute function queue_submitted_outreach();
select queue_gmail_followup(m.id,coalesce(o.sent_at,m.created_at)) from mail_messages m
 join outreach o on o.id=m.outreach_id where m.submission='SUBMITTED' and lower(o.status)='sent';

create function stop_followup_observation() returns trigger language plpgsql as $$
begin
 update public.followup_sequences s set status=case when new.kind='REPLIED' then 'replied' else 'cancelled' end,
 next_at=null,lease_id=null,lease_until=null,last_error=null
 from public.mail_messages m where m.id=new.message_id and s.outreach_id=m.outreach_id
 and s.status in ('new','waiting','due','paused');
 return new;
end $$;
create trigger followup_stop after insert on mail_observations for each row
 when (new.kind in ('REPLIED','BOUNCED','ADDRESS_NOT_FOUND')) execute function stop_followup_observation();

create function claim_due_followup() returns setof followup_sequences language sql set search_path=public,pg_temp as $$
 with candidate as (
 select id from followup_sequences where status in ('new','waiting','due') and next_at<=now()
 and (retry_at is null or retry_at<=now()) and (lease_until is null or lease_until<=now())
 and (status<>'due' or approved) order by next_at,id limit 1 for update skip locked
 )
 update followup_sequences s set lease_id=gen_random_uuid(), lease_until=now()+interval '3 minutes'
 from candidate where s.id=candidate.id returning s.*
$$;
revoke all on function claim_due_followup() from public,anon,authenticated;
grant execute on function claim_due_followup() to service_role;
-- The lease and the message reservation must still describe the same approved stage.
create function reserve_followup_message(sequence_id uuid, lease uuid, payload jsonb)
returns void language plpgsql set search_path=public,pg_temp as $$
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
revoke all on function reserve_followup_message(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function reserve_followup_message(uuid,uuid,jsonb) to service_role;

-- 0018_followup_deadlines.sql

alter table followup_sequences add column review_until timestamptz, add column parent_message_header text;
-- Previously an unapproved draft could wait indefinitely without a scheduled date.
update followup_sequences set next_at=now() where status='due' and next_at is null;
create index followup_sequences_deadline on followup_sequences(available_at)
 where status in ('new','waiting','due');

create or replace function claim_due_followup() returns setof followup_sequences language sql set search_path=public,pg_temp as $$
 with candidate as (
 select id from followup_sequences where status in ('new','waiting','due') and next_at<=now()
 and (retry_at is null or retry_at<=now()) and (lease_until is null or lease_until<=now())
 order by next_at,id limit 1 for update skip locked
 )
 update followup_sequences s set lease_id=gen_random_uuid(), lease_until=now()+interval '3 minutes'
 from candidate where s.id=candidate.id returning s.*
$$;

-- 0019_hunter_contact_refresh.sql

-- Refresh Hunter contacts in place to preserve references from existing outreach.
create or replace function hunter_save(p_sid uuid,p_icp uuid,p_company jsonb,p_contact jsonb)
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

-- 202612100001_founder_pages.sql
-- Founder projections and targeted writes. Apply after validating the deployment ledger.

alter table icps add column target_company_types text;

alter table users
  add column designation text,
  add column mobile_number text,
  add column contact_email text,
  add column notification_preferences jsonb not null default '{"campaignCompletion":true,"subscriptionReminders":true}';

alter table startups
  add column industry text,
  add column custom_industry text,
  add column company_size text,
  add column country text,
  add column business_address text,
  add column website text,
  add column problem_solved text,
  add column portfolio_url text,
  add column portfolio_link_name text,
  add column sender_email text,
  add column sending_domain text;

-- Legacy workspace PUT stores company fields in ui.profile. Synchronize only
-- edited keys; retain documents and unrelated JSON verbatim.
create function founder_profile_compat() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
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

update startups set
  industry = case when jsonb_typeof(ui #> '{profile,industry}')='string' then ui #>> '{profile,industry}' end,
  custom_industry = case when jsonb_typeof(ui #> '{profile,customIndustry}')='string' then ui #>> '{profile,customIndustry}' end,
  company_size = case when jsonb_typeof(ui #> '{profile,companySize}')='string' then ui #>> '{profile,companySize}' end,
  country = case when jsonb_typeof(ui #> '{profile,country}')='string' then ui #>> '{profile,country}' end,
  business_address = case when jsonb_typeof(ui #> '{profile,businessAddress}')='string' then ui #>> '{profile,businessAddress}' end,
  website = case when jsonb_typeof(ui #> '{profile,website}')='string' then ui #>> '{profile,website}' end,
  problem_solved = case when jsonb_typeof(ui #> '{profile,problemSolved}')='string' then ui #>> '{profile,problemSolved}' end,
  portfolio_url = case when jsonb_typeof(ui #> '{profile,portfolioUrl}')='string' then ui #>> '{profile,portfolioUrl}' end,
  portfolio_link_name = case when jsonb_typeof(ui #> '{profile,portfolioLinkName}')='string' then ui #>> '{profile,portfolioLinkName}' end,
  sender_email = case when jsonb_typeof(ui #> '{profile,senderEmail}')='string' then ui #>> '{profile,senderEmail}' end,
  sending_domain = case when jsonb_typeof(ui #> '{profile,sendingDomain}')='string' then ui #>> '{profile,sendingDomain}' end
where jsonb_typeof(ui->'profile')='object';

create trigger founder_profile_sync before update of ui,industry,custom_industry,company_size,country,business_address,website,problem_solved,portfolio_url,portfolio_link_name,sender_email,sending_domain
on startups for each row execute function founder_profile_compat();

-- The API allowlists and validates input. This function also limits editable columns.
create function founder_save_profile(p_startup uuid, p_user uuid, p_account jsonb, p_company jsonb,
  p_preferences jsonb, p_documents jsonb) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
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

create function founder_usage(p_startup uuid,p_since timestamptz,p_until timestamptz)
returns table(kind text,units bigint,cost numeric) language sql stable security invoker set search_path=public,pg_temp as $$
  select u.kind,sum(u.units),sum(u.cost_inr) from usage_accounting u
  where u.startup_id=p_startup and u.created_at>=p_since and (p_until is null or u.created_at<p_until)
  group by u.kind
$$;

-- All related records carry the same tenant, including the contact shown on a card.
create view founder_prospect_cards with (security_invoker=true) as
select p.startup_id,p.id,p.company,p.industry,p.location,p.company_size as size,p.domain,
       p.icp_fit_score as score,coalesce(p.priority,'Unscored') as priority,
       p.pipeline_status as status,p.fit_reasons[1:2] as fit,p.why_now as "whyNow",
       d.name as person,d.position as role
from prospects p left join decision_makers d
  on d.startup_id=p.startup_id and d.prospect_id=p.id and d.is_primary
where p.source not ilike 'Illustrative mock record%';

create view founder_pipeline_rows with (security_invoker=true) as
select c.startup_id,c.id,c.company,c.industry,c.person,c.score,c.status,r.intent,
  evidence.booked as "meetingBooked",evidence.booking as "bookingLinkSent",
  evidence.due as "followUpDue",case
    when evidence.booked then 'Meeting booked'
    when r.intent='negative' or lower(c.status) in ('not interested','rejected','do not contact') then 'Not interested'
    when evidence.booking then 'Booking link sent'
    when r.intent='positive' or lower(c.status)='interested' then 'Interested'
    when evidence.sent or r.intent is not null or lower(c.status)='contacted' then 'Contacted'
    else 'Ready to contact' end as stage
from founder_prospect_cards c join prospects p on p.id=c.id and p.startup_id=c.startup_id
left join lateral (
  select rr.intent from outreach o join outreach_replies rr on rr.startup_id=o.startup_id and rr.outreach_id=o.id
  where o.startup_id=c.startup_id and o.prospect_id=c.id order by rr.received_at desc,rr.id limit 1
) r on true
cross join lateral (select
  (lower(c.status) in ('booked','meeting booked') or coalesce(p.ui->>'meetingBooked','')='true' or nullif(p.ui->>'meetingBookedAt','') is not null) as booked,
  (lower(c.status) in ('booking link sent','link sent') or coalesce(p.ui->>'bookingLinkSent','')='true' or nullif(p.ui->>'bookingLinkSentAt','') is not null) as booking,
  exists(select 1 from outreach o join follow_ups f on f.startup_id=o.startup_id and f.outreach_id=o.id
    where o.startup_id=c.startup_id and o.prospect_id=c.id and f.status='pending' and f.due_at<=now()) as due,
  exists(select 1 from outreach o where o.startup_id=c.startup_id and o.prospect_id=c.id and
    (o.sent_at is not null or exists(select 1 from mail_messages m where m.startup_id=o.startup_id and m.outreach_id=o.id and m.submission='SUBMITTED'))) as sent
) evidence;

create function founder_pipeline_counts(p_startup uuid) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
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

create function founder_counts(p_startup uuid) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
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

-- Period metrics use event timestamps, not the current prospect creation cohort.
create function founder_report(p_startup uuid,p_from timestamptz,p_to timestamptz) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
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

revoke all on function founder_save_profile(uuid,uuid,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function founder_save_profile(uuid,uuid,jsonb,jsonb,jsonb,jsonb) to service_role;
revoke all on function founder_usage(uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function founder_usage(uuid,timestamptz,timestamptz) to service_role;
revoke all on function founder_report(uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function founder_report(uuid,timestamptz,timestamptz) to service_role;
revoke all on function founder_counts(uuid) from public,anon,authenticated;
grant execute on function founder_counts(uuid) to service_role;
revoke all on function founder_pipeline_counts(uuid) from public,anon,authenticated;
grant execute on function founder_pipeline_counts(uuid) to service_role;
revoke all on founder_pipeline_rows,founder_prospect_cards from public,anon,authenticated;
grant select on founder_pipeline_rows,founder_prospect_cards to service_role;
create view founder_contacts with (security_invoker=true) as
select d.startup_id,d.id,d.prospect_id as "prospectId",p.company,p.industry,d.name as person,
  d.position as role,d.email,p.icp_fit_score as score,d.is_primary as "isPrimary",d.verification
from decision_makers d join prospects p on p.startup_id=d.startup_id and p.id=d.prospect_id
where p.source not ilike 'Illustrative mock record%';
create function founder_contact_counts(p_startup uuid) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select jsonb_build_object('total',count(*),'primaryContacts',count(*) filter(where "isPrimary"),
    'verified',count(*) filter(where lower(verification) in ('valid','verified')))
  from founder_contacts where startup_id=p_startup
$$;
revoke all on founder_contacts from public,anon,authenticated;
grant select on founder_contacts to service_role;
revoke all on function founder_contact_counts(uuid) from public,anon,authenticated;
grant execute on function founder_contact_counts(uuid) to service_role;

alter function public.purge_expired_provider_data() set search_path = pg_catalog, public, pg_temp;
revoke execute on function public.purge_expired_provider_data() from public, anon, authenticated;
grant execute on function public.purge_expired_provider_data() to service_role;

-- Phase 2 tenant and resource accounting integrity.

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

create view public.admin_workspace_directory with (security_invoker=true) as
select s.id,s.company_name,s.status,s.created_at,s.product,s.geography,
 u.id as founder_id,u.name as founder_name,u.email as founder_email,
 sub.plan_code,sub.status as subscription_status
from public.startups s left join public.users u on u.startup_id=s.id
left join lateral (select plan_code,status from public.subscriptions where startup_id=s.id order by created_at desc,id desc limit 1) sub on true;

create view public.admin_user_directory with (security_invoker=true) as
select u.id,u.name,u.email,u.role,u.created_at,u.last_login_at,w.id as startup_id,w.company_name,w.status,w.plan_code,w.subscription_status
from public.users u join public.admin_workspace_directory w on w.id=u.startup_id;
revoke all on public.admin_workspace_directory, public.admin_user_directory from public,anon,authenticated;
grant select on public.admin_workspace_directory, public.admin_user_directory to service_role;

create function public.admin_metrics(section text, since_at timestamptz, until_at timestamptz, tenant uuid default null)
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

create function public.admin_user_usage(actor uuid, since_at timestamptz, until_at timestamptz)
returns jsonb language sql stable set search_path=pg_catalog,public,pg_temp as $$
 select jsonb_build_object('recorded_cost_inr',sum(cost_inr),'units_by_kind',coalesce(jsonb_object_agg(kind,units),'{}')) from
 (select kind,sum(units) units,sum(cost_inr) cost_inr from usage_accounting where user_id=actor and created_at>=since_at and created_at<until_at group by kind) u
$$;
revoke all on function public.admin_user_usage(uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_user_usage(uuid,timestamptz,timestamptz) to service_role;

create function public.admin_update_resource(operator_id uuid, session_id uuid, resource text, target uuid, patch jsonb, correlation text)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare before_state jsonb; after_state jsonb;
begin
 perform 1 from admin_users u join admin_sessions s on s.admin_user_id=u.id
 where u.id=operator_id and s.id=session_id and u.is_active and u.role='super_admin' and u.token_version=s.token_version and s.revoked_at is null and s.expires_at>clock_timestamp() for share of u,s;
 if not found then raise sqlstate '42501' using message='Administrator session has ended'; end if;
 if resource='startup' and patch ? 'status' and patch-'status'='{}' then
  select jsonb_build_object('status',status) into before_state from startups where id=target for update;
  update startups set status=patch->>'status' where id=target returning jsonb_build_object('status',status) into after_state;
 elsif resource='subscription' and patch<>'{}' and patch-array['status','plan_code','ends_at']='{}' then
  select jsonb_build_object('status',status,'plan_code',plan_code,'ends_at',ends_at) into before_state from subscriptions where id=target for update;
  update subscriptions set status=coalesce(patch->>'status',status),plan_code=coalesce(patch->>'plan_code',plan_code),ends_at=case when patch?'ends_at' then (patch->>'ends_at')::timestamptz else ends_at end
   where id=target returning jsonb_build_object('status',status,'plan_code',plan_code,'ends_at',ends_at) into after_state;
 else raise sqlstate '22023' using message='Unsupported mutation'; end if;
 if after_state is null then return null; end if;
 insert into admin_audit_events(admin_user_id,action,resource_type,resource_id,details) values(operator_id,resource||'.updated',resource,target::text,jsonb_build_object('before',before_state,'after',after_state,'requestId',correlation));
 return after_state||jsonb_build_object('id',target);
end $$;
revoke all on function public.admin_metrics(text,timestamptz,timestamptz,uuid),public.admin_update_resource(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.admin_metrics(text,timestamptz,timestamptz,uuid),public.admin_update_resource(uuid,uuid,text,uuid,jsonb,text) to service_role;
create function public.admin_start_session(operator_id uuid, expected_version integer, new_session uuid, until_at timestamptz, correlation text)
returns boolean language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
 update admin_users set last_login_at=clock_timestamp() where id=operator_id and is_active and role='super_admin' and token_version=expected_version;
 if not found then return false; end if;
 insert into admin_sessions(id,admin_user_id,token_version,expires_at) values(new_session,operator_id,expected_version,until_at);
 insert into admin_audit_events(admin_user_id,action,resource_type,details) values(operator_id,'admin.auth.login','session',jsonb_build_object('requestId',correlation));
 return true;
end $$;

create function public.admin_end_session(operator_id uuid, calling_session uuid, target_session uuid, correlation text)
returns boolean language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
 perform 1 from admin_users where id=operator_id and is_active and role='super_admin' for update;
 if not found then return false; end if;
 perform 1 from admin_sessions s join admin_users u on u.id=s.admin_user_id where s.id=calling_session and u.id=operator_id and s.token_version=u.token_version and s.expires_at>clock_timestamp() and s.revoked_at is null for update of s;
 if not found then return false; end if;
 update admin_sessions set revoked_at=clock_timestamp() where id=target_session and admin_user_id=operator_id and revoked_at is null;
 if not found then return false; end if;
 insert into admin_audit_events(admin_user_id,action,resource_type,resource_id,details)
 values(operator_id,'admin.session.revoked','session',target_session::text,jsonb_build_object('requestId',correlation));
 return true;
end $$;
revoke all on function public.admin_start_session(uuid,integer,uuid,timestamptz,text),public.admin_end_session(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.admin_start_session(uuid,integer,uuid,timestamptz,text),public.admin_end_session(uuid,uuid,uuid,text) to service_role;

-- AI-01A, additive to schema 11. Limits belong to the subscription row.
-- NULL and zero both deny positive budgets. No automatic expiry or reset.
alter table public.subscriptions add column ai_token_limit bigint check (ai_token_limit >= 0);
alter table public.usage_events add column ai_run jsonb;
create index usage_ai_subscription_idx on public.usage_events (startup_id,(ai_run->>'subscriptionId')) where ai_run is not null;
create unique index usage_ai_run_idx on public.usage_events ((ai_run->>'runId')) where ai_run is not null;

-- DB-03 guards ledger identity, terminal outcomes and units. Protect the
-- reservation and receipts as well, including against generic ledger updates.
create function public.guard_ai_run() returns trigger
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare
  run jsonb := new.ai_run;
  receipt jsonb := run->'receipt';
  field text;
begin
  if tg_op='UPDATE' then
    if (old.ai_run-'receipt'-'completedAt') is distinct from (run-'receipt'-'completedAt')
       or (old.ai_run is not null and old.outcome in ('confirmed','failed') and old.ai_run is distinct from run) then
      raise exception 'Immutable AI reservation' using errcode='23514';
    end if;
    foreach field in array array['inputTokens','outputTokens','totalTokens'] loop
      if old.ai_run->'receipt'->>field is not null and
         old.ai_run->'receipt'->field is distinct from receipt->field then
        raise exception 'Immutable reported tokens' using errcode='23514';
      end if;
    end loop;
  end if;
  if run is null then return new; end if;
  if new.kind<>'email_draft' or new.operation_key is null or new.units not in (0,1)
     or (new.outcome='pending' and (receipt is not null or run?'completedAt'))
     or (new.outcome<>'pending' and (receipt is null or not run?'completedAt'))
     or new.units<>(case when new.outcome='confirmed' and run->>'provider'='ollama'
                       and receipt->>'fallback'='false' then 1 else 0 end) then
    raise exception 'Invalid AI business units or receipt' using errcode='23514';
  end if;
  return new;
end $$;
create trigger ai_run_guard before insert or update on public.usage_events
for each row execute function public.guard_ai_run();

-- AI-01C begin. Existing v12 databases can apply just this CREATE OR REPLACE
-- in a transaction. No table, grant, signature or schema readiness change.
-- Cycle attribution is fixed at reservation. The token limit remains per
-- subscription ID across cycles, including all unresolved reservations.
create or replace function public.reserve_ai_run(sid uuid, actor uuid, op_key text, metadata jsonb, budget integer)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
  sub subscriptions;
  used numeric;
  run_id uuid;
  subscription_id uuid;
begin
  if sid is null or actor is null or op_key is null or length(btrim(op_key)) not between 1 and 200
     or budget is null or budget<0 or jsonb_typeof(metadata) is distinct from 'object'
     or not metadata ?& array['runId','subscriptionId','workflow','provider','model','promptVersion']
     or metadata-array['runId','subscriptionId','workflow','provider','model','promptVersion'] <> '{}'::jsonb
     or metadata->>'workflow' is distinct from 'outreach.generate'
     or jsonb_typeof(metadata->'promptVersion') is distinct from 'string'
     or length(btrim(metadata->>'promptVersion')) not between 1 and 64
     or not coalesce((metadata->>'provider'='mock' and budget=0 and metadata->'model'='null'::jsonb)
        or (metadata->>'provider'='ollama' and budget>0 and jsonb_typeof(metadata->'model')='string'
            and length(btrim(metadata->>'model')) between 1 and 100),false) then
    raise exception 'Invalid AI reservation' using errcode='22023';
  end if;
  run_id := (metadata->>'runId')::uuid;
  subscription_id := (metadata->>'subscriptionId')::uuid;
  if run_id is null or subscription_id is null or run_id='00000000-0000-0000-0000-000000000000'
     or run_id::text<>metadata->>'runId' or subscription_id::text<>metadata->>'subscriptionId' then
    raise exception 'Invalid run or subscription identifier' using errcode='22023';
  end if;
  if not exists(select from users where id=actor and startup_id=sid) then return 'denied'; end if;
  select * into sub from subscriptions where startup_id=sid order by created_at desc,id desc limit 1 for update;
  if not found or sub.id<>subscription_id or sub.status not in ('active','trialing') or
    sub.started_at>now() or sub.ends_at<=now() then return 'denied'; end if;
  if exists(select from usage_events where startup_id=sid and operation_key=op_key) then return 'duplicate'; end if;
  if budget>0 then
    if coalesce(sub.ai_token_limit,0)=0 then return 'limit'; end if;
    select coalesce(sum(case when outcome in ('pending','uncertain') or ai_run->'receipt'->>'totalTokens' is null
       then greatest((ai_run->>'reservedTokens')::bigint,
                     coalesce((ai_run->'receipt'->>'inputTokens')::bigint,0)+coalesce((ai_run->'receipt'->>'outputTokens')::bigint,0))
       else (ai_run->'receipt'->>'totalTokens')::bigint end),0)
      into used from usage_events where startup_id=sid and ai_run is not null and ai_run->>'subscriptionId'=sub.id::text;
    if used+budget>sub.ai_token_limit then return 'limit'; end if;
  end if;
  insert into usage_events(startup_id,user_id,kind,units,operation_key,outcome,ai_run)
    values(sid,actor,'email_draft',0,op_key,'pending',metadata||jsonb_build_object('reservedTokens',budget,
      'cycleStart',billing_cycle_start(sub.started_at,now())))
    on conflict do nothing;
  if not found then return 'duplicate'; end if;
  return 'reserved';
end $$;

-- AI-01C end.

create function public.finish_ai_run(sid uuid, actor uuid, op_key text, result_meta jsonb, final_state text, consumed integer)
returns void language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
  event usage_events;
  field text;
  receipt jsonb;
begin
  if final_state is null or final_state not in ('confirmed','failed','uncertain')
    or consumed is null or consumed not in (0,1) or jsonb_typeof(result_meta) is distinct from 'object'
    or not result_meta ?& array['runId','subscriptionId','inputTokens','outputTokens','totalTokens','fallback']
    or result_meta-array['runId','subscriptionId','inputTokens','outputTokens','totalTokens','fallback','latencyMs','errorCode'] <> '{}'::jsonb
    or jsonb_typeof(result_meta->'fallback') is distinct from 'boolean'
    or (result_meta?'errorCode' and (jsonb_typeof(result_meta->'errorCode')<>'string' or result_meta->>'errorCode' !~ '^AI_[A-Z_]{1,64}$')) then
    raise exception 'Invalid AI settlement' using errcode='22023';
  end if;
  foreach field in array array['inputTokens','outputTokens','totalTokens','latencyMs'] loop
    if result_meta->>field is not null and (jsonb_typeof(result_meta->field)<>'number'
        or result_meta->>field !~ '^[0-9]{1,15}$') then
      raise exception 'Invalid AI measurement' using errcode='22023';
    end if;
  end loop;
  if (result_meta->>'totalTokens')::bigint is distinct from
    ((result_meta->>'inputTokens')::bigint+(result_meta->>'outputTokens')::bigint) then
    raise exception 'Inconsistent token totals' using errcode='22023';
  end if;
  select * into event from usage_events where startup_id=sid and user_id=actor and operation_key=op_key
    and ai_run->>'runId'=result_meta->>'runId' and ai_run->>'subscriptionId'=result_meta->>'subscriptionId' for update;
  if not found then raise exception 'AI reservation identity mismatch' using errcode='22023'; end if;
  receipt := result_meta-'runId'-'subscriptionId';
  if event.ai_run->>'provider'='mock' and (receipt->>'totalTokens' is distinct from '0' or receipt->>'fallback'='true') then
    raise exception 'Invalid mock usage' using errcode='22023';
  end if;
  if event.outcome=final_state and event.units=consumed and event.ai_run->'receipt'=receipt then return; end if;
  if event.outcome not in ('pending','uncertain') or event.outcome=final_state then
    raise exception 'Conflicting AI settlement' using errcode='23514';
  end if;
  update usage_events set outcome=final_state,units=consumed,
    ai_run=ai_run||jsonb_build_object('receipt',receipt,'completedAt',clock_timestamp())
    where id=event.id;
end $$;
revoke all on function public.reserve_ai_run(uuid,uuid,text,jsonb,integer),public.finish_ai_run(uuid,uuid,text,jsonb,text,integer) from public,anon,authenticated;
grant execute on function public.reserve_ai_run(uuid,uuid,text,jsonb,integer),public.finish_ai_run(uuid,uuid,text,jsonb,text,integer) to service_role;

create or replace function public.bluecode_schema_version() returns integer
language sql stable security definer set search_path=public,pg_temp as $$ select 12 $$;

-- Serialize create/edit/approve against the same workspace as founder_save_profile.
create function public.founder_write_icp(sid uuid, actor uuid, criteria jsonb, reviewed_at timestamptz)
returns public.icps language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
  workspace startups;
  draft icps;
  cap integer;
begin
  select * into strict workspace from startups where id=sid for update;
  if not exists(select from users where id=actor and startup_id=sid) then raise no_data_found; end if;
  if not workspace.setup_complete or btrim(workspace.company_name)='' or btrim(workspace.product)=''
     or coalesce(btrim(workspace.problem_solved),'')='' then
    raise exception 'Complete Startup Setup first' using errcode='P0001';
  end if;
  select * into draft from icps where startup_id=sid order by created_at desc,id limit 1 for update;
  if criteria is null then
    if draft.id is null then raise no_data_found; end if;
    if reviewed_at is null or draft.updated_at<>reviewed_at then
      raise exception 'Criteria changed. Reload the review.' using errcode='P0001';
    end if;
  else
    draft:=jsonb_populate_record(draft,criteria - array['id','startup_id','is_approved','approved_at','updated_at','created_at']);
  end if;
  if coalesce(btrim(draft.name),'')='' or coalesce(btrim(draft.company_size),'')=''
     or coalesce(btrim(draft.geography),'')='' or coalesce(btrim(draft.pain_points),'')=''
     or coalesce(cardinality(draft.industries),0) not between 1 and 30
     or coalesce(cardinality(draft.roles),0) not between 1 and 30
     or exists(select from unnest(draft.roles||draft.industries) item where coalesce(btrim(item),'')='')
     or draft.objective is distinct from 'Book qualified discovery conversations' then
    raise exception 'Incomplete ICP criteria' using errcode='22023';
  end if;
  if criteria is null then
    if not draft.is_approved then
      update icps set is_approved=true,approved_at=now() where id=draft.id and startup_id=sid returning * into draft;
      insert into activities(startup_id,user_id,title,detail,kind) values(sid,actor,'ICP approved','Your approved ICP is now in use.','check');
    end if;
  elsif draft.id is null then
    select p.max_icps into cap from subscriptions s join plans p on p.code=s.plan_code
      where s.startup_id=sid order by s.created_at desc,s.id desc limit 1;
    if (select count(*) from icps where startup_id=sid)>=coalesce(cap,1) then
      raise exception 'ICP allowance exhausted' using errcode='P0001';
    end if;
    insert into icps(startup_id,name,industries,roles,geography,company_size,pain_points,target_company_types,objective,exclusions)
    values(sid,draft.name,draft.industries,draft.roles,draft.geography,draft.company_size,draft.pain_points,draft.target_company_types,draft.objective,coalesce(draft.exclusions,''))
    returning * into draft;
  else
    update icps set name=draft.name,industries=draft.industries,roles=draft.roles,geography=draft.geography,
      company_size=draft.company_size,pain_points=draft.pain_points,target_company_types=draft.target_company_types,
      objective=draft.objective,exclusions=coalesce(draft.exclusions,''),is_approved=false,approved_at=null
      where id=draft.id and startup_id=sid returning * into draft;
  end if;
  return draft;
end $$;
revoke all on function public.founder_write_icp(uuid,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.founder_write_icp(uuid,uuid,jsonb,timestamptz) to service_role;

create function public.guard_founder_booking() returns trigger language plpgsql
set search_path=pg_catalog,public,pg_temp as $$
begin
  if new.booking_url is distinct from old.booking_url and nullif(new.booking_url,'') is not null
     and (not new.setup_complete or not coalesce((select is_approved from icps where startup_id=new.id
       order by created_at desc,id limit 1),false)) then
    raise exception 'Approve your ICP before saving a booking link' using errcode='P0001';
  end if;
  return new;
end $$;
create trigger founder_booking_stage before update of booking_url on public.startups
for each row execute function public.guard_founder_booking();
create or replace function public.bluecode_schema_version() returns integer
language sql stable security definer set search_path=public,pg_temp as $$ select 14 $$;

-- Final HLD/LLD foundation. Fresh install only.

alter table startups add column onboarding_completed_at timestamptz,
 add column trial_offer_dismissed_at timestamptz;
alter table subscriptions add column cancelled_at timestamptz,
 add column cancel_at_period_end boolean not null default false,
 add constraint subscription_period_valid check(ends_at is not null and ends_at>started_at),
 add constraint subscription_trial_kind check(status<>'trialing' or plan_code='trial');
create unique index subscription_one_trial on subscriptions(startup_id) where plan_code='trial';
create unique index subscription_one_live on subscriptions(startup_id) where status in ('active','trialing');
alter table subscriptions add unique(id,startup_id);
create function claim_founder_trial(sid uuid, actor uuid) returns subscriptions
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare result subscriptions; w startups;
begin
 select * into strict w from startups where id=sid for update;
 if not exists(select 1 from users where id=actor and startup_id=sid) or w.status<>'active' then raise exception 'Denied'; end if;
 if w.onboarding_completed_at is null or not w.setup_complete or not exists(select 1 from icps where startup_id=sid and is_approved) then raise exception 'Complete onboarding'; end if;
 select * into result from subscriptions where startup_id=sid and plan_code='trial';
 if found then return result; end if;
 if exists(select 1 from subscriptions where startup_id=sid) then raise exception 'Trial unavailable'; end if;
 insert into subscriptions(startup_id,plan_code,status,started_at,ends_at) values(sid,'trial','trialing',now(),now()+interval '15 days') returning * into result;
 return result;
end $$;
create table founder_sessions(
 id uuid primary key default gen_random_uuid(), startup_id uuid not null, user_id uuid not null,
 refresh_digest text not null unique, created_at timestamptz not null default now(), expires_at timestamptz not null,
 revoked_at timestamptz, foreign key(user_id,startup_id) references users(id,startup_id) on delete cascade,
 check(expires_at>created_at));
create table auth_challenges(
 id uuid primary key default gen_random_uuid(), startup_id uuid not null,user_id uuid not null,
 otp_digest text not null, reset_digest text unique, attempts int not null default 0 check(attempts between 0 and 5),
 created_at timestamptz not null default now(), expires_at timestamptz not null, verified_at timestamptz,
 reset_expires_at timestamptz, consumed_at timestamptz,
 foreign key(user_id,startup_id) references users(id,startup_id) on delete cascade,check(expires_at>created_at));
create index auth_challenges_user on auth_challenges(user_id,created_at desc);
create index founder_sessions_user on founder_sessions(user_id,expires_at);
create table discovery_jobs(
 id uuid primary key default gen_random_uuid(),startup_id uuid not null,icp_id uuid not null,
 criteria_snapshot jsonb not null,request_key text not null,requested_count int not null check(requested_count in (25,50,100)),
 status text not null default 'queued' check(status in ('queued','discovering','qualifying','finding_contacts','completed','partial','paused','failed','cancelled')),
 created_at timestamptz not null default now(),finished_at timestamptz,lease_until timestamptz,last_error text,
 unique(id,startup_id),unique(startup_id,request_key),foreign key(icp_id,startup_id) references icps(id,startup_id));
create unique index discovery_one_running on discovery_jobs(startup_id,icp_id) where status in ('queued','discovering','qualifying','finding_contacts');
create table prospect_icps(
 startup_id uuid not null,prospect_id uuid not null,icp_id uuid not null,created_at timestamptz not null default now(),
 primary key(startup_id,prospect_id,icp_id),foreign key(prospect_id,startup_id) references prospects(id,startup_id) on delete cascade,
 foreign key(icp_id,startup_id) references icps(id,startup_id));
create table prospect_evaluations(
 id uuid primary key default gen_random_uuid(),startup_id uuid not null,prospect_id uuid not null,icp_id uuid not null,
 discovery_job_id uuid,criteria_snapshot jsonb not null, scoring_version text not null,prompt_version text not null,
 mode text not null check(mode in ('icp_fit_only','full')), status text not null check(status in ('unscored','fit_processing','fit_passed','fit_failed','insufficient_data','intelligence_pending','intelligence_processing','qualified','not_qualified','failed')),
 fit_score int check(fit_score between 0 and 100), final_score int check(final_score between 0 and 100),
 components jsonb not null default '{}',evidence jsonb not null default '[]',reason text,operation_key text,
 created_at timestamptz not null default now(),completed_at timestamptz,unique(id,startup_id),
 foreign key(prospect_id,startup_id) references prospects(id,startup_id) on delete cascade,
 foreign key(icp_id,startup_id) references icps(id,startup_id),foreign key(discovery_job_id,startup_id) references discovery_jobs(id,startup_id),
 foreign key(startup_id,operation_key) references usage_events(startup_id,operation_key));
create index evaluations_latest on prospect_evaluations(startup_id,prospect_id,created_at desc);
alter table campaign_templates add column name text not null default 'Default',add column settings jsonb not null default '{}',add column version int not null default 1 check(version>0),add column active boolean not null default true;
create table outreach_batches(
 id uuid primary key default gen_random_uuid(),startup_id uuid not null,user_id uuid not null,request_key text not null,
 requested_count int not null check(requested_count between 1 and 10),settings jsonb not null default '{}',
 status text not null default 'queued',created_at timestamptz not null default now(),unique(id,startup_id),unique(startup_id,request_key),
 foreign key(user_id,startup_id) references users(id,startup_id));
alter table outreach add column batch_id uuid,add column evaluation_id uuid,
 add foreign key(batch_id,startup_id) references outreach_batches(id,startup_id),
 add foreign key(evaluation_id,startup_id) references prospect_evaluations(id,startup_id);
create table outreach_draft_revisions(
 id uuid primary key default gen_random_uuid(),startup_id uuid not null,outreach_id uuid not null,
 stage smallint not null default 0 check(stage between 0 and 2),revision int not null check(revision>0),
 subject text not null,body text not null,recipient text not null,content_hash text not null,
 context_snapshot jsonb not null default '{}',settings jsonb not null default '{}',approved_by uuid,approved_at timestamptz,
 created_at timestamptz not null default now(),unique(outreach_id,stage,revision),unique(id,startup_id),
 foreign key(outreach_id,startup_id) references outreach(id,startup_id) on delete cascade,
 foreign key(approved_by,startup_id) references users(id,startup_id),check((approved_by is null)=(approved_at is null)));
create table outreach_restrictions(
 startup_id uuid not null references startups(id) on delete cascade,domain text not null,
 outreach_id uuid, state text not null check(state in ('reserved','uncertain','contacted','suppressed')),
 created_at timestamptz not null default now(),first_contacted_at timestamptz,
 primary key(startup_id,domain),check(domain=lower(btrim(domain)) and domain<>''),
 foreign key(outreach_id,startup_id) references outreach(id,startup_id) on delete set null(outreach_id));
alter table mail_messages add column draft_revision_id uuid,add column body text,add column accepted_at timestamptz,
 add column internet_message_id text,add column in_reply_to text,
 add foreign key(draft_revision_id,startup_id) references outreach_draft_revisions(id,startup_id);
create unique index mail_one_dispatch on mail_messages(startup_id) where submission in ('SENDING','DELIVERY_UNKNOWN');
create index mail_accepted_period on mail_messages(startup_id,accepted_at) where submission='SUBMITTED';
-- Disable old automatic campaign and follow-up dispatch entry points until explicit-send services replace them.
revoke execute on function claim_campaign_delivery(),claim_due_followup(),reserve_followup_message(uuid,uuid,jsonb) from service_role;
-- New tables are backend-only, consistent with the existing Supabase service-role model.
do $$ declare t text; begin
 foreach t in array array['founder_sessions','auth_challenges','discovery_jobs','prospect_icps','prospect_evaluations','outreach_batches','outreach_draft_revisions','outreach_restrictions'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
revoke all on function claim_founder_trial(uuid,uuid) from public,anon,authenticated;
grant execute on function claim_founder_trial(uuid,uuid) to service_role;

-- Disable obsolete automatic dispatch functions completely.
drop function public.claim_campaign_delivery();
drop function public.claim_due_followup();
drop function public.reserve_followup_message(uuid,uuid,jsonb);
-- Completion is persisted once, and is not reset by subsequent ICP edits.
create function public.complete_founder_onboarding(sid uuid, actor uuid) returns timestamptz
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare w startups;
begin
 select * into strict w from startups where id=sid for update;
 if not exists(select 1 from users where id=actor and startup_id=sid) or w.status<>'active' then raise exception 'Denied'; end if;
 if w.onboarding_completed_at is not null then return w.onboarding_completed_at; end if;
 if not w.setup_complete or nullif(btrim(w.booking_url),'') is null or not exists(select 1 from icps where startup_id=sid and is_approved) then raise exception 'Complete onboarding'; end if;
 update startups set onboarding_completed_at=now() where id=sid returning onboarding_completed_at into w.onboarding_completed_at;
 return w.onboarding_completed_at;
end $$;
-- Backend-only application objects; no direct browser database access.
do $$ declare obj record; begin
 for obj in select tablename from pg_tables where schemaname='public' loop
  execute format('alter table public.%I enable row level security',obj.tablename);
  execute format('revoke all on public.%I from public,anon,authenticated',obj.tablename);
  execute format('grant select,insert,update,delete on public.%I to service_role',obj.tablename);
 end loop;
end $$;
revoke all on all functions in schema public from public,anon,authenticated;
revoke all on all tables in schema public from public,anon,authenticated;
revoke all on all sequences in schema public from public,anon,authenticated;
grant usage,select on all sequences in schema public to service_role;
grant execute on function public.complete_founder_onboarding(uuid,uuid) to service_role;
create or replace function public.bluecode_schema_version() returns integer
language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 15 $$;
commit;

-- BC07 accounting foundation: apply once to schema 15, or as part of fresh schema.
begin;
do $$ begin if public.bluecode_schema_version()<>15 then raise exception 'Expected schema 15'; end if; end $$;
alter table public.usage_events add column subscription_id uuid,
 add column allowance_category text check(allowance_category in ('prospects','qualified','dm','initial','first','second','ai')),
 add column reserved_units integer check(reserved_units>=0), add column reserved_cost numeric(10,2) check(reserved_cost>=0 and reserved_cost<>'NaN'::numeric),
 add foreign key(subscription_id,startup_id) references public.subscriptions(id,startup_id),
 add constraint allowance_metadata check(allowance_category is null or (subscription_id is not null and operation_key is not null and reserved_units is not null and reserved_cost is not null));
create index allowance_period_idx on public.usage_events(startup_id,subscription_id,allowance_category);
create function public.reserve_allowance(sid uuid, actor uuid, op text, category text, amount integer, estimate numeric) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; p plans; used bigint; emails bigint; costs numeric; unknowns bigint; cap integer; k text;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 if op is null or length(btrim(op)) not between 1 and 200 or amount is null or amount<0 or estimate is null or estimate<0 or estimate>99999999.99 or estimate<>round(estimate,2) or category is null or category not in ('prospects','qualified','dm','initial','first','second','ai') or (category='ai' and amount<>0) or (category<>'ai' and amount=0) then raise exception 'Invalid reservation' using errcode='22023'; end if;
 if exists(select 1 from usage_events where startup_id=sid and operation_key=op) then return 'duplicate'; end if;
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for update;
 if not found then return 'SUBSCRIPTION_REQUIRED'; end if;
 select * into strict p from plans where code=sub.plan_code;
 cap:=case category when 'prospects' then p.max_prospects when 'qualified' then p.max_qualified_leads when 'dm' then p.max_dm_searches when 'initial' then p.max_initial_emails when 'first' then p.max_first_follow_ups when 'second' then p.max_second_follow_ups else 0 end;
 select coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end) filter(where allowance_category=category),0),
 coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end) filter(where allowance_category in ('initial','first','second')),0),
 coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0)) else cost_inr end),0),
 count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)
 into used,emails,costs,unknowns from usage_events where startup_id=sid and subscription_id=sub.id;
 if used+amount>cap or (category in ('initial','first','second') and emails+amount>p.max_emails) then return 'ALLOWANCE_EXHAUSTED'; end if;
 if unknowns>0 or costs+estimate>p.api_cost_cap_inr then return 'SERVICE_LIMIT_REACHED'; end if;
 k:=case category when 'prospects' then 'ai_prospect' when 'qualified' then 'ai_evaluation' when 'dm' then 'dm_search' when 'initial' then 'email_sent' when 'ai' then 'email_draft' else 'follow_up' end;
 insert into usage_events(startup_id,user_id,kind,units,operation_key,outcome,subscription_id,allowance_category,reserved_units,reserved_cost) values(sid,actor,k,0,op,'pending',sub.id,category,amount,estimate);
 return 'reserved';
end $$;
create function public.settle_allowance(sid uuid, actor uuid, op text, final_state text, consumed integer, actual numeric) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare e usage_events;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 select * into strict e from usage_events where startup_id=sid and operation_key=op and allowance_category is not null for update;
 if final_state is null or final_state not in ('confirmed','failed','uncertain') or consumed is null or consumed<0 or consumed>e.reserved_units or (final_state<>'confirmed' and consumed<>0) or (actual is not null and (actual<0 or actual>99999999.99 or actual<>round(actual,2))) then raise exception 'Invalid settlement' using errcode='22023'; end if;
 if e.outcome in ('confirmed','failed') then
 if e.outcome=final_state and e.units=consumed and e.cost_inr is not distinct from actual then return 'duplicate'; end if;
 if e.outcome=final_state and e.units=consumed and e.cost_inr is null and actual is not null then update usage_events set cost_inr=actual where id=e.id; return 'reconciled'; end if;
 raise exception 'Already settled' using errcode='23514'; end if;
 update usage_events set outcome=final_state,units=consumed,cost_inr=actual where id=e.id;
 return 'settled';
end $$;
create function public.founder_allowance_usage(sid uuid, actor uuid) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; p plans; result jsonb;
begin
 if not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=now() and ends_at>now();
 if not found then return jsonb_build_object('active',false,'categories','[]'::jsonb); end if;
 select * into strict p from plans where code=sub.plan_code;
 select jsonb_agg(jsonb_build_object('category',c.name,'limit',c.cap,'consumed',u.used,'reserved',u.held,'remaining',greatest(0,c.cap-u.used-u.held)) order by c.name) into result
 from (values ('prospects',p.max_prospects),('qualified',p.max_qualified_leads),('dm',p.max_dm_searches),('initial',p.max_initial_emails),('first',p.max_first_follow_ups),('second',p.max_second_follow_ups),('emails',p.max_emails)) c(name,cap)
 cross join lateral (select coalesce(sum(units),0) used,coalesce(sum(reserved_units) filter(where outcome in ('pending','uncertain')),0) held from usage_events where startup_id=sid and subscription_id=sub.id and (allowance_category=c.name or (c.name='emails' and allowance_category in ('initial','first','second')))) u;
 return jsonb_build_object('active',true,'periodStart',sub.started_at,'periodEnd',sub.ends_at,'categories',result);
end $$;
revoke all on function public.reserve_allowance(uuid,uuid,text,text,integer,numeric),public.settle_allowance(uuid,uuid,text,text,integer,numeric),public.founder_allowance_usage(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_allowance(uuid,uuid,text,text,integer,numeric),public.settle_allowance(uuid,uuid,text,text,integer,numeric),public.founder_allowance_usage(uuid,uuid) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 16 $$;
commit;

begin;
do $$ begin if public.bluecode_schema_version()<>16 then raise exception 'Expected schema 16'; end if; end $$;
create function public.founder_manage_icp(sid uuid, actor uuid, target uuid, criteria jsonb, reviewed_at timestamptz)
returns public.icps language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
  workspace startups;
  draft icps;
  cap integer;
begin
  select * into strict workspace from startups where id=sid for update;
  if not exists(select from users where id=actor and startup_id=sid) then raise no_data_found; end if;
  if not workspace.setup_complete or btrim(workspace.company_name)='' or btrim(workspace.product)=''
     or coalesce(btrim(workspace.problem_solved),'')='' then
    raise exception 'Complete Startup Setup first' using errcode='P0001';
  end if;
  select * into draft from icps where startup_id=sid and id=target for update;
  if target is not null and draft.id is null then raise no_data_found; end if;
  if criteria is null then
    if draft.id is null then raise no_data_found; end if;
    if reviewed_at is null or draft.updated_at<>reviewed_at then
      raise exception 'Criteria changed. Reload the review.' using errcode='P0001';
    end if;
  else
    if target is not null and (reviewed_at is null or draft.updated_at<>reviewed_at) then raise exception 'Criteria changed. Reload the review.'; end if;
    draft:=jsonb_populate_record(draft,criteria - array['id','startup_id','is_approved','approved_at','updated_at','created_at']);
  end if;
  if coalesce(btrim(draft.name),'')='' or coalesce(btrim(draft.company_size),'')=''
     or coalesce(btrim(draft.geography),'')='' or coalesce(btrim(draft.pain_points),'')=''
     or coalesce(cardinality(draft.industries),0) not between 1 and 30
     or coalesce(cardinality(draft.roles),0) not between 1 and 30
     or exists(select from unnest(draft.roles||draft.industries) item where coalesce(btrim(item),'')='')
     or draft.objective is distinct from 'Book qualified discovery conversations' then
    raise exception 'Incomplete ICP criteria' using errcode='22023';
  end if;
  if criteria is null then
    if not draft.is_approved then
      update icps set is_approved=true,approved_at=now() where id=draft.id and startup_id=sid returning * into draft;
      insert into activities(startup_id,user_id,title,detail,kind) values(sid,actor,'ICP approved','Your approved ICP is now in use.','check');
    end if;
  elsif draft.id is null then
    select p.max_icps into cap from subscriptions s join plans p on p.code=s.plan_code
      where s.startup_id=sid and s.status in ('active','trialing') and s.started_at<=now() and s.ends_at>now();
    if cap is null and exists(select 1 from subscriptions where startup_id=sid) then raise exception 'Active subscription required'; end if;
    if (select count(*) from icps where startup_id=sid)>=coalesce(cap,1) then
      raise exception 'ICP allowance exhausted' using errcode='P0001';
    end if;
    insert into icps(startup_id,name,industries,roles,geography,company_size,pain_points,target_company_types,objective,exclusions)
    values(sid,draft.name,draft.industries,draft.roles,draft.geography,draft.company_size,draft.pain_points,draft.target_company_types,draft.objective,coalesce(draft.exclusions,''))
    returning * into draft;
  else
    update icps set name=draft.name,industries=draft.industries,roles=draft.roles,geography=draft.geography,
      company_size=draft.company_size,pain_points=draft.pain_points,target_company_types=draft.target_company_types,
      objective=draft.objective,exclusions=coalesce(draft.exclusions,''),is_approved=false,approved_at=null
      where id=draft.id and startup_id=sid returning * into draft;
  end if;
  return draft;
end $$;
revoke all on function public.founder_manage_icp(uuid,uuid,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.founder_manage_icp(uuid,uuid,uuid,jsonb,timestamptz) to service_role;
create function public.cancel_founder_trial(sid uuid, actor uuid) returns subscriptions
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare result subscriptions; t timestamptz;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 t:=clock_timestamp();
 update subscriptions set status='cancelled',cancelled_at=t,ends_at=greatest(t,started_at+interval '1 microsecond') where startup_id=sid and plan_code='trial' and status='trialing' and ends_at>t returning * into result;
 if not found then raise exception 'No cancellable trial'; end if;
 return result;
end $$;
revoke all on function public.cancel_founder_trial(uuid,uuid) from public,anon,authenticated;
grant execute on function public.cancel_founder_trial(uuid,uuid) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 17 $$;
commit;

begin;
do $$ begin if public.bluecode_schema_version()<>17 then raise exception 'Expected schema 17'; end if; end $$;
alter table public.usage_events add column runtime_ai jsonb;
alter table public.usage_events add constraint runtime_ai_category check(runtime_ai is null or (allowance_category is not distinct from 'ai' and jsonb_typeof(runtime_ai)='object'));
create function public.reserve_ai_execution(sid uuid, actor uuid, op text, workflow text, version text, model text) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare result text;
begin
 if workflow is null or workflow not in ('intelligence.icp_fit','outreach.generate') or version is null or length(version) not between 1 and 64 or model is null or length(model) not between 1 and 100 then raise exception 'Invalid AI metadata' using errcode='22023'; end if;
 result:=reserve_allowance(sid,actor,op,'ai',0,0);
 if result='reserved' then
 update usage_events set runtime_ai=jsonb_build_object('workflow',workflow,'promptVersion',version,'provider','ollama','model',model) where startup_id=sid and operation_key=op;
 end if;
 return result;
end $$;
create function public.settle_ai_execution(sid uuid, actor uuid, op text, final_state text, receipt jsonb) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare e usage_events; result text; field text; v numeric;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 select * into strict e from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and runtime_ai is not null for update;
 if final_state is null or final_state not in ('confirmed','failed','uncertain') or jsonb_typeof(receipt) is distinct from 'object' or not receipt ?& array['inputTokens','outputTokens','totalTokens','latencyMs'] or receipt-array['inputTokens','outputTokens','totalTokens','latencyMs'] <> '{}'::jsonb then raise exception 'Invalid AI receipt' using errcode='22023'; end if;
 foreach field in array array['inputTokens','outputTokens','totalTokens','latencyMs'] loop
 if jsonb_typeof(receipt->field) not in ('number','null') then raise exception 'Invalid AI receipt'; end if;
 v:=(receipt->>field)::numeric;
 if v<0 or v>9007199254740991 or (field<>'latencyMs' and v<>trunc(v)) then raise exception 'Invalid AI receipt'; end if;
 end loop;
 if (receipt->>'totalTokens')::numeric is distinct from ((receipt->>'inputTokens')::numeric+(receipt->>'outputTokens')::numeric) then raise exception 'Invalid token total'; end if;
 if e.outcome in ('confirmed','failed') and e.runtime_ai->'receipt' is distinct from receipt then raise exception 'Receipt already settled' using errcode='23514'; end if;
 result:=settle_allowance(sid,actor,op,final_state,0,0);
 if result='settled' then update usage_events set runtime_ai=runtime_ai||jsonb_build_object('receipt',receipt) where id=e.id; end if;
 return result;
end $$;
revoke all on function public.reserve_ai_execution(uuid,uuid,text,text,text,text),public.settle_ai_execution(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_ai_execution(uuid,uuid,text,text,text,text),public.settle_ai_execution(uuid,uuid,text,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 18 $$;
commit;

begin;
do $$ begin if public.bluecode_schema_version()<>18 then raise exception 'Expected schema 18'; end if; end $$;
alter table public.prospect_evaluations add column request_key text, add column icp_revision timestamptz, add column confidence numeric check(confidence between 0 and 100), add column exact_fit_score numeric check(exact_fit_score between 0 and 100), add column trigger_score numeric, add column buying_score numeric, add column intent_score numeric;
create unique index evaluation_request_key on public.prospect_evaluations(startup_id,request_key) where request_key is not null;
create function public.begin_fit_evaluation(sid uuid, actor uuid, pid uuid, iid uuid, job uuid, revision timestamptz, req text, snapshot jsonb) returns uuid language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare eid uuid;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if not exists(select 1 from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if not exists(select 1 from icps where id=iid and startup_id=sid and is_approved and approved_at=revision) or not exists(select 1 from prospect_icps where startup_id=sid and prospect_id=pid and icp_id=iid) or (job is not null and not exists(select 1 from discovery_jobs where id=job and startup_id=sid and icp_id=iid)) then raise exception 'Invalid evaluation context'; end if;
 if req is null or length(req) not between 1 and 120 or jsonb_typeof(snapshot) is distinct from 'object' then raise exception 'Invalid request'; end if;
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,icp_revision) values(sid,pid,iid,job,snapshot,'1','1','icp_fit_only','fit_processing',req,revision) returning id into eid;
 return eid;
end $$;
create function public.finish_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb) returns text language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 s:=result->>'status'; fit:=(result->>'fitScore')::numeric; op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed') or (s='fit_passed' and (fit is null or fit<70 or fit>100)) or (s='fit_failed' and fit>=70) or (s in ('insufficient_data','failed') and fit is not null) then raise exception 'Invalid result'; end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 if not exists(select 1 from icps where id=e.icp_id and startup_id=sid and is_approved and approved_at=e.icp_revision) then s:='failed'; fit:=null; end if;
 if s='fit_passed' then
 q:='qualified:'||e.prospect_id::text;
 if not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r<>'reserved' then return r; end if;
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 s:='qualified';
 end if;
 update prospect_evaluations set status=s,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return s;
end $$;
revoke all on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,timestamptz,text,jsonb),public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,timestamptz,text,jsonb),public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 19 $$;
commit;

begin;
do $$ begin if public.bluecode_schema_version()<>19 then raise exception 'Expected schema 19'; end if; end $$;
alter table public.prospect_evaluations add column qualification_blocked_reason text;
create or replace function public.finish_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb) returns text language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text; blocked text; current_cycle uuid;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 s:=result->>'status'; fit:=(result->>'fitScore')::numeric; op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed') or (s='fit_passed' and (fit is null or fit<70 or fit>100)) or (s='fit_failed' and fit>=70) or (s in ('insufficient_data','failed') and fit is not null) then raise exception 'Invalid result'; end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 if not exists(select 1 from icps where id=e.icp_id and startup_id=sid and is_approved and approved_at=e.icp_revision) then s:='failed'; fit:=null; end if;
 if s='fit_passed' then
 select id into current_cycle from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp();
 q:='qualified:'||e.prospect_id::text;
 if current_cycle is null then blocked:='SUBSCRIPTION_REQUIRED';
 elsif exists(select 1 from usage_events where startup_id=sid and operation_key=q and subscription_id is distinct from current_cycle) then blocked:='REQUALIFICATION_POLICY_UNRESOLVED';
 elsif not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1 and subscription_id=current_cycle) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r<>'reserved' then blocked:=r; else
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 end if;
 if blocked is null then s:='qualified'; end if;
 end if;
 update prospect_evaluations set status=s,qualification_blocked_reason=blocked,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return coalesce(blocked,s);
end $$;
revoke all on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 20 $$;
commit;

-- BC-03 Sprint 3A.2: atomic persisted snapshot and logical reservation.
begin;
do $$ begin if public.bluecode_schema_version()<>20 then raise exception 'Expected schema 20'; end if; end $$;
drop function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,timestamptz,text,jsonb);
create function public.begin_fit_evaluation(sid uuid, actor uuid, pid uuid, iid uuid, job uuid, req text) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare w startups; p prospects; i icps; eid uuid; snapshot jsonb; blocked text; offering text;
begin
 select * into w from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if not exists(select 1 from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select * into i from icps where id=iid and startup_id=sid and is_approved and approved_at is not null for share;
 if not found then raise exception 'Invalid evaluation context'; end if;
 select * into p from prospects where id=pid and startup_id=sid and (data_expires_at is null or data_expires_at>clock_timestamp()) for share;
 if not found or not exists(select 1 from prospect_icps where startup_id=sid and prospect_id=pid and icp_id=iid) or (job is not null and not exists(select 1 from discovery_jobs where id=job and startup_id=sid and icp_id=iid)) then raise exception 'Invalid evaluation context'; end if;
 if req is null or length(btrim(req)) not between 1 and 120 or length(req)>120 then raise exception 'Invalid request'; end if;
 if exists(select 1 from prospect_evaluations where startup_id=sid and (request_key=req or (prospect_id=pid and icp_id=iid and icp_revision=i.approved_at and scoring_version='1' and prompt_version='1' and mode='icp_fit_only'))) then raise exception 'Duplicate evaluation'; end if;
 offering:=concat_ws(E'\n',nullif(btrim(w.product),''),nullif(btrim(w.problem_solved),''));
 if nullif(btrim(i.exclusions),'') is not null then blocked:='UNMAPPED_EXCLUSIONS';
 elsif nullif(btrim(w.product),'') is null or nullif(btrim(w.problem_solved),'') is null or length(offering)>600 then blocked:='INCOMPLETE_OFFERING';
 elsif cardinality(i.industries)>10 or exists(select 1 from unnest(i.industries) v where v is null or length(btrim(v)) not between 1 and 200) or length(coalesce(i.target_company_types,''))>200 or length(coalesce(p.description,''))>1200 then blocked:='UNMAPPED_EVIDENCE'; end if;
 snapshot:=jsonb_build_object('criteria',jsonb_build_object('industry',to_jsonb(i.industries),'geography',jsonb_build_array(btrim(i.geography)),'size',jsonb_build_array(btrim(i.company_size)),'type',case when nullif(btrim(i.target_company_types),'') is null then '[]'::jsonb else jsonb_build_array(btrim(i.target_company_types)) end),
 'company',jsonb_build_object('industry',nullif(btrim(p.industry),''),'geography',nullif(btrim(p.location),''),'size',nullif(btrim(p.company_size),''),'type',null,'description',case when length(p.description)<=1200 then nullif(btrim(p.description),'') end),
 'offering',offering,'exclusions',jsonb_build_object('industry','[]'::jsonb,'geography','[]'::jsonb,'size','[]'::jsonb,'type','[]'::jsonb));
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,icp_revision)
 values(sid,pid,iid,job,snapshot||jsonb_build_object('mappingBlockedReason',blocked),'1','1','icp_fit_only','fit_processing',req,i.approved_at) returning id into eid;
 return jsonb_build_object('evaluationId',eid,'input',snapshot,'blockedReason',blocked);
end $$;
revoke all on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) to service_role;
create or replace function public.finish_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb) returns text language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text; blocked text; current_cycle uuid;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 if e.criteria_snapshot->>'mappingBlockedReason' is not null and result->>'status' is distinct from 'insufficient_data' then raise exception 'Snapshot mapping blocked'; end if;
 s:=result->>'status'; fit:=(result->>'fitScore')::numeric; op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed') or (s='fit_passed' and (fit is null or fit<70 or fit>100)) or (s='fit_failed' and fit>=70) or (s in ('insufficient_data','failed') and fit is not null) then raise exception 'Invalid result'; end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 if not exists(select 1 from icps where id=e.icp_id and startup_id=sid and is_approved and approved_at=e.icp_revision) then s:='failed'; fit:=null; end if;
 if s='fit_passed' then
 select id into current_cycle from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp();
 q:='qualified:'||e.prospect_id::text;
 if current_cycle is null then blocked:='SUBSCRIPTION_REQUIRED';
 elsif exists(select 1 from usage_events where startup_id=sid and operation_key=q and subscription_id is distinct from current_cycle) then blocked:='REQUALIFICATION_POLICY_UNRESOLVED';
 elsif not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1 and subscription_id=current_cycle) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r<>'reserved' then blocked:=r; else
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 end if;
 if blocked is null then s:='qualified'; end if;
 end if;
 update prospect_evaluations set status=s,qualification_blocked_reason=blocked,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return coalesce(blocked,s);
end $$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 21 $$;
commit;

-- BC-03 Sprint 3A.3. Apply once to schema 21 after review.
begin;
set local search_path = pg_catalog, public, pg_temp;
do $$
begin
 if public.bluecode_schema_version() is distinct from 21 then
   raise exception 'Expected schema 21';
 end if;
 if to_regprocedure('public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text)') is null
    or to_regprocedure('public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,timestamptz,text,jsonb)') is not null
    or to_regprocedure('public.finish_fit_evaluation(uuid,uuid,uuid,jsonb)') is null
    or to_regprocedure('public.reserve_ai_execution(uuid,uuid,text,text,text,text)') is null
    or not exists (select from pg_trigger where tgrelid='public.icps'::regclass
                   and tgname='trg_icps_upd' and tgfoid='public.set_updated_at()'::regprocedure
                   and tgenabled in ('O','A')) then
   raise exception 'Expected schema 21 qualification functions and ICP timestamp trigger';
 end if;
end $$;

-- trg_icps_upd uses transaction time. Distinct writes in the same transaction
-- must not share a reviewed revision. This trigger runs after it by name.
create function public.advance_icp_revision() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
begin
 new.updated_at := old.updated_at + interval '1 microsecond';
 if new.is_approved and not old.is_approved and new.approved_at = now() then
   new.approved_at := new.updated_at;
 end if;
 return new;
end $$;
revoke all on function public.advance_icp_revision() from public,anon,authenticated;
create trigger trg_icps_upd_revision before update on public.icps
 for each row when (new.updated_at <= old.updated_at) execute function public.advance_icp_revision();

create or replace function public.begin_fit_evaluation(sid uuid, actor uuid, pid uuid, iid uuid, job uuid, req text) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare w startups; p prospects; i icps; eid uuid; snapshot jsonb; blocked text; offering text;
begin
 select * into w from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if not exists(select 1 from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 -- BC-02 has no authoritative persisted job revision contract yet.
 if job is not null then raise exception 'Invalid evaluation context'; end if;
 select * into i from icps where id=iid and startup_id=sid
   and is_approved and approved_at=updated_at for share;
 if not found then raise exception 'Invalid evaluation context'; end if;
 select * into p from prospects where id=pid and startup_id=sid and (data_expires_at is null or data_expires_at>clock_timestamp()) for share;
 if not found or not exists(select 1 from prospect_icps where startup_id=sid and prospect_id=pid and icp_id=iid) then raise exception 'Invalid evaluation context'; end if;
 if req is null or length(btrim(req)) not between 1 and 120 or length(req)>120 then raise exception 'Invalid request'; end if;
 if exists(select 1 from prospect_evaluations where startup_id=sid and (request_key=req or (prospect_id=pid and icp_id=iid and icp_revision=i.approved_at and scoring_version='1' and prompt_version='1' and mode='icp_fit_only'))) then raise exception 'Duplicate evaluation'; end if;
 offering:=concat_ws(E'\n',nullif(btrim(w.product),''),nullif(btrim(w.problem_solved),''));
 if nullif(btrim(i.exclusions),'') is not null then blocked:='UNMAPPED_EXCLUSIONS';
 elsif nullif(btrim(w.product),'') is null or nullif(btrim(w.problem_solved),'') is null or length(offering)>600 then blocked:='INCOMPLETE_OFFERING';
 elsif cardinality(i.industries)>10 or exists(select 1 from unnest(i.industries) v where v is null or length(btrim(v)) not between 1 and 200) or length(coalesce(i.target_company_types,''))>200 or length(coalesce(p.description,''))>1200 then blocked:='UNMAPPED_EVIDENCE'; end if;
 snapshot:=jsonb_build_object('criteria',jsonb_build_object('industry',to_jsonb(i.industries),'geography',jsonb_build_array(btrim(i.geography)),'size',jsonb_build_array(btrim(i.company_size)),'type',case when nullif(btrim(i.target_company_types),'') is null then '[]'::jsonb else jsonb_build_array(btrim(i.target_company_types)) end),
 'company',jsonb_build_object('industry',nullif(btrim(p.industry),''),'geography',nullif(btrim(p.location),''),'size',nullif(btrim(p.company_size),''),'type',null,'description',case when length(p.description)<=1200 then nullif(btrim(p.description),'') end),
 'offering',offering,'exclusions',jsonb_build_object('industry','[]'::jsonb,'geography','[]'::jsonb,'size','[]'::jsonb,'type','[]'::jsonb));
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,icp_revision)
 values(sid,pid,iid,job,snapshot||jsonb_build_object('mappingBlockedReason',blocked),'1','1','icp_fit_only','fit_processing',req,i.approved_at) returning id into eid;
 return jsonb_build_object('evaluationId',eid,'input',snapshot,'blockedReason',blocked);
end $$;
revoke all on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) to service_role;

create or replace function public.reserve_ai_execution(sid uuid, actor uuid, op text, workflow text, version text, model text) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare result text;
begin
 if workflow is null or workflow not in ('intelligence.icp_fit','outreach.generate') or version is null or length(version) not between 1 and 64 or model is null or length(model) not between 1 and 100 then raise exception 'Invalid AI metadata' using errcode='22023'; end if;
 -- Recheck under the same workspace lock immediately before reserving fit usage.
 if workflow='intelligence.icp_fit' then
   perform 1 from startups where id=sid for update;
   perform 1 from prospect_evaluations e join icps i on i.startup_id=e.startup_id and i.id=e.icp_id
    where e.startup_id=sid and e.id=substring(op from 5)::uuid and op='fit:'||e.id::text
      and e.status='fit_processing' and e.request_key is not null and e.discovery_job_id is null
      and e.prompt_version=version and e.mode='icp_fit_only'
      and e.criteria_snapshot->'mappingBlockedReason'='null'::jsonb
      and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is not null
      and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
    for share of i,e;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 result:=reserve_allowance(sid,actor,op,'ai',0,0);
 if result='reserved' then
 update usage_events set runtime_ai=jsonb_build_object('workflow',workflow,'promptVersion',version,'provider','ollama','model',model) where startup_id=sid and operation_key=op;
 end if;
 return result;
end $$;

create or replace function public.finish_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb) returns text language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text; blocked text; current_cycle uuid;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 if e.discovery_job_id is not null or not (e.criteria_snapshot ? 'mappingBlockedReason') then
   raise exception 'Invalid evaluation context';
 end if;
 if e.criteria_snapshot->>'mappingBlockedReason' is not null and result->>'status' is distinct from 'insufficient_data' then raise exception 'Snapshot mapping blocked'; end if;
 s:=result->>'status'; fit:=(result->>'fitScore')::numeric; op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed') or (s='fit_passed' and (fit is null or fit<70 or fit>100)) or (s='fit_failed' and fit>=70) or (s in ('insufficient_data','failed') and fit is not null) then raise exception 'Invalid result'; end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is null then
   raise exception 'Missing company type evidence';
 end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 perform 1 from icps where id=e.icp_id and startup_id=sid and is_approved
   and approved_at=updated_at and approved_at=e.icp_revision for share;
 if not found then s:='failed'; fit:=null; end if;
 if s='fit_passed' then
 select id into current_cycle from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp();
 q:='qualified:'||e.prospect_id::text;
 if current_cycle is null then blocked:='SUBSCRIPTION_REQUIRED';
 elsif exists(select 1 from usage_events where startup_id=sid and operation_key=q and subscription_id is distinct from current_cycle) then blocked:='REQUALIFICATION_POLICY_UNRESOLVED';
 elsif not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1 and subscription_id=current_cycle) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r<>'reserved' then blocked:=r; else
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 end if;
 if blocked is null then s:='qualified'; end if;
 end if;
 update prospect_evaluations set status=s,qualification_blocked_reason=blocked,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return coalesce(blocked,s);
end $$;
revoke all on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb),public.reserve_ai_execution(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb),public.reserve_ai_execution(uuid,uuid,text,text,text,text) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 22 $$;
commit;

-- BC-03 Sprint 3A.3 review. Existing evaluations are untouched by this upgrade.
begin;
set local search_path = pg_catalog, public, pg_temp;
do $$
begin
 if public.bluecode_schema_version() is distinct from 22 then
   raise exception 'Expected schema 22';
 end if;
 if to_regprocedure('public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text)') is null
    or to_regprocedure('public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,timestamptz,text,jsonb)') is not null
    or to_regprocedure('public.finish_fit_evaluation(uuid,uuid,uuid,jsonb)') is null
    or to_regprocedure('public.reserve_ai_execution(uuid,uuid,text,text,text,text)') is null
    or not exists (select from pg_trigger where tgrelid='public.icps'::regclass
                   and tgname='trg_icps_upd_revision' and tgfoid='public.advance_icp_revision()'::regprocedure
                   and tgenabled in ('O','A')) then
   raise exception 'Expected schema 22 qualification functions and ICP revision trigger';
 end if;
end $$;

create or replace function public.finish_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text; blocked text; current_cycle uuid;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 if e.discovery_job_id is not null or not (e.criteria_snapshot ? 'mappingBlockedReason') then
   raise exception 'Invalid evaluation context';
 end if;
 if e.criteria_snapshot->>'mappingBlockedReason' is not null and result->>'status' is distinct from 'insufficient_data' then raise exception 'Snapshot mapping blocked'; end if;
 s:=result->>'status';
 op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed')
    or not (result ? 'fitScore') or jsonb_typeof(result->'fitScore') not in ('number','null')
    or jsonb_typeof(result->'confidence') not in ('number','null')
    or jsonb_typeof(result->'components') <> 'object' then
   raise exception 'Invalid result';
 end if;
 fit:=(result->>'fitScore')::numeric;
 if fit not between 0 and 100 or (result->>'confidence')::numeric not between 0 and 100
    or (fit is null and result->>'confidence' is not null)
    or (s='fit_passed' and (fit is null or fit<70))
    or (s='fit_failed' and fit>=70)
    or (s in ('insufficient_data','failed') and fit is not null)
    or (fit is null and result #>> '{components,relevance}' is not null)
    or exists (select from jsonb_each(result->'components') c
               where case jsonb_typeof(c.value)
                 when 'null' then false
                 when 'number' then c.value::numeric not between 0 and 100
                 else true end) then
   raise exception 'Invalid result';
 end if;

 -- Only a confirmed, deterministic exclusion can fail fit without a score.
 if s='fit_failed' and fit is null then
   if result->>'reason' is distinct from 'confirmed_exclusion' or result->>'aiReceipt' is not null
      or jsonb_typeof(result->'excluded') is distinct from 'array' then
     raise exception 'Invalid exclusion';
   end if;
   if jsonb_array_length(result->'excluded')=0 or exists (
     select from jsonb_array_elements_text(result->'excluded') as x(field)
     where field is null or field not in ('industry','geography','size','type')
        or not exists (
          select from jsonb_array_elements_text(e.criteria_snapshot->'exclusions'->field) as v(label)
          where lower(normalize(btrim(label),NFKC)) =
                lower(normalize(btrim(e.criteria_snapshot->'company'->>field),NFKC))
        )
   ) then raise exception 'Invalid exclusion'; end if;
 elsif result ? 'excluded' or result->>'reason'='confirmed_exclusion' then
   raise exception 'Invalid exclusion';
 end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is null then
   raise exception 'Missing company type evidence';
 end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 perform 1 from icps where id=e.icp_id and startup_id=sid and is_approved
   and approved_at=updated_at and approved_at=e.icp_revision for share;
 if not found then
   -- Keep the original input and accounting link. Never publish stale model output.
   update prospect_evaluations
      set status='failed', reason='STALE_ICP_REVISION', qualification_blocked_reason=null,
          fit_score=null, exact_fit_score=null, final_score=null, confidence=null,
          components='{}', evidence='[]', operation_key=coalesce(op,e.operation_key),
          completed_at=clock_timestamp()
    where id=eid and startup_id=sid;
   return 'failed';
 end if;
 if s='fit_passed' then
 select id into current_cycle from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp();
 q:='qualified:'||e.prospect_id::text;
 if current_cycle is null then blocked:='SUBSCRIPTION_REQUIRED';
 elsif exists(select 1 from usage_events where startup_id=sid and operation_key=q and subscription_id is distinct from current_cycle) then blocked:='REQUALIFICATION_POLICY_UNRESOLVED';
 elsif not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1 and subscription_id=current_cycle) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r<>'reserved' then blocked:=r; else
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 end if;
 if blocked is null then s:='qualified'; end if;
 end if;
 update prospect_evaluations set status=s,qualification_blocked_reason=blocked,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return coalesce(blocked,s);
end $$;
revoke all on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 23 $$;
commit;

-- BC-02. Legacy jobs without a verified snapshot remain inert.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if bluecode_schema_version() is distinct from 23 then raise exception 'Expected schema 23'; end if;
end $$;

alter table discovery_jobs
 add column founder_id uuid, add column revision timestamptz,
 add column effective_count integer check(effective_count between 1 and requested_count),
 add column lease_token uuid, add column attempts integer not null default 0,
 add column page_offset integer not null default 0,
 add column pending_op text, add column pending_pid uuid,
 add column retry_at timestamptz, add column stopped boolean not null default false;
alter table hunter_requests add column discovery_op text, add column credit_unit text;
create unique index hunter_attempt_once on hunter_requests(startup_id,discovery_op) where discovery_op is not null;
alter table decision_makers add column linkedin_url text;

create table public.discovery_items(
 startup_id uuid not null, job_id uuid not null, prospect_id uuid not null,
 observed_at timestamptz not null default clock_timestamp(), company_type text, observation jsonb not null,
 contact_ids uuid[] not null default '{}', preferred_id uuid,
 dm_done boolean not null default false, issue text,
 primary key(job_id,prospect_id),
 foreign key(job_id,startup_id) references discovery_jobs(id,startup_id) on delete cascade,
 foreign key(prospect_id,startup_id) references prospects(id,startup_id) on delete cascade
);
alter table discovery_items enable row level security;
revoke all on discovery_items from public,anon,authenticated,service_role;
grant select,insert,update(dm_done,issue,contact_ids,preferred_id) on discovery_items to service_role;

create function public.guard_discovery_snapshot() returns trigger language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
 if (old.startup_id,old.founder_id,old.icp_id,old.revision,old.criteria_snapshot,old.request_key,old.requested_count,old.effective_count)
 is distinct from (new.startup_id,new.founder_id,new.icp_id,new.revision,new.criteria_snapshot,new.request_key,new.requested_count,new.effective_count)
 then raise exception 'Immutable discovery context'; end if;
 return new;
end $$;
create trigger immutable_discovery before update on discovery_jobs for each row execute function guard_discovery_snapshot();

create function public.discovery_progress(sid uuid,actor uuid,jid uuid) returns jsonb
language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
 select jsonb_build_object('jobId',j.id,'icpId',j.icp_id,'revision',j.revision,'status',j.status,
 'requestedCount',j.requested_count,'effectiveCount',j.effective_count,'reason',j.last_error,
 'discovered',(select count(*) from discovery_items where job_id=j.id),
 'evaluated',(select count(*) from prospect_evaluations where discovery_job_id=j.id and status<>'fit_processing'),
 'qualified',(select count(*) from prospect_evaluations where discovery_job_id=j.id and status='qualified'),
 'searched',(select count(*) from discovery_items where job_id=j.id and dm_done))
 from discovery_jobs j where j.id=jid and j.startup_id=sid and j.founder_id=actor
 and exists(select from users where id=actor and startup_id=sid)
$$;

create function public.submit_discovery(sid uuid,actor uuid,iid uuid,batch integer,req uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare w startups; i icps; j discovery_jobs; remaining integer; sub subscriptions; budget numeric;
begin
 select * into w from startups where id=sid and status='active' for update;
 if not found or w.onboarding_completed_at is null or not exists(select from users where id=actor and startup_id=sid)
 then raise exception 'ONBOARDING_REQUIRED'; end if;
 if batch is null or batch not in(25,50,100) or req is null then raise exception 'INVALID_BATCH'; end if;
 select * into j from discovery_jobs where startup_id=sid and request_key=req::text;
 if found then
   if j.founder_id is distinct from actor or j.icp_id is distinct from iid or j.requested_count<>batch then raise exception 'REQUEST_CONFLICT'; end if;
   return discovery_progress(sid,actor,j.id);
 end if;
 select * into i from icps where startup_id=sid and id=iid and is_approved and approved_at=updated_at for share;
 if not found then raise exception 'APPROVED_ICP_REQUIRED'; end if;
 if exists(select from discovery_jobs where startup_id=sid and icp_id=iid and
 (status in ('queued','discovering','qualifying','finding_contacts') or pending_op is not null))
 then raise exception 'ACTIVE_DISCOVERY'; end if;
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing')
 and started_at<=clock_timestamp() and ends_at>clock_timestamp() for update;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select (v->>'remaining')::int into remaining from jsonb_array_elements(founder_allowance_usage(sid,actor)->'categories') v where v->>'category'='prospects';
 if coalesce(remaining,0)<1 then raise exception 'ALLOWANCE_EXHAUSTED'; end if;
 select api_cost_cap_inr into budget from plans where code=sub.plan_code;
 if budget is null or (select count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)>0 or
 coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0)) else cost_inr end),0)>=budget
 from usage_events where startup_id=sid and subscription_id=sub.id) then raise exception 'SERVICE_LIMIT_REACHED'; end if;
 insert into discovery_jobs(startup_id,founder_id,icp_id,revision,criteria_snapshot,request_key,requested_count,effective_count)
 values(sid,actor,iid,i.approved_at,jsonb_build_object('icp',to_jsonb(i),'product',w.product,'problem',w.problem_solved),
 req::text,batch,least(batch,remaining)) returning * into j;
 return discovery_progress(sid,actor,j.id);
end $$;

-- Lease tokens are internal fencing values, never returned to Founder clients.
create function public.claim_discovery() returns jsonb language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp as $$
declare j discovery_jobs;
begin
 select * into j from discovery_jobs where founder_id is not null and revision is not null
 and status in ('queued','discovering','qualifying','finding_contacts')
 and (lease_until is null or lease_until<=clock_timestamp())
 and (retry_at is null or retry_at<=clock_timestamp())
 order by created_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 if j.pending_op is not null or j.attempts>=3 then
   update discovery_jobs set status='paused',last_error=case when pending_op is null then 'RETRY_LIMIT' else 'RECONCILE_PROVIDER' end where id=j.id;
   return null;
 end if;
 update discovery_jobs set lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '90 seconds',
 attempts=attempts+1,status=case when status='queued' then 'discovering' else status end
 where id=j.id returning * into j;
 return to_jsonb(j);
end $$;

create function public.discovery_step(sid uuid,actor uuid,jid uuid,token uuid,action text,payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare j discovery_jobs; op text; pid uuid; p prospects; u usage_events; v jsonb; n int:=0; take int;
 valid boolean; result text; phase text; problem text; charge numeric; observation_start timestamptz; cid uuid; contacts int; allowed boolean;
begin
 perform 1 from startups where id=sid for update;
 select * into j from discovery_jobs where id=jid and startup_id=sid and founder_id=actor for update;
 if not found or not exists(select from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if action='cancel' then
   update discovery_jobs set stopped=true,status='cancelled',finished_at=clock_timestamp()
    where id=jid and status in ('queued','discovering','qualifying','finding_contacts','paused');
   return discovery_progress(sid,actor,jid);
 end if;
 if token is null or j.lease_token is distinct from token then raise exception 'Lease lost'; end if;
 valid:=not j.stopped and exists(select from icps i join startups w on w.id=i.startup_id
   where i.startup_id=sid and i.id=j.icp_id and i.is_approved and i.approved_at=i.updated_at and i.approved_at=j.revision
   and w.status='active' and w.onboarding_completed_at is not null)
   and exists(select from subscriptions where startup_id=sid and status in ('active','trialing')
    and started_at<=clock_timestamp() and ends_at>clock_timestamp());
 -- A late receipt may settle only the recorded operation, even after cancellation.
 if action='receipt' then
   op:=j.pending_op;
   if op is null or op is distinct from payload->>'op' then raise exception 'Wrong receipt'; end if;
   select * into strict u from usage_events where startup_id=sid and operation_key=op and user_id=actor;
   update hunter_requests set http_status=(payload->>'http')::int,reported_credits=(payload->>'credits')::numeric,
    credit_unit=payload->>'unit' where startup_id=sid and discovery_op=op returning requested_at into strict observation_start;
   if payload->>'state'='uncertain' then
     perform settle_allowance(sid,actor,op,'uncertain',0,null);
     update discovery_jobs set status=case when stopped then 'cancelled' else 'paused' end,last_error='RECONCILE_PROVIDER',lease_until=null where id=jid;
     return null;
   end if;
   if payload->>'state'='failed' then
     perform settle_allowance(sid,actor,op,'failed',0,(payload->>'cost')::numeric);
     if payload->>'http'='451' and j.pending_pid is not null then
       insert into hunter_suppressions select lower(domain) from prospects where id=j.pending_pid on conflict do nothing;
     end if;
     update discovery_jobs set pending_op=null,pending_pid=null,lease_until=null,lease_token=null,
       last_error='PROVIDER_REJECTED',status=case when stopped then 'cancelled'
         when payload->>'http'='429' and attempts<3 and valid and payload->>'cost' is not null then j.status else 'failed' end,
       retry_at=clock_timestamp()+make_interval(secs=>greatest(2^attempts,(payload->>'delay')::float)) where id=jid;
     return null;
   end if;
   if payload->>'state' is distinct from 'confirmed' or jsonb_typeof(payload->'items') is distinct from 'array' then raise exception 'Invalid receipt'; end if;
   charge:=(payload->>'cost')::numeric;
   if observation_start+interval '30 days'<=clock_timestamp() then valid:=false; end if;
   if j.pending_pid is null then
     if valid and exists(select from subscriptions where id=u.subscription_id and startup_id=sid and status in ('active','trialing') and ends_at>clock_timestamp()) then
      for v in select value from jsonb_array_elements(payload->'items') loop
       exit when n>=u.reserved_units;
       if exists(select from hunter_suppressions where domain=v->>'domain') then continue; end if;
       insert into prospects(startup_id,company,domain,industry,location,company_size,description,source,data_expires_at)
        values(sid,v->>'company',v->>'domain',v->>'industry',v->>'location',v->>'company_size',v->>'description','Hunter',observation_start+interval '30 days')
        on conflict do nothing returning id into pid;
       if found then n:=n+1;
       else
        select id into pid from prospects where startup_id=sid and lower(domain)=v->>'domain'
         and (data_expires_at is null or data_expires_at>clock_timestamp());
       end if;
       if pid is null then continue; end if;
       insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,pid,j.icp_id) on conflict do nothing;
       -- First observation wins within this job. Never fill its gaps from the domain cache.
       insert into discovery_items(startup_id,job_id,prospect_id,company_type,observed_at,observation)
        values(sid,jid,pid,v->>'company_type',observation_start,jsonb_build_object(
          'domain',v->>'domain','company',v->>'company','industry',v->>'industry',
          'location',v->>'location','size',v->>'company_size','description',v->>'description',
          'operation',op,'source','Hunter')) on conflict do nothing;
      end loop;
     end if;
     select count(*) into take from discovery_items where job_id=jid;
     phase:=case when take<j.effective_count and (payload->>'more')::boolean and j.page_offset<9900 then 'discovering' else 'qualifying' end;
     update discovery_jobs set page_offset=page_offset+u.reserved_units where id=jid;
   else
     pid:=j.pending_pid;
     phase:='finding_contacts';
     n:=1;
     select * into strict p from prospects where id=pid and startup_id=sid for update;
     if valid and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
       and exists(select from discovery_items d where d.job_id=jid and d.prospect_id=pid
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp())
       and not exists(select from hunter_suppressions where domain=lower(p.domain)) then
       for v in select value from jsonb_array_elements(payload->'items') loop
         if not exists(select from jsonb_array_elements_text(j.criteria_snapshot#>'{icp,roles}') role_name
            where lower(btrim(role_name))=lower(btrim(v->>'position'))) then continue; end if;
         select id into cid from decision_makers where prospect_id=pid and startup_id=sid
           and lower(email)=lower(v->>'email') and lower(btrim(position))=lower(btrim(v->>'position'))
           and (data_expires_at is null or data_expires_at>clock_timestamp());
         if cid is null then
         select count(*) into contacts from decision_makers where prospect_id=pid;
         if contacts>=3 then continue; end if;
         insert into decision_makers(startup_id,prospect_id,name,first_name,last_name,email,position,department,seniority,
           is_decision_maker,is_primary,confidence,verification,provenance,linkedin_url,data_expires_at)
         values(sid,pid,v->>'name',v->>'first',v->>'last',v->>'email',v->>'position',v->>'department',v->>'seniority',
           true,(v->>'primary')::boolean and not exists(select from decision_makers where prospect_id=pid and is_primary),
           (v->>'confidence')::integer,v->>'verification','Hunter',v->>'linkedin',observation_start+interval '30 days')
         on conflict do nothing returning id into cid;
         end if;
         if cid is not null then
           update discovery_items set contact_ids=array_append(contact_ids,cid),
             preferred_id=case when (v->>'primary')::boolean then cid else preferred_id end
             where job_id=jid and prospect_id=pid and not (cid=any(contact_ids)) and cardinality(contact_ids)<3;
         end if;
       end loop;
     end if;
     update discovery_items set dm_done=true,issue=payload->>'issue' where job_id=jid and prospect_id=pid;
   end if;
   perform settle_allowance(sid,actor,op,'confirmed',n,charge);
   update discovery_jobs set pending_op=null,pending_pid=null,attempts=case when j.lease_until>clock_timestamp() then 1 else 0 end,last_error=case when not valid then 'CONTEXT_CHANGED' end,
    status=case when stopped then 'cancelled' when not valid then 'paused' else phase end where id=jid;
   return null;
 end if;

 if j.lease_until is null or j.lease_until<=clock_timestamp() or j.status not in ('discovering','qualifying','finding_contacts')
 then raise exception 'Lease lost'; end if;
 if action='renew' then
   update discovery_jobs set lease_until=clock_timestamp()+interval '90 seconds' where id=jid;
   return null;
 end if;
 if j.pending_op is not null then raise exception 'Reconciliation required'; end if;
 if not valid then problem:='CONTEXT_CHANGED';
 elsif action='pause' then problem:=payload->>'reason';
 elsif action='next' then
   phase:=j.status;
   if phase='discovering' then
     select j.effective_count-count(*) into take from discovery_items where job_id=jid;
     select least(take,(x->>'remaining')::int) into take from jsonb_array_elements(founder_allowance_usage(sid,actor)->'categories') x where x->>'category'='prospects';
     if coalesce(take,0)<=0 then problem:='ALLOWANCE_EXHAUSTED'; end if;
   else
     if exists(select from prospect_evaluations where discovery_job_id=jid and status='fit_processing') then
       problem:='RECONCILE_AI';
     elsif phase='qualifying' then
       select d.prospect_id into pid from discovery_items d join prospects q on q.id=d.prospect_id
        where d.job_id=jid and d.issue is null and not exists(select from prospect_evaluations e
          where e.startup_id=sid and e.prospect_id=q.id and e.icp_id=j.icp_id and e.icp_revision=j.revision
          and e.scoring_version='1' and e.prompt_version='1' and e.mode='icp_fit_only')
        order by d.prospect_id limit 1;
       if found then return jsonb_build_object('kind','fit','pid',pid); end if;
       phase:='finding_contacts';
       update discovery_jobs set status=phase where id=jid;
     end if;
     if problem is null then
       select q.* into p from discovery_items d join prospects q on q.id=d.prospect_id
        join prospect_evaluations e on e.discovery_job_id=d.job_id and e.prospect_id=q.id
        where d.job_id=jid and d.observation->>'domain'=lower(q.domain)
         and d.observed_at+interval '30 days'>clock_timestamp() and not d.dm_done and e.startup_id=sid and e.icp_id=j.icp_id and e.icp_revision=j.revision
         and e.status='qualified' and e.qualification_blocked_reason is null
         and (q.data_expires_at is null or q.data_expires_at>clock_timestamp())
         and not exists(select from hunter_suppressions where domain=lower(q.domain))
        order by q.id limit 1;
       if not found then
         select exists(select from discovery_items d left join prospect_evaluations e on e.discovery_job_id=jid and e.prospect_id=d.prospect_id
           where d.job_id=jid and (d.issue is not null or e.id is null or e.status in ('insufficient_data','failed','fit_passed') or (e.status='qualified' and not d.dm_done))) into allowed;
         update discovery_jobs set status=case when allowed then 'partial' else 'completed' end,
          last_error=case when allowed then 'REVIEW_RESULTS' end,finished_at=clock_timestamp(),lease_until=null,lease_token=null where id=jid;
         return null;
       end if;
       pid:=p.id;
       take:=1;
       if payload->>'dmBound' is null or (payload->>'dmBound')::numeric<=0 then problem:='DM_COST_UNVERIFIED'; end if;
     end if;
   end if;
   if problem is null then
     op:='hunter:'||jid||':'||coalesce(pid::text,'page-'||j.page_offset)||':'||j.attempts;
     result:=reserve_allowance(sid,actor,op,case when pid is null then 'prospects' else 'dm' end,take,
       case when pid is null then 0 else (payload->>'dmBound')::numeric end);
     if result='reserved' then
       insert into hunter_requests(startup_id,operation,discovery_op) values(sid,case when pid is null then 'discover' else 'domain-search' end,op);
       update discovery_jobs set pending_op=op,pending_pid=pid where id=jid;
       return jsonb_build_object('kind',case when pid is null then 'discover' else 'domain-search' end,
         'op',op,'domain',p.domain,'offset',j.page_offset,'limit',take);
     end if;
     problem:=result;
   end if;
 else raise exception 'Invalid action'; end if;
 update discovery_jobs set status='paused',last_error=problem,lease_until=null,lease_token=null where id=jid;
 return null;
end $$;

create or replace function public.begin_fit_evaluation(sid uuid, actor uuid, pid uuid, iid uuid, job uuid, req text) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare w startups; p prospects; i icps; eid uuid; snapshot jsonb; blocked text; offering text; context jsonb; classification text; observed jsonb;
begin
 select * into w from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if not exists(select 1 from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select * into i from icps where id=iid and startup_id=sid
   and is_approved and approved_at=updated_at for share;
 if not found then raise exception 'Invalid evaluation context'; end if;
 select * into p from prospects where id=pid and startup_id=sid and (data_expires_at is null or data_expires_at>clock_timestamp()) for share;
 if not found or not exists(select 1 from prospect_icps where startup_id=sid and prospect_id=pid and icp_id=iid) then raise exception 'Invalid evaluation context'; end if;
 if job is not null then
   select j.criteria_snapshot,d.company_type,d.observation into context,classification,observed
     from discovery_jobs j join discovery_items d on d.job_id=j.id
     where j.id=job and j.startup_id=sid and j.founder_id=actor and j.icp_id=iid
       and j.revision=i.approved_at and j.status='qualifying' and j.lease_until>clock_timestamp()
       and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
       and req=j.lease_token::text||':'||pid and d.prospect_id=pid
       and not exists(select from hunter_suppressions where domain=lower(p.domain)) for share of j;
   if not found then raise exception 'Invalid evaluation context'; end if;
   p.industry:=observed->>'industry';
   p.location:=observed->>'location';
   p.company_size:=observed->>'size';
   p.description:=observed->>'description';
   w.product:=context->>'product';
   w.problem_solved:=context->>'problem';
 end if;
 if req is null or length(btrim(req)) not between 1 and 120 or length(req)>120 then raise exception 'Invalid request'; end if;
 if exists(select 1 from prospect_evaluations where startup_id=sid and (request_key=req or (prospect_id=pid and icp_id=iid and icp_revision=i.approved_at and scoring_version='1' and prompt_version='1' and mode='icp_fit_only'))) then raise exception 'Duplicate evaluation'; end if;
 offering:=concat_ws(E'\n',nullif(btrim(w.product),''),nullif(btrim(w.problem_solved),''));
 if nullif(btrim(i.exclusions),'') is not null then blocked:='UNMAPPED_EXCLUSIONS';
 elsif nullif(btrim(w.product),'') is null or nullif(btrim(w.problem_solved),'') is null or length(offering)>600 then blocked:='INCOMPLETE_OFFERING';
 elsif cardinality(i.industries)>10 or exists(select 1 from unnest(i.industries) v where v is null or length(btrim(v)) not between 1 and 200) or length(coalesce(i.target_company_types,''))>200 or length(coalesce(p.description,''))>1200 then blocked:='UNMAPPED_EVIDENCE'; end if;
 snapshot:=jsonb_build_object('criteria',jsonb_build_object('industry',to_jsonb(i.industries),'geography',jsonb_build_array(btrim(i.geography)),'size',jsonb_build_array(btrim(i.company_size)),'type',case when nullif(btrim(i.target_company_types),'') is null then '[]'::jsonb else jsonb_build_array(btrim(i.target_company_types)) end),
 'company',jsonb_build_object('industry',nullif(btrim(p.industry),''),'geography',nullif(btrim(p.location),''),'size',nullif(btrim(p.company_size),''),'type',classification,'description',case when length(p.description)<=1200 then nullif(btrim(p.description),'') end),
 'offering',offering,'exclusions',jsonb_build_object('industry','[]'::jsonb,'geography','[]'::jsonb,'size','[]'::jsonb,'type','[]'::jsonb));
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,icp_revision)
 values(sid,pid,iid,job,snapshot||jsonb_build_object('mappingBlockedReason',blocked),'1','1','icp_fit_only','fit_processing',req,i.approved_at) returning id into eid;
 return jsonb_build_object('evaluationId',eid,'input',snapshot,'blockedReason',blocked);
end $$;
revoke all on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) to service_role;

create or replace function public.reserve_ai_execution(sid uuid, actor uuid, op text, workflow text, version text, model text) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare result text;
begin
 if workflow is null or workflow not in ('intelligence.icp_fit','outreach.generate') or version is null or length(version) not between 1 and 64 or model is null or length(model) not between 1 and 100 then raise exception 'Invalid AI metadata' using errcode='22023'; end if;
 -- Recheck under the same workspace lock immediately before reserving fit usage.
 if workflow='intelligence.icp_fit' then
   perform 1 from startups where id=sid for update;
   perform 1 from prospect_evaluations e join icps i on i.startup_id=e.startup_id and i.id=e.icp_id
    where e.startup_id=sid and e.id=substring(op from 5)::uuid and op='fit:'||e.id::text
      and e.status='fit_processing' and e.request_key is not null and (e.discovery_job_id is null or exists(select from discovery_jobs j join discovery_items d on d.job_id=j.id join prospects p on p.id=d.prospect_id
        where j.id=e.discovery_job_id and j.startup_id=sid and j.founder_id=actor and j.status='qualifying'
          and j.icp_id=e.icp_id and j.revision=e.icp_revision and j.lease_until>clock_timestamp()
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
          and d.prospect_id=e.prospect_id and e.request_key=j.lease_token::text||':'||e.prospect_id
          and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
          and not exists(select from hunter_suppressions where domain=lower(p.domain))))
      and e.prompt_version=version and e.mode='icp_fit_only'
      and e.criteria_snapshot->'mappingBlockedReason'='null'::jsonb
      and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is not null
      and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
    for share of i,e;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 result:=reserve_allowance(sid,actor,op,'ai',0,0);
 if result='reserved' then
 update usage_events set runtime_ai=jsonb_build_object('workflow',workflow,'promptVersion',version,'provider','ollama','model',model) where startup_id=sid and operation_key=op;
 end if;
 return result;
end $$;
create or replace function public.finish_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text; blocked text; current_cycle uuid;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 if (e.discovery_job_id is not null and not exists(select from discovery_jobs j join discovery_items d on d.job_id=j.id join prospects p on p.id=d.prospect_id
        where j.id=e.discovery_job_id and j.startup_id=sid and j.founder_id=actor and j.status='qualifying'
          and j.icp_id=e.icp_id and j.revision=e.icp_revision and j.lease_until>clock_timestamp()
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
          and d.prospect_id=e.prospect_id and e.request_key=j.lease_token::text||':'||e.prospect_id
          and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
          and not exists(select from hunter_suppressions where domain=lower(p.domain)))) or not (e.criteria_snapshot ? 'mappingBlockedReason') then
   raise exception 'Invalid evaluation context';
 end if;
 if e.criteria_snapshot->>'mappingBlockedReason' is not null and result->>'status' is distinct from 'insufficient_data' then raise exception 'Snapshot mapping blocked'; end if;
 s:=result->>'status';
 op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed')
    or not (result ? 'fitScore') or jsonb_typeof(result->'fitScore') not in ('number','null')
    or jsonb_typeof(result->'confidence') not in ('number','null')
    or jsonb_typeof(result->'components') <> 'object' then
   raise exception 'Invalid result';
 end if;
 fit:=(result->>'fitScore')::numeric;
 if fit not between 0 and 100 or (result->>'confidence')::numeric not between 0 and 100
    or (fit is null and result->>'confidence' is not null)
    or (s='fit_passed' and (fit is null or fit<70))
    or (s='fit_failed' and fit>=70)
    or (s in ('insufficient_data','failed') and fit is not null)
    or (fit is null and result #>> '{components,relevance}' is not null)
    or exists (select from jsonb_each(result->'components') c
               where case jsonb_typeof(c.value)
                 when 'null' then false
                 when 'number' then c.value::numeric not between 0 and 100
                 else true end) then
   raise exception 'Invalid result';
 end if;

 -- Only a confirmed, deterministic exclusion can fail fit without a score.
 if s='fit_failed' and fit is null then
   if result->>'reason' is distinct from 'confirmed_exclusion' or result->>'aiReceipt' is not null
      or jsonb_typeof(result->'excluded') is distinct from 'array' then
     raise exception 'Invalid exclusion';
   end if;
   if jsonb_array_length(result->'excluded')=0 or exists (
     select from jsonb_array_elements_text(result->'excluded') as x(field)
     where field is null or field not in ('industry','geography','size','type')
        or not exists (
          select from jsonb_array_elements_text(e.criteria_snapshot->'exclusions'->field) as v(label)
          where lower(normalize(btrim(label),NFKC)) =
                lower(normalize(btrim(e.criteria_snapshot->'company'->>field),NFKC))
        )
   ) then raise exception 'Invalid exclusion'; end if;
 elsif result ? 'excluded' or result->>'reason'='confirmed_exclusion' then
   raise exception 'Invalid exclusion';
 end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is null then
   raise exception 'Missing company type evidence';
 end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 perform 1 from icps where id=e.icp_id and startup_id=sid and is_approved
   and approved_at=updated_at and approved_at=e.icp_revision for share;
 if not found then
   -- Keep the original input and accounting link. Never publish stale model output.
   update prospect_evaluations
      set status='failed', reason='STALE_ICP_REVISION', qualification_blocked_reason=null,
          fit_score=null, exact_fit_score=null, final_score=null, confidence=null,
          components='{}', evidence='[]', operation_key=coalesce(op,e.operation_key),
          completed_at=clock_timestamp()
    where id=eid and startup_id=sid;
   return 'failed';
 end if;
 if s='fit_passed' then
 select id into current_cycle from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp();
 q:='qualified:'||e.prospect_id::text;
 if current_cycle is null then blocked:='SUBSCRIPTION_REQUIRED';
 elsif exists(select 1 from usage_events where startup_id=sid and operation_key=q and subscription_id is distinct from current_cycle) then blocked:='REQUALIFICATION_POLICY_UNRESOLVED';
 elsif not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1 and subscription_id=current_cycle) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r<>'reserved' then blocked:=r; else
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 end if;
 if blocked is null then s:='qualified'; end if;
 end if;
 update prospect_evaluations set status=s,qualification_blocked_reason=blocked,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return coalesce(blocked,s);
end $$;
revoke all on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) from public,anon,authenticated;

create function public.read_discovery(sid uuid,actor uuid,options jsonb)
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
     case when (options->>'development')::boolean then exact_fit_score else final_score end desc nulls last,
     created_at desc,id,evaluation_id
   limit (select size from params) offset (select (page-1)*size from params)
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page_rows)-'target_roles'-'contact_ids'-'preferred_id') from page_rows),'[]'),
  'total',(select count(*) from filtered),'page',x.page,'limit',x.size,
  'latestJob',(select discovery_progress(sid,actor,j.id) from discovery_jobs j where j.startup_id=sid and j.founder_id=actor
    and j.icp_id=x.iid order by j.created_at desc,j.id limit 1)) from params x
$$;

create function public.choose_primary(sid uuid,actor uuid,contact uuid,development boolean,evaluation uuid)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare pid uuid;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select from users where id=actor and startup_id=sid) then return false; end if;
 select p.id into pid from decision_makers m join prospects p on m.prospect_id=p.id
 where m.id=contact and m.startup_id=sid and p.startup_id=sid
 and (m.data_expires_at is null or m.data_expires_at>now()) and (p.data_expires_at is null or p.data_expires_at>now())
 and not exists(select from hunter_suppressions where domain=lower(p.domain))
 and exists(select from prospect_evaluations e join icps i on i.id=e.icp_id and i.startup_id=sid
  where e.prospect_id=p.id and e.startup_id=sid and e.status='qualified' and e.qualification_blocked_reason is null
   and (development or e.mode='full') and i.is_approved and i.approved_at=i.updated_at and e.icp_revision=i.approved_at)
 for update of p;
 if not found then return false; end if;
 update discovery_items d set preferred_id=contact from prospect_evaluations e
 join icps i on i.id=e.icp_id and i.startup_id=sid
 join prospects p on p.id=e.prospect_id and p.startup_id=sid
 where e.id=choose_primary.evaluation and e.startup_id=sid and e.prospect_id=pid and e.status='qualified'
   and e.qualification_blocked_reason is null and (development or e.mode='full')
   and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
   and d.job_id=e.discovery_job_id and d.prospect_id=pid and d.startup_id=sid
   and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>now()
   and contact=any(d.contact_ids)
   and exists(select from decision_makers m,unnest(i.roles) r where m.id=contact and lower(btrim(r))=lower(btrim(m.position)));
 return found;
end $$;

do $$ declare f regprocedure; begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
 and proname in ('guard_discovery_snapshot','discovery_progress','submit_discovery','claim_discovery','discovery_step','read_discovery','choose_primary') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 24 $$;
commit;

-- BC-02: enforce effective_count against accepted job items, including reused companies.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if bluecode_schema_version() is distinct from 24 then raise exception 'Expected schema 24'; end if; end $$;
create or replace function public.discovery_step(sid uuid,actor uuid,jid uuid,token uuid,action text,payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare j discovery_jobs; op text; pid uuid; p prospects; u usage_events; v jsonb; n int:=0; take int; accepted int:=0;
 valid boolean; result text; phase text; problem text; charge numeric; observation_start timestamptz; cid uuid; contacts int; allowed boolean;
begin
 perform 1 from startups where id=sid for update;
 select * into j from discovery_jobs where id=jid and startup_id=sid and founder_id=actor for update;
 if not found or not exists(select from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if action='cancel' then
   update discovery_jobs set stopped=true,status='cancelled',finished_at=clock_timestamp()
    where id=jid and status in ('queued','discovering','qualifying','finding_contacts','paused');
   return discovery_progress(sid,actor,jid);
 end if;
 if token is null or j.lease_token is distinct from token then raise exception 'Lease lost'; end if;
 valid:=not j.stopped and exists(select from icps i join startups w on w.id=i.startup_id
   where i.startup_id=sid and i.id=j.icp_id and i.is_approved and i.approved_at=i.updated_at and i.approved_at=j.revision
   and w.status='active' and w.onboarding_completed_at is not null)
   and exists(select from subscriptions where startup_id=sid and status in ('active','trialing')
    and started_at<=clock_timestamp() and ends_at>clock_timestamp());
 -- A late receipt may settle only the recorded operation, even after cancellation.
 if action='receipt' then
   op:=j.pending_op;
   if op is null or op is distinct from payload->>'op' then raise exception 'Wrong receipt'; end if;
   select * into strict u from usage_events where startup_id=sid and operation_key=op and user_id=actor;
   update hunter_requests set http_status=(payload->>'http')::int,reported_credits=(payload->>'credits')::numeric,
    credit_unit=payload->>'unit' where startup_id=sid and discovery_op=op returning requested_at into strict observation_start;
   if payload->>'state'='uncertain' then
     perform settle_allowance(sid,actor,op,'uncertain',0,null);
     update discovery_jobs set status=case when stopped then 'cancelled' else 'paused' end,last_error='RECONCILE_PROVIDER',lease_until=null where id=jid;
     return null;
   end if;
   if payload->>'state'='failed' then
     perform settle_allowance(sid,actor,op,'failed',0,(payload->>'cost')::numeric);
     if payload->>'http'='451' and j.pending_pid is not null then
       insert into hunter_suppressions select lower(domain) from prospects where id=j.pending_pid on conflict do nothing;
     end if;
     update discovery_jobs set pending_op=null,pending_pid=null,lease_until=null,lease_token=null,
       last_error='PROVIDER_REJECTED',status=case when stopped then 'cancelled'
         when payload->>'http'='429' and attempts<3 and valid and payload->>'cost' is not null then j.status else 'failed' end,
       retry_at=clock_timestamp()+make_interval(secs=>greatest(2^attempts,(payload->>'delay')::float)) where id=jid;
     return null;
   end if;
   if payload->>'state' is distinct from 'confirmed' or jsonb_typeof(payload->'items') is distinct from 'array' then raise exception 'Invalid receipt'; end if;
   charge:=(payload->>'cost')::numeric;
   if observation_start+interval '30 days'<=clock_timestamp() then valid:=false; end if;
   if j.pending_pid is null then
     if valid and exists(select from subscriptions where id=u.subscription_id and startup_id=sid and status in ('active','trialing') and ends_at>clock_timestamp()) then
      for v in select value from jsonb_array_elements(payload->'items') loop
       exit when accepted>=u.reserved_units;
       if exists(select from hunter_suppressions where domain=v->>'domain') then continue; end if;
       insert into prospects(startup_id,company,domain,industry,location,company_size,description,source,data_expires_at)
        values(sid,v->>'company',v->>'domain',v->>'industry',v->>'location',v->>'company_size',v->>'description','Hunter',observation_start+interval '30 days')
        on conflict do nothing returning id into pid;
       if found then n:=n+1;
       else
        select id into pid from prospects where startup_id=sid and lower(domain)=v->>'domain'
         and (data_expires_at is null or data_expires_at>clock_timestamp());
       end if;
       if pid is null then continue; end if;
       insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,pid,j.icp_id) on conflict do nothing;
       -- First observation wins within this job. Never fill its gaps from the domain cache.
       insert into discovery_items(startup_id,job_id,prospect_id,company_type,observed_at,observation)
        values(sid,jid,pid,v->>'company_type',observation_start,jsonb_build_object(
          'domain',v->>'domain','company',v->>'company','industry',v->>'industry',
          'location',v->>'location','size',v->>'company_size','description',v->>'description',
          'operation',op,'source','Hunter')) on conflict do nothing;
       if found then accepted:=accepted+1; end if;
      end loop;
     end if;
     select count(*) into take from discovery_items where job_id=jid;
     phase:=case when take<j.effective_count and (payload->>'more')::boolean and j.page_offset<9900 then 'discovering' else 'qualifying' end;
     update discovery_jobs set page_offset=page_offset+u.reserved_units where id=jid;
   else
     pid:=j.pending_pid;
     phase:='finding_contacts';
     n:=1;
     select * into strict p from prospects where id=pid and startup_id=sid for update;
     if valid and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
       and exists(select from discovery_items d where d.job_id=jid and d.prospect_id=pid
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp())
       and not exists(select from hunter_suppressions where domain=lower(p.domain)) then
       for v in select value from jsonb_array_elements(payload->'items') loop
         if not exists(select from jsonb_array_elements_text(j.criteria_snapshot#>'{icp,roles}') role_name
            where lower(btrim(role_name))=lower(btrim(v->>'position'))) then continue; end if;
         select id into cid from decision_makers where prospect_id=pid and startup_id=sid
           and lower(email)=lower(v->>'email') and lower(btrim(position))=lower(btrim(v->>'position'))
           and (data_expires_at is null or data_expires_at>clock_timestamp());
         if cid is null then
         select count(*) into contacts from decision_makers where prospect_id=pid;
         if contacts>=3 then continue; end if;
         insert into decision_makers(startup_id,prospect_id,name,first_name,last_name,email,position,department,seniority,
           is_decision_maker,is_primary,confidence,verification,provenance,linkedin_url,data_expires_at)
         values(sid,pid,v->>'name',v->>'first',v->>'last',v->>'email',v->>'position',v->>'department',v->>'seniority',
           true,(v->>'primary')::boolean and not exists(select from decision_makers where prospect_id=pid and is_primary),
           (v->>'confidence')::integer,v->>'verification','Hunter',v->>'linkedin',observation_start+interval '30 days')
         on conflict do nothing returning id into cid;
         end if;
         if cid is not null then
           update discovery_items set contact_ids=array_append(contact_ids,cid),
             preferred_id=case when (v->>'primary')::boolean then cid else preferred_id end
             where job_id=jid and prospect_id=pid and not (cid=any(contact_ids)) and cardinality(contact_ids)<3;
         end if;
       end loop;
     end if;
     update discovery_items set dm_done=true,issue=payload->>'issue' where job_id=jid and prospect_id=pid;
   end if;
   perform settle_allowance(sid,actor,op,'confirmed',n,charge);
   update discovery_jobs set pending_op=null,pending_pid=null,attempts=case when j.lease_until>clock_timestamp() then 1 else 0 end,last_error=case when not valid then 'CONTEXT_CHANGED' end,
    status=case when stopped then 'cancelled' when not valid then 'paused' else phase end where id=jid;
   return null;
 end if;

 if j.lease_until is null or j.lease_until<=clock_timestamp() or j.status not in ('discovering','qualifying','finding_contacts')
 then raise exception 'Lease lost'; end if;
 if action='renew' then
   update discovery_jobs set lease_until=clock_timestamp()+interval '90 seconds' where id=jid;
   return null;
 end if;
 if j.pending_op is not null then raise exception 'Reconciliation required'; end if;
 if not valid then problem:='CONTEXT_CHANGED';
 elsif action='pause' then problem:=payload->>'reason';
 elsif action='next' then
   phase:=j.status;
   if phase='discovering' then
     select j.effective_count-count(*) into take from discovery_items where job_id=jid;
     select least(take,(x->>'remaining')::int) into take from jsonb_array_elements(founder_allowance_usage(sid,actor)->'categories') x where x->>'category'='prospects';
     if coalesce(take,0)<=0 then problem:='ALLOWANCE_EXHAUSTED'; end if;
   else
     if exists(select from prospect_evaluations where discovery_job_id=jid and status='fit_processing') then
       problem:='RECONCILE_AI';
     elsif phase='qualifying' then
       select d.prospect_id into pid from discovery_items d join prospects q on q.id=d.prospect_id
        where d.job_id=jid and d.issue is null and not exists(select from prospect_evaluations e
          where e.startup_id=sid and e.prospect_id=q.id and e.icp_id=j.icp_id and e.icp_revision=j.revision
          and e.scoring_version='1' and e.prompt_version='1' and e.mode='icp_fit_only')
        order by d.prospect_id limit 1;
       if found then return jsonb_build_object('kind','fit','pid',pid); end if;
       phase:='finding_contacts';
       update discovery_jobs set status=phase where id=jid;
     end if;
     if problem is null then
       select q.* into p from discovery_items d join prospects q on q.id=d.prospect_id
        join prospect_evaluations e on e.discovery_job_id=d.job_id and e.prospect_id=q.id
        where d.job_id=jid and d.observation->>'domain'=lower(q.domain)
         and d.observed_at+interval '30 days'>clock_timestamp() and not d.dm_done and e.startup_id=sid and e.icp_id=j.icp_id and e.icp_revision=j.revision
         and e.status='qualified' and e.qualification_blocked_reason is null
         and (q.data_expires_at is null or q.data_expires_at>clock_timestamp())
         and not exists(select from hunter_suppressions where domain=lower(q.domain))
        order by q.id limit 1;
       if not found then
         select exists(select from discovery_items d left join prospect_evaluations e on e.discovery_job_id=jid and e.prospect_id=d.prospect_id
           where d.job_id=jid and (d.issue is not null or e.id is null or e.status in ('insufficient_data','failed','fit_passed') or (e.status='qualified' and not d.dm_done))) into allowed;
         update discovery_jobs set status=case when allowed then 'partial' else 'completed' end,
          last_error=case when allowed then 'REVIEW_RESULTS' end,finished_at=clock_timestamp(),lease_until=null,lease_token=null where id=jid;
         return null;
       end if;
       pid:=p.id;
       take:=1;
       if payload->>'dmBound' is null or (payload->>'dmBound')::numeric<=0 then problem:='DM_COST_UNVERIFIED'; end if;
     end if;
   end if;
   if problem is null then
     op:='hunter:'||jid||':'||coalesce(pid::text,'page-'||j.page_offset)||':'||j.attempts;
     result:=reserve_allowance(sid,actor,op,case when pid is null then 'prospects' else 'dm' end,take,
       case when pid is null then 0 else (payload->>'dmBound')::numeric end);
     if result='reserved' then
       insert into hunter_requests(startup_id,operation,discovery_op) values(sid,case when pid is null then 'discover' else 'domain-search' end,op);
       update discovery_jobs set pending_op=op,pending_pid=pid where id=jid;
       return jsonb_build_object('kind',case when pid is null then 'discover' else 'domain-search' end,
         'op',op,'domain',p.domain,'offset',j.page_offset,'limit',take);
     end if;
     problem:=result;
   end if;
 else raise exception 'Invalid action'; end if;
 update discovery_jobs set status='paused',last_error=problem,lease_until=null,lease_token=null where id=jid;
 return null;
end $$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 25 $$;
commit;

-- Durable, short-lived Gmail OAuth state. Existing mailbox data is untouched.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 25 then raise exception 'Expected schema 25'; end if; end $$;
create table public.gmail_oauth_states (
 startup_id uuid not null references public.startups(id) on delete cascade,
 provider text not null check (provider='google'),
 founder_id uuid not null,
 session_id uuid not null,
 state_hash text not null check (length(state_hash)=64),
 origin text not null,
 expires_at timestamptz not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(startup_id,provider)
);
alter table public.mailbox_connections add column reauth_required boolean not null default false;
alter table public.gmail_oauth_states enable row level security;
revoke all on public.gmail_oauth_states from public,anon,authenticated;
grant select,insert,delete on public.gmail_oauth_states to service_role;
create index gmail_oauth_states_expiry on public.gmail_oauth_states(expires_at);
-- Serialize mailbox lifecycle transitions without holding locks across Google requests.
alter table public.gmail_oauth_states add column consumed boolean not null default false;
create function public.gmail_mailbox_transition(sid uuid, action text, payload jsonb default '{}'::jsonb)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare st public.gmail_oauth_states%rowtype; mb public.mailbox_connections%rowtype;
begin
 perform 1 from public.startups where id=sid for update;
 if not found then return false; end if;
 if action='disconnect' then
  delete from public.gmail_oauth_states where startup_id=sid and provider='google';
  update public.mailbox_connections set connected=false,reauth_required=false,gmail_refresh_cipher=null,updated_at=clock_timestamp() where startup_id=sid and provider='google';
  return true;
 end if;
 select * into st from public.gmail_oauth_states where startup_id=sid and provider='google' for update;
 if action='begin' then
  if st.state_hash is not null and st.expires_at>clock_timestamp() then return false; end if;
  delete from public.gmail_oauth_states where startup_id=sid and provider='google';
  insert into public.gmail_oauth_states(startup_id,provider,founder_id,session_id,state_hash,origin,expires_at)
  values(sid,'google',(payload->>'founder_id')::uuid,(payload->>'session_id')::uuid,payload->>'state_hash',payload->>'origin',clock_timestamp()+interval '10 minutes');
  return true;
 end if;
 if st.state_hash is null or st.state_hash is distinct from payload->>'state_hash' then return false; end if;
 if action='cancel' then
  delete from public.gmail_oauth_states where startup_id=sid and provider='google'; return true;
 end if;
 if st.expires_at<=clock_timestamp() or st.founder_id is distinct from (payload->>'founder_id')::uuid or st.session_id is distinct from (payload->>'session_id')::uuid or st.origin is distinct from payload->>'origin' then return false; end if;
 if action='consume' then
  if st.consumed then return false; end if;
  update public.gmail_oauth_states set consumed=true where startup_id=sid and provider='google'; return true;
 end if;
 if action<>'finish' or not st.consumed then return false; end if;
 perform 1 from public.founder_sessions s join public.users u on u.id=s.user_id and u.startup_id=s.startup_id join public.startups w on w.id=s.startup_id
 where s.id=st.session_id and s.user_id=st.founder_id and s.startup_id=sid and s.revoked_at is null and s.expires_at>clock_timestamp() and u.role='owner' and w.status='active' for share of s,u;
 if not found then return false; end if;
 select * into mb from public.mailbox_connections where startup_id=sid and provider='google' for update;
 if mb.email is not null and lower(mb.email) is distinct from lower(payload->>'email') then return false; end if;
 if mb.gmail_refresh_cipher is distinct from payload->>'expected_cipher' then return false; end if;
 if coalesce(payload->>'cipher','')='' or coalesce(payload->>'email','')='' then return false; end if;
 insert into public.mailbox_connections(startup_id,provider,email,connected,reauth_required,gmail_refresh_cipher,updated_at)
 values(sid,'google',payload->>'email',true,false,payload->>'cipher',clock_timestamp())
 on conflict(startup_id,provider) do update set email=excluded.email,connected=true,reauth_required=false,gmail_refresh_cipher=excluded.gmail_refresh_cipher,updated_at=excluded.updated_at;
 delete from public.gmail_oauth_states where startup_id=sid and provider='google';
 return true;
end $$;
revoke all on function public.gmail_mailbox_transition(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.gmail_mailbox_transition(uuid,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 26 $$;
commit;
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 26 then raise exception 'Expected schema 26'; end if; end $$;
alter table public.mailbox_connections
 add column refresh_claim uuid,
 add column refresh_until timestamptz,
 add column revocation_id uuid,
 add column revocation_acknowledged boolean not null default false;
create or replace function public.gmail_mailbox_transition(sid uuid, action text, payload jsonb default '{}'::jsonb)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare st public.gmail_oauth_states%rowtype; mb public.mailbox_connections%rowtype;
begin
 perform 1 from public.startups where id=sid for update;
 if not found then return false; end if;
 select * into mb from public.mailbox_connections where startup_id=sid and provider='google' for update;
 if mb.revocation_id is not null then
  if action='ack_revoke' and mb.revocation_id=(payload->>'operation')::uuid then
   update public.mailbox_connections set revocation_acknowledged=true where startup_id=sid and provider='google';
   return true;
  end if;
  return false;
 end if;
 if action='disconnect' then
  if mb.gmail_refresh_cipher is distinct from payload->>'expected_cipher' then return false; end if;
  if mb.gmail_refresh_cipher is not null and payload->>'operation' is null then return false; end if;
  update public.mailbox_connections set refresh_claim=null,refresh_until=null,
   revocation_id=case when mb.gmail_refresh_cipher is not null then (payload->>'operation')::uuid end,
   revocation_acknowledged=false where startup_id=sid and provider='google';
  delete from public.gmail_oauth_states where startup_id=sid and provider='google';
  update public.mailbox_connections set connected=false,reauth_required=false,gmail_refresh_cipher=null,updated_at=clock_timestamp() where startup_id=sid and provider='google';
  return true;
 end if;
 select * into st from public.gmail_oauth_states where startup_id=sid and provider='google' for update;
 if action='refresh' then
  if not coalesce(mb.connected,false) or mb.reauth_required or mb.gmail_refresh_cipher is null
   or mb.refresh_until>clock_timestamp() or st.expires_at>clock_timestamp()
   or mb.gmail_refresh_cipher is distinct from payload->>'expected_cipher' or payload->>'operation' is null then return false; end if;
  update public.mailbox_connections set refresh_claim=(payload->>'operation')::uuid,refresh_until=clock_timestamp()+interval '1 minute'
   where startup_id=sid and provider='google';
  return true;
 end if;
 if action in ('rotate','invalid','release') then
  if mb.refresh_claim is null or mb.refresh_claim is distinct from (payload->>'operation')::uuid
   or mb.gmail_refresh_cipher is distinct from payload->>'expected_cipher' or mb.refresh_until<=clock_timestamp() then return false; end if;
  update public.mailbox_connections set refresh_claim=null,refresh_until=null,
   gmail_refresh_cipher=case when action='rotate' then coalesce(nullif(payload->>'cipher',''),gmail_refresh_cipher) else gmail_refresh_cipher end,
   reauth_required=action='invalid',connected=action<>'invalid',updated_at=clock_timestamp()
   where startup_id=sid and provider='google';
  return true;
 end if;
 if action='begin' then
  if mb.refresh_until>clock_timestamp() then return false; end if;
  if st.state_hash is not null and st.expires_at>clock_timestamp() then return false; end if;
  delete from public.gmail_oauth_states where startup_id=sid and provider='google';
  insert into public.gmail_oauth_states(startup_id,provider,founder_id,session_id,state_hash,origin,expires_at)
  values(sid,'google',(payload->>'founder_id')::uuid,(payload->>'session_id')::uuid,payload->>'state_hash',payload->>'origin',clock_timestamp()+interval '10 minutes');
  return true;
 end if;
 if st.state_hash is null or st.state_hash is distinct from payload->>'state_hash' then return false; end if;
 if action='cancel' then
  delete from public.gmail_oauth_states where startup_id=sid and provider='google'; return true;
 end if;
 if st.expires_at<=clock_timestamp() or st.founder_id is distinct from (payload->>'founder_id')::uuid or st.session_id is distinct from (payload->>'session_id')::uuid or st.origin is distinct from payload->>'origin' then return false; end if;
 if action='consume' then
  if st.consumed then return false; end if;
  update public.gmail_oauth_states set consumed=true where startup_id=sid and provider='google'; return true;
 end if;
 if action<>'finish' or not st.consumed then return false; end if;
 perform 1 from public.founder_sessions s join public.users u on u.id=s.user_id and u.startup_id=s.startup_id join public.startups w on w.id=s.startup_id
 where s.id=st.session_id and s.user_id=st.founder_id and s.startup_id=sid and s.revoked_at is null and s.expires_at>clock_timestamp() and u.role='owner' and w.status='active' for share of s,u;
 if not found then return false; end if;
 select * into mb from public.mailbox_connections where startup_id=sid and provider='google' for update;
 if mb.email is not null and lower(mb.email) is distinct from lower(payload->>'email') then return false; end if;
 if mb.gmail_refresh_cipher is distinct from payload->>'expected_cipher' then return false; end if;
 if coalesce(payload->>'cipher','')='' or coalesce(payload->>'email','')='' then return false; end if;
 insert into public.mailbox_connections(startup_id,provider,email,connected,reauth_required,gmail_refresh_cipher,updated_at)
 values(sid,'google',payload->>'email',true,false,payload->>'cipher',clock_timestamp())
 on conflict(startup_id,provider) do update set email=excluded.email,connected=true,reauth_required=false,gmail_refresh_cipher=excluded.gmail_refresh_cipher,updated_at=excluded.updated_at;
 delete from public.gmail_oauth_states where startup_id=sid and provider='google';
 return true;
end $$;
revoke all on function public.gmail_mailbox_transition(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.gmail_mailbox_transition(uuid,text,jsonb) to service_role;
-- Operator only. Never clear an uncertain request based on elapsed time.
create function public.confirm_gmail_removal(sid uuid, op uuid) returns boolean
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
begin
 perform 1 from public.startups where id=sid for update;
 update public.mailbox_connections set revocation_id=null,revocation_acknowledged=false
 where startup_id=sid and provider='google' and not connected and gmail_refresh_cipher is null
 and revocation_id=op and revocation_acknowledged;
 return found;
end $$;
revoke all on function public.confirm_gmail_removal(uuid,uuid) from public,anon,authenticated,service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 27 $$;
commit;
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 27 then raise exception 'Expected schema 27'; end if; end $$;
-- Email operations use the central allowance ledger. A dispatch claim is never reclaimed.
alter table public.usage_events add column email_operation jsonb,
 add constraint email_operation_kind check(email_operation is null or
 (allowance_category in ('initial','first','second') and reserved_units=1 and jsonb_typeof(email_operation)='object'));
create unique index one_email_dispatch on public.usage_events(startup_id)
 where email_operation ? 'claim' and outcome in ('pending','uncertain');
create function public.email_accounting(sid uuid, actor uuid, revision_id uuid, action text, details jsonb default '{}')
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
 op text:='mail:'||revision_id::text;
 e usage_events; d outreach_draft_revisions; result text; category text;
begin
 perform 1 from startups where id=sid for update;
 if not found or revision_id is null or not exists(select from users where id=actor and startup_id=sid and role='owner')
 then raise exception 'Denied' using errcode='42501'; end if;
 select * into e from usage_events where startup_id=sid and operation_key=op and user_id=actor for update;
 if action='reserve' and e.id is not null then return 'duplicate'; end if;
 if action in ('reserve','claim') then
  select * into d from outreach_draft_revisions where startup_id=sid and id=revision_id and approved_by=actor and approved_at is not null for update;
  if not found or exists(select from outreach_draft_revisions where startup_id=sid and outreach_id=d.outreach_id and stage=d.stage and revision>d.revision)
   or not exists(select from outreach where startup_id=sid and id=d.outreach_id and draft_provider is not null and lower(draft_provider)<>'mock')
   then return 'NOT_APPROVED'; end if;
  category:=(array['initial','first','second'])[d.stage+1];
  if action='reserve' then
   if details->>'estimate' is null then return 'COST_BOUND_REQUIRED'; end if;
   result:=reserve_allowance(sid,actor,op,category,1,(details->>'estimate')::numeric);
   if result='reserved' then
    update usage_events set email_operation=jsonb_build_object('revision',revision_id,'hash',d.content_hash,'recipient',d.recipient)
     where startup_id=sid and operation_key=op;
   end if;
   return result;
  end if;
  if e.outcome is distinct from 'pending' or e.email_operation is null or e.email_operation ? 'claim'
    or e.allowance_category<>category or e.email_operation->>'hash' is distinct from d.content_hash
    or e.email_operation->>'recipient' is distinct from d.recipient then return 'blocked'; end if;
  perform 1 from subscriptions where startup_id=sid and id=e.subscription_id and status in ('active','trialing')
   and started_at<=clock_timestamp() and ends_at>clock_timestamp() for update;
  if not found or not exists(select from startups where id=sid and status='active') then return 'SUBSCRIPTION_REQUIRED'; end if;
  if exists(select from usage_events where startup_id=sid and email_operation ? 'claim' and outcome in ('pending','uncertain')) then return 'busy'; end if;
  if details->>'claim' is null then return 'blocked'; end if;
  update usage_events set email_operation=email_operation||jsonb_build_object('claim',(details->>'claim')::uuid,'dispatch_at',clock_timestamp()) where id=e.id;
  return 'claimed';
 end if;
 if e.email_operation is null or action is null then return 'blocked'; end if;
 if action='cancel' then
  if e.email_operation ? 'claim' then return 'blocked'; end if;
  return settle_allowance(sid,actor,op,'failed',0,0);
 end if;
 if e.email_operation->>'claim' is null or e.email_operation->>'claim' is distinct from details->>'claim' then return 'blocked'; end if;
 if action='uncertain' and e.outcome='uncertain' then return 'duplicate'; end if;
 if action='confirmed' then
  if nullif(btrim(details->>'gmail_id'),'') is null or nullif(btrim(details->>'thread_id'),'') is null then return 'blocked'; end if;
  if e.outcome='confirmed' and (e.email_operation->>'gmail_id',e.email_operation->>'thread_id') is distinct from (details->>'gmail_id',details->>'thread_id') then return 'blocked'; end if;
 elsif action='failed' then
  if (details->>'proof') is null or details->>'proof' not in ('before_dispatch','provider_rejection') then return 'blocked'; end if;
 elsif action<>'uncertain' then return 'blocked'; end if;
 result:=settle_allowance(sid,actor,op,action,case when action='confirmed' then 1 else 0 end,(details->>'cost')::numeric);
 if result='settled' then
  update usage_events set email_operation=email_operation||jsonb_strip_nulls(jsonb_build_object('gmail_id',details->>'gmail_id','thread_id',details->>'thread_id','proof',details->>'proof')) where id=e.id;
 end if;
 return result;
end $$;
revoke all on function public.email_accounting(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.email_accounting(uuid,uuid,uuid,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 28 $$;
commit;
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 28 then raise exception 'Expected schema 28'; end if; end $$;
create function public.outreach_revision(sid uuid, actor uuid, action text, payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
 o outreach; r outreach_draft_revisions; target jsonb; person jsonb;
 subj text; content text; address text; op text; result text; host text;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select from users where id=actor and startup_id=sid and role='owner')
 then raise exception 'Denied' using errcode='42501'; end if;
 if action='create' then
  o.evaluation_id:=(payload->>'evaluation')::uuid;
  o.decision_maker_id:=(payload->>'contact')::uuid;
  o.batch_id:=(payload->>'batch')::uuid;
 else
  select * into r from outreach_draft_revisions where startup_id=sid and id=(payload->>'revisionId')::uuid for update;
  if not found or exists(select from outreach_draft_revisions where startup_id=sid and outreach_id=r.outreach_id and stage=r.stage and revision>r.revision)
   then raise exception 'Stale revision'; end if;
  select * into strict o from outreach where startup_id=sid and id=r.outreach_id for update;
  if o.status not in ('draft','approved','queued') then raise exception 'Immutable submission'; end if;
 end if;
 if action='revoke' then
  if o.status='queued' then
   result:=email_accounting(sid,actor,r.id,'cancel');
   if result<>'settled' then raise exception 'Already dispatched'; end if;
   delete from outreach_restrictions where startup_id=sid and outreach_id=o.id and state='reserved';
  elsif o.status<>'approved' then raise exception 'Approval required'; end if;
 elsif action='edit' and o.status<>'draft' then raise exception 'Revoke before editing';
 elsif action is null or action not in ('create','edit','approve','enqueue','check') then raise exception 'Unsupported action'; end if;
 if action<>'revoke' then
  target:=read_discovery(sid,actor,jsonb_build_object('view','contacts','evaluationId',o.evaluation_id,
   'development',coalesce((payload->>'development')::boolean,false),'limit',1,'page',1))#>'{items,0}';
  select value into person from jsonb_array_elements(target->'contacts') where value->>'id'=o.decision_maker_id::text;
  host:=lower(target->>'domain');
  address:=person->>'email';
  if host is null or host='' or address is null or address~'[[:space:]]' or address is distinct from
   (case when action='create' then payload->>'recipient' else r.recipient end)
   or exists(select from outreach_restrictions where startup_id=sid and domain=host and (outreach_id is distinct from o.id or state<>'reserved'))
   or exists(select from mail_observations x join mail_messages m on m.id=x.message_id where m.startup_id=sid and lower(m.recipient)=lower(address)
     and (x.kind in ('BOUNCED','ADDRESS_NOT_FOUND') or (x.kind='REPLIED' and x.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))
   then raise exception 'Ineligible recipient'; end if;
 end if;
 if action='create' then
  o.prospect_id:=(target->>'id')::uuid;
  op:='outreach:'||o.batch_id||':'||o.prospect_id;
  if not exists(select from outreach_batches b where b.id=o.batch_id and b.startup_id=sid and b.user_id=actor and b.status='generating'
    and b.requested_count>(select count(*) from outreach where startup_id=sid and batch_id=b.id))
   or exists(select from outreach where startup_id=sid and batch_id=o.batch_id and prospect_id=o.prospect_id)
   or not exists(select from usage_events where startup_id=sid and user_id=actor and operation_key=op and outcome='confirmed'
     and runtime_ai->>'workflow'='outreach.generate' and runtime_ai->>'model'=payload->>'model')
   then raise exception 'Generation receipt required'; end if;
  insert into outreach(startup_id,prospect_id,decision_maker_id,evaluation_id,batch_id,draft_provider,draft_model,draft_generated_at)
   values(sid,o.prospect_id,o.decision_maker_id,o.evaluation_id,o.batch_id,payload->>'provider',payload->>'model',clock_timestamp()) returning * into o;
  r.recipient:=address;
  r.context_snapshot:=jsonb_build_object('evaluation',o.evaluation_id,'icpRevision',target->'icp_revision','domain',host,'promptVersion',payload->>'promptVersion','review',payload->'review');
  r.settings:=payload->'settings';
 elsif action<>'revoke' and (host is distinct from r.context_snapshot->>'domain' or o.prospect_id::text is distinct from target->>'id') then raise exception 'Company changed';
 end if;
 if action in ('create','edit','revoke') then
  subj:=coalesce(payload->>'subject',r.subject);
  content:=coalesce(payload->>'body',r.body);
  if length(trim(subj)) not between 1 and 200 or subj~'[[:cntrl:]]' or length(trim(content)) not between 1 and 20000 then raise exception 'Invalid draft'; end if;
  insert into outreach_draft_revisions(startup_id,outreach_id,revision,recipient,subject,body,content_hash,context_snapshot,settings)
   values(sid,o.id,coalesce(r.revision,0)+1,r.recipient,subj,content,
    encode(sha256(convert_to(jsonb_build_array(r.recipient,subj,content)::text,'UTF8')),'hex'),r.context_snapshot,r.settings)
   returning * into r;
  update outreach set subject=subj,body=content,status='draft',approved_at=null where id=o.id returning * into o;
 elsif action='approve' then
  if o.status<>'draft' or r.approved_at is not null then raise exception 'Review required'; end if;
  update outreach_draft_revisions set approved_by=actor,approved_at=clock_timestamp() where id=r.id returning * into r;
  update outreach set status='approved',approved_at=r.approved_at where id=o.id returning * into o;
 elsif action='enqueue' then
  if o.status<>'approved' or r.approved_by is distinct from actor or payload->'confirm' is distinct from 'true'::jsonb then raise exception 'Approval required'; end if;
  if not exists(select from mailbox_connections where startup_id=sid and provider='google' and connected and not reauth_required and gmail_refresh_cipher is not null)
   then raise exception 'Mailbox required'; end if;
  result:=email_accounting(sid,actor,r.id,'reserve',payload);
  if result<>'reserved' then raise exception 'Reservation unavailable'; end if;
  insert into outreach_restrictions(startup_id,domain,outreach_id,state) values(sid,host,o.id,'reserved');
  update outreach set status='queued' where id=o.id returning * into o;
 elsif action='check' and (o.status<>'queued' or r.approved_by is distinct from actor or not exists(select from outreach_restrictions where startup_id=sid and outreach_id=o.id and domain=host and state='reserved')) then raise exception 'Not queued';
 end if;
 return jsonb_build_object('id',o.id,'revisionId',r.id,'status',o.status);
end $$;
revoke all on function public.outreach_revision(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.outreach_revision(uuid,uuid,text,jsonb) to service_role;
create function public.outreach_dispatch(sid uuid, actor uuid, rid uuid, action text, payload jsonb)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare d outreach_draft_revisions; m mail_messages; result text; mid uuid; sender_address text;
begin
 perform 1 from startups where id=sid for update;
 select * into strict d from outreach_draft_revisions where id=rid and startup_id=sid and approved_by=actor and stage=0 for update;
 if action='claim' then
  perform outreach_revision(sid,actor,'check',payload||jsonb_build_object('revisionId',rid));
  select email into sender_address from mailbox_connections where startup_id=sid and provider='google' and connected and not reauth_required
    and gmail_refresh_cipher=payload->>'cipher' and email=payload->>'sender' for update;
  if not found then return 'blocked'; end if;
  result:=email_accounting(sid,actor,rid,'claim',payload);
  if result<>'claimed' then return result; end if;
  mid:=(payload->>'claim')::uuid;
  insert into mail_messages(id,startup_id,outreach_id,draft_revision_id,request_key,tracking_token,sender,recipient,subject,body,links,internet_message_id)
   values(mid,sid,d.outreach_id,rid,'outreach:'||d.outreach_id,(payload->>'token')::uuid,sender_address,d.recipient,d.subject,d.body,payload->'links','<'||mid||'@'||split_part(sender_address,'@',2)||'>');
  update outreach set status='sending' where id=d.outreach_id;
  return result;
 end if;
 if action is null or action not in ('uncertain','failed','confirmed') then return 'blocked'; end if;
 select * into strict m from mail_messages where startup_id=sid and id=(payload->>'claim')::uuid and draft_revision_id=rid for update;
 result:=email_accounting(sid,actor,rid,action,payload);
 if result<>'settled' then return result; end if;
 if action='confirmed' then
  update mail_messages set submission='SUBMITTED',gmail_id=payload->>'gmail_id',thread_id=payload->>'thread_id',accepted_at=clock_timestamp() where id=m.id;
  update outreach set status='sent',sent_at=clock_timestamp() where id=d.outreach_id;
  update outreach_restrictions set state='contacted',first_contacted_at=clock_timestamp() where startup_id=sid and outreach_id=d.outreach_id;
 elsif action='failed' then
  update mail_messages set submission='SEND_FAILED' where id=m.id;
  update outreach set status='failed' where id=d.outreach_id;
  delete from outreach_restrictions where startup_id=sid and outreach_id=d.outreach_id and state in ('reserved','uncertain');
 else
  update mail_messages set submission='DELIVERY_UNKNOWN' where id=m.id;
  update outreach set status='uncertain' where id=d.outreach_id;
  update outreach_restrictions set state='uncertain' where startup_id=sid and outreach_id=d.outreach_id;
 end if;
 return result;
end $$;
revoke all on function public.outreach_dispatch(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.outreach_dispatch(uuid,uuid,uuid,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 29 $$;
commit;
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 29 then raise exception 'Expected schema 29'; end if; end $$;
alter table public.usage_events drop constraint usage_events_allowance_category_check,
 add constraint usage_events_allowance_category_check check(allowance_category in ('prospects','qualified','dm','initial','first','second','reply','ai'));
create or replace function public.reserve_allowance(sid uuid, actor uuid, op text, category text, amount integer, estimate numeric) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; p plans; used bigint; emails bigint; costs numeric; unknowns bigint; cap integer; k text;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 if op is null or length(btrim(op)) not between 1 and 200 or amount is null or amount<0 or estimate is null or estimate<0 or estimate>99999999.99 or estimate<>round(estimate,2) or category is null or category not in ('prospects','qualified','dm','initial','first','second','reply','ai') or (category='ai' and amount<>0) or (category<>'ai' and amount=0) then raise exception 'Invalid reservation' using errcode='22023'; end if;
 if exists(select 1 from usage_events where startup_id=sid and operation_key=op) then return 'duplicate'; end if;
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for update;
 if not found then return 'SUBSCRIPTION_REQUIRED'; end if;
 select * into strict p from plans where code=sub.plan_code;
 cap:=case category when 'prospects' then p.max_prospects when 'qualified' then p.max_qualified_leads when 'dm' then p.max_dm_searches when 'initial' then p.max_initial_emails when 'first' then p.max_first_follow_ups when 'second' then p.max_second_follow_ups when 'reply' then p.max_emails else 0 end;
 select coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end) filter(where allowance_category=category),0),
 coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end) filter(where allowance_category in ('initial','first','second','reply')),0),
 coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0)) else cost_inr end),0),
 count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)
 into used,emails,costs,unknowns from usage_events where startup_id=sid and subscription_id=sub.id;
 if used+amount>cap or (category in ('initial','first','second','reply') and emails+amount>p.max_emails) then return 'ALLOWANCE_EXHAUSTED'; end if;
 if unknowns>0 or costs+estimate>p.api_cost_cap_inr then return 'SERVICE_LIMIT_REACHED'; end if;
 k:=case category when 'prospects' then 'ai_prospect' when 'qualified' then 'ai_evaluation' when 'dm' then 'dm_search' when 'initial' then 'email_sent' when 'reply' then 'email_sent' when 'ai' then 'email_draft' else 'follow_up' end;
 insert into usage_events(startup_id,user_id,kind,units,operation_key,outcome,subscription_id,allowance_category,reserved_units,reserved_cost) values(sid,actor,k,0,op,'pending',sub.id,category,amount,estimate);
 return 'reserved';
end $$;
create or replace function public.founder_allowance_usage(sid uuid, actor uuid) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; p plans; result jsonb;
begin
 if not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=now() and ends_at>now();
 if not found then return jsonb_build_object('active',false,'categories','[]'::jsonb); end if;
 select * into strict p from plans where code=sub.plan_code;
 select jsonb_agg(jsonb_build_object('category',c.name,'limit',c.cap,'consumed',u.used,'reserved',u.held,'remaining',greatest(0,c.cap-u.used-u.held)) order by c.name) into result
 from (values ('prospects',p.max_prospects),('qualified',p.max_qualified_leads),('dm',p.max_dm_searches),('initial',p.max_initial_emails),('first',p.max_first_follow_ups),('second',p.max_second_follow_ups),('emails',p.max_emails)) c(name,cap)
 cross join lateral (select coalesce(sum(units),0) used,coalesce(sum(reserved_units) filter(where outcome in ('pending','uncertain')),0) held from usage_events where startup_id=sid and subscription_id=sub.id and (allowance_category=c.name or (c.name='emails' and allowance_category in ('initial','first','second','reply')))) u;
 return jsonb_build_object('active',true,'periodStart',sub.started_at,'periodEnd',sub.ends_at,'categories',result);
end $$;
revoke all on function public.reserve_allowance(uuid,uuid,text,text,integer,numeric),public.settle_allowance(uuid,uuid,text,text,integer,numeric),public.founder_allowance_usage(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_allowance(uuid,uuid,text,text,integer,numeric),public.settle_allowance(uuid,uuid,text,text,integer,numeric),public.founder_allowance_usage(uuid,uuid) to service_role;
create function public.conversation_dispatch(sid uuid, actor uuid, mid uuid, action text, payload jsonb)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare parent mail_messages; msg mail_messages; op text:='reply:'||mid; result text;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select from users where id=actor and startup_id=sid and role='owner') then raise exception 'Denied'; end if;
 if action='claim' then
  select * into strict parent from mail_messages where startup_id=sid and id=(payload->>'parent')::uuid and submission='SUBMITTED' and thread_id is not null for update;
  if payload->'confirm' is distinct from 'true'::jsonb or coalesce(length(trim(payload->>'body')),0) not between 1 and 20000
   or parent.recipient is distinct from payload->>'recipient' or parent.sender is distinct from payload->>'sender'
   or not exists(select from mail_observations where message_id=parent.id and event_key=payload->>'eventKey' and kind='REPLIED' and reply_header=payload->>'header')
   or exists(select from hunter_suppressions where domain=lower(split_part(parent.recipient,'@',2)))
   or exists(select from mail_observations x join mail_messages m on m.id=x.message_id where m.startup_id=sid and lower(m.recipient)=lower(parent.recipient)
    and (x.kind in ('BOUNCED','ADDRESS_NOT_FOUND') or (x.kind='REPLIED' and x.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))
   then return 'blocked'; end if;
  perform 1 from mailbox_connections where startup_id=sid and provider='google' and connected and not reauth_required and email=parent.sender and gmail_refresh_cipher=payload->>'cipher' for update;
  if not found then return 'blocked'; end if;
  -- A reload can issue a fresh request ID. Serialize under the workspace lock
  -- and require reconciliation before a second reply in this thread.
  if exists(select from mail_messages x where x.startup_id=sid and x.thread_id=parent.thread_id
    and x.id<>mid and x.submission in ('SENDING','DELIVERY_UNKNOWN')) then return 'blocked'; end if;
  result:=reserve_allowance(sid,actor,op,'reply',1,(payload->>'estimate')::numeric);
  if result<>'reserved' then return result; end if;
  insert into mail_messages(id,startup_id,outreach_id,request_key,tracking_token,sender,recipient,subject,body,links,thread_id,in_reply_to,internet_message_id)
   values(mid,sid,parent.outreach_id,op,(payload->>'token')::uuid,parent.sender,parent.recipient,payload->>'subject',payload->>'body',payload->'links',parent.thread_id,payload->>'header','<'||mid||'@'||split_part(parent.sender,'@',2)||'>');
  return 'claimed';
 end if;
 select * into strict msg from mail_messages where startup_id=sid and request_key=op and id=mid for update;
 if action='confirmed' then
  if nullif(trim(payload->>'gmail_id'),'') is null or payload->>'thread_id' is distinct from msg.thread_id or
    (msg.gmail_id is not null and msg.gmail_id<>payload->>'gmail_id') then return 'blocked'; end if;
 elsif action='failed' then
  if coalesce(payload->>'proof','') not in ('before_dispatch','provider_rejection') then return 'blocked'; end if;
 elsif action is distinct from 'uncertain' then return 'blocked'; end if;
 result:=settle_allowance(sid,actor,op,action,case when action='confirmed' then 1 else 0 end,(payload->>'cost')::numeric);
 if result='settled' then
  update mail_messages set submission=case action when 'confirmed' then 'SUBMITTED' when 'failed' then 'SEND_FAILED' else 'DELIVERY_UNKNOWN' end,
   gmail_id=case when action='confirmed' then payload->>'gmail_id' end,accepted_at=case when action='confirmed' then clock_timestamp() end where id=mid;
 end if;
 return result;
end $$;
revoke all on function public.conversation_dispatch(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.conversation_dispatch(uuid,uuid,uuid,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 30 $$;
commit;
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 30 then raise exception 'Expected schema 30'; end if; end $$;
alter table public.followup_sequences add column revision_id uuid,
 add column send_revision uuid,add column sync_blocked boolean not null default false,
 add foreign key(revision_id,startup_id) references outreach_draft_revisions(id,startup_id),
 add foreign key(send_revision,startup_id) references outreach_draft_revisions(id,startup_id);

create function public.claim_due_followup() returns setof public.followup_sequences language sql security invoker
set search_path=pg_catalog,public,pg_temp as $$
 update followup_sequences set lease_id=gen_random_uuid(),lease_until=clock_timestamp()+interval '2 minutes'
 where id=(select id from followup_sequences where status in ('new','waiting','due') and next_at is not null
 and available_at<=clock_timestamp() order by available_at,id for update skip locked limit 1)
 returning *;
$$;

create function public.followup_action(sid uuid,actor uuid,seq uuid,action text,payload jsonb)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare s followup_sequences; m mail_messages; d outreach_draft_revisions; content text; result text;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select from users where startup_id=sid and id=actor and role='owner') then raise exception 'Denied'; end if;
 select * into strict s from followup_sequences where startup_id=sid and id=seq for update;
 if s.stage is distinct from (payload->>'stage')::integer or s.revision_id is distinct from (payload->>'revisionId')::uuid
  or s.status not in ('new','waiting','due','paused') or s.lease_until>clock_timestamp() then return 'blocked'; end if;
 if action in ('pause','cancel') then
  if s.send_revision is not null and email_accounting(sid,actor,s.send_revision,'cancel')<>'settled' then return 'blocked'; end if;
  update followup_sequences set status=case action when 'pause' then 'paused' else 'cancelled' end,
    approved=false,send_revision=null,revision_id=null,lease_id=null,lease_until=null where id=seq;
  return action;
 end if;
 if action='resume' and s.status='paused' then
  update followup_sequences set status='waiting',next_at=greatest(next_at,clock_timestamp()),retry_at=null where id=seq;
  return action;
 end if;
 if s.stage>2 or s.status<>'due' or s.send_revision is not null or s.sync_blocked then return 'blocked'; end if;
 select * into strict m from mail_messages where id=s.original_id and startup_id=sid and submission='SUBMITTED';
 if action in ('edit','generate') then
  content:=trim(payload->>'body');
  if coalesce(length(content),0) not between 1 and 10000 then return 'blocked'; end if;
  if action='generate' and not exists(select from usage_events where startup_id=sid and user_id=actor and outcome='confirmed' and
    operation_key=payload->>'operationKey' and runtime_ai->>'workflow'='outreach.generate') then return 'blocked'; end if;
  insert into outreach_draft_revisions(startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash,context_snapshot)
   select sid,s.outreach_id,s.stage,coalesce(max(revision),0)+1,m.subject,m.recipient,content,
    encode(sha256(convert_to(jsonb_build_array(m.subject,m.recipient,content)::text,'UTF8')),'hex'),
    jsonb_build_object('original',m.id,'operation',payload->>'operationKey')
   from outreach_draft_revisions where outreach_id=s.outreach_id and stage=s.stage returning * into d;
  update followup_sequences set revision_id=d.id,approved=false,first_body=case when stage=1 then content else first_body end,
   final_body=case when stage=2 then content else final_body end where id=seq;
  return action;
 end if;
 if s.revision_id is null then return 'blocked'; end if;
 if action='approve' and not s.approved then
  update outreach_draft_revisions set approved_by=actor,approved_at=clock_timestamp()
   where id=s.revision_id and stage=s.stage and outreach_id=s.outreach_id and approved_at is null;
  if not found then return 'blocked'; end if;
  update followup_sequences set approved=true where id=seq;
  return action;
 end if;
 if action='send' and s.approved and payload->'confirm'='true'::jsonb then
  result:=email_accounting(sid,actor,s.revision_id,'reserve',payload);
  if result<>'reserved' then return result; end if;
  update followup_sequences set send_revision=revision_id,next_at=clock_timestamp(),retry_at=null where id=seq;
  return action;
 end if;
 return 'blocked';
end $$;
revoke all on function public.claim_due_followup(),public.followup_action(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.claim_due_followup(),public.followup_action(uuid,uuid,uuid,text,jsonb) to service_role;
create function public.followup_dispatch(sid uuid,actor uuid,seq uuid,action text,payload jsonb)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare s followup_sequences; d outreach_draft_revisions; m mail_messages; result text; mid uuid:=(payload->>'claim')::uuid;
begin
 perform 1 from startups where id=sid for update;
 select * into strict s from followup_sequences where id=seq and startup_id=sid for update;
 select * into strict m from mail_messages where id=s.original_id and startup_id=sid and submission='SUBMITTED';
 select * into strict d from outreach_draft_revisions where id=s.send_revision and startup_id=sid and outreach_id=s.outreach_id and stage=s.stage and approved_by=actor;
 if action='claim' then
  if s.status<>'due' or not s.approved or s.stage>2 or s.sync_blocked or s.lease_id is null or s.lease_id is distinct from (payload->>'lease')::uuid or s.lease_until<=clock_timestamp()
   or d.id is distinct from (payload->>'revision')::uuid or d.body is distinct from payload->>'body' or d.recipient<>m.recipient
   or m.thread_id is distinct from payload->>'thread' or m.sender is distinct from payload->>'sender'
   or exists(select from mail_messages x join mail_observations e on x.id=e.message_id where x.startup_id=sid and x.outreach_id=s.outreach_id and e.kind in ('REPLIED','ADDRESS_NOT_FOUND','BOUNCED'))
   or exists(select from hunter_suppressions where domain=lower(split_part(m.recipient,'@',2)))
   then return 'blocked'; end if;
  perform 1 from mailbox_connections where startup_id=sid and provider='google' and connected and not reauth_required and email=m.sender and gmail_refresh_cipher=payload->>'cipher' for update;
  if not found then return 'blocked'; end if;
  result:=email_accounting(sid,actor,d.id,'claim',payload);
  if result<>'claimed' then return result; end if;
  insert into mail_messages(id,startup_id,outreach_id,draft_revision_id,request_key,tracking_token,sender,recipient,subject,body,links,thread_id,in_reply_to,internet_message_id)
   values(mid,sid,s.outreach_id,d.id,'followup:'||s.outreach_id||':'||s.stage,(payload->>'token')::uuid,m.sender,m.recipient,m.subject,d.body,payload->'links',m.thread_id,payload->>'header','<'||mid||'@'||split_part(m.sender,'@',2)||'>');
  return result;
 end if;
 if action is null or action not in ('confirmed','uncertain','failed') or not exists(select from mail_messages where id=mid and draft_revision_id=d.id and startup_id=sid)
  or (action='confirmed' and payload->>'thread_id' is distinct from m.thread_id) then return 'blocked'; end if;
 result:=email_accounting(sid,actor,d.id,action,payload);
 if result='settled' then
  update mail_messages set submission=case action when 'confirmed' then 'SUBMITTED' when 'failed' then 'SEND_FAILED' else 'DELIVERY_UNKNOWN' end,
   gmail_id=case when action='confirmed' then payload->>'gmail_id' end,accepted_at=case when action='confirmed' then clock_timestamp() end where id=mid;
 end if;
 return result;
end $$;
revoke all on function public.followup_dispatch(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.followup_dispatch(uuid,uuid,uuid,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 31 $$;
commit;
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

begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if public.bluecode_schema_version() is distinct from 32 then
  raise exception 'Expected schema 32';
 end if;
end $$;

-- Legacy rows are preserved and remain ineligible because purpose is NULL.
alter table public.auth_challenges
 add column purpose text,
 add column delivery_state text,
 add column invalidated_at timestamptz;

alter table public.auth_challenges
 add constraint auth_challenges_purpose
  check (purpose is null or purpose='password_reset'),
 add constraint auth_challenges_delivery_state
  check (delivery_state is null or delivery_state in ('pending','accepted','failed')),
 add constraint auth_challenges_password_recovery_shape check (
  purpose is null or (
   purpose is not null
   and purpose='password_reset'
   and delivery_state is not null
   and delivery_state in ('pending','accepted','failed')
   and otp_digest is not null
   and otp_digest ~ '^[0-9a-f]{64}$'
   and created_at is not null
   and expires_at is not null
   and expires_at=created_at+interval '5 minutes'
   and attempts is not null
   and attempts between 0 and 5
   and (
    (verified_at is null and reset_digest is null and reset_expires_at is null)
    or
    (verified_at is not null
     and reset_digest is not null
     and reset_digest ~ '^[0-9a-f]{64}$'
     and reset_expires_at is not null
     and delivery_state='accepted'
     and attempts<5
     and verified_at>=created_at
     and verified_at<expires_at
     and reset_expires_at=verified_at+interval '5 minutes')
   )
   -- Failed mail and exhausted OTPs must be terminally invalidated.
   and (delivery_state<>'failed' or invalidated_at is not null)
   and (attempts<5 or invalidated_at is not null)
   -- Consumption is a successful reset. Supersession may invalidate a
   -- verified challenge, while a consumed challenge cannot be invalidated.
   and (consumed_at is null or (verified_at is not null and invalidated_at is null))
  ) is true
 ),
 add constraint auth_challenges_invalidation_timestamp
  check (invalidated_at is null or invalidated_at>=created_at);

-- Expired rows are deliberately not excluded by time-dependent predicates.
-- The RPC will invalidate old open rows transactionally before replacement.
create unique index auth_challenges_one_open_recovery
 on public.auth_challenges(startup_id,user_id,purpose)
 where purpose='password_reset' and consumed_at is null and invalidated_at is null;
create index auth_challenges_recovery_expiry
 on public.auth_challenges(expires_at)
 where purpose='password_reset';

create table public.recovery_limits(
 action text not null check(action in ('request','verify','reset')),
 scope text not null check(scope in ('ip','account')),
 key_digest text not null check(key_digest ~ '^[0-9a-f]{64}$'),
 window_start timestamptz not null,
 hits integer not null check(hits>0),
 primary key(action,scope,key_digest)
);
alter table public.recovery_limits enable row level security;
revoke all on public.recovery_limits from public,anon,authenticated;
grant select,insert,update,delete on public.recovery_limits to service_role;
create index recovery_limits_expiry on public.recovery_limits(window_start);

create or replace function public.recovery_limit(
 p_action text,
 p_ip_key text,
 p_account_key text
)
returns text
language plpgsql
security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_ip_limit integer;
 v_account_limit integer;
 v_limit integer;
 v_scope text;
 v_key text;
 v_hits integer;
begin
 if p_action is null or p_action not in ('request','verify','reset')
  or p_ip_key is null or p_ip_key !~ '^[0-9a-f]{64}$'
  or p_account_key is null or p_account_key !~ '^[0-9a-f]{64}$' then
  raise exception 'Invalid recovery limiter input' using errcode='22023';
 end if;

 case p_action
  when 'request' then v_ip_limit:=15; v_account_limit:=5;
  when 'verify' then v_ip_limit:=20; v_account_limit:=10;
  when 'reset' then v_ip_limit:=10; v_account_limit:=5;
 end case;

 foreach v_scope in array array['ip','account'] loop
  if v_scope='ip' then
   v_key:=p_ip_key; v_limit:=v_ip_limit;
  else
   v_key:=p_account_key; v_limit:=v_account_limit;
  end if;

  insert into public.recovery_limits as rl(action,scope,key_digest,window_start,hits)
  values(p_action,v_scope,v_key,clock_timestamp(),1)
  on conflict(action,scope,key_digest) do update set (hits,window_start)=(select
   case
    when rl.window_start+interval '15 minutes'<=tick.ts then 1
    else least(rl.hits,v_limit)+1
   end,
   case
    when rl.window_start+interval '15 minutes'<=tick.ts then tick.ts
    else rl.window_start
   end from (select clock_timestamp() as ts offset 0) tick)
  returning hits into v_hits;

  if v_hits>v_limit then return v_scope||'_limited'; end if;
 end loop;
 return 'ok';
end;
$$;

revoke execute on function public.recovery_limit(text,text,text)
 from public,anon,authenticated;
grant execute on function public.recovery_limit(text,text,text) to service_role;

create or replace function public.request_password_reset(
 p_email text,
 p_id uuid,
 p_otp_digest text
)
returns text
language plpgsql
security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_email text;
 v_user_id uuid;
 v_startup_id uuid;
 v_now timestamptz;
 v_last_request timestamptz;
begin
 if p_email is null or p_id is null or p_otp_digest is null then
  raise exception 'Invalid password recovery request' using errcode='22023';
 end if;
 v_email:=lower(btrim(p_email));
 if v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
  or length(v_email)>254 or p_otp_digest !~ '^[0-9a-f]{64}$' then
  raise exception 'Invalid password recovery request' using errcode='22023';
 end if;

 select u.id,u.startup_id into v_user_id,v_startup_id
 from public.users u
 where lower(u.email)=v_email and u.role='owner';
 if not found then return 'ignored'; end if;

 -- Maintain the shared workspace -> user -> challenge lock order.
 perform 1 from public.startups s where s.id=v_startup_id for update;
 if not found then return 'ignored'; end if;
 perform 1 from public.users u
 where u.id=v_user_id and u.startup_id=v_startup_id
  and lower(u.email)=v_email and u.role='owner'
 for update;
 if not found then return 'ignored'; end if;

 v_now:=clock_timestamp();
 select max(ac.created_at) into v_last_request
 from public.auth_challenges ac
 where ac.startup_id=v_startup_id and ac.user_id=v_user_id
  and ac.purpose='password_reset';
 if v_last_request is not null
  and v_last_request+interval '60 seconds'>v_now then
  return 'ignored';
 end if;

 update public.auth_challenges ac set invalidated_at=v_now
 where ac.startup_id=v_startup_id and ac.user_id=v_user_id
  and ac.purpose='password_reset' and ac.consumed_at is null
  and ac.invalidated_at is null;

 insert into public.auth_challenges(
  id,startup_id,user_id,purpose,delivery_state,otp_digest,attempts,created_at,expires_at
 ) values(
  p_id,v_startup_id,v_user_id,'password_reset','pending',p_otp_digest,0,
  v_now,v_now+interval '5 minutes'
 );
 return 'created';
end;
$$;
revoke execute on function public.request_password_reset(text,uuid,text)
 from public,anon,authenticated;
grant execute on function public.request_password_reset(text,uuid,text) to service_role;

create or replace function public.finish_reset_delivery(
 p_email text,
 p_id uuid,
 p_accepted boolean
)
returns boolean
language plpgsql
security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_email text;
 v_user_id uuid;
 v_startup_id uuid;
 v_now timestamptz;
begin
 if p_email is null or p_id is null or p_accepted is null then
  raise exception 'Invalid password delivery result' using errcode='22023';
 end if;
 v_email:=lower(btrim(p_email));
 if v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
  or length(v_email)>254 then
  raise exception 'Invalid password delivery result' using errcode='22023';
 end if;

 select u.id,u.startup_id into v_user_id,v_startup_id
 from public.users u where lower(u.email)=v_email and u.role='owner';
 if not found then return false; end if;

 perform 1 from public.startups s where s.id=v_startup_id for update;
 if not found then return false; end if;
 perform 1 from public.users u where u.id=v_user_id and u.startup_id=v_startup_id
  and lower(u.email)=v_email and u.role='owner' for update;
 if not found then return false; end if;

 perform 1 from public.auth_challenges ac where ac.id=p_id
  and ac.startup_id=v_startup_id and ac.user_id=v_user_id
  and ac.purpose='password_reset' for update;
 if not found then return false; end if;

 v_now:=clock_timestamp();
 update public.auth_challenges ac
 set delivery_state=case when p_accepted then 'accepted' else 'failed' end,
  invalidated_at=case when p_accepted then null else v_now end
 where ac.id=p_id and ac.startup_id=v_startup_id and ac.user_id=v_user_id
  and ac.purpose='password_reset' and ac.delivery_state='pending'
  and ac.consumed_at is null and ac.invalidated_at is null
  and ac.verified_at is null and ac.expires_at>v_now;
 return found;
end;
$$;
revoke execute on function public.finish_reset_delivery(text,uuid,boolean)
 from public,anon,authenticated;
grant execute on function public.finish_reset_delivery(text,uuid,boolean) to service_role;

create or replace function public.verify_reset_otp(p_email text,p_id uuid,p_expected_digest text,p_match boolean,p_reset_digest text)
returns text
language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_email text; v_user_id uuid; v_startup_id uuid; v_now timestamptz;
 v_challenge public.auth_challenges%rowtype;
begin
 if p_email is null or p_id is null or p_match is null or p_expected_digest is null
 or p_expected_digest !~ '^[0-9a-f]{64}$' or p_reset_digest is null
 or p_reset_digest !~ '^[0-9a-f]{64}$' then
 raise exception 'Invalid recovery input' using errcode='22023'; end if;
 v_email:=lower(btrim(p_email));
 if v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
  or length(v_email)>254 then
  raise exception 'Invalid recovery input' using errcode='22023';
 end if;

 select u.id,u.startup_id into v_user_id,v_startup_id
 from public.users u where lower(u.email)=v_email and u.role='owner';
 if not found then return 'invalid'; end if;

 perform 1 from public.startups s where s.id=v_startup_id for update;
 if not found then return 'invalid'; end if;
 perform 1 from public.users u where u.id=v_user_id and u.startup_id=v_startup_id
  and lower(u.email)=v_email and u.role='owner' for update;
 if not found then return 'invalid'; end if;

 select ac.* into v_challenge from public.auth_challenges ac
 where ac.id=p_id and ac.startup_id=v_startup_id and ac.user_id=v_user_id
 and ac.purpose='password_reset' for update;
 if not found then return 'invalid'; end if;
 v_now:=clock_timestamp();
 if v_challenge.otp_digest is distinct from p_expected_digest
 or v_challenge.delivery_state is distinct from 'accepted'
 or v_challenge.invalidated_at is not null or v_challenge.consumed_at is not null
 or v_challenge.verified_at is not null or v_challenge.attempts>=5
 or v_challenge.expires_at<=v_now then return 'invalid'; end if;
 if not p_match then
 update public.auth_challenges ac set attempts=ac.attempts+1,
 invalidated_at=case when ac.attempts+1=5 then v_now else null end where ac.id=p_id;
 return 'invalid';
 end if;
 update public.auth_challenges ac set verified_at=v_now,reset_digest=p_reset_digest,
 reset_expires_at=v_now+interval '5 minutes' where ac.id=p_id;
 return 'verified';
end;
$$;
revoke execute on function public.verify_reset_otp(text,uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.verify_reset_otp(text,uuid,text,boolean,text) to service_role;

create or replace function public.complete_password_reset(p_email text,p_id uuid,p_reset_digest text,p_password_hash text)
returns boolean
language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_email text; v_user_id uuid; v_startup_id uuid; v_now timestamptz;
 v_challenge public.auth_challenges%rowtype;
begin
 if p_email is null or p_id is null or p_reset_digest is null or p_reset_digest !~ '^[0-9a-f]{64}$'
 or p_password_hash is null or p_password_hash !~ '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$' then
 raise exception 'Invalid recovery input' using errcode='22023'; end if;
 v_email:=lower(btrim(p_email));
 if v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
  or length(v_email)>254 then
  raise exception 'Invalid recovery input' using errcode='22023';
 end if;

 select u.id,u.startup_id into v_user_id,v_startup_id
 from public.users u where lower(u.email)=v_email and u.role='owner';
 if not found then return false; end if;

 perform 1 from public.startups s where s.id=v_startup_id for update;
 if not found then return false; end if;
 perform 1 from public.users u where u.id=v_user_id and u.startup_id=v_startup_id
  and lower(u.email)=v_email and u.role='owner' for update;
 if not found then return false; end if;

 select ac.* into v_challenge from public.auth_challenges ac
 where ac.id=p_id and ac.startup_id=v_startup_id and ac.user_id=v_user_id
 and ac.purpose='password_reset' for update;
 if not found then return false; end if;
 v_now:=clock_timestamp();
 if v_challenge.delivery_state is distinct from 'accepted' or v_challenge.verified_at is null
 or v_challenge.consumed_at is not null or v_challenge.invalidated_at is not null
 or v_challenge.reset_digest is distinct from p_reset_digest
 or v_challenge.reset_expires_at is null or v_challenge.reset_expires_at<=v_now then return false; end if;
 update public.auth_challenges ac set consumed_at=v_now where ac.id=p_id;
 if not found then raise exception 'Recovery invariant failed'; end if;
 update public.users u set password_hash=p_password_hash where u.id=v_user_id and u.startup_id=v_startup_id;
 if not found then raise exception 'Recovery invariant failed'; end if;
 update public.auth_challenges ac set invalidated_at=v_now where ac.user_id=v_user_id
 and ac.startup_id=v_startup_id and ac.purpose='password_reset' and ac.id<>p_id
 and ac.consumed_at is null and ac.invalidated_at is null;
 perform 1 from public.founder_sessions fs where fs.user_id=v_user_id and fs.startup_id=v_startup_id
 and fs.revoked_at is null order by fs.id for update;
 update public.founder_sessions fs set revoked_at=clock_timestamp() where fs.user_id=v_user_id
 and fs.startup_id=v_startup_id and fs.revoked_at is null;
 return true;
end;
$$;
revoke execute on function public.complete_password_reset(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.complete_password_reset(text,uuid,text,text) to service_role;

create or replace function public.issue_founder_session(p_user_id uuid,p_startup_id uuid,p_expected_hash text,p_refresh_digest text,p_login boolean)
returns table(id uuid,expires_at timestamptz)
language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_now timestamptz; v_hash text;
begin
 if p_user_id is null or p_startup_id is null or p_expected_hash is null or p_expected_hash=''
 or p_refresh_digest is null or p_refresh_digest !~ '^[0-9a-f]{64}$' or p_login is null then
 raise exception 'Invalid session input' using errcode='22023'; end if;
 perform 1 from public.startups s where s.id=p_startup_id and s.status='active' for share;
 if not found then return; end if;
 select u.password_hash into v_hash from public.users u where u.id=p_user_id
 and u.startup_id=p_startup_id and u.role in ('owner','member') for update;
 if not found or v_hash is distinct from p_expected_hash then return; end if;
 v_now:=clock_timestamp();
 if p_login then update public.users u set last_login_at=v_now where u.id=p_user_id and u.startup_id=p_startup_id; end if;
 return query insert into public.founder_sessions as fs(user_id,startup_id,refresh_digest,created_at,expires_at)
 values(p_user_id,p_startup_id,p_refresh_digest,v_now,v_now+interval '168 hours') returning fs.id,fs.expires_at;
end;
$$;
revoke execute on function public.issue_founder_session(uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.issue_founder_session(uuid,uuid,text,text,boolean) to service_role;

create or replace function public.rotate_founder_session(p_previous_digest text,p_next_digest text)
returns table(id uuid,user_id uuid,startup_id uuid,expires_at timestamptz)
language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_id uuid; v_user uuid; v_startup uuid; v_now timestamptz;
begin
 if p_previous_digest is null or p_next_digest is null or p_previous_digest !~ '^[0-9a-f]{64}$'
 or p_next_digest !~ '^[0-9a-f]{64}$' or p_previous_digest=p_next_digest then
 raise exception 'Invalid session input' using errcode='22023'; end if;
 select fs.id,fs.user_id,fs.startup_id into v_id,v_user,v_startup from public.founder_sessions fs
 where fs.refresh_digest=p_previous_digest;
 if not found then return; end if;
 perform 1 from public.startups s where s.id=v_startup and s.status='active' for share;
 if not found then return; end if;
 perform 1 from public.users u where u.id=v_user and u.startup_id=v_startup and u.role in ('owner','member') for update;
 if not found then return; end if;
 perform 1 from public.founder_sessions fs where fs.id=v_id and fs.user_id=v_user and fs.startup_id=v_startup for update;
 if not found then return; end if;
 v_now:=clock_timestamp();
 return query update public.founder_sessions fs set refresh_digest=p_next_digest
 where fs.id=v_id and fs.user_id=v_user and fs.startup_id=v_startup
 and fs.refresh_digest=p_previous_digest and fs.revoked_at is null and fs.expires_at>v_now
 returning fs.id,fs.user_id,fs.startup_id,fs.expires_at;
end;
$$;
revoke execute on function public.rotate_founder_session(text,text) from public,anon,authenticated;
grant execute on function public.rotate_founder_session(text,text) to service_role;

create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 33 $$;
commit;
begin;
do $$ begin if public.bluecode_schema_version() is distinct from 33 then raise exception 'Expected schema 33'; end if; end $$;
alter table public.subscriptions add column payment_reference text unique,
 add constraint subscription_payment_reference_valid check(payment_reference is null or (plan_code<>'trial' and length(payment_reference) between 1 and 200 and payment_reference=btrim(payment_reference)));
-- Internal trusted confirmation only. No HTTP route calls this function.
create function public.activate_paid_period(sid uuid, actor uuid, paid_plan text, payment_ref text) returns public.subscriptions
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare result public.subscriptions; t timestamptz;
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from public.users where id=actor and startup_id=sid and role='owner') then raise exception 'Denied' using errcode='42501'; end if;
 if paid_plan is null or paid_plan not in ('starter','growth','pro') or payment_ref is null or length(payment_ref) not between 1 and 200 or payment_ref<>btrim(payment_ref) then raise exception 'Invalid confirmation' using errcode='22023'; end if;
 select * into result from public.subscriptions where payment_reference=payment_ref;
 if found then
  if result.startup_id<>sid or result.plan_code<>paid_plan then raise exception 'Confirmation conflict' using errcode='23505'; end if;
  return result;
 end if;
 t:=clock_timestamp();
 if exists(select 1 from public.subscriptions where startup_id=sid and ends_at>t) then raise exception 'Existing subscription period'; end if;
 update public.subscriptions set status='expired' where startup_id=sid and status in ('active','trialing') and ends_at<=t;
 insert into public.subscriptions(startup_id,plan_code,status,started_at,ends_at,payment_reference)
 values(sid,paid_plan,'active',t,((t at time zone 'UTC')+interval '1 month') at time zone 'UTC',payment_ref) returning * into result;
 return result;
end $$;
create function public.cancel_founder_subscription(sid uuid, actor uuid) returns public.subscriptions
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare result public.subscriptions; t timestamptz;
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from public.users where id=actor and startup_id=sid and role='owner') then raise exception 'Denied' using errcode='42501'; end if;
 t:=clock_timestamp();
 select * into result from public.subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=t and ends_at>t for update;
 if not found then raise exception 'No cancellable subscription'; end if;
 if result.plan_code='trial' then
  update public.subscriptions set status='cancelled',cancelled_at=t,ends_at=greatest(t,started_at+interval '1 microsecond') where id=result.id returning * into result;
 else
  update public.subscriptions set cancel_at_period_end=true,cancelled_at=coalesce(cancelled_at,t) where id=result.id returning * into result;
 end if;
 return result;
end $$;
revoke all on function public.activate_paid_period(uuid,uuid,text,text), public.cancel_founder_subscription(uuid,uuid) from public,anon,authenticated;
grant execute on function public.activate_paid_period(uuid,uuid,text,text), public.cancel_founder_subscription(uuid,uuid) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 34 $$;
commit;

begin;
do $$ begin if public.bluecode_schema_version() is distinct from 34 then raise exception 'Expected schema 34'; end if; end $$;
create function public.guard_allowance_identity() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
begin
 if (new.subscription_id,new.allowance_category,new.reserved_units,new.reserved_cost) is distinct from
 (old.subscription_id,old.allowance_category,old.reserved_units,old.reserved_cost) then
  raise exception 'Immutable allowance reservation' using errcode='23514';
 end if;
 return new;
end $$;
create trigger allowance_identity before update on public.usage_events
 for each row when (old.allowance_category is not null) execute function public.guard_allowance_identity();
revoke all on function public.guard_allowance_identity() from public,anon,authenticated;
create or replace function public.reserve_allowance(sid uuid, actor uuid, op text, category text, amount integer, estimate numeric) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; p plans; used bigint; emails bigint; costs numeric; unknowns bigint; cap integer; k text; t timestamptz;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 if op is null or length(btrim(op)) not between 1 and 200 or amount is null or amount<0 or estimate is null or estimate<0 or estimate>99999999.99 or estimate<>round(estimate,2) or category is null or category not in ('prospects','qualified','dm','initial','first','second','reply','ai') or (category='ai' and amount<>0) or (category<>'ai' and amount=0) then raise exception 'Invalid reservation' using errcode='22023'; end if;
 if exists(select 1 from usage_events where startup_id=sid and operation_key=op) then return 'duplicate'; end if;
 t:=clock_timestamp();
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=t and ends_at>t for update;
 if not found then return 'SUBSCRIPTION_REQUIRED'; end if;
 select * into strict p from plans where code=sub.plan_code;
 cap:=case category when 'prospects' then p.max_prospects when 'qualified' then p.max_qualified_leads when 'dm' then p.max_dm_searches when 'initial' then p.max_initial_emails when 'first' then p.max_first_follow_ups when 'second' then p.max_second_follow_ups when 'reply' then p.max_emails else 0 end;
 select coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end) filter(where allowance_category=category),0),
 coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end) filter(where allowance_category in ('initial','first','second','reply')),0),
 coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0)) else cost_inr end),0),
 count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)
 into used,emails,costs,unknowns from usage_events where startup_id=sid and subscription_id=sub.id;
 if used+amount>cap or (category in ('initial','first','second','reply') and emails+amount>p.max_emails) then return 'ALLOWANCE_EXHAUSTED'; end if;
 if unknowns>0 or costs+estimate>p.api_cost_cap_inr then return 'SERVICE_LIMIT_REACHED'; end if;
 k:=case category when 'prospects' then 'ai_prospect' when 'qualified' then 'ai_evaluation' when 'dm' then 'dm_search' when 'initial' then 'email_sent' when 'reply' then 'email_sent' when 'ai' then 'email_draft' else 'follow_up' end;
 insert into usage_events(startup_id,user_id,kind,units,operation_key,outcome,subscription_id,allowance_category,reserved_units,reserved_cost) values(sid,actor,k,0,op,'pending',sub.id,category,amount,estimate);
 return 'reserved';
end $$;
create or replace function public.founder_allowance_usage(sid uuid, actor uuid) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; p plans; result jsonb; t timestamptz;
begin
 if not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 t:=clock_timestamp();
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=t and ends_at>t and exists(select 1 from startups where id=sid and status='active');
 if not found then return jsonb_build_object('active',false,'categories','[]'::jsonb); end if;
 select * into strict p from plans where code=sub.plan_code;
 select jsonb_agg(jsonb_build_object('category',c.name,'limit',c.cap,'consumed',u.used,'reserved',u.held,'remaining',greatest(0,least(c.cap-u.used-u.held,case when c.name in ('initial','first','second','reply') then p.max_emails-tot.used else c.cap end))) order by c.name) into result
 from (values ('prospects',p.max_prospects),('qualified',p.max_qualified_leads),('dm',p.max_dm_searches),('initial',p.max_initial_emails),('first',p.max_first_follow_ups),('second',p.max_second_follow_ups),('reply',p.max_emails),('emails',p.max_emails)) c(name,cap)
 cross join lateral (select coalesce(sum(units),0) used,coalesce(sum(reserved_units) filter(where outcome in ('pending','uncertain')),0) held from usage_events where startup_id=sid and subscription_id=sub.id and (allowance_category=c.name or (c.name='emails' and allowance_category in ('initial','first','second','reply')))) u
 cross join lateral (select coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end),0) used from usage_events where startup_id=sid and subscription_id=sub.id and allowance_category in ('initial','first','second','reply')) tot;
 return jsonb_build_object('active',true,'subscriptionId',sub.id,'periodStart',sub.started_at,'periodEnd',sub.ends_at,'categories',result);
end $$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 35 $$;
commit;

-- BC03-B1. usage_events.id is the execution ID. No historical row is dispatchable.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if public.bluecode_schema_version() is distinct from 35 then raise exception 'Expected schema 35'; end if;
end $$;

-- Existing operation uniqueness, actor, immutable period and reservation constraints still apply.
-- Reserve and claim commit together. Pending + dispatch timestamp means possibly sent.
alter table public.usage_events
 add column ai_request_hash text,
 add column ai_claim_hash bytea,
 add column ai_trace_id text,
 add column ai_claimed_at timestamptz,
 add column ai_dispatched_at timestamptz,
 add constraint ai_ownership_shape check (
   (ai_request_hash is null and ai_claim_hash is null and ai_trace_id is null
    and ai_claimed_at is null and ai_dispatched_at is null)
   or (allowance_category='ai' and user_id is not null and runtime_ai is not null
       and runtime_ai->>'provider'='ollama' and runtime_ai ?& array['workflow','promptVersion','model']
       and ai_request_hash ~ '^[0-9a-f]{64}$' and octet_length(ai_claim_hash)=32
       and ai_trace_id ~ '^[0-9a-f]{32}$' and ai_claimed_at is not null
       and ((ai_dispatched_at is null and outcome in ('pending','failed'))
            or ai_dispatched_at>=ai_claimed_at)) is true
 );

-- Invoker guard: the service role has table DML for other workflows. Only the
-- migration owner's narrowly scoped definer RPCs can write managed executions.
create function public.guard_ai_ownership() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op='DELETE' then
   if old.allowance_category='ai' or old.runtime_ai is not null or old.ai_run is not null then raise exception 'Retain AI execution' using errcode='23514'; end if;
   return old;
 end if;
 if tg_op='UPDATE' and old.runtime_ai is not null and
    (old.runtime_ai-'receipt',old.user_id) is distinct from (new.runtime_ai-'receipt',new.user_id) then
   raise exception 'Immutable AI identity' using errcode='23514';
 end if;
 -- Include the initial allowance INSERT before runtime_ai is attached. Protect
 -- both sides of UPDATE so an application role cannot promote a non-AI row.
 if new.allowance_category='ai' or new.runtime_ai is not null or new.ai_run is not null
    or (tg_op='UPDATE' and (old.allowance_category='ai' or old.runtime_ai is not null or old.ai_run is not null)) then
   if current_user <> pg_get_userbyid((select proowner from pg_proc
       where oid='public.guard_ai_ownership()'::regprocedure)) then
     raise exception 'AI ownership RPC required' using errcode='42501';
   end if;
   if tg_op='UPDATE' and old.ai_request_hash is not null and (
     new.ai_request_hash is distinct from old.ai_request_hash or
     (old.ai_dispatched_at is not null and
       (new.ai_dispatched_at,new.ai_claimed_at,new.ai_claim_hash,new.ai_trace_id) is distinct from
       (old.ai_dispatched_at,old.ai_claimed_at,old.ai_claim_hash,old.ai_trace_id))
   ) then raise exception 'Immutable AI dispatch' using errcode='23514'; end if;
 end if;
 return new;
end $$;
create trigger ai_ownership before insert or update or delete on public.usage_events
 for each row execute function public.guard_ai_ownership();
revoke all on function public.guard_ai_ownership() from public,anon,authenticated,service_role;
revoke truncate, trigger on public.usage_events from public,anon,authenticated,service_role;

-- The definer RPCs still call the invoker helpers as their owner. Historical
-- runtime_ai reconciliation is owner-only via settle_ai_execution on an existing
-- actor-bound row. No application path can create a new legacy reservation.
revoke all on function public.reserve_ai_execution(uuid,uuid,text,text,text,text),
 public.settle_ai_execution(uuid,uuid,text,text,jsonb),
 public.reserve_ai_run(uuid,uuid,text,jsonb,integer),
 public.finish_ai_run(uuid,uuid,text,jsonb,text,integer) from public,anon,authenticated,service_role;

create or replace function public.settle_ai_execution(sid uuid, actor uuid, op text, final_state text, receipt jsonb) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e usage_events; result text; field text; v numeric;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 select * into strict e from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and runtime_ai is not null for update;
 if final_state is null or final_state not in ('confirmed','failed','uncertain') or jsonb_typeof(receipt) is distinct from 'object' or not receipt ?& array['inputTokens','outputTokens','totalTokens','latencyMs'] or receipt-array['inputTokens','outputTokens','totalTokens','latencyMs'] <> '{}'::jsonb then raise exception 'Invalid AI receipt' using errcode='22023'; end if;
 foreach field in array array['inputTokens','outputTokens','totalTokens','latencyMs'] loop
 if jsonb_typeof(receipt->field) not in ('number','null') then raise exception 'Invalid AI receipt'; end if;
 v:=(receipt->>field)::numeric;
 if v<0 or v>9007199254740991 or (field<>'latencyMs' and v<>trunc(v)) then raise exception 'Invalid AI receipt'; end if;
 end loop;
 if (receipt->>'totalTokens')::numeric is distinct from ((receipt->>'inputTokens')::numeric+(receipt->>'outputTokens')::numeric) then raise exception 'Invalid token total'; end if;
 if e.outcome in ('confirmed','failed') and e.runtime_ai->'receipt' is distinct from receipt then raise exception 'Receipt already settled' using errcode='23514'; end if;
 -- A second report may fill missing measurements, never revise or erase evidence.
 if e.outcome='uncertain' then
   foreach field in array array['inputTokens','outputTokens','totalTokens','latencyMs'] loop
     if e.runtime_ai->'receipt'->>field is not null and
        e.runtime_ai->'receipt'->field is distinct from receipt->field then
       raise exception 'Conflicting AI measurement' using errcode='23514';
     end if;
   end loop;
   if final_state='uncertain' and e.runtime_ai->'receipt'=receipt then return 'duplicate'; end if;
 end if;
 result:=settle_allowance(sid,actor,op,final_state,0,0);
 if result='settled' then update usage_events set runtime_ai=runtime_ai||jsonb_build_object('receipt',receipt) where id=e.id; end if;
 return result;
end $$;

-- Owner-only helper. Lock workspace first, then the exact Founder and operation.
-- Late receipts do not require a currently active workspace or subscription.
create function public.lock_ai_execution(sid uuid,actor uuid,op text) returns public.usage_events
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events;
begin
 perform 1 from public.startups where id=sid for update;
 perform 1 from public.users where startup_id=sid and id=actor and role='owner' for share;
 if not found then raise exception 'Denied' using errcode='42501'; end if;
 select * into e from public.usage_events where startup_id=sid and operation_key=op for update;
 if found and (e.user_id is distinct from actor or e.allowance_category is distinct from 'ai') then
   raise exception 'Denied' using errcode='42501';
 end if;
 return e;
end $$;
revoke all on function public.lock_ai_execution(uuid,uuid,text) from public,anon,authenticated,service_role;

-- Recheck the ORIGINAL period and budget before dispatch, including after reclaim.
create function public.ai_dispatch_denial(e public.usage_events) returns text
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare sub public.subscriptions; t timestamptz;
begin
 select * into sub from public.subscriptions where startup_id=e.startup_id and id=e.subscription_id for share;
 t:=clock_timestamp();
 if not found or sub.status not in ('trialing','active') or sub.started_at>t or sub.ends_at is null or sub.ends_at<=t
    or not exists(select from public.startups where id=e.startup_id and status='active') then
   return 'SUBSCRIPTION_REQUIRED';
 end if;
 if (select count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)>0
     or coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0))
                          else cost_inr end),0) > (select api_cost_cap_inr from public.plans where code=sub.plan_code)
     from public.usage_events where startup_id=e.startup_id and subscription_id=e.subscription_id) then
   return 'SERVICE_LIMIT_REACHED';
 end if;
 return null;
end $$;
revoke all on function public.ai_dispatch_denial(public.usage_events) from public,anon,authenticated,service_role;

create function public.claim_ai_execution(sid uuid,actor uuid,op text,workflow text,version text,
 model text,request_hash text,trace_id text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; result text; token uuid; state text;
begin
 if request_hash is null or request_hash !~ '^[0-9a-f]{64}$' or trace_id is null
    or trace_id !~ '^[0-9a-f]{32}$' then raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 if e.id is not null then
   -- Missing dispatch evidence on a historical row is not evidence of non-dispatch.
   if e.ai_request_hash is null then
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state','legacy','outcome',e.outcome);
   end if;
   if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
       is distinct from (request_hash,workflow,version,model) then
     return jsonb_build_object('status','incompatible');
   end if;
   if e.outcome<>'pending' or e.ai_dispatched_at is not null
      or e.ai_claimed_at+interval '60 seconds'>clock_timestamp() then
     state:=case when e.outcome<>'pending' then e.outcome
                 when e.ai_dispatched_at is not null then 'dispatching' else 'claimed' end;
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state',state,'outcome',e.outcome);
   end if;
   result:=public.ai_dispatch_denial(e);
   if result is not null then
     perform public.settle_allowance(sid,actor,op,'failed',0,0);
     return jsonb_build_object('status',result);
   end if;
 else
   result:=public.reserve_ai_execution(sid,actor,op,workflow,version,model);
   if result<>'reserved' then return jsonb_build_object('status',result); end if;
   select * into strict e from public.usage_events where startup_id=sid and user_id=actor and operation_key=op for update;
 end if;
 token:=gen_random_uuid();
 update public.usage_events set ai_request_hash=request_hash,ai_trace_id=trace_id,
   ai_claim_hash=sha256(uuid_send(token)),ai_claimed_at=clock_timestamp() where id=e.id;
 return jsonb_build_object('status','claimed','executionId',e.id::text,'token',token);
end $$;

create function public.dispatch_ai_execution(sid uuid,actor uuid,op text,claim_token uuid) returns text
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; denial text; t timestamptz; fit public.prospect_evaluations;
 job public.discovery_jobs;
begin
 e:=public.lock_ai_execution(sid,actor,op);
 if e.ai_claim_hash is null or e.ai_claim_hash is distinct from sha256(uuid_send(claim_token))
    or e.outcome<>'pending' or e.ai_dispatched_at is not null
    or e.ai_claimed_at+interval '60 seconds'<=clock_timestamp() then return 'denied'; end if;
 denial:=public.ai_dispatch_denial(e);
 -- The subscription lock may itself have consumed the remaining claim window.
 if e.ai_claimed_at+interval '60 seconds'<=clock_timestamp() then return 'denied'; end if;
 if denial is not null then
   perform public.settle_allowance(sid,actor,op,'failed',0,0);
   return denial;
 end if;
 -- Workspace lock serializes discovery_step, begin/finish and accounting.
 -- claim_discovery takes only the job lock (SKIP LOCKED). Hold that row through
 -- commit and validate the current owner after any wait, before reading evidence.
 if e.runtime_ai->>'workflow'='intelligence.icp_fit' then
   select * into strict fit from public.prospect_evaluations
     where startup_id=sid and id=substring(op from 5)::uuid for share;
   if fit.discovery_job_id is not null then
     select * into job from public.discovery_jobs where id=fit.discovery_job_id and startup_id=sid for update;
     if not found or job.founder_id is distinct from actor or job.stopped or job.status<>'qualifying'
        or job.icp_id<>fit.icp_id or job.revision is distinct from fit.icp_revision
        or job.lease_token is null or fit.request_key is distinct from job.lease_token::text||':'||fit.prospect_id
        or job.lease_until is null or job.lease_until<=clock_timestamp() then return 'denied'; end if;
   end if;
   -- Reuse the approved revision, suppression and evidence checks. The existing
   -- operation must resolve as a duplicate without reserving new usage.
   if public.reserve_ai_execution(sid,actor,op,'intelligence.icp_fit',e.runtime_ai->>'promptVersion',
                                 e.runtime_ai->>'model') is distinct from 'duplicate' then
     raise exception 'Invalid AI reservation';
   end if;
 end if;
 t:=clock_timestamp();
 if e.ai_claimed_at+interval '60 seconds'<=t then return 'denied'; end if;
 if not exists(select from public.subscriptions where id=e.subscription_id and ends_at>t) then
   perform public.settle_allowance(sid,actor,op,'failed',0,0);
   return 'SUBSCRIPTION_REQUIRED';
 end if;
 t:=clock_timestamp();
 if e.ai_claimed_at+interval '60 seconds'<=t or (job.id is not null and job.lease_until<=t) then
   return 'denied';
 end if;
 update public.usage_events set ai_dispatched_at=t where id=e.id;
 return 'dispatching';
end $$;

create function public.settle_claimed_ai(sid uuid,actor uuid,op text,claim_token uuid,final_state text,receipt jsonb)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events;
begin
 e:=public.lock_ai_execution(sid,actor,op);
 if e.ai_dispatched_at is null or e.ai_claim_hash is distinct from sha256(uuid_send(claim_token)) then
   raise exception 'Denied' using errcode='42501';
 end if;
 return public.settle_ai_execution(sid,actor,op,final_state,receipt);
end $$;

revoke all on function public.claim_ai_execution(uuid,uuid,text,text,text,text,text,text),
 public.dispatch_ai_execution(uuid,uuid,text,uuid), public.settle_claimed_ai(uuid,uuid,text,uuid,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.claim_ai_execution(uuid,uuid,text,text,text,text,text,text),
 public.dispatch_ai_execution(uuid,uuid,text,uuid), public.settle_claimed_ai(uuid,uuid,text,uuid,text,jsonb)
 to service_role;
create or replace function public.bluecode_schema_version() returns integer
 language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 36 $$;
commit;

-- BC03-B2-P01: separate immutable validated output from accounting.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if public.bluecode_schema_version() is distinct from 36 then raise exception 'Expected schema 36'; end if;
end $$;
create table public.ai_execution_results (
 execution_id bigint primary key references public.usage_events(id) on delete restrict,
 result jsonb not null check (jsonb_typeof(result)='object' and result <> '{}'::jsonb and octet_length(result::text)<=262144),
 created_at timestamptz not null default clock_timestamp()
);
alter table public.ai_execution_results enable row level security;
revoke all on public.ai_execution_results from public,anon,authenticated,service_role;

-- Only the trusted backend submits workflow-validated output. No provider or
-- browser can write results directly. Reuse B1 locks and receipt validation.
create function public.complete_ai_execution(sid uuid,actor uuid,op text,claim_token uuid,receipt jsonb,validated_result jsonb)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; prior jsonb; status text;
begin
 e:=public.lock_ai_execution(sid,actor,op);
 if e.ai_dispatched_at is null or e.ai_claim_hash is distinct from sha256(uuid_send(claim_token)) then
   raise exception 'Denied' using errcode='42501';
 end if;
 if validated_result is null or jsonb_typeof(validated_result) is distinct from 'object' or validated_result='{}'::jsonb
    or octet_length(validated_result::text)>262144 then
   raise exception 'Invalid AI result' using errcode='22023';
 end if;
 select r.result into prior from public.ai_execution_results r where r.execution_id=e.id;
 if found then
   if prior is distinct from validated_result then raise exception 'Conflicting AI result' using errcode='23514'; end if;
   return public.settle_ai_execution(sid,actor,op,'confirmed',receipt);
 end if;
 -- Never fabricate output for a previously finalized B1 execution.
 if e.outcome not in ('pending','uncertain') then raise exception 'Already settled without result' using errcode='23514'; end if;
 status:=public.settle_ai_execution(sid,actor,op,'confirmed',receipt);
 if status is distinct from 'settled' then raise exception 'Unexpected AI settlement'; end if;
 insert into public.ai_execution_results(execution_id,result) values(e.id,validated_result);
 return status;
end $$;
revoke all on function public.complete_ai_execution(uuid,uuid,text,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.complete_ai_execution(uuid,uuid,text,uuid,jsonb,jsonb) to service_role;
-- BC03-B2-P02: internal, identity-bound result retrieval; no accounting writes.
create function public.retrieve_ai_execution_result(sid uuid,actor uuid,op text,execution_id bigint,
 workflow text,version text,model text,request_hash text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; payload jsonb;
begin
 if execution_id is null or execution_id<=0 or request_hash is null or request_hash !~ '^[0-9a-f]{64}$'
    or workflow is null or version is null or model is null or op is null then
   raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 if e.id is null then return jsonb_build_object('status','not_found'); end if;
 if e.id is distinct from execution_id then raise exception 'Denied' using errcode='42501'; end if;
 if e.ai_request_hash is null then return jsonb_build_object('status','historical'); end if;
 if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
    is distinct from (request_hash,workflow,version,model) then
   raise exception 'Denied' using errcode='42501'; end if;
 if e.outcome='confirmed' then
   select r.result into payload from public.ai_execution_results r where r.execution_id=e.id;
   if not found then return jsonb_build_object('status','historical'); end if;
   return jsonb_build_object('status','completed','executionId',e.id::text,'result',payload,'receipt',e.runtime_ai->'receipt','traceId',e.ai_trace_id);
 end if;
 return jsonb_build_object('status',e.outcome);
end $$;
revoke all on function public.retrieve_ai_execution_result(uuid,uuid,text,bigint,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.retrieve_ai_execution_result(uuid,uuid,text,bigint,text,text,text,text) to service_role;
create or replace function public.settle_claimed_ai(sid uuid,actor uuid,op text,claim_token uuid,final_state text,receipt jsonb)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events;
begin
 e:=public.lock_ai_execution(sid,actor,op);
 if e.ai_dispatched_at is null or e.ai_claim_hash is distinct from sha256(uuid_send(claim_token)) then
   raise exception 'Denied' using errcode='42501';
 end if;
 if final_state is null or final_state not in ('failed','uncertain') then
   raise exception 'Atomic completion required' using errcode='42501';
 end if;
 return public.settle_ai_execution(sid,actor,op,final_state,receipt);
end $$;
create or replace function public.bluecode_schema_version() returns integer
 language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 37 $$;
commit;

-- BC03-B3-P02. Register business intent separately from inference and accounting.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if public.bluecode_schema_version() is distinct from 37 then raise exception 'Expected schema 37'; end if;
end $$;

create table public.ai_business_applications (
 id uuid primary key default gen_random_uuid(),
 startup_id uuid not null,
 founder_id uuid not null,
 kind text not null check (kind in ('fit','initial','regenerate','followup')),
 operation_key text not null check (length(operation_key) between 1 and 200),
 workflow text not null,
 prompt_version text not null check (length(btrim(prompt_version)) between 1 and 64),
 model text not null check (length(btrim(model)) between 1 and 100),
 request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
 intent_hash text not null check (intent_hash ~ '^[0-9a-f]{64}$'),
 source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
 development boolean not null,
 settings jsonb not null check (jsonb_typeof(settings)='object'),
 request_id uuid,
 prospect_id uuid not null,
 evaluation_id uuid,
 icp_id uuid,
 icp_revision timestamptz,
 job_id uuid,
 batch_id uuid,
 item_index smallint check (item_index between 1 and 10),
 contact_id uuid,
 outreach_id uuid,
 sequence_id uuid references public.followup_sequences(id),
 original_id uuid,
 stage smallint,
 source_revision_id uuid,
 execution_id bigint unique references public.usage_events(id),
 state text not null default 'intent',
 created_at timestamptz not null default clock_timestamp(),
 bound_at timestamptz,
 -- Effect columns are reserved for consumer-specific atomic writers. No generic
 -- mark-applied capability, even for the service role.
 effect_revision_id uuid unique,
 applied_at timestamptz,
 unique(startup_id,operation_key),
 unique(startup_id,kind,request_id),
 unique(batch_id,item_index),
 unique(batch_id,prospect_id),
 foreign key(founder_id,startup_id) references public.users(id,startup_id),
 foreign key(prospect_id,startup_id) references public.prospects(id,startup_id),
 foreign key(evaluation_id,startup_id) references public.prospect_evaluations(id,startup_id),
 foreign key(icp_id,startup_id) references public.icps(id,startup_id),
 foreign key(job_id,startup_id) references public.discovery_jobs(id,startup_id),
 foreign key(job_id,prospect_id) references public.discovery_items(job_id,prospect_id),
 foreign key(batch_id,startup_id) references public.outreach_batches(id,startup_id),
 foreign key(contact_id,prospect_id,startup_id) references public.decision_makers(id,prospect_id,startup_id),
 foreign key(outreach_id,startup_id) references public.outreach(id,startup_id),
 foreign key(original_id,outreach_id,startup_id) references public.mail_messages(id,outreach_id,startup_id),
 foreign key(source_revision_id,startup_id) references public.outreach_draft_revisions(id,startup_id),
 foreign key(effect_revision_id,startup_id) references public.outreach_draft_revisions(id,startup_id),
 constraint ai_application_target check ((
   workflow=case when kind='fit' then 'intelligence.icp_fit' else 'outreach.generate' end
   and (kind='followup')=(sequence_id is not null) and (kind='followup')=(original_id is not null)
   and (kind='initial')=(batch_id is not null) and (kind='initial')=(item_index is not null)
   and (kind in ('regenerate','followup'))=(request_id is not null)
   and (kind in ('regenerate','followup'))=(outreach_id is not null)
   and (kind in ('initial','regenerate'))=(contact_id is not null)
   and (kind<>'followup')=(evaluation_id is not null)
   and (kind<>'followup')=(icp_revision is not null) and (kind<>'followup')=(icp_id is not null)
   and (kind<>'followup' or job_id is null)
   and case kind
    when 'fit' then stage is null and source_revision_id is null and operation_key='fit:'||evaluation_id
    when 'initial' then stage=0 and source_revision_id is null and operation_key='outreach:'||batch_id||':'||prospect_id
    when 'regenerate' then stage=0 and source_revision_id is not null and operation_key='outreach-regenerate:'||outreach_id||':'||request_id
    when 'followup' then stage in (1,2) and operation_key='followup-draft:'||sequence_id||':'||request_id
   end
 ) is true),
 constraint ai_application_state check (
   (state='intent' and execution_id is null and bound_at is null and applied_at is null and effect_revision_id is null)
   or (state='bound' and execution_id is not null and bound_at is not null and applied_at is null and effect_revision_id is null)
   or (state='applied' and execution_id is not null and bound_at is not null and applied_at is not null
       and (kind='fit')=(effect_revision_id is null)))
);
alter table public.ai_business_applications enable row level security;
revoke all on public.ai_business_applications from public,anon,authenticated,service_role;

-- Only the private qualification transaction may publish a fit effect.
create function public.guard_ai_application() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op in ('TRUNCATE','DELETE') then raise exception 'Retain AI application' using errcode='23514'; end if;
 if tg_op='INSERT' and new.state='intent' then return new; end if;
 if tg_op='UPDATE' and old.state='intent' and new.state='bound'
    and (to_jsonb(new)-array['execution_id','state','bound_at']) =
        (to_jsonb(old)-array['execution_id','state','bound_at'])
    and exists(select from public.usage_events u where u.id=new.execution_id
     and u.startup_id=new.startup_id and u.user_id=new.founder_id and u.operation_key=new.operation_key
     and u.allowance_category='ai' and u.outcome='pending' and u.ai_dispatched_at is null
     and u.ai_request_hash=new.request_hash and u.runtime_ai->>'workflow'=new.workflow
     and u.runtime_ai->>'promptVersion'=new.prompt_version and u.runtime_ai->>'model'=new.model)
 then return new; end if;
 if tg_op='UPDATE' and old.kind='fit' and old.state='bound' and new.state='applied'
    and (to_jsonb(new)-array['state','applied_at'])=(to_jsonb(old)-array['state','applied_at'])
    and exists(select from public.prospect_evaluations e join public.usage_events u
       on u.id=new.execution_id and u.startup_id=e.startup_id and u.operation_key=e.operation_key
       where e.id=new.evaluation_id and e.startup_id=new.startup_id and e.operation_key=new.operation_key
        and e.status<>'fit_processing' and e.completed_at is not null and u.outcome='confirmed')
 then return new; end if;
 if tg_op='UPDATE' and old.kind in ('initial','regenerate') and old.state='bound' and new.state='applied'
    and (to_jsonb(new)-array['state','applied_at','effect_revision_id'])=(to_jsonb(old)-array['state','applied_at','effect_revision_id'])
    and exists(select from public.outreach_draft_revisions r join public.outreach o on o.id=r.outreach_id
       join public.ai_execution_results x on x.execution_id=new.execution_id
       where r.id=new.effect_revision_id and r.stage=0 and r.startup_id=new.startup_id and r.approved_at is null
        and o.status='draft' and o.prospect_id=new.prospect_id and o.evaluation_id=new.evaluation_id
        and o.decision_maker_id=new.contact_id and r.context_snapshot->>'operation'=new.operation_key
        and r.subject=x.result->>'subject' and r.body=x.result->>'body' and r.settings=new.settings
        and ((new.kind='initial' and o.batch_id=new.batch_id and r.revision=1)
          or (new.kind='regenerate' and o.id=new.outreach_id and r.revision=1+(select revision from public.outreach_draft_revisions where id=new.source_revision_id))))
 then return new; end if;
 if tg_op='UPDATE' and old.kind='followup' and old.state='bound' and new.state='applied'
    and (to_jsonb(new)-array['state','applied_at','effect_revision_id'])=(to_jsonb(old)-array['state','applied_at','effect_revision_id'])
    and exists(select from public.outreach_draft_revisions r join public.followup_sequences s on s.revision_id=r.id
      join public.ai_execution_results x on x.execution_id=new.execution_id
      where r.id=new.effect_revision_id and s.id=new.sequence_id and s.startup_id=new.startup_id
      and r.startup_id=new.startup_id and r.outreach_id=new.outreach_id and r.stage=new.stage
      and not s.approved and r.approved_at is null and r.body=x.result->>'body' and r.context_snapshot->>'operation'=new.operation_key)
 then return new; end if;
 raise exception 'Immutable AI application' using errcode='23514';
end $$;
revoke all on function public.guard_ai_application() from public,anon,authenticated,service_role;
create trigger guard_ai_application before insert or update or delete on public.ai_business_applications
 for each row execute function public.guard_ai_application();
create trigger retain_ai_applications before truncate on public.ai_business_applications
 for each statement execute function public.guard_ai_application();

-- P04. Rebuild the same server-owned prompt inputs at registration, binding,
-- dispatch and application. No contact, product or recipient supplied by HTTP.
-- Acquire domain locks without waiting behind a Hunter cleanup that may
-- already need a workspace or prospect row we own. Re-read after acquisition.
create function public.lock_ai_domains(company text,recipient text default null) returns void
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'AI application requires read committed'; end if;
 if not pg_try_advisory_xact_lock(hashtextextended(lower(company),1))
    or (recipient is not null and not pg_try_advisory_xact_lock(hashtextextended(lower(recipient),1)))
 then raise exception 'Suppression busy' using errcode='40001'; end if;
end $$;
revoke all on function public.lock_ai_domains(text,text) from public,anon,authenticated,service_role;

create function public.outreach_input(sid uuid,actor uuid,eid uuid,cid uuid,settings jsonb,development boolean)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare lead jsonb; person jsonb; profile public.startups; founder text; recipient_domain text; criteria jsonb; context jsonb;
begin
 select * into strict profile from public.startups where id=sid and status='active' and onboarding_completed_at is not null for share;
 select name into strict founder from public.users where startup_id=sid and id=actor and role='owner' for share;
 select jsonb_build_object('roles',i.roles,'pain_points',i.pain_points,'objective',i.objective) into strict criteria
   from public.prospect_evaluations e join public.icps i on i.id=e.icp_id and i.startup_id=e.startup_id
   join public.discovery_items d on d.job_id=e.discovery_job_id and d.prospect_id=e.prospect_id and d.startup_id=sid
   join public.decision_makers m on m.startup_id=sid and m.prospect_id=e.prospect_id and m.id=cid
   join public.prospects p on p.startup_id=sid and p.id=e.prospect_id
   where e.startup_id=sid and e.id=eid and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
    and d.observed_at+interval '30 days'>clock_timestamp()
    and (m.data_expires_at is null or m.data_expires_at>clock_timestamp())
    and (p.data_expires_at is null or p.data_expires_at>clock_timestamp()) for share of e,i,d,m,p;
 lead:=public.read_discovery(sid,actor,jsonb_build_object('view','contacts','evaluationId',eid,
    'development',development,'page',1,'limit',1))#>'{items,0}';
 select value into strict person from jsonb_array_elements(lead->'contacts') where value->>'id'=cid::text;
 recipient_domain:=lower(split_part(person->>'email','@',2));
 perform public.lock_ai_domains(lead->>'domain',recipient_domain);
 if exists(select from public.hunter_suppressions where lower(domain) in (lower(lead->>'domain'),recipient_domain))
    or exists(select from public.outreach_restrictions where startup_id=sid and domain=recipient_domain and state='suppressed')
    or nullif(lead->>'domain','') is null or nullif(person->>'email','') is null or person->>'email'~'[[:space:]]'
    or exists(select from public.outreach_restrictions where startup_id=sid and domain=lower(lead->>'domain'))
    or exists(select from public.mail_messages x join public.mail_observations obs on obs.message_id=x.id
        where x.startup_id=sid and lower(x.recipient)=lower(person->>'email')
         and (obs.kind in ('BOUNCED','ADDRESS_NOT_FOUND') or
              (obs.kind='REPLIED' and obs.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))
 then raise exception 'Invalid contact'; end if;
 context:=jsonb_build_object('company',lead->'company','product',profile.product,'position',person->'position',
   'name',person->'name','signature',jsonb_build_array(founder,profile.company_name),'icp',criteria,'settings',settings,
   'evidence',jsonb_strip_nulls(jsonb_build_object('company',lead->'company','industry',nullif(lead->>'industry',''),
     'description',nullif(lead->>'description',''),'position',person->'position')));
 if settings->>'callToAction'='booking' then
   if coalesce(profile.booking_url,'')!~*'^https://(www\.)?calendly\.com/' then raise exception 'Invalid booking URL'; end if;
   context:=context||jsonb_build_object('bookingUrl',profile.booking_url);
 end if;
 return jsonb_build_object('context',context,'recipient',person->>'email','domain',lower(lead->>'domain'),'prospectId',lead->'id');
end $$;
revoke all on function public.outreach_input(uuid,uuid,uuid,uuid,jsonb,boolean) from public,anon,authenticated,service_role;

-- Owner-only. The caller has locked workspace, Founder, operation and subscription.
-- Take target locks only after those locks. The discovery/follow-up claimers
-- hold just their own row; never wait on a delivery reservation from here.
-- Invalidating transitions must fence even an empty first draft.
alter table public.followup_sequences add column generation_epoch bigint not null default 0;
alter table public.mailbox_connections add column generation_identity uuid not null default gen_random_uuid();
create function public.fence_followup_generation() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if tg_table_name='mailbox_connections' then
   new.generation_identity:=gen_random_uuid();
 else
   new.generation_epoch:=old.generation_epoch+case when new.stage is distinct from old.stage
     or (old.status is distinct from new.status and new.status not in ('waiting','due'))
     or (old.status='due' and new.status='waiting') then 1 else 0 end;
 end if;
 return new;
end $$;
revoke all on function public.fence_followup_generation() from public,anon,authenticated,service_role;
create trigger followup_generation_epoch before update on public.followup_sequences
 for each row execute function public.fence_followup_generation();
-- OAuth connection upserts explicitly write email, including same-address replacements.
-- Credential rotation only updates the cipher and refresh metadata.
create trigger mailbox_generation_identity before insert or update of email,generation_identity on public.mailbox_connections
 for each row execute function public.fence_followup_generation();
create trigger mailbox_generation_connection before update of connected on public.mailbox_connections
 for each row when(old.connected is distinct from new.connected) execute function public.fence_followup_generation();

-- Share hunter_suppress's domain namespace across direct DML and discovery 451.
create function public.serialize_followup_suppression() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(lower(new.domain),1));
 return new;
end $$;
revoke all on function public.serialize_followup_suppression() from public,anon,authenticated,service_role;
create trigger tenant_followup_suppression before insert or update on public.outreach_restrictions
 for each row when(new.state='suppressed') execute function public.serialize_followup_suppression();
create trigger global_followup_suppression before insert or update on public.hunter_suppressions
 for each row execute function public.serialize_followup_suppression();

-- P05: reconstruct the exact server-owned follow-up prompt.
create function public.followup_input(a public.ai_business_applications) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare m public.mail_messages; p public.prospects; profile public.startups; person public.decision_makers; prior jsonb;
begin
 select * into strict m from public.mail_messages where id=a.original_id and startup_id=a.startup_id for share;
 select * into strict p from public.prospects where id=a.prospect_id and startup_id=a.startup_id for share;
 select * into strict profile from public.startups where id=a.startup_id and status='active' and onboarding_completed_at is not null for share;
 select * into strict person from public.decision_makers where startup_id=a.startup_id and prospect_id=p.id
   and lower(email)=lower(m.recipient) and (data_expires_at is null or data_expires_at>clock_timestamp()) for share;
 perform 1 from public.mailbox_connections where startup_id=a.startup_id and provider='google' and connected
   and not reauth_required and email=m.sender for share;
 if not found then raise exception 'Invalid follow-up mailbox'; end if;
 if p.pipeline_status~*'(declined|not interested|rejected|do not contact|unsubscrib|meeting booked|closed|bounced)'
   or coalesce(p.ui->>'status','')~*'(declined|not interested|rejected|do not contact|unsubscrib|meeting booked|closed|bounced)'
   or lower(coalesce(p.ui->>'replyIntent',p.ui->>'intent','')) in ('negative','unsubscribe')
   or p.ui->>'replyReceived'='true' or p.ui->>'unsubscribed'='true' or p.ui->>'doNotContact'='true'
   or p.ui->>'meetingBooked'='true' or p.ui->>'bookingLinkSent'='true'
   or exists(select from public.outreach_restrictions where startup_id=a.startup_id and domain=lower(p.domain) and state='suppressed')
   or exists(select from public.mail_messages x join public.mail_observations obs on obs.message_id=x.id
      where x.startup_id=a.startup_id and lower(x.recipient)=lower(m.recipient)
      and (obs.kind in ('BOUNCED','ADDRESS_NOT_FOUND') or (obs.kind='REPLIED' and obs.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))
 then raise exception 'Invalid follow-up recipient'; end if;
 select jsonb_agg(jsonb_build_object('subject',subject,'body',body) order by request_key desc) into prior
   from public.mail_messages where startup_id=a.startup_id and outreach_id=a.outreach_id and submission='SUBMITTED'
   and (id=m.id or (a.stage=2 and request_key='followup:'||a.outreach_id||':1'));
 if jsonb_array_length(prior) is distinct from a.stage::integer then raise exception 'Missing sent context'; end if;
 return jsonb_build_object('company',p.company,'product',profile.product,'position',person.position,
   'signature',profile.company_name,'name',person.name,'contactId',person.id,'settings',a.settings,'prior',prior,'evidence',jsonb_build_object('company',p.company));
end $$;
revoke all on function public.followup_input(public.ai_business_applications) from public,anon,authenticated,service_role;

create function public.ai_application_source(a public.ai_business_applications, recovery_token uuid default null) returns text
language plpgsql security invoker set search_path=pg_catalog,pg_temp set timezone='UTC' as $$
declare
 e public.prospect_evaluations; j public.discovery_jobs; b public.outreach_batches;
 o public.outreach; s public.followup_sequences; r public.outreach_draft_revisions;
 m public.mail_messages; previous public.mail_messages; p public.prospects;
 mailbox_identity uuid; recipient_domain text; observation jsonb; source jsonb; lead jsonb; contact jsonb; t timestamptz;
begin
 if a.kind in ('regenerate','followup') then
   if a.kind='followup' then
     select * into strict s from public.followup_sequences where id=a.sequence_id and startup_id=a.startup_id
       and outreach_id=a.outreach_id and original_id=a.original_id and stage=a.stage
       and revision_id is not distinct from a.source_revision_id and status='due'
       and not approved and send_revision is null and not sync_blocked and (lease_until is null or lease_until<=clock_timestamp()) for share;
   end if;
   select * into strict o from public.outreach where id=a.outreach_id and startup_id=a.startup_id and prospect_id=a.prospect_id for share;
   if a.source_revision_id is not null then
     select * into strict r from public.outreach_draft_revisions where id=a.source_revision_id
       and startup_id=a.startup_id and outreach_id=o.id and stage=a.stage for share;
     if exists(select from public.outreach_draft_revisions where outreach_id=o.id and stage=a.stage and revision>r.revision)
       then raise exception 'Stale revision'; end if;
   end if;
 end if;
 if a.kind='followup' then
   if o.status<>'sent' or (r.id is null and exists(select from public.outreach_draft_revisions where outreach_id=o.id and stage=a.stage)) or (r.id is not null and r.approved_at is not null) or a.settings is distinct from '{"callToAction":"reply"}'::jsonb then raise exception 'Invalid follow-up state'; end if;
   select * into strict m from public.mail_messages where id=s.original_id and startup_id=a.startup_id
     and outreach_id=o.id and request_key='outreach:'||o.id and submission='SUBMITTED'
     and thread_id is not null and gmail_id is not null and body is not null for share;
   select * into strict p from public.prospects where startup_id=a.startup_id and id=o.prospect_id for share;
   recipient_domain:=lower(split_part(m.recipient,'@',2));
   perform public.lock_ai_domains(p.domain,recipient_domain);
   select generation_identity into strict mailbox_identity from public.mailbox_connections
     where startup_id=a.startup_id and provider='google' for share;
   if s.stage=2 then
     select * into strict previous from public.mail_messages where startup_id=a.startup_id
       and outreach_id=o.id and request_key='followup:'||o.id||':1' and submission='SUBMITTED'
       and thread_id=m.thread_id and sender=m.sender and recipient=m.recipient and body is not null for share;
   end if;
   if exists(select from public.mail_messages x join public.mail_observations obs on obs.message_id=x.id
             where x.startup_id=a.startup_id and x.outreach_id=o.id and obs.kind in ('REPLIED','BOUNCED','ADDRESS_NOT_FOUND'))
      or exists(select from public.outreach_replies where startup_id=a.startup_id and outreach_id=o.id)
      or exists(select from public.hunter_suppressions where lower(domain) in (recipient_domain,lower(p.domain)))
      or exists(select from public.outreach_restrictions where startup_id=a.startup_id and domain=recipient_domain and state='suppressed')
      or not exists(select from public.decision_makers where startup_id=a.startup_id and prospect_id=o.prospect_id
                     and lower(email)=lower(m.recipient) and (data_expires_at is null or data_expires_at>clock_timestamp()))
   then raise exception 'Invalid follow-up context'; end if;
   source:=jsonb_build_array(s.id,s.generation_epoch,mailbox_identity,s.stage,s.approved,s.first_sent_at,m.id,m.thread_id,m.sender,m.recipient,
     m.gmail_id,m.subject,m.body,previous.id,previous.gmail_id,previous.subject,previous.body,r.id,r.content_hash,r.approved_at,public.followup_input(a));
 else
   select * into strict e from public.prospect_evaluations where id=a.evaluation_id and startup_id=a.startup_id
    and prospect_id=a.prospect_id and icp_id=a.icp_id and icp_revision=a.icp_revision
    and discovery_job_id is not distinct from a.job_id for share;
   perform 1 from public.icps where startup_id=a.startup_id and id=e.icp_id and is_approved
     and approved_at=updated_at and approved_at=e.icp_revision for share;
   if not found then raise exception 'Stale ICP'; end if;
   if a.kind='fit' then
     if not exists(select from public.startups where id=a.startup_id and onboarding_completed_at is not null and status='active')
       or e.status<>'fit_processing' or e.request_key is null or e.mode<>'icp_fit_only'
       or e.prompt_version<>a.prompt_version or e.scoring_version<>'1'
       or e.criteria_snapshot->'mappingBlockedReason' is distinct from 'null'::jsonb
       or nullif(btrim(e.criteria_snapshot#>>'{company,type}'),'') is null
       or not exists(select from public.prospect_icps where startup_id=a.startup_id and prospect_id=e.prospect_id and icp_id=e.icp_id for share)
     then raise exception 'Invalid fit intent'; end if;
     if a.job_id is not null then
       select * into strict j from public.discovery_jobs where id=a.job_id and startup_id=a.startup_id
        and founder_id=a.founder_id and status='qualifying' and not stopped and icp_id=e.icp_id
        and revision=e.icp_revision and pending_op is null and
         ((recovery_token is null and lease_token::text||':'||e.prospect_id=e.request_key)
          or lease_token=recovery_token) for share;
       select jsonb_build_array(j.criteria_snapshot,d.observation,d.company_type,d.observed_at)
        into observation from public.discovery_items d join public.prospects q on q.id=d.prospect_id and q.startup_id=d.startup_id
        where d.job_id=j.id and d.startup_id=a.startup_id and d.prospect_id=e.prospect_id
          and d.issue is null and d.observation->>'domain'=lower(q.domain) and d.observed_at+interval '30 days'>clock_timestamp() for share of d;
       if not found then raise exception 'Invalid observation'; end if;
     end if;
   else
     if a.kind='initial' then
       select * into strict b from public.outreach_batches where id=a.batch_id and startup_id=a.startup_id
        and user_id=a.founder_id and status='generating' and requested_count>=a.item_index and settings=a.settings for share;
       if exists(select from public.outreach where batch_id=b.id and prospect_id=e.prospect_id) then raise exception 'Already drafted'; end if;
     elsif o.status<>'draft' or o.evaluation_id is distinct from e.id or o.decision_maker_id is distinct from a.contact_id
           or r.approved_at is not null then raise exception 'Invalid regeneration'; end if;
     if a.prompt_version<>'1' then raise exception 'Unsupported draft version'; end if;
     contact:=public.outreach_input(a.startup_id,a.founder_id,e.id,a.contact_id,a.settings,a.development);
     if (contact->>'prospectId')::uuid is distinct from a.prospect_id
        or (a.kind='regenerate' and (r.recipient is distinct from contact->>'recipient' or r.settings<>a.settings
           or r.context_snapshot->>'domain' is distinct from contact->>'domain'
           or o.approved_at is not null or o.subject<>r.subject or o.body<>r.body))
     then raise exception 'Invalid regeneration'; end if;
   end if;
   source:=jsonb_build_array(e.id,e.icp_id,e.icp_revision,e.criteria_snapshot,e.scoring_version,e.prompt_version,
     e.mode,e.status,e.discovery_job_id,observation,b.request_key,b.requested_count,contact,r.id,r.content_hash,r.approved_at,r.subject,r.body,r.context_snapshot);
 end if;
 select * into strict p from public.prospects where id=a.prospect_id and startup_id=a.startup_id for share;
 if a.kind='fit' then perform public.lock_ai_domains(p.domain); end if;
 t:=clock_timestamp();
 if (p.data_expires_at is not null and p.data_expires_at<=t)
    or exists(select from public.hunter_suppressions where lower(domain)=lower(p.domain))
    or (j.id is not null and (j.lease_until is null or j.lease_until<=t))
 then raise exception 'Invalid business context'; end if;
 return encode(sha256(convert_to(jsonb_build_array(source,p.domain,p.company)::text,'UTF8')),'hex');
exception when no_data_found or too_many_rows then raise exception 'Invalid business context' using errcode='22023';
end $$;
revoke all on function public.ai_application_source(public.ai_business_applications,uuid) from public,anon,authenticated,service_role;

-- One item per call. A batch consumer must register its whole selection in
-- one transaction before dispatch. target is a strict wire format, not storage.
create function public.prepare_ai_application(sid uuid, actor uuid, op text, application_kind text,
 workflow_name text, version text, model_name text, request_hash text, target jsonb, generation_settings jsonb,
 development boolean default false, worker_token uuid default null) returns uuid
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; prior public.ai_business_applications; expected jsonb; u public.usage_events;
begin
 u:=public.lock_ai_execution(sid,actor,op);
 if not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
 if jsonb_typeof(target) is distinct from 'object' or jsonb_typeof(generation_settings) is distinct from 'object'
    or octet_length(generation_settings::text)>262144 or development is null or application_kind is null
    or workflow_name is null or version is null or model_name is null or request_hash is null or op is null
 then raise exception 'Invalid AI intent' using errcode='22023'; end if;
 a.intent_hash:=encode(sha256(convert_to(jsonb_build_array(application_kind,workflow_name,version,model_name,
   request_hash,target,generation_settings,development)::text,'UTF8')),'hex');
 select * into prior from public.ai_business_applications where startup_id=sid and operation_key=op for update;
 if found then
   if prior.founder_id<>actor or prior.intent_hash<>a.intent_hash then raise exception 'Conflicting AI intent' using errcode='23514'; end if;
   return prior.id;
 end if;
 -- Existing or historical executions can never be adopted, including an
 -- interrupted legacy reservation without a dispatch marker.
 if u.id is not null then raise exception 'Unbound existing execution' using errcode='23514'; end if;
 perform 1 from public.subscriptions where startup_id=sid and status in ('active','trialing')
  and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if not exists(select from public.startups where id=sid and onboarding_completed_at is not null) then raise exception 'ONBOARDING_REQUIRED'; end if;
 a.id:=gen_random_uuid(); a.startup_id:=sid; a.founder_id:=actor; a.kind:=application_kind; a.operation_key:=op;
 a.workflow:=workflow_name; a.prompt_version:=version; a.model:=model_name; a.request_hash:=request_hash;
 a.settings:=generation_settings; a.development:=development; a.state:='intent'; a.created_at:=clock_timestamp();
 if a.kind in ('fit','initial') then
   a.evaluation_id:=(target->>'evaluationId')::uuid;
   expected:=jsonb_build_object('evaluationId',a.evaluation_id);
   if a.kind='initial' then
     a.batch_id:=(target->>'batchId')::uuid; a.item_index:=(target->>'itemIndex')::smallint;
     a.contact_id:=(target->>'contactId')::uuid; a.stage:=0;
     expected:=expected||jsonb_build_object('batchId',a.batch_id,'itemIndex',a.item_index,'contactId',a.contact_id);
   end if;
 elsif a.kind in ('regenerate','followup') then
   a.request_id:=(target->>'requestId')::uuid; a.source_revision_id:=(target->>'revisionId')::uuid;
   expected:=jsonb_build_object('requestId',a.request_id,'revisionId',a.source_revision_id);
   if a.kind='regenerate' then
     a.outreach_id:=(target->>'outreachId')::uuid; a.stage:=0;
     select evaluation_id,decision_maker_id into strict a.evaluation_id,a.contact_id
       from public.outreach where id=a.outreach_id and startup_id=sid;
     expected:=expected||jsonb_build_object('outreachId',a.outreach_id);
   else
     a.sequence_id:=(target->>'sequenceId')::uuid; a.stage:=(target->>'stage')::smallint;
     select s.outreach_id,s.original_id,o.prospect_id into strict a.outreach_id,a.original_id,a.prospect_id
       from public.followup_sequences s join public.outreach o on o.id=s.outreach_id and o.startup_id=s.startup_id
       where s.id=a.sequence_id and s.startup_id=sid;
     expected:=expected||jsonb_build_object('sequenceId',a.sequence_id,'stage',a.stage);
   end if;
 end if;
 if expected is distinct from target then raise exception 'Invalid AI target' using errcode='22023'; end if;
 if a.kind<>'followup' then
   select prospect_id,icp_id,icp_revision,discovery_job_id into strict a.prospect_id,a.icp_id,a.icp_revision,a.job_id
     from public.prospect_evaluations where id=a.evaluation_id and startup_id=sid;
 end if;
 if a.kind='fit' and a.job_id is not null then
   if worker_token is null or not exists(select from public.discovery_jobs where id=a.job_id
     and startup_id=sid and lease_token=worker_token and founder_id=actor for share)
   then raise exception 'Lease lost' using errcode='42501'; end if;
 elsif worker_token is not null then raise exception 'Unexpected lease' using errcode='22023'; end if;
 a.source_hash:=public.ai_application_source(a);
 insert into public.ai_business_applications select a.*;
 return a.id;
exception when no_data_found or too_many_rows then raise exception 'Invalid AI target' using errcode='22023';
end $$;
revoke all on function public.prepare_ai_application(uuid,uuid,text,text,text,text,text,text,jsonb,jsonb,boolean,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.prepare_ai_application(uuid,uuid,text,text,text,text,text,text,jsonb,jsonb,boolean,uuid) to service_role;

-- B1 writes the first fingerprint in the same transaction as reservation.
-- AFTER lets the identity guard inspect the actual ledger row. Raising rolls
-- back the reservation/claim or dispatch marker before any provider call.
create function public.bind_ai_application() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; t timestamptz;
begin
 select * into a from public.ai_business_applications where startup_id=new.startup_id and operation_key=new.operation_key for update;
 if not found then
   if new.runtime_ai->>'workflow'='intelligence.icp_fit' then raise exception 'Fit intent required' using errcode='42501'; end if;
   if new.operation_key like 'outreach:%' or new.operation_key like 'outreach-regenerate:%' or new.operation_key like 'followup-draft:%'
   then raise exception 'Outreach intent required' using errcode='42501'; end if;
   return new;
 end if;
 if a.kind='initial' and (select count(*) from public.ai_business_applications where batch_id=a.batch_id)
     is distinct from (select requested_count from public.outreach_batches where id=a.batch_id)
 then raise exception 'Incomplete batch'; end if;
 if (a.founder_id,a.workflow,a.prompt_version,a.model,a.request_hash) is distinct from
    (new.user_id,new.runtime_ai->>'workflow',new.runtime_ai->>'promptVersion',new.runtime_ai->>'model',new.ai_request_hash)
    or a.state='applied' or (a.execution_id is not null and a.execution_id<>new.id)
    or (new.ai_dispatched_at is not null and a.execution_id is distinct from new.id)
 then raise exception 'Conflicting AI execution' using errcode='23514'; end if;
 if a.source_hash is distinct from public.ai_application_source(a) then raise exception 'Stale business source' using errcode='23514'; end if;
 t:=clock_timestamp();
 if new.ai_claimed_at+interval '60 seconds'<=t or not exists(select from public.subscriptions
    where startup_id=a.startup_id and id=new.subscription_id and status in ('active','trialing') and started_at<=t and ends_at>t)
 then raise exception 'Expired AI authorization' using errcode='42501'; end if;
 if a.state='intent' then
   update public.ai_business_applications set state='bound',execution_id=new.id,bound_at=t where id=a.id;
 end if;
 return new;
end $$;
revoke all on function public.bind_ai_application() from public,anon,authenticated,service_role;
create trigger bind_ai_application after update of ai_request_hash,ai_dispatched_at on public.usage_events
 for each row when (new.ai_request_hash is not null) execute function public.bind_ai_application();

-- Recovery is a read, never a call to claim, dispatch or settle. The first
-- lookup can recover the exact BIGINT as text after an interrupted claim.
create function public.read_ai_application(sid uuid,actor uuid,application_id uuid,op text,execution_id bigint default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; response jsonb;
begin
 u:=public.lock_ai_execution(sid,actor,op);
 if not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
 select * into a from public.ai_business_applications where id=application_id and startup_id=sid and founder_id=actor and operation_key=op;
 if not found or a.execution_id is distinct from u.id or (execution_id is not null and a.execution_id is distinct from execution_id)
 then raise exception 'Denied' using errcode='42501'; end if;
 response:=jsonb_build_object('applicationId',a.id,'state',a.state,'executionId',a.execution_id::text);
 if a.state='applied' then
   return response||jsonb_build_object('effectId',coalesce(a.effect_revision_id,a.evaluation_id));
 end if;
 if execution_id is null then return response; end if;
 if not exists(select from public.subscriptions where startup_id=sid and status in ('active','trialing')
     and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 return response||jsonb_build_object('execution',public.retrieve_ai_execution_result(
   sid,actor,op,a.execution_id,a.workflow,a.prompt_version,a.model,a.request_hash));
end $$;
revoke all on function public.read_ai_application(uuid,uuid,uuid,text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.read_ai_application(uuid,uuid,uuid,text,bigint) to service_role;

-- Managed operations must never fall through to a receipt-only writer.
-- Follow-up receipt writers retain the P02 fence.
create function public.guard_managed_business_write() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare managed boolean;
begin
 if current_user <> (select pg_get_userbyid(relowner) from pg_class where oid='public.ai_business_applications'::regclass) then
   raise exception 'Managed AI application required' using errcode='42501'; end if;
 select exists(select from public.ai_business_applications a where a.startup_id=new.startup_id
       and a.operation_key=new.context_snapshot->>'operation') into managed;
 if not managed then raise exception 'Managed AI application required' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function public.guard_managed_business_write() from public,anon,authenticated,service_role;
create trigger managed_followup_write before insert or update of context_snapshot on public.outreach_draft_revisions
 for each row when (new.stage>0 and new.context_snapshot->>'operation' is not null) execute function public.guard_managed_business_write();

-- BC03-B3-P03. The evaluation keyed by job and prospect drives both discovery
-- progress and contact eligibility. Never overwrite shared prospect scores.
revoke insert,update,delete,truncate,trigger on public.prospect_evaluations from public,anon,authenticated,service_role;
-- Keep the original snapshot builder private. Require a locked Founder
-- identity before accepting a reservation, including for jobless requests.
alter function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) rename to reserve_fit_snapshot;
revoke all on function public.reserve_fit_snapshot(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
create function public.begin_fit_evaluation(sid uuid,actor uuid,pid uuid,iid uuid,job uuid,req text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found then raise exception 'Denied'; end if;
 perform 1 from public.users where startup_id=sid and id=actor and role='owner' for share;
 if not found then raise exception 'Denied'; end if;
 if job is not null then
   perform 1 from public.discovery_jobs j join public.discovery_items d on d.job_id=j.id and d.startup_id=j.startup_id
    where j.startup_id=sid and j.id=job and j.founder_id=actor and j.icp_id=iid and j.status='qualifying'
     and not j.stopped and j.pending_op is null and j.lease_until>clock_timestamp()
     and req=j.lease_token::text||':'||pid and d.prospect_id=pid and d.issue is null for share of j,d;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 return public.reserve_fit_snapshot(sid,actor,pid,iid,job,req);
end $$;
revoke all on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) to service_role;

-- Protect the business operation namespace on both sides of any change.
-- Generic BC-07 functions are invokers. Only the application transaction
-- may write the per-prospect qualification event through them.
create function public.guard_fit_allowance() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if ((tg_op<>'INSERT' and old.operation_key like 'qualified:%') or
     (tg_op<>'DELETE' and new.operation_key like 'qualified:%')) and
    current_user<>pg_get_userbyid((select proowner from pg_proc where oid='public.guard_fit_allowance()'::regprocedure))
 then raise exception 'Qualification application required' using errcode='42501'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.guard_fit_allowance() from public,anon,authenticated,service_role;
create trigger guard_fit_allowance before insert or update or delete on public.usage_events
 for each row execute function public.guard_fit_allowance();

-- Same order as icp-fit.js: ECMAScript trim, NFKC, locale-neutral lowercase.
-- Use the Unicode collation even in a C-locale disposable cluster.
do $$ begin
 if to_regcollation('pg_catalog."pg_unicode_fast"') is not null then
   create collation public.fit_unicode from pg_catalog."pg_unicode_fast";
 else
   create collation public.fit_unicode from pg_catalog."und-x-icu";
 end if;
end $$;
create function public.fit_label(v text) returns text
language sql immutable strict security invoker set search_path=pg_catalog,pg_temp as $$
 select lower(normalize(btrim(v,U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'),NFKC)
   collate public.fit_unicode)
$$;
revoke all on function public.fit_label(text) from public,anon,authenticated,service_role;

-- Private schema-25 writer. The current lease fences writes independently
-- of the immutable request key recorded by the original worker.
create function public.write_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb, worker_token uuid) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text; blocked text; current_cycle uuid;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 if (e.discovery_job_id is not null and not exists(select from discovery_jobs j join discovery_items d on d.job_id=j.id join prospects p on p.id=d.prospect_id
        where j.id=e.discovery_job_id and j.startup_id=sid and j.founder_id=actor and j.status='qualifying'
          and j.icp_id=e.icp_id and j.revision=e.icp_revision and j.lease_until>clock_timestamp()
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
          and d.prospect_id=e.prospect_id and j.lease_token=worker_token and not j.stopped
          and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
          and not exists(select from hunter_suppressions where domain=lower(p.domain)))) or not (e.criteria_snapshot ? 'mappingBlockedReason') then
   raise exception 'Invalid evaluation context';
 end if;
 if e.criteria_snapshot->>'mappingBlockedReason' is not null and result->>'status' is distinct from 'insufficient_data' then raise exception 'Snapshot mapping blocked'; end if;
 s:=result->>'status';
 op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed')
    or not (result ? 'fitScore') or jsonb_typeof(result->'fitScore') not in ('number','null')
    or jsonb_typeof(result->'confidence') not in ('number','null')
    or jsonb_typeof(result->'components') <> 'object' then
   raise exception 'Invalid result';
 end if;
 fit:=(result->>'fitScore')::numeric;
 if fit not between 0 and 100 or (result->>'confidence')::numeric not between 0 and 100
    or (fit is null and result->>'confidence' is not null)
    or (s='fit_passed' and (fit is null or fit<70))
    or (s='fit_failed' and fit>=70)
    or (s in ('insufficient_data','failed') and fit is not null)
    or (fit is null and result #>> '{components,relevance}' is not null)
    or exists (select from jsonb_each(result->'components') c
               where case jsonb_typeof(c.value)
                 when 'null' then false
                 when 'number' then c.value::numeric not between 0 and 100
                 else true end) then
   raise exception 'Invalid result';
 end if;

 -- Only a confirmed, deterministic exclusion can fail fit without a score.
 if s='fit_failed' and fit is null then
   if result->>'reason' is distinct from 'confirmed_exclusion' or result->>'aiReceipt' is not null
      or jsonb_typeof(result->'excluded') is distinct from 'array' then
     raise exception 'Invalid exclusion';
   end if;
   if jsonb_array_length(result->'excluded')=0 or exists (
     select from jsonb_array_elements_text(result->'excluded') as x(field)
     where field is null or field not in ('industry','geography','size','type')
        or not exists (
          select from jsonb_array_elements_text(e.criteria_snapshot->'exclusions'->field) as v(label)
          where public.fit_label(label) =
                public.fit_label(e.criteria_snapshot->'company'->>field)
        )
   ) then raise exception 'Invalid exclusion'; end if;
 elsif result ? 'excluded' or result->>'reason'='confirmed_exclusion' then
   raise exception 'Invalid exclusion';
 end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is null then
   raise exception 'Missing company type evidence';
 end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 perform 1 from icps where id=e.icp_id and startup_id=sid and is_approved
   and approved_at=updated_at and approved_at=e.icp_revision for share;
 if not found then
   -- Keep the original input and accounting link. Never publish stale model output.
   update prospect_evaluations
      set status='failed', reason='STALE_ICP_REVISION', qualification_blocked_reason=null,
          fit_score=null, exact_fit_score=null, final_score=null, confidence=null,
          components='{}', evidence='[]', operation_key=coalesce(op,e.operation_key),
          completed_at=clock_timestamp()
    where id=eid and startup_id=sid;
   return 'failed';
 end if;
 if s='fit_passed' then
 select id into current_cycle from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp();
 q:='qualified:'||e.prospect_id::text;
 if current_cycle is null then blocked:='SUBSCRIPTION_REQUIRED';
 elsif exists(select 1 from usage_events where startup_id=sid and operation_key=q and subscription_id is distinct from current_cycle) then blocked:='REQUALIFICATION_POLICY_UNRESOLVED';
 elsif not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1 and subscription_id=current_cycle) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r='duplicate' then raise exception 'Conflicting qualification allowance';
 elsif r<>'reserved' then blocked:=r; else
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 end if;
 if blocked is null then s:='qualified'; end if;
 end if;
 update prospect_evaluations set status=s,qualification_blocked_reason=blocked,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return coalesce(blocked,s);
end $$;

revoke all on function public.write_fit_evaluation(uuid,uuid,uuid,jsonb,uuid) from public,anon,authenticated,service_role;

-- No caller-supplied scores or AI receipts. A terminal failed execution
-- can record failure only. Pending and uncertain executions stay recoverable.
create or replace function public.finish_fit_evaluation(sid uuid,actor uuid,eid uuid,result jsonb) returns text
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare u public.usage_events; token uuid; e public.prospect_evaluations;
begin
 u:=public.lock_ai_execution(sid,actor,'fit:'||eid);
 if not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
 if result->>'aiReceipt' is not null or ((u.id is not null or exists(select from public.ai_business_applications
    where startup_id=sid and evaluation_id=eid and kind='fit')) and
    (u.outcome is distinct from 'failed' or result->>'status' is distinct from 'failed'))
 then raise exception 'Managed AI application required' using errcode='42501'; end if;
 select * into strict e from public.prospect_evaluations where startup_id=sid and id=eid for update;
 token:=(result->>'workerToken')::uuid;
 if e.discovery_job_id is not null then
   perform 1 from public.discovery_jobs where id=e.discovery_job_id and startup_id=sid and founder_id=actor
    and lease_token=token and e.request_key=token::text||':'||e.prospect_id for update;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 if u.id is not null then result:='{"status":"failed","reason":"AI_EXECUTION_FAILED","fitScore":null}'::jsonb; end if;
 return public.write_fit_evaluation(sid,actor,eid,result,token);
end $$;
revoke all on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) to service_role;

-- Reconstruct rubric v1 from the frozen input and validated B2 payload.
-- Only the model's relevance contributes to the deterministic weighted sum.
create function public.derive_fit_result(snapshot jsonb, payload jsonb, op text) returns jsonb
language plpgsql immutable security invoker set search_path=pg_catalog,pg_temp as $$
declare refs jsonb:=payload->'evidenceReferences'; missing jsonb:=payload->'missingInformation';
 components jsonb:='{}'; field text; company text; points int; total int:=0; score numeric; status text;
begin
 if (jsonb_typeof(payload)='object' and payload ?& array['reasoning','status','evidenceReferences','missingInformation','businessRelevanceScore','confidence']
   and payload-array['reasoning','status','evidenceReferences','missingInformation','businessRelevanceScore','confidence']='{}'
   and jsonb_typeof(payload->'reasoning')='string' and length(payload->>'reasoning')<=400 and payload->>'reasoning'~'[^[:space:]]'
   and jsonb_typeof(refs)='array' and jsonb_typeof(missing)='array' and jsonb_array_length(missing)<=5
   and not exists(select from jsonb_array_elements(missing) v where jsonb_typeof(v)<>'string' or length(v#>>'{}')>120 or (v#>>'{}')!~'[^[:space:]]')
   and refs <@ '["company_description","founder_offering","icp_criteria"]'::jsonb
   and jsonb_array_length(refs)=(select count(distinct value) from jsonb_array_elements(refs))
   and ((payload->>'status'='evaluated' and jsonb_typeof(payload->'businessRelevanceScore')='number'
      and jsonb_typeof(payload->'confidence')='number' and (payload->>'confidence')::numeric between 0 and 100
      and (payload->>'businessRelevanceScore')::numeric between 0 and 100 and refs ?& array['company_description','founder_offering'])
    or (payload->>'status'='insufficient_data' and payload->'businessRelevanceScore'='null'
      and payload->'confidence'='null' and jsonb_array_length(missing)>0))) is not true
 then raise exception 'Invalid stored fit result'; end if;
 foreach field in array array['industry','geography','size','type'] loop
   company:=public.fit_label(snapshot->'company'->>field);
   if nullif(company,'') is null or coalesce(jsonb_array_length(snapshot->'criteria'->field),0)=0
      or exists(select from jsonb_array_elements_text(snapshot->'exclusions'->field) x where public.fit_label(x)=company)
   then raise exception 'Invalid fit snapshot'; end if;
   points:=case when exists(select from jsonb_array_elements_text(snapshot->'criteria'->field) x
          where public.fit_label(x)=company) then 100 else 0 end;
   components:=components||jsonb_build_object(field,points);
   total:=total+points*case field when 'industry' then 30 when 'type' then 10 else 20 end;
 end loop;
 components:=components||jsonb_build_object('relevance',payload->'businessRelevanceScore');
 score:=(total+20*(payload->>'businessRelevanceScore')::numeric)/100;
 status:=case when score is null then 'insufficient_data' when score>=70 then 'fit_passed' else 'fit_failed' end;
 return jsonb_build_object('status',status,'fitScore',score,'components',components,'confidence',payload->'confidence',
   'reason',payload->'reasoning','evidenceReferences',refs,'aiReceipt',jsonb_build_object('operationKey',op));
end $$;
revoke all on function public.derive_fit_result(jsonb,jsonb,text) from public,anon,authenticated,service_role;

create function public.apply_fit_application(sid uuid,actor uuid,eid uuid,worker_token uuid,execution_id bigint,
 recovery_period uuid default null)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare u public.usage_events; a public.ai_business_applications; e public.prospect_evaluations;
 result jsonb; response jsonb; outcome text; expires timestamptz; lease timestamptz; t timestamptz;
begin
 u:=public.lock_ai_execution(sid,actor,'fit:'||eid);
 select * into a from public.ai_business_applications where startup_id=sid and founder_id=actor
    and evaluation_id=eid and kind='fit' for update;
 if not found or execution_id is null or u.id is distinct from execution_id or a.execution_id is distinct from execution_id
   or u.outcome is distinct from 'confirmed' or a.state not in ('bound','applied')
   or not exists(select from public.startups where id=sid and status='active')
 then raise exception 'Invalid fit execution' using errcode='42501'; end if;
 if a.state='applied' then
   select coalesce(qualification_blocked_reason,status) into strict outcome from public.prospect_evaluations
     where startup_id=sid and id=eid and operation_key=a.operation_key and status<>'fit_processing';
   return outcome;
 end if;
 -- Automatic application is restricted to the original period. An explicit
 -- recovery must name the exact new period, never a floating "current" flag.
 if not exists(select from public.startups where id=sid and onboarding_completed_at is not null)
 then raise exception 'ONBOARDING_REQUIRED'; end if;
 select ends_at into expires from public.subscriptions where startup_id=sid and id=coalesce(recovery_period,u.subscription_id)
   and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for update;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if a.job_id is not null then
   select lease_until into lease from public.discovery_jobs where id=a.job_id and startup_id=sid and founder_id=actor
    and lease_token=worker_token and status='qualifying' and not stopped and lease_until>clock_timestamp() for update;
   if not found then raise exception 'Lease lost' using errcode='42501'; end if;
 elsif worker_token is not null then raise exception 'Unexpected lease' using errcode='22023'; end if;
 select * into strict e from public.prospect_evaluations where id=eid and startup_id=sid and status='fit_processing'
   and prospect_id=a.prospect_id and icp_id=a.icp_id and icp_revision=a.icp_revision
   and discovery_job_id is not distinct from a.job_id for update;
 -- Retain the legacy stale, jobless diagnostic (no score or allowance).
 perform 1 from public.icps where id=e.icp_id and startup_id=sid and is_approved and updated_at=approved_at
   and approved_at=e.icp_revision for share;
 if found or a.job_id is not null or recovery_period is not null then
   if public.ai_application_source(a,worker_token) is distinct from a.source_hash then raise exception 'Stale business source'; end if;
 end if;
 response:=public.retrieve_ai_execution_result(sid,actor,a.operation_key,u.id,a.workflow,a.prompt_version,a.model,a.request_hash);
 if response->>'status' is distinct from 'completed' then raise exception 'Missing fit result'; end if;
 result:=public.derive_fit_result(e.criteria_snapshot,response->'result',a.operation_key);
 outcome:=public.write_fit_evaluation(sid,actor,eid,result,worker_token);
 t:=clock_timestamp();
 update public.ai_business_applications set state='applied',applied_at=t where id=a.id and state='bound';
 if not found then raise exception 'Conflicting application'; end if;
 t:=clock_timestamp();
 if expires<=t or lease<=t or outcome='SUBSCRIPTION_REQUIRED' then raise exception 'Expired fit authorization'; end if;
 return outcome;
end $$;
revoke all on function public.apply_fit_application(uuid,uuid,uuid,uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.apply_fit_application(uuid,uuid,uuid,uuid,bigint,uuid) to service_role;

-- Claimers know the job and current lease only. Resolve the original execution
-- internally, without revealing its ownership token or invoking inference.
create function public.recover_discovery_fit(sid uuid,actor uuid,jid uuid,token uuid) returns text
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications;
begin
 if not exists(select from public.discovery_jobs j join public.users f on f.id=j.founder_id and f.startup_id=j.startup_id
   where j.startup_id=sid and j.id=jid and j.founder_id=actor and f.role='owner' and j.lease_token=token
    and j.status='qualifying' and not j.stopped and j.lease_until>clock_timestamp())
 then raise exception 'Lease lost' using errcode='42501'; end if;
 select b.* into a from public.ai_business_applications b join public.usage_events u on u.id=b.execution_id
   join public.subscriptions s on s.id=u.subscription_id and s.startup_id=sid
   join public.icps i on i.id=b.icp_id and i.startup_id=sid and i.is_approved and i.approved_at=i.updated_at and i.approved_at=b.icp_revision
   join public.startups w on w.id=sid and w.status='active' and w.onboarding_completed_at is not null
   where b.startup_id=sid and b.founder_id=actor and b.job_id=jid and b.kind='fit' and b.state='bound'
    and u.outcome='confirmed' and s.status in ('active','trialing') and s.started_at<=clock_timestamp() and s.ends_at>clock_timestamp()
   order by b.created_at limit 1;
 if not found then return null; end if;
 return public.apply_fit_application(sid,actor,a.evaluation_id,token,a.execution_id);
end $$;
revoke all on function public.recover_discovery_fit(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.recover_discovery_fit(uuid,uuid,uuid,uuid) to service_role;

-- BC03-B3-P04. The batch row and all item intents are registered together.
revoke insert,update,delete,truncate,trigger on public.outreach_batches from public,anon,authenticated,service_role;
revoke truncate,trigger on public.outreach,public.outreach_draft_revisions from public,anon,authenticated,service_role;

-- Direct stage-zero writes cannot substitute for a generated or approved revision.
-- Preserve the existing dispatcher's status/sent_at transitions.
create function public.guard_initial_draft() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if current_user<>pg_get_userbyid((select proowner from pg_proc where oid='public.guard_initial_draft()'::regprocedure)) then
   if tg_table_name='outreach_draft_revisions' then
     raise exception 'Revision RPC required' using errcode='42501';
   elsif (tg_op='INSERT' and (new.batch_id is not null or new.evaluation_id is not null
       or new.draft_provider is not null or new.draft_model is not null or new.draft_generated_at is not null))
     or (tg_op='UPDATE' and (old.draft_provider,old.draft_model,old.draft_generated_at,old.batch_id)
        is distinct from (new.draft_provider,new.draft_model,new.draft_generated_at,new.batch_id))
   or (tg_op='DELETE' and old.evaluation_id is not null)
     or (tg_op='UPDATE' and (old.evaluation_id is not null or new.evaluation_id is not null) and
       (to_jsonb(old)-array['status','sent_at','updated_at'] is distinct from to_jsonb(new)-array['status','sent_at','updated_at']
        or (new.status is distinct from old.status and not (new.status='replied'
          or (old.status='queued' and new.status='sending')
          or (old.status in ('sending','uncertain') and new.status in ('sent','failed','uncertain'))))))
   then raise exception 'Initial draft RPC required' using errcode='42501'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.guard_initial_draft() from public,anon,authenticated,service_role;
create trigger guard_initial_draft before insert or update or delete on public.outreach for each row execute function public.guard_initial_draft();
create trigger guard_initial_revision before insert or update or delete on public.outreach_draft_revisions for each row execute function public.guard_initial_draft();

-- Retain the deployed manual review and dispatch checks behind a stage-zero
-- gate. The former receipt-only create branch is no longer callable.
alter function public.outreach_revision(uuid,uuid,text,jsonb) rename to review_initial_revision;
revoke all on function public.review_initial_revision(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.outreach_revision(sid uuid,actor uuid,action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if action is null or action not in ('edit','approve','revoke','enqueue','check')
 then raise exception 'Managed draft required' using errcode='42501'; end if;
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select from public.users where id=actor and startup_id=sid and role='owner' for share)
    or not exists(select from public.outreach_draft_revisions where id=(payload->>'revisionId')::uuid and startup_id=sid and stage=0)
 then raise exception 'Denied' using errcode='42501'; end if;
 return public.review_initial_revision(sid,actor,action,payload);
end $$;
revoke all on function public.outreach_revision(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.outreach_revision(uuid,uuid,text,jsonb) to service_role;

create function public.refresh_initial_batch(bid uuid) returns void
language sql security invoker set search_path=pg_catalog,pg_temp as $$
 update public.outreach_batches b set status=x.status from (
   select case when bool_and(a.state='applied') then 'completed'
     when bool_or(a.state<>'applied' and u.outcome is distinct from 'failed') then 'generating'
     when bool_or(a.state='applied') then 'partial' else 'failed' end status
    from public.ai_business_applications a left join public.usage_events u on u.id=a.execution_id
    where a.batch_id=bid and a.kind='initial'
 ) x where b.id=bid and b.status is distinct from x.status
$$;
revoke all on function public.refresh_initial_batch(uuid) from public,anon,authenticated,service_role;

-- First call previews server inputs. Registration checks the same inputs
-- under lock and rolls back the entire selection on any mismatch. Replaying
-- the request key never creates a second batch or adopts a historical one.
create function public.outreach_generation(sid uuid,actor uuid,request_id uuid,selection jsonb,
 generation_settings jsonb,development boolean,plans jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 regen boolean:=jsonb_typeof(selection)='object'; count_items int; idx int; chosen jsonb; plan jsonb;
 b public.outreach_batches; a public.ai_business_applications; u public.usage_events;
 r public.outreach_draft_revisions; o public.outreach; target jsonb; op text; eid uuid; cid uuid;
 settings jsonb:=generation_settings; existing boolean; info jsonb; items jsonb:='[]'; domains text[]:='{}';
 state text; item jsonb; active_period uuid; app_id uuid;
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select from public.users where startup_id=sid and id=actor and role='owner' for share)
 then raise exception 'Denied' using errcode='42501'; end if;
 if request_id is null or development is null or selection is null or jsonb_typeof(generation_settings) is distinct from 'object'
 then raise exception 'Invalid generation request'; end if;
 select id into active_period from public.subscriptions where startup_id=sid and status in ('active','trialing')
    and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if regen then
   count_items:=1;
   select * into strict o from public.outreach where startup_id=sid and id=(selection->>'outreachId')::uuid for update;
   select * into strict r from public.outreach_draft_revisions where startup_id=sid and outreach_id=o.id
    and id=(selection->>'revisionId')::uuid and stage=0 for update;
   if selection<>jsonb_build_object('outreachId',o.id,'revisionId',r.id) or settings<>'{}' then raise exception 'Invalid regeneration'; end if;
   settings:=r.settings;
   select * into a from public.ai_business_applications x where x.startup_id=sid and x.kind='regenerate' and x.request_id=outreach_generation.request_id;
   existing:=found;
   if not existing and (o.status<>'draft' or r.approved_at is not null or exists(select from public.outreach_draft_revisions
      where outreach_id=o.id and stage=0 and revision>r.revision)) then raise exception 'Stale revision'; end if;
 else
   count_items:=jsonb_array_length(selection);
   if count_items not between 1 and 10 then raise exception 'Invalid batch'; end if;
   select * into b from public.outreach_batches where startup_id=sid and request_key=request_id::text for update;
   existing:=found;
   if existing and (b.user_id<>actor or b.settings<>settings or b.requested_count<>count_items) then raise exception 'Conflicting batch'; end if;
   if not existing and plans is not null then
     insert into public.outreach_batches(startup_id,user_id,request_key,requested_count,settings,status)
       values(sid,actor,request_id::text,count_items,settings,'generating') returning * into b;
   end if;
 end if;
 if plans is not null and jsonb_array_length(plans)<>count_items then raise exception 'Incomplete batch'; end if;
 for idx in 1..count_items loop
   if regen then
     eid:=o.evaluation_id; cid:=o.decision_maker_id;
     target:=selection||jsonb_build_object('requestId',request_id);
     op:='outreach-regenerate:'||o.id||':'||request_id;
   else
     chosen:=selection->(idx-1);
     eid:=(chosen->>'evaluationId')::uuid; cid:=(chosen->>'contactId')::uuid;
     if chosen is distinct from jsonb_build_object('evaluationId',eid,'contactId',cid) then raise exception 'Invalid selection'; end if;
     target:=chosen||jsonb_build_object('batchId',b.id,'itemIndex',idx);
     if existing then
       select * into strict a from public.ai_business_applications where startup_id=sid and batch_id=b.id and item_index=idx and kind='initial';
     end if;
   end if;
   state:='generate'; info:=null;
   if existing then
     if a.founder_id<>actor or a.evaluation_id is distinct from eid or a.contact_id is distinct from cid or a.settings<>settings
       or a.development<>development or (regen and (a.outreach_id<>o.id or a.source_revision_id<>r.id))
     then raise exception 'Conflicting generation request' using errcode='23514'; end if;
     op:=a.operation_key;
     if a.state='applied' then
       select jsonb_build_object('id',d.outreach_id,'revisionId',d.id,'status','draft') into strict item
          from public.outreach_draft_revisions d where d.id=a.effect_revision_id and d.startup_id=sid;
       items:=items||jsonb_build_array(item);
       continue;
     end if;
     if a.state='bound' then
       select * into strict u from public.usage_events where id=a.execution_id and startup_id=sid and user_id=actor;
       state:=case when u.outcome='confirmed' then 'recover' when u.outcome='failed' then 'generation_failed'
         when u.ai_dispatched_at is not null or u.outcome='uncertain' then 'pending' else 'generate' end;
     end if;
   end if;
   if state in ('generate','recover') then
     begin
       if active_period is null then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
       if state='generate' then info:=public.outreach_input(sid,actor,eid,cid,settings,development); end if;
       if existing and public.ai_application_source(a) is distinct from a.source_hash then raise exception 'Stale target'; end if;
     exception when no_data_found or invalid_parameter_value or raise_exception then
       if not existing then raise; end if;
       state:='blocked'; info:=null;
     end;
   end if;
   if state='generate' then
     if info->>'domain'=any(domains) then raise exception 'Duplicate domain'; end if;
     domains:=array_append(domains,info->>'domain');
     if not regen then op:='outreach:'||b.id||':'||(info->>'prospectId'); end if;
     if not existing and plans is not null then
       plan:=plans->(idx-1);
       if plan->'input' is distinct from info then raise exception 'Changed input'; end if;
       app_id:=public.prepare_ai_application(sid,actor,op,case when regen then 'regenerate' else 'initial' end,
         'outreach.generate','1',plan->>'model',plan->>'requestHash',target,settings,development);
       select * into strict a from public.ai_business_applications where id=app_id;
     end if;
   end if;
   items:=items||jsonb_build_array(jsonb_build_object('applicationId',a.id,'executionId',a.execution_id::text,
     'recoveryPeriod',case when state='recover' and u.subscription_id<>active_period then active_period end,
     'status',state,'input',info,'target',target,'operationKey',op,'evaluationId',eid));
 end loop;
 if existing and not regen and b.status='generating' then perform public.refresh_initial_batch(b.id); end if;
 return jsonb_build_object('batchId',b.id,'registered',existing or plans is not null,'items',items);
end $$;
revoke all on function public.outreach_generation(uuid,uuid,uuid,jsonb,jsonb,boolean,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.outreach_generation(uuid,uuid,uuid,jsonb,jsonb,boolean,jsonb) to service_role;

-- No caller-supplied draft content. The bound execution and live authorized
-- source determine the entire revision. Only review can approve it.
create function public.apply_outreach_application(sid uuid,actor uuid,application_id uuid,execution_id bigint,
 recovery_period uuid default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; op text; expires timestamptz;
 input jsonb; payload jsonb; subj text; content text; addr text; link text; oid uuid; rid uuid; n int;
begin
 select operation_key into strict op from public.ai_business_applications where id=application_id
   and startup_id=sid and founder_id=actor and kind in ('initial','regenerate');
 u:=public.lock_ai_execution(sid,actor,op);
 select * into strict a from public.ai_business_applications where id=application_id and startup_id=sid and founder_id=actor for update;
 if execution_id is null or u.id is distinct from execution_id or a.execution_id is distinct from execution_id
    or u.outcome is distinct from 'confirmed' or u.runtime_ai->>'provider' is distinct from 'ollama'
    or not exists(select from public.startups where id=sid and status='active')
 then raise exception 'Invalid draft execution' using errcode='42501'; end if;
 if a.state='applied' then
   select outreach_id into strict oid from public.outreach_draft_revisions where startup_id=sid and id=a.effect_revision_id;
   return jsonb_build_object('id',oid,'revisionId',a.effect_revision_id,'status','draft');
 end if;
 select ends_at into expires from public.subscriptions where startup_id=sid and id=coalesce(recovery_period,u.subscription_id)
    and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if a.kind='initial' then
   perform 1 from public.outreach_batches where id=a.batch_id and startup_id=sid and user_id=actor for update;
 else
   perform 1 from public.outreach where id=a.outreach_id and startup_id=sid for update;
 end if;
 if not found or a.state<>'bound' or public.ai_application_source(a) is distinct from a.source_hash
 then raise exception 'Stale draft target'; end if;
 input:=public.outreach_input(sid,actor,a.evaluation_id,a.contact_id,a.settings,a.development);
 payload:=public.retrieve_ai_execution_result(sid,actor,op,u.id,a.workflow,a.prompt_version,a.model,a.request_hash)->'result';
 subj:=payload->>'subject'; content:=payload->>'body'; addr:=input->>'recipient'; link:=input#>>'{context,bookingUrl}';
 if (jsonb_typeof(payload)='object' and payload ?& array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']
    and payload-array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']='{}'
    and jsonb_typeof(payload->'subject')='string' and length(subj)<=200 and subj~'[^[:space:]]'
    and subj!~'[[:cntrl:]]' and subj!~*'^[[:space:]]*(re|fw|fwd):'
    and jsonb_typeof(payload->'body')='string' and length(content)<=20000 and content~'[^[:space:]]'
    and jsonb_typeof(payload->'personalizationReason')='string' and length(payload->>'personalizationReason')<=20000
    and payload->>'personalizationReason'~'[^[:space:]]'
    and payload->>'callToAction'=a.settings->>'callToAction' and payload->>'callToAction' in ('reply','booking','discovery_conversation')
    and jsonb_typeof(payload->'warnings')='array' and jsonb_array_length(payload->'warnings')<=10
    and not exists(select from jsonb_array_elements(payload->'warnings') x where jsonb_typeof(x)<>'string'
       or length(x#>>'{}')>20000 or x#>>'{}'!~'[^[:space:]]')
    and jsonb_typeof(payload->'evidenceReferences')='array' and jsonb_array_length(payload->'evidenceReferences')<=20
    and not exists(select from jsonb_array_elements(payload->'evidenceReferences') x where jsonb_typeof(x)<>'string'
       or not ((input#>'{context,evidence}') ? (x#>>'{}')))
    and not exists(select from regexp_matches(content,'https?://[^[:space:]]+','gi') x where x[1] is distinct from link)
    and (link is null or strpos(content,link)>0)) is not true
 then raise exception 'Invalid stored draft'; end if;

 if a.kind='initial' then
   n:=1;
   insert into public.outreach(startup_id,prospect_id,decision_maker_id,evaluation_id,batch_id,subject,body,status,
     draft_provider,draft_model,draft_generated_at)
   values(sid,a.prospect_id,a.contact_id,a.evaluation_id,a.batch_id,subj,content,'draft',
     u.runtime_ai->>'provider',a.model,clock_timestamp()) returning id into oid;
 else
   oid:=a.outreach_id;
   select revision+1 into strict n from public.outreach_draft_revisions where id=a.source_revision_id
     and startup_id=sid and outreach_id=oid and stage=0 and approved_at is null for update;
   update public.outreach set subject=subj,body=content,draft_provider=u.runtime_ai->>'provider',
     draft_model=a.model,draft_generated_at=clock_timestamp() where startup_id=sid and id=oid and status='draft' and approved_at is null;
   if not found then raise exception 'Stale draft'; end if;
 end if;
 insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,recipient,subject,body,content_hash,context_snapshot,settings)
 values(sid,oid,0,n,addr,subj,content,encode(sha256(convert_to(jsonb_build_array(addr,subj,content)::text,'UTF8')),'hex'),
   jsonb_build_object('evaluation',a.evaluation_id,'icpRevision',a.icp_revision,'domain',input->>'domain',
      'promptVersion',a.prompt_version,'review',payload-array['subject','body'],'operation',op),a.settings)
 returning id into rid;
 update public.ai_business_applications set effect_revision_id=rid,state='applied',applied_at=clock_timestamp()
   where id=a.id and state='bound';
 if not found then raise exception 'Conflicting application'; end if;
 if a.kind='initial' then perform public.refresh_initial_batch(a.batch_id); end if;
 if expires<=clock_timestamp() then raise exception 'Expired draft authorization'; end if;
 return jsonb_build_object('id',oid,'revisionId',rid,'status','draft');
end $$;
revoke all on function public.apply_outreach_application(uuid,uuid,uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.apply_outreach_application(uuid,uuid,uuid,bigint,uuid) to service_role;

-- P06. Keep ordinary queue scheduling and observed stops available to workers.
-- Only the review RPC and application transaction may publish content or authority.
revoke truncate,trigger,delete on public.followup_sequences from public,anon,authenticated,service_role;
create function public.guard_followup_state() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if current_user=pg_get_userbyid((select proowner from pg_proc where oid='public.guard_followup_state()'::regprocedure))
 then return new; end if;
 if tg_op='INSERT' then
   if new.stage=1 and new.status in ('new','waiting','due') and not new.approved and new.revision_id is null
      and new.send_revision is null and new.first_body='' and new.final_body='' and new.generation_epoch=0
      and new.first_sent_at is null and new.second_sent_at is null
      and exists(select from public.mail_messages where id=new.original_id and startup_id=new.startup_id
        and outreach_id=new.outreach_id and request_key='outreach:'||new.outreach_id and submission='SUBMITTED')
   then return new; end if;
 elsif (old.id,old.startup_id,old.outreach_id,old.original_id,old.original_sent_at,old.first_body,old.final_body)
       is not distinct from (new.id,new.startup_id,new.outreach_id,new.original_id,new.original_sent_at,new.first_body,new.final_body)
   and not (old.sync_blocked and not new.sync_blocked)
   and (old.status=new.status or old.status in ('new','waiting','due')
        or (old.status='paused' and new.status in ('replied','cancelled'))) then
   if (old.stage,old.first_sent_at,old.second_sent_at,old.revision_id,old.approved,old.send_revision)
      is not distinct from (new.stage,new.first_sent_at,new.second_sent_at,new.revision_id,new.approved,new.send_revision)
   then return new; end if;
   -- The delivery worker clears approval only after the exact authorized submission.
   if old.status='due' and old.stage in (1,2) and old.approved and old.send_revision=old.revision_id
     and new.stage=old.stage+1 and new.status in ('waiting','due') and new.revision_id is null
     and not new.approved and new.send_revision is null
     and exists(select from public.mail_messages where startup_id=old.startup_id and outreach_id=old.outreach_id
       and request_key='followup:'||old.outreach_id||':'||old.stage and draft_revision_id=old.send_revision and submission='SUBMITTED')
   then return new; end if;
 end if;
 raise exception 'Follow-up RPC required' using errcode='42501';
end $$;
revoke all on function public.guard_followup_state() from public,anon,authenticated,service_role;
create trigger guard_followup_state before insert or update on public.followup_sequences
 for each row execute function public.guard_followup_state();

create or replace function public.followup_action(sid uuid,actor uuid,seq uuid,action text,payload jsonb)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare s public.followup_sequences; m public.mail_messages; d public.outreach_draft_revisions; content text; result text;
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select from public.users where startup_id=sid and id=actor and role='owner' for share) then raise exception 'Denied'; end if;
 select * into strict s from public.followup_sequences where startup_id=sid and id=seq for update;
 if s.stage is distinct from (payload->>'stage')::integer or s.revision_id is distinct from (payload->>'revisionId')::uuid
  or s.status not in ('new','waiting','due','paused') or s.lease_until>clock_timestamp() then return 'blocked'; end if;
 if action in ('pause','cancel') then
  if s.send_revision is not null and public.email_accounting(sid,actor,s.send_revision,'cancel')<>'settled' then return 'blocked'; end if;
  update public.followup_sequences set status=case action when 'pause' then 'paused' else 'cancelled' end,
    approved=false,send_revision=null,revision_id=case when action='pause' then revision_id end,lease_id=null,lease_until=null where id=seq;
  return action;
 end if;
 if action='resume' and s.status='paused' then
  -- Older pauses discarded the pointer. Never reuse an approval or a send reservation.
  select * into d from public.outreach_draft_revisions where startup_id=sid and outreach_id=s.outreach_id
    and stage=s.stage order by revision desc limit 1 for update;
  if d.approved_at is not null then
   insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash,context_snapshot,settings)
    values(sid,s.outreach_id,s.stage,d.revision+1,d.subject,d.recipient,d.body,d.content_hash,
      jsonb_build_object('original',s.original_id,'resumedFrom',d.id),d.settings) returning * into d;
  end if;
  update public.followup_sequences set status='waiting',approved=false,send_revision=null,revision_id=d.id,
   first_body=case when stage=1 then coalesce(d.body,'') else first_body end,
   final_body=case when stage=2 then coalesce(d.body,'') else final_body end,next_at=greatest(next_at,clock_timestamp()),retry_at=null where id=seq;
  return action;
 end if;
 if s.stage>2 or s.status<>'due' or s.send_revision is not null or s.sync_blocked then return 'blocked'; end if;
 select * into strict m from public.mail_messages where id=s.original_id and startup_id=sid and submission='SUBMITTED';
 if action='generate' or payload->>'operationKey' is not null then raise exception 'Managed AI application required' using errcode='42501'; end if;
 if action='edit' then
  content:=trim(payload->>'body');
  if coalesce(length(content),0) not between 1 and 10000 then return 'blocked'; end if;
  insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash,context_snapshot)
   select sid,s.outreach_id,s.stage,coalesce(max(revision),0)+1,m.subject,m.recipient,content,
    encode(sha256(convert_to(jsonb_build_array(m.subject,m.recipient,content)::text,'UTF8')),'hex'),
    jsonb_build_object('original',m.id,'operation',payload->>'operationKey')
   from public.outreach_draft_revisions where outreach_id=s.outreach_id and stage=s.stage returning * into d;
  update public.followup_sequences set revision_id=d.id,approved=false,first_body=case when stage=1 then content else first_body end,
   final_body=case when stage=2 then content else final_body end where id=seq;
  return action;
 end if;
 if s.revision_id is null or not exists(select from public.outreach_draft_revisions r
   where r.startup_id=sid and r.id=s.revision_id and r.outreach_id=s.outreach_id and r.stage=s.stage
     and r.body=case when s.stage=1 then s.first_body else s.final_body end
     and r.recipient=m.recipient and r.subject=m.subject
     and not exists(select from public.outreach_draft_revisions x where x.outreach_id=s.outreach_id
      and x.stage=s.stage and x.revision>r.revision) for share) then return 'blocked'; end if;
 if action='approve' and not s.approved then
  update public.outreach_draft_revisions set approved_by=actor,approved_at=clock_timestamp()
   where id=s.revision_id and stage=s.stage and outreach_id=s.outreach_id and approved_at is null;
  if not found then return 'blocked'; end if;
  update public.followup_sequences set approved=true where id=seq;
  return action;
 end if;
 if action='send' and s.approved and payload->'confirm'='true'::jsonb then
  result:=public.email_accounting(sid,actor,s.revision_id,'reserve',payload);
  if result<>'reserved' then return result; end if;
  update public.followup_sequences set send_revision=revision_id,next_at=clock_timestamp(),retry_at=null where id=seq;
  return action;
 end if;
 return 'blocked';
end $$;

revoke all on function public.followup_action(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.followup_action(uuid,uuid,uuid,text,jsonb) to service_role;

-- P05: exact request lookup, including committed historical effects. No provider needed for recovery.
create function public.followup_generation(sid uuid,actor uuid,seq uuid,stage_no integer,revision_id uuid,request_id uuid,development boolean,plan jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; target jsonb; op text; info jsonb; period uuid; state text; app uuid;
begin
 if request_id is null or stage_no is null or stage_no not in (1,2) or development is null then raise exception 'Invalid follow-up request'; end if;
 op:='followup-draft:'||seq||':'||request_id;
 u:=public.lock_ai_execution(sid,actor,op);
 if not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied'; end if;
 target:=jsonb_build_object('sequenceId',seq,'stage',stage_no,'revisionId',revision_id,'requestId',request_id);
 select * into a from public.ai_business_applications x where x.startup_id=sid and x.kind='followup' and x.request_id=followup_generation.request_id for update;
 if found then
   if a.founder_id<>actor or a.operation_key<>op or a.stage<>stage_no or a.source_revision_id is distinct from revision_id or a.development<>development then raise exception 'Conflicting follow-up request'; end if;
   if a.state='applied' then return jsonb_build_object('status','applied','revisionId',a.effect_revision_id); end if;
   if a.state='bound' and u.outcome='failed' then return jsonb_build_object('status','failed'); end if;
   if a.state='bound' and u.outcome<>'confirmed' and (u.ai_dispatched_at is not null or u.outcome='uncertain') then return jsonb_build_object('status','pending'); end if;
 else
   if u.id is not null then raise exception 'Unbound execution'; end if;
   a.startup_id:=sid; a.founder_id:=actor; a.kind:='followup'; a.sequence_id:=seq; a.stage:=stage_no; a.source_revision_id:=revision_id;
   a.settings:='{"callToAction":"reply"}';
   select s.outreach_id,s.original_id,o.prospect_id into strict a.outreach_id,a.original_id,a.prospect_id
      from public.followup_sequences s join public.outreach o on o.id=s.outreach_id and o.startup_id=s.startup_id where s.id=seq and s.startup_id=sid;
 end if;
 select id into period from public.subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if a.id is not null and public.ai_application_source(a) is distinct from a.source_hash then raise exception 'Stale follow-up' using errcode='P5038'; end if;
 perform public.ai_application_source(a);
 if u.outcome='confirmed' then return jsonb_build_object('status','recover','applicationId',a.id,'executionId',u.id::text,'recoveryPeriod',case when u.subscription_id<>period then period end); end if;
 info:=public.followup_input(a);
 if a.id is null and plan is not null then
   if plan->'input' is distinct from info then raise exception 'Changed follow-up input'; end if;
   app:=public.prepare_ai_application(sid,actor,op,'followup','outreach.generate','1',plan->>'model',plan->>'requestHash',target,a.settings,development);
 else app:=a.id; end if;
 return jsonb_build_object('status','generate','applicationId',app,'operationKey',op,'target',target,'input',info);
end $$;
revoke all on function public.followup_generation(uuid,uuid,uuid,integer,uuid,uuid,boolean,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.followup_generation(uuid,uuid,uuid,integer,uuid,uuid,boolean,jsonb) to service_role;

-- UTF-16 code units and ECMAScript whitespace, independent of database locale.
create function public.followup_text(v text,max_units integer,header boolean default false) returns boolean
language sql immutable strict security invoker set search_path=pg_catalog,pg_temp as $$
 select length(v)+length(regexp_replace(v collate "C",U&'[\0001-\FFFF]','','g'))<=max_units
 and v collate "C" ~ U&'[^\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
 and v collate "C" !~ U&'[\0001-\0008\000B\000C\000E-\001F\007F-\009F]'
 and (not header or (v collate "C" !~ U&'[\0009\000A\000D\2028\2029]'
   and v collate "C" !~* U&'^[\0020\00A0\1680\2000-\200A\202F\205F\3000\FEFF]*(re|fw|fwd):'))
$$;
create function public.valid_followup_result(payload jsonb) returns boolean
language plpgsql immutable security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if jsonb_typeof(payload) is distinct from 'object' or jsonb_typeof(payload->'warnings') is distinct from 'array'
   or jsonb_typeof(payload->'evidenceReferences') is distinct from 'array' then return false; end if;
 return (payload ?& array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']
   and payload-array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']='{}'
   and jsonb_typeof(payload->'body')='string' and public.followup_text(payload->>'body',10000)
   and jsonb_typeof(payload->'subject')='string' and public.followup_text(payload->>'subject',200,true)
   and jsonb_typeof(payload->'personalizationReason')='string' and public.followup_text(payload->>'personalizationReason',20000)
   and jsonb_array_length(payload->'warnings')<=10
   and not exists(select from jsonb_array_elements(payload->'warnings') x where jsonb_typeof(x)<>'string' or not public.followup_text(x#>>'{}',20000))
   and payload->>'callToAction'='reply' and (payload->>'body') collate "C" !~*'https?://'
   and jsonb_array_length(payload->'evidenceReferences')<=20
   and not exists(select from jsonb_array_elements(payload->'evidenceReferences') x where x <> '"company"'::jsonb)) is true;
end $$;
revoke all on function public.followup_text(text,integer,boolean),public.valid_followup_result(jsonb) from public,anon,authenticated,service_role;

create function public.apply_followup_application(sid uuid,actor uuid,application_id uuid,execution_id bigint,recovery_period uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; op text; s public.followup_sequences; m public.mail_messages; payload jsonb; content text; rid uuid; expires timestamptz;
begin
 select operation_key into strict op from public.ai_business_applications where id=application_id and startup_id=sid and founder_id=actor and kind='followup';
 u:=public.lock_ai_execution(sid,actor,op);
 select * into strict a from public.ai_business_applications where id=application_id for update;
 if execution_id is null or a.execution_id is distinct from execution_id or u.id is distinct from execution_id or u.outcome is distinct from 'confirmed'
   or u.runtime_ai->>'provider' is distinct from 'ollama' or not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
 if a.state='applied' then return jsonb_build_object('status','applied','revisionId',a.effect_revision_id); end if;
 select ends_at into expires from public.subscriptions where startup_id=sid and id=coalesce(recovery_period,u.subscription_id)
   and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select * into strict s from public.followup_sequences where id=a.sequence_id and startup_id=sid for update;
 if a.state<>'bound' or public.ai_application_source(a) is distinct from a.source_hash then raise exception 'Stale follow-up' using errcode='P5038'; end if;
 select * into strict m from public.mail_messages where id=a.original_id and startup_id=sid;
 payload:=public.retrieve_ai_execution_result(sid,actor,op,u.id,a.workflow,a.prompt_version,a.model,a.request_hash)->'result';
 content:=payload->>'body';
 if not public.valid_followup_result(payload) then raise exception 'Invalid stored follow-up'; end if;
 insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash,context_snapshot,settings)
 select sid,a.outreach_id,a.stage,coalesce(max(revision),0)+1,m.subject,m.recipient,content,
   encode(sha256(convert_to(jsonb_build_array(m.subject,m.recipient,content)::text,'UTF8')),'hex'),
   jsonb_build_object('original',m.id,'operation',op),a.settings from public.outreach_draft_revisions where outreach_id=a.outreach_id and stage=a.stage returning id into rid;
 update public.followup_sequences set revision_id=rid,approved=false,first_body=case when stage=1 then content else first_body end,
   final_body=case when stage=2 then content else final_body end where id=s.id;
 update public.ai_business_applications set state='applied',effect_revision_id=rid,applied_at=clock_timestamp() where id=a.id and state='bound';
 if not found or expires<=clock_timestamp() then raise exception 'Expired or conflicting follow-up'; end if;
 return jsonb_build_object('status','applied','revisionId',rid);
end $$;
revoke all on function public.apply_followup_application(uuid,uuid,uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.apply_followup_application(uuid,uuid,uuid,bigint,uuid) to service_role;

create or replace function public.bluecode_schema_version() returns integer
 language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 38 $$;
commit;

-- BC03 C/E. No paid model, tariff or exchange rate is enabled at installation.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 38 then raise exception 'Expected schema 38'; end if; end $$;

-- Operator-only, immutable tariff versions. Context bound must cover the entire
-- provider input including framing and schema. No plan token quotas.
create table public.ai_rate_cards(
 version text primary key check(btrim(version)<>''),
 model text not null check(btrim(model)<>''),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 input_rate numeric not null, cached_rate numeric not null, output_rate numeric not null,
 fx numeric not null, fx_source text not null check(btrim(fx_source)<>''),
 valid_from timestamptz not null, valid_until timestamptz not null,
 input_bound bigint not null, output_bound bigint not null,
 settlement text not null check(settlement in ('ceil_paise','exact_paise')),
 check(valid_from<valid_until and isfinite(valid_from) and isfinite(valid_until)),
 check(input_bound>0 and output_bound>0 and input_bound::numeric+output_bound<=9007199254740991),
 check(input_rate>0 and cached_rate>=0 and output_rate>0 and fx>0 and (currency<>'INR' or fx=1)
    and greatest(input_rate,cached_rate,output_rate,fx)<'Infinity'::numeric
    and greatest(scale(input_rate),scale(cached_rate),scale(output_rate),scale(fx))<=100)
);
alter table public.ai_rate_cards enable row level security;
revoke all on public.ai_rate_cards from public,anon,authenticated,service_role;
create function public.retain_ai_rate() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin raise exception 'Create a new pricing version'; end $$;
revoke all on function public.retain_ai_rate() from public,anon,authenticated,service_role;
create trigger retain_ai_rate before update or delete or truncate on public.ai_rate_cards
 for each statement execute function public.retain_ai_rate();

alter table public.usage_events drop constraint ai_ownership_shape,
 add constraint ai_ownership_shape check (
   (ai_request_hash is null and ai_claim_hash is null and ai_trace_id is null
    and ai_claimed_at is null and ai_dispatched_at is null)
   or (allowance_category='ai' and user_id is not null and runtime_ai is not null
       and (runtime_ai->>'provider'='ollama' or (runtime_ai->>'provider'='openai' and runtime_ai->'pricing' ? 'version')) and runtime_ai ?& array['workflow','promptVersion','model']
       and ai_request_hash ~ '^[0-9a-f]{64}$' and octet_length(ai_claim_hash)=32
       and ai_trace_id ~ '^[0-9a-f]{32}$' and ai_claimed_at is not null
       and ((ai_dispatched_at is null and outcome in ('pending','failed'))
            or ai_dispatched_at>=ai_claimed_at)) is true
 );
create or replace function public.reserve_priced_ai(sid uuid, actor uuid, op text, workflow text, version text, model text, card public.ai_rate_cards) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare result text;
begin
 if workflow is null or workflow not in ('intelligence.icp_fit','outreach.generate') or version is null or length(version) not between 1 and 64 or model is null or length(model) not between 1 and 100 then raise exception 'Invalid AI metadata' using errcode='22023'; end if;
 -- Recheck under the same workspace lock immediately before reserving fit usage.
 if workflow='intelligence.icp_fit' then
   perform 1 from startups where id=sid for update;
   perform 1 from prospect_evaluations e join icps i on i.startup_id=e.startup_id and i.id=e.icp_id
    where e.startup_id=sid and e.id=substring(op from 5)::uuid and op='fit:'||e.id::text
      and e.status='fit_processing' and e.request_key is not null and (e.discovery_job_id is null or exists(select from discovery_jobs j join discovery_items d on d.job_id=j.id join prospects p on p.id=d.prospect_id
        where j.id=e.discovery_job_id and j.startup_id=sid and j.founder_id=actor and j.status='qualifying'
          and j.icp_id=e.icp_id and j.revision=e.icp_revision and j.lease_until>clock_timestamp()
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
          and d.prospect_id=e.prospect_id and e.request_key=j.lease_token::text||':'||e.prospect_id
          and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
          and not exists(select from hunter_suppressions where domain=lower(p.domain))))
      and e.prompt_version=version and e.mode='icp_fit_only'
      and e.criteria_snapshot->'mappingBlockedReason'='null'::jsonb
      and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is not null
      and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
    for share of i,e;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 result:=reserve_allowance(sid,actor,op,'ai',0,ceil((greatest(card.input_rate,card.cached_rate)*card.input_bound+card.output_rate*card.output_bound)*card.fx*0.0001)/100);
 if result='reserved' then
 update usage_events set runtime_ai=jsonb_build_object('workflow',workflow,'promptVersion',version,'provider','openai','model',model,'pricing',to_jsonb(card)) where startup_id=sid and operation_key=op;
 end if;
 return result;
end $$;
revoke all on function public.reserve_priced_ai(uuid,uuid,text,text,text,text,public.ai_rate_cards) from public,anon,authenticated,service_role;
create or replace function public.claim_ai_execution(sid uuid,actor uuid,op text,workflow text,version text,
 model text,request_hash text,trace_id text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; result text; token uuid; state text;
begin
 if request_hash is null or request_hash !~ '^[0-9a-f]{64}$' or trace_id is null
    or trace_id !~ '^[0-9a-f]{32}$' then raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 if e.id is not null then
   if e.runtime_ai->>'provider'='openai' then return jsonb_build_object('status','incompatible'); end if;
   -- Missing dispatch evidence on a historical row is not evidence of non-dispatch.
   if e.ai_request_hash is null then
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state','legacy','outcome',e.outcome);
   end if;
   if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
       is distinct from (request_hash,workflow,version,model) then
     return jsonb_build_object('status','incompatible');
   end if;
   if e.outcome<>'pending' or e.ai_dispatched_at is not null
      or e.ai_claimed_at+interval '60 seconds'>clock_timestamp() then
     state:=case when e.outcome<>'pending' then e.outcome
                 when e.ai_dispatched_at is not null then 'dispatching' else 'claimed' end;
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state',state,'outcome',e.outcome);
   end if;
   result:=public.ai_dispatch_denial(e);
   if result is not null then
     perform public.settle_allowance(sid,actor,op,'failed',0,0);
     return jsonb_build_object('status',result);
   end if;
 else
   result:=public.reserve_ai_execution(sid,actor,op,workflow,version,model);
   if result<>'reserved' then return jsonb_build_object('status',result); end if;
   select * into strict e from public.usage_events where startup_id=sid and user_id=actor and operation_key=op for update;
 end if;
 token:=gen_random_uuid();
 update public.usage_events set ai_request_hash=request_hash,ai_trace_id=trace_id,
   ai_claim_hash=sha256(uuid_send(token)),ai_claimed_at=clock_timestamp() where id=e.id;
 return jsonb_build_object('status','claimed','executionId',e.id::text,'token',token);
end $$;
create or replace function public.claim_priced_ai_execution(sid uuid,actor uuid,op text,workflow text,version text,
 model text,request_hash text,trace_id text,price_version text,input_limit bigint,output_limit bigint) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare card public.ai_rate_cards; e public.usage_events; result text; token uuid; state text;
begin
 if request_hash is null or request_hash !~ '^[0-9a-f]{64}$' or trace_id is null
    or trace_id !~ '^[0-9a-f]{32}$' then raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 select * into card from public.ai_rate_cards c where c.version=price_version and c.model=claim_priced_ai_execution.model
    and c.input_bound=input_limit and c.output_bound=output_limit;
 if not found then return jsonb_build_object('status','unpriced'); end if;
 if e.id is not null then
   if e.runtime_ai->>'provider' is distinct from 'openai' or e.runtime_ai#>>'{pricing,version}' is distinct from price_version
   then return jsonb_build_object('status','incompatible'); end if;
   -- Missing dispatch evidence on a historical row is not evidence of non-dispatch.
   if e.ai_request_hash is null then
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state','legacy','outcome',e.outcome);
   end if;
   if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
       is distinct from (request_hash,workflow,version,model) then
     return jsonb_build_object('status','incompatible');
   end if;
   if e.outcome<>'pending' or e.ai_dispatched_at is not null
      or e.ai_claimed_at+interval '60 seconds'>clock_timestamp() then
     state:=case when e.outcome<>'pending' then e.outcome
                 when e.ai_dispatched_at is not null then 'dispatching' else 'claimed' end;
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state',state,'outcome',e.outcome);
   end if;
   result:=public.ai_dispatch_denial(e);
   if result is not null then
     perform public.settle_allowance(sid,actor,op,'failed',0,0);
     return jsonb_build_object('status',result);
   end if;
 else
   if clock_timestamp()<card.valid_from or clock_timestamp()>=card.valid_until then return jsonb_build_object('status','unpriced'); end if;
   result:=public.reserve_priced_ai(sid,actor,op,workflow,version,model,card);
   if result<>'reserved' then return jsonb_build_object('status',result); end if;
   select * into strict e from public.usage_events where startup_id=sid and user_id=actor and operation_key=op for update;
 end if;
 token:=gen_random_uuid();
 update public.usage_events set ai_request_hash=request_hash,ai_trace_id=trace_id,
   ai_claim_hash=sha256(uuid_send(token)),ai_claimed_at=clock_timestamp() where id=e.id;
 return jsonb_build_object('status','claimed','executionId',e.id::text,'token',token);
end $$;
revoke all on function public.claim_priced_ai_execution(uuid,uuid,text,text,text,text,text,text,text,bigint,bigint) from public,anon,authenticated;
grant execute on function public.claim_priced_ai_execution(uuid,uuid,text,text,text,text,text,text,text,bigint,bigint) to service_role;
create or replace function public.ai_dispatch_denial(e public.usage_events) returns text
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare sub public.subscriptions; t timestamptz;
begin
 select * into sub from public.subscriptions where startup_id=e.startup_id and id=e.subscription_id for share;
 t:=clock_timestamp();
 if e.runtime_ai->>'provider'='openai' and not exists(select from public.ai_rate_cards c
   where c.version=e.runtime_ai#>>'{pricing,version}' and c.valid_from<=t and c.valid_until>t)
 then return 'SERVICE_LIMIT_REACHED'; end if;
 if not found or sub.status not in ('trialing','active') or sub.started_at>t or sub.ends_at is null or sub.ends_at<=t
    or not exists(select from public.startups where id=e.startup_id and status='active') then
   return 'SUBSCRIPTION_REQUIRED';
 end if;
 if (select count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)>0
     or coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0))
                          else cost_inr end),0) > (select api_cost_cap_inr from public.plans where code=sub.plan_code)
     from public.usage_events where startup_id=e.startup_id and subscription_id=e.subscription_id) then
   return 'SERVICE_LIMIT_REACHED';
 end if;
 return null;
end $$;
create or replace function public.settle_ai_execution(sid uuid, actor uuid, op text, final_state text, receipt jsonb) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e usage_events; paid boolean; tariff public.ai_rate_cards;
 actual numeric:=0; exact_inr numeric; cached numeric; inputs numeric; outputs numeric; fields text[]:=array['inputTokens','outputTokens','totalTokens','latencyMs']; result text; field text; v numeric;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 select * into strict e from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and runtime_ai is not null for update;
 paid:=e.runtime_ai->>'provider'='openai';
 if paid then fields:=array_append(fields,'cachedInputTokens'); end if;
 if final_state is null or final_state not in ('confirmed','failed','uncertain') or jsonb_typeof(receipt) is distinct from 'object' or not receipt ?& fields or receipt-fields <> '{}'::jsonb then raise exception 'Invalid AI receipt' using errcode='22023'; end if;
 foreach field in array fields loop
 if jsonb_typeof(receipt->field) not in ('number','null') then raise exception 'Invalid AI receipt'; end if;
 v:=(receipt->>field)::numeric;
 if v<0 or v>9007199254740991 or (field<>'latencyMs' and v<>trunc(v)) then raise exception 'Invalid AI receipt'; end if;
 end loop;
 if (receipt->>'totalTokens')::numeric is distinct from ((receipt->>'inputTokens')::numeric+(receipt->>'outputTokens')::numeric) then raise exception 'Invalid token total'; end if;
 if paid then
   select * into strict tariff from public.ai_rate_cards c where c.version=e.runtime_ai#>>'{pricing,version}';
   inputs:=(receipt->>'inputTokens')::numeric; outputs:=(receipt->>'outputTokens')::numeric;
   cached:=(receipt->>'cachedInputTokens')::numeric;
   if cached is not null and (inputs is null or cached>inputs) then raise exception 'Invalid cached subset'; end if;
   if inputs=0 or tariff.input_rate=tariff.cached_rate then cached:=coalesce(cached,0); end if;
   exact_inr:=((inputs-cached)*tariff.input_rate+cached*tariff.cached_rate+outputs*tariff.output_rate)*tariff.fx*0.000001;
   -- Keep exact evidence even for overruns or amounts outside BC07 precision.
   -- A null ledger cost prevents future reservations pending reconciliation.
   actual:=case when exact_inr<=99999999.99 then case
     when tariff.settlement='ceil_paise' then ceil(exact_inr*100)/100
     when exact_inr=trunc(exact_inr,2) then exact_inr end end;
   receipt:=receipt||jsonb_build_object('exactInr',exact_inr::text);
 end if;
 if e.outcome in ('confirmed','failed') and e.runtime_ai->'receipt' is distinct from receipt then raise exception 'Receipt already settled' using errcode='23514'; end if;
 -- A second report may fill missing measurements, never revise or erase evidence.
 if e.outcome='uncertain' then
   foreach field in array fields loop
     if e.runtime_ai->'receipt'->>field is not null and
        e.runtime_ai->'receipt'->field is distinct from receipt->field then
       raise exception 'Conflicting AI measurement' using errcode='23514';
     end if;
   end loop;
   if final_state='uncertain' and e.runtime_ai->'receipt'=receipt then return 'duplicate'; end if;
 end if;
 result:=settle_allowance(sid,actor,op,final_state,0,actual);
 if result='settled' then update usage_events set runtime_ai=runtime_ai||jsonb_build_object('receipt',receipt) where id=e.id; end if;
 return result;
end $$;
create or replace function public.retrieve_ai_execution_result(sid uuid,actor uuid,op text,execution_id bigint,
 workflow text,version text,model text,request_hash text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; payload jsonb;
begin
 if execution_id is null or execution_id<=0 or request_hash is null or request_hash !~ '^[0-9a-f]{64}$'
    or workflow is null or version is null or model is null or op is null then
   raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 if e.id is null then return jsonb_build_object('status','not_found'); end if;
 if e.id is distinct from execution_id then raise exception 'Denied' using errcode='42501'; end if;
 if e.ai_request_hash is null then return jsonb_build_object('status','historical'); end if;
 if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
    is distinct from (request_hash,workflow,version,model) then
   raise exception 'Denied' using errcode='42501'; end if;
 if e.outcome='confirmed' then
   select r.result into payload from public.ai_execution_results r where r.execution_id=e.id;
   if not found then return jsonb_build_object('status','historical'); end if;
   return jsonb_build_object('status','completed','executionId',e.id::text,'result',payload,'receipt',(e.runtime_ai->'receipt')-'exactInr','traceId',e.ai_trace_id);
 end if;
 return jsonb_build_object('status',e.outcome);
end $$;
create or replace function public.apply_outreach_application(sid uuid,actor uuid,application_id uuid,execution_id bigint,
 recovery_period uuid default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; op text; expires timestamptz;
 input jsonb; payload jsonb; subj text; content text; addr text; link text; oid uuid; rid uuid; n int;
begin
 select operation_key into strict op from public.ai_business_applications where id=application_id
   and startup_id=sid and founder_id=actor and kind in ('initial','regenerate');
 u:=public.lock_ai_execution(sid,actor,op);
 select * into strict a from public.ai_business_applications where id=application_id and startup_id=sid and founder_id=actor for update;
 if execution_id is null or u.id is distinct from execution_id or a.execution_id is distinct from execution_id
    or u.outcome is distinct from 'confirmed' or coalesce(u.runtime_ai->>'provider','') not in ('ollama','openai')
    or not exists(select from public.startups where id=sid and status='active')
 then raise exception 'Invalid draft execution' using errcode='42501'; end if;
 if a.state='applied' then
   select outreach_id into strict oid from public.outreach_draft_revisions where startup_id=sid and id=a.effect_revision_id;
   return jsonb_build_object('id',oid,'revisionId',a.effect_revision_id,'status','draft');
 end if;
 select ends_at into expires from public.subscriptions where startup_id=sid and id=coalesce(recovery_period,u.subscription_id)
    and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if a.kind='initial' then
   perform 1 from public.outreach_batches where id=a.batch_id and startup_id=sid and user_id=actor for update;
 else
   perform 1 from public.outreach where id=a.outreach_id and startup_id=sid for update;
 end if;
 if not found or a.state<>'bound' or public.ai_application_source(a) is distinct from a.source_hash
 then raise exception 'Stale draft target'; end if;
 input:=public.outreach_input(sid,actor,a.evaluation_id,a.contact_id,a.settings,a.development);
 payload:=public.retrieve_ai_execution_result(sid,actor,op,u.id,a.workflow,a.prompt_version,a.model,a.request_hash)->'result';
 subj:=payload->>'subject'; content:=payload->>'body'; addr:=input->>'recipient'; link:=input#>>'{context,bookingUrl}';
 if (jsonb_typeof(payload)='object' and payload ?& array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']
    and payload-array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']='{}'
    and jsonb_typeof(payload->'subject')='string' and length(subj)<=200 and subj~'[^[:space:]]'
    and subj!~'[[:cntrl:]]' and subj!~*'^[[:space:]]*(re|fw|fwd):'
    and jsonb_typeof(payload->'body')='string' and length(content)<=20000 and content~'[^[:space:]]'
    and jsonb_typeof(payload->'personalizationReason')='string' and length(payload->>'personalizationReason')<=20000
    and payload->>'personalizationReason'~'[^[:space:]]'
    and payload->>'callToAction'=a.settings->>'callToAction' and payload->>'callToAction' in ('reply','booking','discovery_conversation')
    and jsonb_typeof(payload->'warnings')='array' and jsonb_array_length(payload->'warnings')<=10
    and not exists(select from jsonb_array_elements(payload->'warnings') x where jsonb_typeof(x)<>'string'
       or length(x#>>'{}')>20000 or x#>>'{}'!~'[^[:space:]]')
    and jsonb_typeof(payload->'evidenceReferences')='array' and jsonb_array_length(payload->'evidenceReferences')<=20
    and not exists(select from jsonb_array_elements(payload->'evidenceReferences') x where jsonb_typeof(x)<>'string'
       or not ((input#>'{context,evidence}') ? (x#>>'{}')))
    and not exists(select from regexp_matches(content,'https?://[^[:space:]]+','gi') x where x[1] is distinct from link)
    and (link is null or strpos(content,link)>0)) is not true
 then raise exception 'Invalid stored draft'; end if;

 if a.kind='initial' then
   n:=1;
   insert into public.outreach(startup_id,prospect_id,decision_maker_id,evaluation_id,batch_id,subject,body,status,
     draft_provider,draft_model,draft_generated_at)
   values(sid,a.prospect_id,a.contact_id,a.evaluation_id,a.batch_id,subj,content,'draft',
     u.runtime_ai->>'provider',a.model,clock_timestamp()) returning id into oid;
 else
   oid:=a.outreach_id;
   select revision+1 into strict n from public.outreach_draft_revisions where id=a.source_revision_id
     and startup_id=sid and outreach_id=oid and stage=0 and approved_at is null for update;
   update public.outreach set subject=subj,body=content,draft_provider=u.runtime_ai->>'provider',
     draft_model=a.model,draft_generated_at=clock_timestamp() where startup_id=sid and id=oid and status='draft' and approved_at is null;
   if not found then raise exception 'Stale draft'; end if;
 end if;
 insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,recipient,subject,body,content_hash,context_snapshot,settings)
 values(sid,oid,0,n,addr,subj,content,encode(sha256(convert_to(jsonb_build_array(addr,subj,content)::text,'UTF8')),'hex'),
   jsonb_build_object('evaluation',a.evaluation_id,'icpRevision',a.icp_revision,'domain',input->>'domain',
      'promptVersion',a.prompt_version,'review',payload-array['subject','body'],'operation',op),a.settings)
 returning id into rid;
 update public.ai_business_applications set effect_revision_id=rid,state='applied',applied_at=clock_timestamp()
   where id=a.id and state='bound';
 if not found then raise exception 'Conflicting application'; end if;
 if a.kind='initial' then perform public.refresh_initial_batch(a.batch_id); end if;
 if expires<=clock_timestamp() then raise exception 'Expired draft authorization'; end if;
 return jsonb_build_object('id',oid,'revisionId',rid,'status','draft');
end $$;
create or replace function public.apply_followup_application(sid uuid,actor uuid,application_id uuid,execution_id bigint,recovery_period uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; op text; s public.followup_sequences; m public.mail_messages; payload jsonb; content text; rid uuid; expires timestamptz;
begin
 select operation_key into strict op from public.ai_business_applications where id=application_id and startup_id=sid and founder_id=actor and kind='followup';
 u:=public.lock_ai_execution(sid,actor,op);
 select * into strict a from public.ai_business_applications where id=application_id for update;
 if execution_id is null or a.execution_id is distinct from execution_id or u.id is distinct from execution_id or u.outcome is distinct from 'confirmed'
   or coalesce(u.runtime_ai->>'provider','') not in ('ollama','openai') or not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
 if a.state='applied' then return jsonb_build_object('status','applied','revisionId',a.effect_revision_id); end if;
 select ends_at into expires from public.subscriptions where startup_id=sid and id=coalesce(recovery_period,u.subscription_id)
   and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select * into strict s from public.followup_sequences where id=a.sequence_id and startup_id=sid for update;
 if a.state<>'bound' or public.ai_application_source(a) is distinct from a.source_hash then raise exception 'Stale follow-up' using errcode='P5038'; end if;
 select * into strict m from public.mail_messages where id=a.original_id and startup_id=sid;
 payload:=public.retrieve_ai_execution_result(sid,actor,op,u.id,a.workflow,a.prompt_version,a.model,a.request_hash)->'result';
 content:=payload->>'body';
 if not public.valid_followup_result(payload) then raise exception 'Invalid stored follow-up'; end if;
 insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash,context_snapshot,settings)
 select sid,a.outreach_id,a.stage,coalesce(max(revision),0)+1,m.subject,m.recipient,content,
   encode(sha256(convert_to(jsonb_build_array(m.subject,m.recipient,content)::text,'UTF8')),'hex'),
   jsonb_build_object('original',m.id,'operation',op),a.settings from public.outreach_draft_revisions where outreach_id=a.outreach_id and stage=a.stage returning id into rid;
 update public.followup_sequences set revision_id=rid,approved=false,first_body=case when stage=1 then content else first_body end,
   final_body=case when stage=2 then content else final_body end where id=s.id;
 update public.ai_business_applications set state='applied',effect_revision_id=rid,applied_at=clock_timestamp() where id=a.id and state='bound';
 if not found or expires<=clock_timestamp() then raise exception 'Expired or conflicting follow-up'; end if;
 return jsonb_build_object('status','applied','revisionId',rid);
end $$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker
 set search_path=pg_catalog,pg_temp as $$ select 39 $$;
commit;

-- BC02: bind removal receipts to the reserved Hunter domain, never mutable prospects.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 39 then raise exception 'Expected schema 39'; end if; end $$;
alter table public.hunter_requests add column dispatched_domain text;
-- Historical identities are deliberately not inferred or backfilled.
create function public.guard_hunter_dispatched_domain() returns trigger language plpgsql
set search_path=pg_catalog,public,pg_temp as $$
begin
 if new.dispatched_domain is distinct from old.dispatched_domain then
   raise exception 'Immutable Hunter domain' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function public.guard_hunter_dispatched_domain() from public,anon,authenticated;
create trigger immutable_hunter_dispatched_domain before update on public.hunter_requests
 for each row execute function public.guard_hunter_dispatched_domain();
create or replace function public.discovery_step(sid uuid,actor uuid,jid uuid,token uuid,action text,payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare j discovery_jobs; op text; pid uuid; p prospects; u usage_events; v jsonb; n int:=0; take int; accepted int:=0;
 valid boolean; result text; phase text; problem text; charge numeric; observation_start timestamptz; cid uuid; contacts int; allowed boolean; requested_domain text;
begin
 perform 1 from startups where id=sid for update;
 select * into j from discovery_jobs where id=jid and startup_id=sid and founder_id=actor for update;
 if not found or not exists(select from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if action='cancel' then
   update discovery_jobs set stopped=true,status='cancelled',finished_at=clock_timestamp()
    where id=jid and status in ('queued','discovering','qualifying','finding_contacts','paused');
   return discovery_progress(sid,actor,jid);
 end if;
 if token is null or j.lease_token is distinct from token then raise exception 'Lease lost'; end if;
 valid:=not j.stopped and exists(select from icps i join startups w on w.id=i.startup_id
   where i.startup_id=sid and i.id=j.icp_id and i.is_approved and i.approved_at=i.updated_at and i.approved_at=j.revision
   and w.status='active' and w.onboarding_completed_at is not null)
   and exists(select from subscriptions where startup_id=sid and status in ('active','trialing')
    and started_at<=clock_timestamp() and ends_at>clock_timestamp());
 -- A late receipt may settle only the recorded operation, even after cancellation.
 if action='receipt' then
   op:=j.pending_op;
   if op is null or op is distinct from payload->>'op' then raise exception 'Wrong receipt'; end if;
   select * into strict u from usage_events where startup_id=sid and operation_key=op and user_id=actor;
   update hunter_requests set http_status=(payload->>'http')::int,reported_credits=(payload->>'credits')::numeric,
    credit_unit=payload->>'unit' where startup_id=sid and discovery_op=op returning requested_at, dispatched_domain into strict observation_start, requested_domain;
   if payload->>'state'='uncertain' then
     perform settle_allowance(sid,actor,op,'uncertain',0,null);
     update discovery_jobs set status=case when stopped then 'cancelled' else 'paused' end,last_error='RECONCILE_PROVIDER',lease_until=null where id=jid;
     return null;
   end if;
   if payload->>'state'='failed' then
     if payload->>'http'='451' and j.pending_pid is not null then
       if requested_domain is null then
         perform settle_allowance(sid,actor,op,'uncertain',0,null);
         update discovery_jobs set status=case when stopped then 'cancelled' else 'paused' end,
           last_error='RECONCILE_PROVIDER',lease_until=null where id=jid;
         return null;
       end if;
       insert into hunter_suppressions(domain) values(requested_domain) on conflict do nothing;
     end if;
     perform settle_allowance(sid,actor,op,'failed',0,(payload->>'cost')::numeric);
     update discovery_jobs set pending_op=null,pending_pid=null,lease_until=null,lease_token=null,
       last_error='PROVIDER_REJECTED',status=case when stopped then 'cancelled'
         when payload->>'http'='429' and attempts<3 and valid and payload->>'cost' is not null then j.status else 'failed' end,
       retry_at=clock_timestamp()+make_interval(secs=>greatest(2^attempts,(payload->>'delay')::float)) where id=jid;
     return null;
   end if;
   if payload->>'state' is distinct from 'confirmed' or jsonb_typeof(payload->'items') is distinct from 'array' then raise exception 'Invalid receipt'; end if;
   charge:=(payload->>'cost')::numeric;
   if observation_start+interval '30 days'<=clock_timestamp() then valid:=false; end if;
   if j.pending_pid is null then
     if valid and exists(select from subscriptions where id=u.subscription_id and startup_id=sid and status in ('active','trialing') and ends_at>clock_timestamp()) then
      for v in select value from jsonb_array_elements(payload->'items') loop
       exit when accepted>=u.reserved_units;
       if exists(select from hunter_suppressions where domain=v->>'domain') then continue; end if;
       insert into prospects(startup_id,company,domain,industry,location,company_size,description,source,data_expires_at)
        values(sid,v->>'company',v->>'domain',v->>'industry',v->>'location',v->>'company_size',v->>'description','Hunter',observation_start+interval '30 days')
        on conflict do nothing returning id into pid;
       if found then n:=n+1;
       else
        select id into pid from prospects where startup_id=sid and lower(domain)=v->>'domain'
         and (data_expires_at is null or data_expires_at>clock_timestamp());
       end if;
       if pid is null then continue; end if;
       insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,pid,j.icp_id) on conflict do nothing;
       -- First observation wins within this job. Never fill its gaps from the domain cache.
       insert into discovery_items(startup_id,job_id,prospect_id,company_type,observed_at,observation)
        values(sid,jid,pid,v->>'company_type',observation_start,jsonb_build_object(
          'domain',v->>'domain','company',v->>'company','industry',v->>'industry',
          'location',v->>'location','size',v->>'company_size','description',v->>'description',
          'operation',op,'source','Hunter')) on conflict do nothing;
       if found then accepted:=accepted+1; end if;
      end loop;
     end if;
     select count(*) into take from discovery_items where job_id=jid;
     phase:=case when take<j.effective_count and (payload->>'more')::boolean and j.page_offset<9900 then 'discovering' else 'qualifying' end;
     update discovery_jobs set page_offset=page_offset+u.reserved_units where id=jid;
   else
     pid:=j.pending_pid;
     phase:='finding_contacts';
     n:=1;
     select * into strict p from prospects where id=pid and startup_id=sid for update;
     if valid and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
       and exists(select from discovery_items d where d.job_id=jid and d.prospect_id=pid
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp())
       and not exists(select from hunter_suppressions where domain=lower(p.domain)) then
       for v in select value from jsonb_array_elements(payload->'items') loop
         if not exists(select from jsonb_array_elements_text(j.criteria_snapshot#>'{icp,roles}') role_name
            where lower(btrim(role_name))=lower(btrim(v->>'position'))) then continue; end if;
         select id into cid from decision_makers where prospect_id=pid and startup_id=sid
           and lower(email)=lower(v->>'email') and lower(btrim(position))=lower(btrim(v->>'position'))
           and (data_expires_at is null or data_expires_at>clock_timestamp());
         if cid is null then
         select count(*) into contacts from decision_makers where prospect_id=pid;
         if contacts>=3 then continue; end if;
         insert into decision_makers(startup_id,prospect_id,name,first_name,last_name,email,position,department,seniority,
           is_decision_maker,is_primary,confidence,verification,provenance,linkedin_url,data_expires_at)
         values(sid,pid,v->>'name',v->>'first',v->>'last',v->>'email',v->>'position',v->>'department',v->>'seniority',
           true,(v->>'primary')::boolean and not exists(select from decision_makers where prospect_id=pid and is_primary),
           (v->>'confidence')::integer,v->>'verification','Hunter',v->>'linkedin',observation_start+interval '30 days')
         on conflict do nothing returning id into cid;
         end if;
         if cid is not null then
           update discovery_items set contact_ids=array_append(contact_ids,cid),
             preferred_id=case when (v->>'primary')::boolean then cid else preferred_id end
             where job_id=jid and prospect_id=pid and not (cid=any(contact_ids)) and cardinality(contact_ids)<3;
         end if;
       end loop;
     end if;
     update discovery_items set dm_done=true,issue=payload->>'issue' where job_id=jid and prospect_id=pid;
   end if;
   perform settle_allowance(sid,actor,op,'confirmed',n,charge);
   update discovery_jobs set pending_op=null,pending_pid=null,attempts=case when j.lease_until>clock_timestamp() then 1 else 0 end,last_error=case when not valid then 'CONTEXT_CHANGED' end,
    status=case when stopped then 'cancelled' when not valid then 'paused' else phase end where id=jid;
   return null;
 end if;

 if j.lease_until is null or j.lease_until<=clock_timestamp() or j.status not in ('discovering','qualifying','finding_contacts')
 then raise exception 'Lease lost'; end if;
 if action='renew' then
   update discovery_jobs set lease_until=clock_timestamp()+interval '90 seconds' where id=jid;
   return null;
 end if;
 if j.pending_op is not null then raise exception 'Reconciliation required'; end if;
 if not valid then problem:='CONTEXT_CHANGED';
 elsif action='pause' then problem:=payload->>'reason';
 elsif action='next' then
   phase:=j.status;
   if phase='discovering' then
     select j.effective_count-count(*) into take from discovery_items where job_id=jid;
     select least(take,(x->>'remaining')::int) into take from jsonb_array_elements(founder_allowance_usage(sid,actor)->'categories') x where x->>'category'='prospects';
     if coalesce(take,0)<=0 then problem:='ALLOWANCE_EXHAUSTED'; end if;
   else
     if exists(select from prospect_evaluations where discovery_job_id=jid and status='fit_processing') then
       problem:='RECONCILE_AI';
     elsif phase='qualifying' then
       select d.prospect_id into pid from discovery_items d join prospects q on q.id=d.prospect_id
        where d.job_id=jid and d.issue is null and not exists(select from prospect_evaluations e
          where e.startup_id=sid and e.prospect_id=q.id and e.icp_id=j.icp_id and e.icp_revision=j.revision
          and e.scoring_version='1' and e.prompt_version='1' and e.mode='icp_fit_only')
        order by d.prospect_id limit 1;
       if found then return jsonb_build_object('kind','fit','pid',pid); end if;
       phase:='finding_contacts';
       update discovery_jobs set status=phase where id=jid;
     end if;
     if problem is null then
       select q.* into p from discovery_items d join prospects q on q.id=d.prospect_id
        join prospect_evaluations e on e.discovery_job_id=d.job_id and e.prospect_id=q.id
        where d.job_id=jid and d.observation->>'domain'=lower(q.domain)
         and d.observed_at+interval '30 days'>clock_timestamp() and not d.dm_done and e.startup_id=sid and e.icp_id=j.icp_id and e.icp_revision=j.revision
         and e.status='qualified' and e.qualification_blocked_reason is null
         and (q.data_expires_at is null or q.data_expires_at>clock_timestamp())
         and not exists(select from hunter_suppressions where domain=lower(q.domain))
        order by q.id limit 1;
       if not found then
         select exists(select from discovery_items d left join prospect_evaluations e on e.discovery_job_id=jid and e.prospect_id=d.prospect_id
           where d.job_id=jid and (d.issue is not null or e.id is null or e.status in ('insufficient_data','failed','fit_passed') or (e.status='qualified' and not d.dm_done))) into allowed;
         update discovery_jobs set status=case when allowed then 'partial' else 'completed' end,
          last_error=case when allowed then 'REVIEW_RESULTS' end,finished_at=clock_timestamp(),lease_until=null,lease_token=null where id=jid;
         return null;
       end if;
       pid:=p.id;
       take:=1;
       if payload->>'dmBound' is null or (payload->>'dmBound')::numeric<=0 then problem:='DM_COST_UNVERIFIED'; end if;
     end if;
   end if;
   if problem is null then
     op:='hunter:'||jid||':'||coalesce(pid::text,'page-'||j.page_offset)||':'||j.attempts;
     result:=reserve_allowance(sid,actor,op,case when pid is null then 'prospects' else 'dm' end,take,
       case when pid is null then 0 else (payload->>'dmBound')::numeric end);
     if result='reserved' then
       insert into hunter_requests(startup_id,operation,discovery_op,dispatched_domain) values(sid,case when pid is null then 'discover' else 'domain-search' end,op,case when pid is not null then lower(p.domain) end);
       update discovery_jobs set pending_op=op,pending_pid=pid where id=jid;
       return jsonb_build_object('kind',case when pid is null then 'discover' else 'domain-search' end,
         'op',op,'domain',lower(p.domain),'offset',j.page_offset,'limit',take);
     end if;
     problem:=result;
   end if;
 else raise exception 'Invalid action'; end if;
 update discovery_jobs set status='paused',last_error=problem,lease_until=null,lease_token=null where id=jid;
 return null;
end $$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 40 $$;
commit;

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

-- BC05/06: rejected delivery recovery and Founder review eligibility.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 41 then raise exception 'Expected schema 41'; end if; end $$;

create or replace function public.guard_followup_state() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op='UPDATE' and old.status='paused' and new.status in ('waiting','cancelled') then
   new.last_error:=null;
 end if;
 if current_user=pg_get_userbyid((select proowner from pg_proc where oid='public.guard_followup_state()'::regprocedure))
 then return new; end if;
 if tg_op='INSERT' then
   if new.stage=1 and new.status in ('new','waiting','due') and not new.approved and new.revision_id is null
      and new.send_revision is null and new.first_body='' and new.final_body='' and new.generation_epoch=0
      and new.first_sent_at is null and new.second_sent_at is null
      and exists(select from public.mail_messages where id=new.original_id and startup_id=new.startup_id
        and outreach_id=new.outreach_id and request_key='outreach:'||new.outreach_id and submission='SUBMITTED')
   then return new; end if;
 elsif (old.id,old.startup_id,old.outreach_id,old.original_id,old.original_sent_at,old.first_body,old.final_body)
       is not distinct from (new.id,new.startup_id,new.outreach_id,new.original_id,new.original_sent_at,new.first_body,new.final_body)
   and not (old.sync_blocked and not new.sync_blocked)
   and (old.status=new.status or old.status in ('new','waiting','due')
        or (old.status='paused' and new.status in ('replied','cancelled'))) then
   if (old.stage,old.first_sent_at,old.second_sent_at,old.revision_id,old.approved,old.send_revision)
      is not distinct from (new.stage,new.first_sent_at,new.second_sent_at,new.revision_id,new.approved,new.send_revision)
   then return new; end if;
   -- Only retire the stage slot for the exact settled, rejected attempt.
   -- Keep its claim ID, revision, receipt, usage key and subscription immutable.
   if old.status='due' and old.stage in (1,2) and old.approved and old.send_revision=old.revision_id
     and old.lease_id is not null and old.lease_until>clock_timestamp()
     and new.status='paused' and not new.approved and new.send_revision is null
     and new.lease_id is null and new.lease_until is null and new.retry_at is null
     and (new.stage,new.first_sent_at,new.second_sent_at,new.revision_id)
       is not distinct from (old.stage,old.first_sent_at,old.second_sent_at,old.revision_id) then
     update public.mail_messages m set request_key=m.request_key||':rejected:'||m.id
       from public.usage_events u
       where m.startup_id=old.startup_id and m.outreach_id=old.outreach_id
         and m.request_key='followup:'||old.outreach_id||':'||old.stage
         and m.draft_revision_id=old.send_revision and m.submission='SEND_FAILED'
         and u.startup_id=old.startup_id and u.operation_key='mail:'||old.send_revision
         and u.email_operation->>'claim'=m.id::text and u.email_operation->>'proof'='provider_rejection'
         and u.outcome='failed' and u.units=0;
     if found then return new; end if;
   end if;
   -- The delivery worker clears approval only after the exact authorized submission.
   if old.status='due' and old.stage in (1,2) and old.approved and old.send_revision=old.revision_id
     and new.stage=old.stage+1 and new.status in ('waiting','due') and new.revision_id is null
     and not new.approved and new.send_revision is null
     and exists(select from public.mail_messages where startup_id=old.startup_id and outreach_id=old.outreach_id
       and request_key='followup:'||old.outreach_id||':'||old.stage and draft_revision_id=old.send_revision and submission='SUBMITTED')
   then return new; end if;
 end if;
 raise exception 'Follow-up RPC required' using errcode='42501';
end $$;

-- Computed field shared by PostgREST queue filters and both analytics projections.
-- After promotion to due, next_at schedules inspection, not Founder review.
create function public.followup_actionable(public.followup_sequences)
returns boolean language sql stable strict security invoker set search_path=pg_catalog,pg_temp as $$
 select ($1).status='due' and ($1).stage in (1,2) and ($1).send_revision is null
   and not ($1).sync_blocked and (($1).lease_until is null or ($1).lease_until<=now())
   and (($1).retry_at is null or ($1).retry_at<=now())
   and ($1).second_sent_at is null
   and ((($1).stage=1 and ($1).first_sent_at is null)
     or (($1).stage=2 and ($1).first_sent_at is not null))
   and exists (
    select from public.outreach o
    join public.prospects p on p.startup_id=o.startup_id and p.id=o.prospect_id
    join public.mail_messages m on m.startup_id=o.startup_id and m.outreach_id=o.id and m.id=($1).original_id
    join public.startups w on w.id=o.startup_id and w.status='active'
    where o.id=($1).outreach_id and o.startup_id=($1).startup_id
      and m.submission='SUBMITTED' and m.request_key='outreach:'||o.id
      and (($1).stage=1 or exists(select from public.mail_messages prior
        where prior.startup_id=o.startup_id and prior.outreach_id=o.id
          and prior.request_key='followup:'||o.id||':1' and prior.submission='SUBMITTED'
          and prior.thread_id=m.thread_id and prior.recipient=m.recipient and prior.sender=m.sender))
      and p.source not ilike 'Illustrative mock record%'
      and o.status<>'replied'
      and concat_ws(' ',o.status,p.pipeline_status,p.ui->>'status',p.ui->>'intent')
        !~* '(declined|not interested|rejected|do not contact|unsubscrib|meeting booked|closed|bounced)'
      and lower(coalesce(p.ui->>'replyIntent',p.ui->>'intent','')) not in ('negative','unsubscribe')
      and not coalesce('true' in (p.ui->>'replyReceived',p.ui->>'unsubscribed',p.ui->>'doNotContact',
        p.ui->>'meetingBooked',p.ui->>'bookingLinkSent'),false)
      and exists(select from public.decision_makers dm where dm.startup_id=o.startup_id and dm.prospect_id=p.id
        and lower(dm.email)=lower(m.recipient) and (dm.data_expires_at is null or dm.data_expires_at>now()))
      and not exists(select from public.hunter_suppressions h
        where h.domain in (lower(p.domain),lower(split_part(m.recipient,'@',2))))
      and not exists(select from public.outreach_restrictions t where t.startup_id=o.startup_id
        and t.state='suppressed' and t.domain in (lower(p.domain),lower(split_part(m.recipient,'@',2))))
      and not exists(select from public.outreach x join public.outreach_replies r
        on r.startup_id=x.startup_id and r.outreach_id=x.id
        where x.startup_id=o.startup_id and x.prospect_id=p.id)
      and not exists(select from public.mail_messages x join public.mail_observations e on e.message_id=x.id
        where x.startup_id=o.startup_id and
          ((x.outreach_id=o.id and e.kind in ('REPLIED','BOUNCED','ADDRESS_NOT_FOUND'))
            or (lower(x.recipient)=lower(m.recipient) and (e.kind in ('BOUNCED','ADDRESS_NOT_FOUND')
              or (e.kind='REPLIED' and e.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))))
   )
$$;
revoke all on function public.followup_actionable(public.followup_sequences) from public,anon,authenticated;
grant execute on function public.followup_actionable(public.followup_sequences) to service_role;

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
  where o.startup_id=c.startup_id and o.prospect_id=c.id and public.followup_actionable(f)) due,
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

create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 42 $$;
commit;

-- KI-001: development-only Founder evidence recovery. No historical row updates.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 42 then raise exception 'Expected schema 42'; end if; end $$;
create or replace function public.reserve_fit_snapshot(sid uuid, actor uuid, pid uuid, iid uuid, job uuid, req text, prior uuid, revision timestamptz, supplied text) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare w startups; p prospects; i icps; eid uuid; snapshot jsonb; blocked text; offering text; context jsonb; classification text; observed jsonb;
 prev prospect_evaluations; ev jsonb; facts jsonb; origin uuid; replay prospect_evaluations;
begin
 select * into w from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if not exists(select 1 from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select * into i from icps where id=iid and startup_id=sid
   and is_approved and approved_at=updated_at for share;
 if not found then raise exception 'Invalid evaluation context'; end if;
 select * into p from prospects where id=pid and startup_id=sid and (data_expires_at is null or data_expires_at>clock_timestamp()) for share;
 if not found or not exists(select 1 from prospect_icps where startup_id=sid and prospect_id=pid and icp_id=iid) then raise exception 'Invalid evaluation context'; end if;
 if job is not null then
   select j.criteria_snapshot,d.company_type,d.observation into context,classification,observed
     from discovery_jobs j join discovery_items d on d.job_id=j.id
     where j.id=job and j.startup_id=sid and j.founder_id=actor and j.icp_id=iid
       and j.revision=i.approved_at and j.status='qualifying' and j.lease_until>clock_timestamp()
       and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
       and req=j.lease_token::text||':'||pid and d.prospect_id=pid
       and not exists(select from hunter_suppressions where domain=lower(p.domain)) for share of j;
   if not found then raise exception 'Invalid evaluation context'; end if;
   p.industry:=observed->>'industry';
   p.location:=observed->>'location';
   p.company_size:=observed->>'size';
   p.description:=observed->>'description';
   w.product:=context->>'product';
   w.problem_solved:=context->>'problem';
 end if;
 if prior is not null then
   if job is not null or revision is distinct from i.approved_at or w.onboarding_completed_at is null
     or not exists(select from users where startup_id=sid and id=actor and role='owner' for share)
     or exists(select from hunter_suppressions where lower(domain)=lower(p.domain))
   then raise exception 'Invalid recovery context'; end if;
   ev:=p.ui->'founderCompanyEvidence';
   facts:=ev->'fields';
   if supplied is null or supplied::timestamptz is null or ev->>'suppliedAt' is distinct from supplied
      or ev->>'suppliedBy' is distinct from actor::text
      or ev->>'status' is distinct from 'founder_supplied_unverified'
      or coalesce(ev->>'sourceUrl','') !~ '^https://[^/@[:space:]]+(/|$)'
      or length(ev->>'sourceUrl')>2048 or jsonb_typeof(facts) is distinct from 'object'
      or facts='{}'::jsonb or exists(select from jsonb_each(facts) f
       where key not in ('industry','location','company_size','company_type','description')
       or jsonb_typeof(value)<>'string' or length(btrim(facts->>key)) not between 1 and case when key='description' then 1200 else 200 end)
   then raise exception 'Reload saved evidence'; end if;
   select * into prev from prospect_evaluations where id=prior and startup_id=sid and prospect_id=pid and icp_id=iid
    and status='insufficient_data' and mode='icp_fit_only' and completed_at is not null for share;
   if not found then raise exception 'Expected insufficient data'; end if;
   origin:=coalesce(prev.discovery_job_id,(prev.criteria_snapshot->>'originalJob')::uuid);
   if origin is not null then
     select d.observation,d.company_type into observed,classification from discovery_items d join discovery_jobs j on j.id=d.job_id and j.startup_id=d.startup_id
      where j.id=origin and j.startup_id=sid and j.icp_id=iid and j.founder_id=actor and d.prospect_id=pid
       and j.status in ('completed','partial') and j.pending_op is null and d.observation->>'domain'=lower(p.domain)
       and d.observed_at+interval '30 days'>clock_timestamp() for share of j,d;
     if not found then raise exception 'Observation unavailable'; end if;
     p.industry:=observed->>'industry'; p.location:=observed->>'location';
     p.company_size:=observed->>'size'; p.description:=observed->>'description';
   end if;
   -- Only explicitly synthetic, address-specific development observations are editable.
   if origin is not null and p.source='dev-gmail-delivery-test-v1'
      and p.domain=pid::text||'.invalid' and observed->>'domain'=p.domain
      and observed->>'source'='Synthetic test' and observed->>'operation'='test-recipient:'||origin::text
      and ev->>'sourceUrl'='https://example.invalid/synthetic' then
     p.industry:=facts->>'industry'; p.location:=facts->>'location';
     p.company_size:=facts->>'company_size'; classification:=facts->>'company_type';
     p.description:=case when facts->>'description' is not null then 'Synthetic test. '||(facts->>'description') end;
     if length(p.description)>1200 then raise exception 'Invalid synthetic description'; end if;
     if not exists(select from jsonb_each_text(jsonb_build_object('industry',p.industry,'geography',p.location,'size',p.company_size,'type',classification,'description',p.description)) v
       where lower(regexp_replace(btrim(v.value),'[[:space:]]+',' ','g')) is distinct from lower(regexp_replace(btrim(prev.criteria_snapshot->'company'->>v.key),'[[:space:]]+',' ','g')))
       then raise exception 'Unchanged synthetic evidence'; end if;
   else
   -- Provider observations take precedence. Never use the ICP as evidence.
   p.industry:=coalesce(nullif(btrim(p.industry),''),facts->>'industry');
   p.location:=coalesce(nullif(btrim(p.location),''),facts->>'location');
   p.company_size:=coalesce(nullif(btrim(p.company_size),''),facts->>'company_size');
   p.description:=coalesce(nullif(btrim(p.description),''),facts->>'description');
   classification:=coalesce(nullif(btrim(classification),''),facts->>'company_type');
   end if;
   if coalesce(i.company_size,'') not in ('1-10','11-50','51-200','201-500','501-1000','1001-5000','5001-10000','10001+')
    or coalesce(i.target_company_types,'') not in ('educational','educational institution','government agency','non profit','partnership','privately held','public company','self employed','self owned','sole proprietorship')
    then raise exception 'Unsupported fit restrictions'; end if;
 end if;
 if req is null or length(btrim(req)) not between 1 and 120 or length(req)>120 then raise exception 'Invalid request'; end if;
 if prior is null and exists(select 1 from prospect_evaluations where startup_id=sid and (request_key=req or (prospect_id=pid and icp_id=iid and icp_revision=i.approved_at and scoring_version='1' and prompt_version='1' and mode='icp_fit_only'))) then raise exception 'Duplicate evaluation'; end if;
 offering:=concat_ws(E'\n',nullif(btrim(w.product),''),nullif(btrim(w.problem_solved),''));
 if nullif(btrim(i.exclusions),'') is not null then blocked:='UNMAPPED_EXCLUSIONS';
 elsif nullif(btrim(w.product),'') is null or nullif(btrim(w.problem_solved),'') is null or length(offering)>600 then blocked:='INCOMPLETE_OFFERING';
 elsif cardinality(i.industries)>10 or exists(select 1 from unnest(i.industries) v where v is null or length(btrim(v)) not between 1 and 200) or length(coalesce(i.target_company_types,''))>200 or length(coalesce(p.description,''))>1200 then blocked:='UNMAPPED_EVIDENCE'; end if;
 snapshot:=jsonb_build_object('criteria',jsonb_build_object('industry',to_jsonb(i.industries),'geography',jsonb_build_array(btrim(i.geography)),'size',jsonb_build_array(btrim(i.company_size)),'type',case when nullif(btrim(i.target_company_types),'') is null then '[]'::jsonb else jsonb_build_array(btrim(i.target_company_types)) end),
 'company',jsonb_build_object('industry',nullif(btrim(p.industry),''),'geography',nullif(btrim(p.location),''),'size',nullif(btrim(p.company_size),''),'type',classification,'description',case when length(p.description)<=1200 then nullif(btrim(p.description),'') end),
 'offering',offering,'exclusions',jsonb_build_object('industry','[]'::jsonb,'geography','[]'::jsonb,'size','[]'::jsonb,'type','[]'::jsonb));
 if prior is not null then
   if blocked is not null then raise exception 'Invalid fit inputs: %',blocked; end if;
   if exists(select from jsonb_each(snapshot->'company') f where value='null'::jsonb or btrim(snapshot->'company'->>key)='')
    then raise exception 'Missing company facts'; end if;
   select * into replay from prospect_evaluations where startup_id=sid and request_key=req;
   if found then
     if replay.prospect_id<>pid or replay.icp_id<>iid or replay.icp_revision is distinct from revision
       or replay.criteria_snapshot->>'previousEvaluation' is distinct from prior::text
       or replay.criteria_snapshot->'founderEvidence' is distinct from ev
       then raise exception 'Request conflict'; end if;
     return jsonb_build_object('evaluationId',replay.id,'input',replay.criteria_snapshot-'mappingBlockedReason'-'founderEvidence'-'previousEvaluation'-'originalJob',
       'blockedReason',null,'existingStatus',replay.status);
   end if;
   if exists(select from prospect_evaluations a where a.startup_id=sid and a.prospect_id=pid and a.icp_id=iid and a.id<>prior
       and (a.status='fit_processing' or a.icp_revision=revision and (a.status<>'insufficient_data' or a.created_at>=prev.created_at)))
    or exists(select from prospect_evaluations a where a.startup_id=sid and a.prospect_id=pid and a.icp_id=iid and a.icp_revision=revision
      and a.criteria_snapshot @> snapshot)
    then raise exception 'Duplicate evaluation'; end if;
 end if;
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,icp_revision)
 values(sid,pid,iid,job,snapshot||jsonb_build_object('mappingBlockedReason',blocked)||
 case when prior is null then '{}'::jsonb else jsonb_build_object('previousEvaluation',prior,'originalJob',origin,'founderEvidence',ev) end,'1','1','icp_fit_only','fit_processing',req,i.approved_at) returning id into eid;
 return jsonb_build_object('evaluationId',eid,'input',snapshot,'blockedReason',blocked);
end $$;
revoke all on function public.reserve_fit_snapshot(uuid,uuid,uuid,uuid,uuid,text,uuid,timestamptz,text) from public,anon,authenticated,service_role;
create or replace function public.reserve_fit_snapshot(sid uuid,actor uuid,pid uuid,iid uuid,job uuid,req text) returns jsonb
language sql security invoker set search_path=pg_catalog,public,pg_temp as $$
 select public.reserve_fit_snapshot(sid,actor,pid,iid,job,req,null,null,null)
$$;

create function public.begin_founder_fit(sid uuid,actor uuid,pid uuid,iid uuid,prior uuid,revision timestamptz,supplied text,development boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare k text;
begin
 if development is not true or prior is null or revision is null or supplied is null then raise exception 'Development only'; end if;
 k:='founder-fit:'||encode(sha256(convert_to(jsonb_build_array(actor,pid,iid,prior,extract(epoch from revision),supplied)::text,'UTF8')),'hex');
 return public.reserve_fit_snapshot(sid,actor,pid,iid,null,k,prior,revision,supplied);
end $$;
revoke all on function public.begin_founder_fit(uuid,uuid,uuid,uuid,uuid,timestamptz,text,boolean) from public,anon,authenticated;
grant execute on function public.begin_founder_fit(uuid,uuid,uuid,uuid,uuid,timestamptz,text,boolean) to service_role;
create or replace function public.ai_application_source(a public.ai_business_applications, recovery_token uuid default null) returns text
language plpgsql security invoker set search_path=pg_catalog,pg_temp set timezone='UTC' as $$
declare
 e public.prospect_evaluations; j public.discovery_jobs; b public.outreach_batches;
 o public.outreach; s public.followup_sequences; r public.outreach_draft_revisions;
 m public.mail_messages; previous public.mail_messages; p public.prospects;
 mailbox_identity uuid; recipient_domain text; observation jsonb; source jsonb; lead jsonb; contact jsonb; t timestamptz;
begin
 if a.kind in ('regenerate','followup') then
   if a.kind='followup' then
     select * into strict s from public.followup_sequences where id=a.sequence_id and startup_id=a.startup_id
       and outreach_id=a.outreach_id and original_id=a.original_id and stage=a.stage
       and revision_id is not distinct from a.source_revision_id and status='due'
       and not approved and send_revision is null and not sync_blocked and (lease_until is null or lease_until<=clock_timestamp()) for share;
   end if;
   select * into strict o from public.outreach where id=a.outreach_id and startup_id=a.startup_id and prospect_id=a.prospect_id for share;
   if a.source_revision_id is not null then
     select * into strict r from public.outreach_draft_revisions where id=a.source_revision_id
       and startup_id=a.startup_id and outreach_id=o.id and stage=a.stage for share;
     if exists(select from public.outreach_draft_revisions where outreach_id=o.id and stage=a.stage and revision>r.revision)
       then raise exception 'Stale revision'; end if;
   end if;
 end if;
 if a.kind='followup' then
   if o.status<>'sent' or (r.id is null and exists(select from public.outreach_draft_revisions where outreach_id=o.id and stage=a.stage)) or (r.id is not null and r.approved_at is not null) or a.settings is distinct from '{"callToAction":"reply"}'::jsonb then raise exception 'Invalid follow-up state'; end if;
   select * into strict m from public.mail_messages where id=s.original_id and startup_id=a.startup_id
     and outreach_id=o.id and request_key='outreach:'||o.id and submission='SUBMITTED'
     and thread_id is not null and gmail_id is not null and body is not null for share;
   select * into strict p from public.prospects where startup_id=a.startup_id and id=o.prospect_id for share;
   recipient_domain:=lower(split_part(m.recipient,'@',2));
   perform public.lock_ai_domains(p.domain,recipient_domain);
   select generation_identity into strict mailbox_identity from public.mailbox_connections
     where startup_id=a.startup_id and provider='google' for share;
   if s.stage=2 then
     select * into strict previous from public.mail_messages where startup_id=a.startup_id
       and outreach_id=o.id and request_key='followup:'||o.id||':1' and submission='SUBMITTED'
       and thread_id=m.thread_id and sender=m.sender and recipient=m.recipient and body is not null for share;
   end if;
   if exists(select from public.mail_messages x join public.mail_observations obs on obs.message_id=x.id
             where x.startup_id=a.startup_id and x.outreach_id=o.id and obs.kind in ('REPLIED','BOUNCED','ADDRESS_NOT_FOUND'))
      or exists(select from public.outreach_replies where startup_id=a.startup_id and outreach_id=o.id)
      or exists(select from public.hunter_suppressions where lower(domain) in (recipient_domain,lower(p.domain)))
      or exists(select from public.outreach_restrictions where startup_id=a.startup_id and domain=recipient_domain and state='suppressed')
      or not exists(select from public.decision_makers where startup_id=a.startup_id and prospect_id=o.prospect_id
                     and lower(email)=lower(m.recipient) and (data_expires_at is null or data_expires_at>clock_timestamp()))
   then raise exception 'Invalid follow-up context'; end if;
   source:=jsonb_build_array(s.id,s.generation_epoch,mailbox_identity,s.stage,s.approved,s.first_sent_at,m.id,m.thread_id,m.sender,m.recipient,
     m.gmail_id,m.subject,m.body,previous.id,previous.gmail_id,previous.subject,previous.body,r.id,r.content_hash,r.approved_at,public.followup_input(a));
 else
   select * into strict e from public.prospect_evaluations where id=a.evaluation_id and startup_id=a.startup_id
    and prospect_id=a.prospect_id and icp_id=a.icp_id and icp_revision=a.icp_revision
    and discovery_job_id is not distinct from a.job_id for share;
   perform 1 from public.icps where startup_id=a.startup_id and id=e.icp_id and is_approved
     and approved_at=updated_at and approved_at=e.icp_revision for share;
   if not found then raise exception 'Stale ICP'; end if;
   if a.kind='fit' then
     if not exists(select from public.startups where id=a.startup_id and onboarding_completed_at is not null and status='active')
       or e.status<>'fit_processing' or e.request_key is null or e.mode<>'icp_fit_only'
       or e.prompt_version<>a.prompt_version or e.scoring_version<>'1'
       or e.criteria_snapshot->'mappingBlockedReason' is distinct from 'null'::jsonb
       or nullif(btrim(e.criteria_snapshot#>>'{company,type}'),'') is null
       or not exists(select from public.prospect_icps where startup_id=a.startup_id and prospect_id=e.prospect_id and icp_id=e.icp_id for share)
     then raise exception 'Invalid fit intent'; end if;
     if a.job_id is not null then
       select * into strict j from public.discovery_jobs where id=a.job_id and startup_id=a.startup_id
        and founder_id=a.founder_id and status='qualifying' and not stopped and icp_id=e.icp_id
        and revision=e.icp_revision and pending_op is null and
         ((recovery_token is null and lease_token::text||':'||e.prospect_id=e.request_key)
          or lease_token=recovery_token) for share;
       select jsonb_build_array(j.criteria_snapshot,d.observation,d.company_type,d.observed_at)
        into observation from public.discovery_items d join public.prospects q on q.id=d.prospect_id and q.startup_id=d.startup_id
        where d.job_id=j.id and d.startup_id=a.startup_id and d.prospect_id=e.prospect_id
          and d.issue is null and d.observation->>'domain'=lower(q.domain) and d.observed_at+interval '30 days'>clock_timestamp() for share of d;
       if not found then raise exception 'Invalid observation'; end if;
     end if;
   else
     if a.kind='initial' then
       select * into strict b from public.outreach_batches where id=a.batch_id and startup_id=a.startup_id
        and user_id=a.founder_id and status='generating' and requested_count>=a.item_index and settings=a.settings for share;
       if exists(select from public.outreach where batch_id=b.id and prospect_id=e.prospect_id) then raise exception 'Already drafted'; end if;
     elsif o.status<>'draft' or o.evaluation_id is distinct from e.id or o.decision_maker_id is distinct from a.contact_id
           or r.approved_at is not null then raise exception 'Invalid regeneration'; end if;
     if a.prompt_version<>'1' then raise exception 'Unsupported draft version'; end if;
     contact:=public.outreach_input(a.startup_id,a.founder_id,e.id,a.contact_id,a.settings,a.development);
     if (contact->>'prospectId')::uuid is distinct from a.prospect_id
        or (a.kind='regenerate' and (r.recipient is distinct from contact->>'recipient' or r.settings<>a.settings
           or r.context_snapshot->>'domain' is distinct from contact->>'domain'
           or o.approved_at is not null or o.subject<>r.subject or o.body<>r.body))
     then raise exception 'Invalid regeneration'; end if;
   end if;
   source:=jsonb_build_array(e.id,e.icp_id,e.icp_revision,e.criteria_snapshot,e.scoring_version,e.prompt_version,
     e.mode,e.status,e.discovery_job_id,observation,b.request_key,b.requested_count,contact,r.id,r.content_hash,r.approved_at,r.subject,r.body,r.context_snapshot);
 end if;
 select * into strict p from public.prospects where id=a.prospect_id and startup_id=a.startup_id for share;
 if a.kind='fit' then
   perform public.lock_ai_domains(p.domain);
   if e.criteria_snapshot ? 'founderEvidence' and
     (p.ui->'founderCompanyEvidence' is distinct from e.criteria_snapshot->'founderEvidence'
      or e.criteria_snapshot#>>'{founderEvidence,suppliedBy}' is distinct from a.founder_id::text
      or (e.criteria_snapshot->>'originalJob' is not null and not exists(
       select from public.discovery_items d where d.startup_id=a.startup_id and d.prospect_id=p.id
       and d.job_id=(e.criteria_snapshot->>'originalJob')::uuid and d.observation->>'domain'=lower(p.domain)
       and d.observed_at+interval '30 days'>clock_timestamp())))
   then raise exception 'Stale Founder evidence'; end if;
 end if;
 t:=clock_timestamp();
 if (p.data_expires_at is not null and p.data_expires_at<=t)
    or exists(select from public.hunter_suppressions where lower(domain)=lower(p.domain))
    or (j.id is not null and (j.lease_until is null or j.lease_until<=t))
 then raise exception 'Invalid business context'; end if;
 return encode(sha256(convert_to(jsonb_build_array(source,p.domain,p.company)::text,'UTF8')),'hex');
exception when no_data_found or too_many_rows then raise exception 'Invalid business context' using errcode='22023';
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
    p.created_at,case when e.criteria_snapshot ? 'founderEvidence' then 'Founder supplied (unverified)' else coalesce(e.observation->>'source',p.source) end source,
    coalesce((e.criteria_snapshot#>>'{founderEvidence,suppliedAt}')::timestamptz,e.observed_at) observed_at,
    e.criteria_snapshot#>>'{founderEvidence,sourceUrl}' founder_source_url,
    e.criteria_snapshot->>'previousEvaluation' previous_evaluation_id,e.discovery_job_id,p.data_expires_at,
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
     left join discovery_items d on d.job_id=coalesce(a.discovery_job_id,(a.criteria_snapshot->>'originalJob')::uuid)
       and d.startup_id=sid and d.prospect_id=p.id
     where a.startup_id=sid and a.prospect_id=p.id and (x.iid is null or a.icp_id=x.iid)
      and ((a.discovery_job_id is null and a.criteria_snapshot->>'originalJob' is null) or (d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>now()))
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
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 43 $$;
notify pgrst,'reload schema';
commit;

-- Phase 10A.8: one approved Domain Search. Never reclaim a dispatched lookup.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 43 then raise exception 'Expected schema 43'; end if; end $$;

-- Keep the original Hunter audit and BC07 ledger. Old requests have no controlled binding.
alter table public.hunter_requests
 add column dm_evaluation uuid,
 add column dm_reserved_credits smallint check(dm_reserved_credits=1),
 add column dm_ticket_hash bytea,
 add column dm_policy jsonb,
 add column dm_receipt_hash bytea,
 add column dm_result jsonb,
 add foreign key(dm_evaluation,startup_id) references public.prospect_evaluations(id,startup_id);
create unique index controlled_dm_once on public.hunter_requests(dispatched_domain) where dm_evaluation is not null;
create unique index controlled_dm_evaluation on public.hunter_requests(dm_evaluation) where dm_evaluation is not null;

-- BC07's generic invoker RPCs and direct API-role DML must not settle a controlled
-- operation independently of its receipt. Only the definer of the lookup writes these rows.
create function public.guard_controlled_dm() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if current_user in ('service_role','anon','authenticated') then
   if tg_table_name='hunter_requests' then
     if (tg_op<>'INSERT' and old.dm_evaluation is not null) or (tg_op<>'DELETE' and new.dm_evaluation is not null)
       then raise exception 'Controlled Hunter receipt required' using errcode='42501'; end if;
   elsif (tg_op<>'INSERT' and old.operation_key like 'hunter:dm:%') or (tg_op<>'DELETE' and new.operation_key like 'hunter:dm:%')
     then raise exception 'Controlled Hunter receipt required' using errcode='42501';
   end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.guard_controlled_dm() from public,anon,authenticated,service_role;
create trigger guard_controlled_dm before insert or update or delete on public.hunter_requests
 for each row execute function public.guard_controlled_dm();
create trigger guard_controlled_dm before insert or update or delete on public.usage_events
 for each row execute function public.guard_controlled_dm();
revoke truncate on public.hunter_requests from public,anon,authenticated,service_role;

create function public.controlled_domain_search(sid uuid,actor uuid,pid uuid,eid uuid,target_domain text,
 policy jsonb, ticket uuid default null, payload jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare h public.hunter_requests; e public.prospect_evaluations; p public.prospects; i public.icps;
 j public.discovery_jobs; u public.usage_events; jid uuid; roles text[]; cid uuid; contacts int; v jsonb;
 op text:='hunter:dm:'||eid; result text; valid boolean; observation_start timestamptz;
 secret uuid; amount numeric; credits numeric; state text; digest bytea; answer jsonb; code integer;
begin
 if target_domain is null or target_domain !~ '^[a-z0-9.-]+[.][a-z]{2,63}$' or length(target_domain)>253
    or (payload is null)<>(ticket is null) then raise exception 'Invalid request'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_domain,1));
 perform public.lock_ai_domains(target_domain);
 perform 1 from public.startups where id=sid for update;
 if not found or not exists(select from public.users where startup_id=sid and id=actor and role='owner' for share)
 then raise exception 'Denied' using errcode='42501'; end if;
 select * into e from public.prospect_evaluations where startup_id=sid and prospect_id=pid and id=eid for share;
 if not found then raise exception 'Denied' using errcode='42501'; end if;
 select * into h from public.hunter_requests where startup_id=sid and discovery_op=op for update;
 if found then
   if h.dm_evaluation is distinct from eid or h.dispatched_domain is distinct from target_domain
      or h.dm_policy is distinct from policy then raise exception 'Request conflict'; end if;
   select * into strict u from public.usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='dm' for update;
   if payload is null then return coalesce(h.dm_result,'{"status":"uncertain"}'::jsonb); end if;
   if h.dm_ticket_hash is distinct from sha256(uuid_send(ticket)) or payload->>'op' is distinct from op
      then raise exception 'Wrong receipt'; end if;
   digest:=sha256(convert_to(payload::text,'UTF8'));
   if h.dm_result is not null then
     if h.dm_receipt_hash is distinct from digest then raise exception 'Receipt conflict'; end if;
     return h.dm_result;
   end if;
   if u.outcome<>'pending' then raise exception 'Already settled'; end if;
 elsif payload is not null then raise exception 'Missing reservation';
 elsif exists(select from public.hunter_requests where dm_evaluation is not null and dispatched_domain=target_domain)
   then return '{"status":"locked"}';
 end if;

 jid:=coalesce(e.discovery_job_id,(e.criteria_snapshot->>'originalJob')::uuid);
 select * into j from public.discovery_jobs where id=jid and startup_id=sid and founder_id=actor and icp_id=e.icp_id for share;
 select * into i from public.icps where id=e.icp_id and startup_id=sid for share;
 select * into p from public.prospects where id=pid and startup_id=sid for update;
 select array_agg(r) into roles from unnest(i.roles) r
   where lower(btrim(r)) in ('founder','ceo','hr manager');
 valid:=j.id is not null and j.status in ('partial','completed') and not j.stopped and j.pending_op is null
   and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
   and e.status='qualified' and e.qualification_blocked_reason is null
   and (e.mode='full' or (e.mode='icp_fit_only' and e.exact_fit_score>=70 and e.final_score is null))
   and lower(p.domain)=target_domain and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
   and cardinality(roles)>0
   and exists(select from public.startups where id=sid and status='active' and onboarding_completed_at is not null)
   and exists(select from public.subscriptions where startup_id=sid and status in ('active','trialing')
      and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share)
   and not exists(select from public.prospect_evaluations x where x.startup_id=sid and x.prospect_id=pid
      and x.icp_id=i.id and x.id<>eid and x.created_at>=e.created_at)
   and not exists(select from public.hunter_suppressions where domain=target_domain)
   and not exists(select from public.outreach_restrictions r where r.startup_id=sid and r.domain=target_domain and r.state='suppressed')
   and exists(select from public.discovery_items d where d.startup_id=sid and d.job_id=jid and d.prospect_id=pid
      and not d.dm_done and cardinality(d.contact_ids)=0 and d.observation->>'domain'=target_domain
      and d.observed_at+interval '30 days'>clock_timestamp() for update);
 if payload is null then
   if valid is not true then return '{"status":"ineligible"}'; end if;
   if (policy->>'unit' ~ '^[A-Za-z0-9_.-]{1,48}$' and policy->>'rate' ~ '^[0-9]{1,8}([.][0-9]{1,8})?$'
      and policy->>'maxInr' ~ '^[0-9]{1,8}([.][0-9]{1,2})?$'
      and (policy->>'rate')::numeric>0 and (policy->>'maxInr')::numeric>=(policy->>'rate')::numeric) is not true
      then raise exception 'DM_COST_UNVERIFIED'; end if;
   result:=public.reserve_allowance(sid,actor,op,'dm',1,(policy->>'maxInr')::numeric);
   if result is distinct from 'reserved' then return jsonb_build_object('status',result); end if;
   secret:=gen_random_uuid();
   insert into public.hunter_requests(startup_id,operation,discovery_op,dispatched_domain,dm_evaluation,dm_reserved_credits,dm_ticket_hash,dm_policy)
    values(sid,'domain-search',op,target_domain,eid,1,sha256(uuid_send(secret)),policy);
   return jsonb_build_object('status','reserved','ticket',secret,'op',op,'roles',roles,'domain',target_domain);
 end if;

 observation_start:=h.requested_at;
 code:=(payload->>'http')::integer;
 state:='uncertain';
 if code=451 then
   insert into public.hunter_suppressions(domain) values(target_domain) on conflict do nothing;
 end if;
 if payload->>'unit'=policy->>'unit' and payload->>'credits' ~ '^[0-9]{1,9}([.][0-9]{1,8})?$' then
   credits:=(payload->>'credits')::numeric;
   amount:=credits*(policy->>'rate')::numeric;
   if credits in (0,1) and credits<=h.dm_reserved_credits and amount<=u.reserved_cost and amount=round(amount,2) then
     if code=200 and payload->>'returned' ~ '^([0-9]|10)$'
       and (credits=1 or (credits=0 and payload->>'returned'='0'))
       and payload->>'state'='confirmed' and jsonb_typeof(payload->'items')='array'
       and jsonb_array_length(payload->'items')<=least(3,(payload->>'returned')::int) then state:='confirmed';
     elsif code in (400,401,403,422,429,451) and payload->>'state'='failed' then state:='failed'; end if;
   end if;
 end if;
 if state='uncertain' then amount:=null; end if;
 result:=public.settle_allowance(sid,actor,op,state,case when state='confirmed' then 1 else 0 end,amount);
 if result is distinct from 'settled' then raise exception 'Settlement conflict'; end if;
 contacts:=0;
 if state='confirmed' and valid is true and observation_start+interval '30 days'>clock_timestamp() then
       for v in select value from jsonb_array_elements(payload->'items') loop
         if not exists(select from unnest(roles) r where lower(btrim(r))=lower(btrim(v->>'position'))) or nullif(btrim(v->>'name'),'') is null or v->>'email' is null
           or lower(v->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+$'
           or split_part(lower(v->>'email'),'@',2)<>target_domain then continue; end if;
         select id into cid from public.decision_makers where prospect_id=pid and startup_id=sid
           and lower(email)=lower(v->>'email') and lower(btrim(position))=lower(btrim(v->>'position'))
           and (data_expires_at is null or data_expires_at>clock_timestamp());
         if cid is null then
         select count(*) into contacts from public.decision_makers where prospect_id=pid;
         if contacts>=3 then continue; end if;
         insert into public.decision_makers(startup_id,prospect_id,name,first_name,last_name,email,position,department,seniority,
           is_decision_maker,is_primary,confidence,verification,provenance,linkedin_url,data_expires_at)
         values(sid,pid,v->>'name',v->>'first',v->>'last',v->>'email',v->>'position',v->>'department',v->>'seniority',
           true,(v->>'primary')::boolean and not exists(select from public.decision_makers where prospect_id=pid and is_primary),
           (v->>'confidence')::integer,v->>'verification','Hunter',v->>'linkedin',observation_start+interval '30 days')
         on conflict do nothing returning id into cid;
         end if;
         if cid is not null then
           update public.discovery_items set contact_ids=array_append(contact_ids,cid),
             preferred_id=case when (v->>'primary')::boolean then cid else preferred_id end
             where job_id=jid and prospect_id=pid and not (cid=any(contact_ids)) and cardinality(contact_ids)<3;
         end if;
       end loop;

   update public.discovery_items set dm_done=true,issue=payload->>'issue'
    where startup_id=sid and job_id=jid and prospect_id=pid returning cardinality(contact_ids) into strict contacts;
 end if;
 answer:=jsonb_build_object('status',case when state='confirmed' and valid is not true then 'stale' else state end,
    'count',contacts,'issue',payload->>'issue');
 update public.hunter_requests set http_status=code,reported_credits=credits,credit_unit=payload->>'unit',
   dm_receipt_hash=digest,dm_result=answer where id=h.id;
 return answer;
end $$;
revoke all on function public.controlled_domain_search(uuid,uuid,uuid,uuid,text,jsonb,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.controlled_domain_search(uuid,uuid,uuid,uuid,text,jsonb,uuid,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 44 $$;
notify pgrst,'reload schema';
commit;

-- Phase 10A.8: one Hunter account, independent of customer billing periods.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 44 then raise exception 'Expected schema 44'; end if; end $$;
lock table public.usage_events, public.hunter_requests in share row exclusive mode;

-- Each successful opening or renewal is its own immutable audit entry.
-- No implicit first period. A verified provider statement is required even on the free plan.
create table public.hunter_credit_periods(
 period_id uuid primary key,
 starts_at timestamptz not null unique,
 expires_at timestamptz not null,
 capacity integer not null check(capacity>=0),
 opening_consumed integer not null check(opening_consumed between 0 and capacity),
 verification_ref text not null check(length(btrim(verification_ref)) between 1 and 200),
 recorded_at timestamptz not null default clock_timestamp(),
 recorded_by name not null default current_user,
 login_role name not null default session_user,
 check(isfinite(starts_at) and isfinite(expires_at) and starts_at<expires_at)
);
alter table public.hunter_credit_periods enable row level security;
revoke all on public.hunter_credit_periods from public,anon,authenticated,service_role;
create function public.guard_hunter_period_history() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 raise exception 'Hunter period history is immutable' using errcode='42501';
end $$;
revoke all on function public.guard_hunter_period_history() from public,anon,authenticated,service_role;
create trigger immutable_hunter_periods before update or delete or truncate on public.hunter_credit_periods
 for each statement execute function public.guard_hunter_period_history();

create table public.hunter_credit_pool(
 singleton boolean primary key default true check(singleton),
 current_period uuid references public.hunter_credit_periods(period_id),
 revision bigint not null default 0
);
insert into public.hunter_credit_pool default values;
-- Independent of customer deletion or renewal. A held request always costs one slot.
create table public.hunter_credit_reservations(
 startup_id uuid not null, operation_key text not null,
 state text not null check(state in ('held','spent','released')),
 created_at timestamptz not null default clock_timestamp(),
 settled_at timestamptz,
 period_id uuid references public.hunter_credit_periods(period_id),
 primary key(startup_id,operation_key),
 check((state='held')=(settled_at is null))
);
alter table public.hunter_credit_pool enable row level security;
alter table public.hunter_credit_reservations enable row level security;
revoke all on public.hunter_credit_pool,public.hunter_credit_reservations from public,anon,authenticated,service_role;
create index hunter_allocated_credits on public.hunter_credit_reservations(state,period_id) where state<>'released';

-- Preserve measured use and hold ambiguous historical calls. No changes to the BC07 ledger.
with history as (
 select h.startup_id, coalesce(h.discovery_op,'historical:'||h.id) op,h.requested_at,
 case when u.outcome in ('confirmed','failed') and h.reported_credits=1 then 'spent'
      when u.outcome in ('confirmed','failed') and h.reported_credits=0 then 'released'
      else 'held' end verdict
 from public.hunter_requests h left join public.usage_events u
 on u.startup_id=h.startup_id and u.operation_key=h.discovery_op and u.allowance_category='dm'
 where h.operation='domain-search'
)
insert into public.hunter_credit_reservations(startup_id,operation_key,state,created_at,settled_at)
 select startup_id,op,verdict,requested_at,case when verdict<>'held' then clock_timestamp() end from history;
insert into public.hunter_credit_reservations(startup_id,operation_key,state,created_at)
 select startup_id,operation_key,'held',created_at from public.usage_events
 where allowance_category='dm' and operation_key like 'hunter:%'
 on conflict do nothing;

-- SQL owner only. A stable UUID is the idempotency key; a repeated key cannot change
-- terms or reactivate an earlier period. Renewal and reservations serialize on the same row.
create function public.renew_hunter_period(
 request_id uuid, period_start timestamptz, period_end timestamptz,
 credit_limit integer, verified_consumed integer, evidence_ref text
) returns text language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare active_id uuid; prior public.hunter_credit_periods; t timestamptz;
begin
 if current_user<>pg_get_userbyid((select relowner from pg_class where oid='public.hunter_credit_periods'::regclass))
 then raise exception 'Hunter period owner required' using errcode='42501'; end if;
 select current_period into strict active_id from public.hunter_credit_pool where singleton for update;
 select * into prior from public.hunter_credit_periods where period_id=request_id;
 if found then
   if (prior.starts_at,prior.expires_at,prior.capacity,prior.opening_consumed,prior.verification_ref)
      is distinct from (period_start,period_end,credit_limit,verified_consumed,evidence_ref)
   then raise exception 'Hunter renewal conflict' using errcode='22023'; end if;
   return 'duplicate';
 end if;
 t:=clock_timestamp();
 if (request_id is not null and isfinite(period_start) and isfinite(period_end)
     and period_start<=t and t<period_end and credit_limit>=0 and verified_consumed between 0 and credit_limit
     and length(btrim(evidence_ref)) between 1 and 200) is not true
 then raise exception 'Invalid verified Hunter period' using errcode='22023'; end if;
 if exists(select from public.hunter_credit_periods where expires_at>period_start)
 then raise exception 'Overlapping Hunter period' using errcode='22023'; end if;
 -- A first opening includes known pre-migration spend for this billing interval.
 -- Unresolved claims are charged separately against every period until settled.
 if active_id is null and verified_consumed < (select count(*) from public.hunter_credit_reservations
     where period_id is null and state='spent' and created_at>=period_start)
 then raise exception 'Opening consumption below known usage' using errcode='22023'; end if;
 insert into public.hunter_credit_periods(period_id,starts_at,expires_at,capacity,opening_consumed,verification_ref)
 values(request_id,period_start,period_end,credit_limit,verified_consumed,evidence_ref);
 update public.hunter_credit_pool set current_period=request_id,revision=revision+1 where singleton;
 return 'opened';
end $$;
revoke all on function public.renew_hunter_period(uuid,timestamptz,timestamptz,integer,integer,text)
 from public,anon,authenticated,service_role;

-- The caller already holds the tenant and subscription locks. Taking the global lock
-- last avoids acquiring other tenant locks. A failed reservation rolls back both ledgers.
create function public.reserve_hunter_credit() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare active_id uuid; billing public.hunter_credit_periods; t timestamptz;
begin
 if new.reserved_units is distinct from 1 or new.outcome is distinct from 'pending'
    or new.reserved_cost is null or new.reserved_cost<=0 then raise exception 'Invalid Hunter reservation'; end if;
 update public.hunter_credit_pool set revision=revision+1 where singleton returning current_period into strict active_id;
 select * into billing from public.hunter_credit_periods where period_id=active_id;
 t:=clock_timestamp();
 if active_id is null or not found or t<billing.starts_at or t>=billing.expires_at then
   raise exception 'HUNTER_PERIOD_INACTIVE' using errcode='P0045';
 end if;
 if (select count(*) from public.hunter_credit_reservations
     where state='held' or (state='spent' and period_id=active_id))>=billing.capacity-billing.opening_consumed
   then raise exception 'HUNTER_CAPACITY_EXHAUSTED' using errcode='P0045'; end if;
 insert into public.hunter_credit_reservations(startup_id,operation_key,state,period_id)
 values(new.startup_id,new.operation_key,'held',active_id);
 return new;
end $$;
create trigger reserve_hunter_credit after insert on public.usage_events
 for each row when (new.allowance_category='dm' and new.operation_key like 'hunter:%')
 execute function public.reserve_hunter_credit();

-- Block unmetered legacy Domain Search inserts. Free Discover has no credit hold.
create function public.require_hunter_credit() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if not exists(select from public.hunter_credit_reservations c join public.usage_events u
   using(startup_id,operation_key) where c.startup_id=new.startup_id and c.operation_key=new.discovery_op
   and exists(select from public.hunter_credit_pool pool join public.hunter_credit_periods period
     on period.period_id=pool.current_period where pool.singleton and c.period_id=period.period_id
       and period.starts_at<=clock_timestamp() and clock_timestamp()<period.expires_at)
   and c.state='held' and u.outcome='pending' and u.allowance_category='dm' and u.reserved_units=1)
 then raise exception 'Missing Hunter credit reservation' using errcode='42501'; end if;
 return new;
end $$;
create trigger require_hunter_credit before insert on public.hunter_requests
 for each row when (new.operation='domain-search') execute function public.require_hunter_credit();

-- The discovery worker writes the receipt before BC07 settlement. Controlled lookups
-- write it afterwards. Run at the final write in each transaction, never on a claim.
create function public.settle_hunter_credit() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare sid uuid; op text; final_state text; used numeric; charge numeric; status_code integer;
begin
 if tg_table_name='hunter_requests' then
   sid:=new.startup_id; op:=new.discovery_op;
 else
   sid:=new.startup_id; op:=new.operation_key;
 end if;
 select u.outcome,h.reported_credits,u.cost_inr,h.http_status
 into final_state,used,charge,status_code from public.usage_events u join public.hunter_requests h
 on h.startup_id=u.startup_id and h.discovery_op=u.operation_key
 where u.startup_id=sid and u.operation_key=op and u.allowance_category='dm' and h.operation='domain-search';
 if not found or final_state not in ('confirmed','failed') or charge is null
    or used is null or used not in (0,1) or status_code is null
    or (final_state='confirmed' and status_code<>200)
    or (final_state='failed' and status_code not in (400,401,403,422,429,451))
 then return new; end if;
 update public.hunter_credit_reservations
 set state=case when used=1 then 'spent' else 'released' end,settled_at=clock_timestamp()
 where startup_id=sid and operation_key=op and state='held';
 return new;
end $$;
create trigger settle_controlled_hunter_credit after update of dm_result on public.hunter_requests
 for each row when (new.dm_evaluation is not null and new.dm_result is not null)
 execute function public.settle_hunter_credit();
create trigger settle_worker_hunter_credit after update of outcome on public.usage_events
 for each row when (new.allowance_category='dm' and new.operation_key like 'hunter:%' and new.operation_key not like 'hunter:dm:%')
 execute function public.settle_hunter_credit();
revoke all on function public.reserve_hunter_credit(),public.require_hunter_credit(),public.settle_hunter_credit()
 from public,anon,authenticated,service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 45 $$;
notify pgrst,'reload schema';
commit;

-- Controlled Domain Search: separate provider results from metering and reconcile verified charges.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 45 then raise exception 'Expected schema 45'; end if; end $$;
create or replace function public.controlled_domain_search(sid uuid,actor uuid,pid uuid,eid uuid,target_domain text,
 policy jsonb, ticket uuid default null, payload jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare h public.hunter_requests; e public.prospect_evaluations; p public.prospects; i public.icps;
 j public.discovery_jobs; u public.usage_events; jid uuid; roles text[]; cid uuid; contacts int; v jsonb;
 op text:='hunter:dm:'||eid; result text; valid boolean; observation_start timestamptz;
 secret uuid; amount numeric; credits numeric; state text; digest bytea; answer jsonb; code integer;
begin
 if target_domain is null or target_domain !~ '^[a-z0-9.-]+[.][a-z]{2,63}$' or length(target_domain)>253
    or (payload is null)<>(ticket is null) then raise exception 'Invalid request'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_domain,1));
 perform public.lock_ai_domains(target_domain);
 perform 1 from public.startups where id=sid for update;
 if not found or not exists(select from public.users where startup_id=sid and id=actor and role='owner' for share)
 then raise exception 'Denied' using errcode='42501'; end if;
 select * into e from public.prospect_evaluations where startup_id=sid and prospect_id=pid and id=eid for share;
 if not found then raise exception 'Denied' using errcode='42501'; end if;
 select * into h from public.hunter_requests where startup_id=sid and discovery_op=op for update;
 if found then
   if h.dm_evaluation is distinct from eid or h.dispatched_domain is distinct from target_domain
      or h.dm_policy is distinct from policy then raise exception 'Request conflict'; end if;
   select * into strict u from public.usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='dm' for update;
   if payload is null then return coalesce(h.dm_result,'{"status":"uncertain"}'::jsonb); end if;
   if h.dm_ticket_hash is distinct from sha256(uuid_send(ticket)) or payload->>'op' is distinct from op
      then raise exception 'Wrong receipt'; end if;
   digest:=sha256(convert_to(payload::text,'UTF8'));
   if h.dm_result is not null then
     if h.dm_receipt_hash is distinct from digest then raise exception 'Receipt conflict'; end if;
     return h.dm_result;
   end if;
   if u.outcome<>'pending' then raise exception 'Already settled'; end if;
 elsif payload is not null then raise exception 'Missing reservation';
 elsif exists(select from public.hunter_requests where dm_evaluation is not null and dispatched_domain=target_domain)
   then return '{"status":"locked"}';
 end if;

 jid:=coalesce(e.discovery_job_id,(e.criteria_snapshot->>'originalJob')::uuid);
 select * into j from public.discovery_jobs where id=jid and startup_id=sid and founder_id=actor and icp_id=e.icp_id for share;
 select * into i from public.icps where id=e.icp_id and startup_id=sid for share;
 select * into p from public.prospects where id=pid and startup_id=sid for update;
 select array_agg(r) into roles from unnest(i.roles) r
   where lower(btrim(r)) in ('founder','ceo','hr manager');
 valid:=j.id is not null and j.status in ('partial','completed') and not j.stopped and j.pending_op is null
   and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
   and e.status='qualified' and e.qualification_blocked_reason is null
   and (e.mode='full' or (e.mode='icp_fit_only' and e.exact_fit_score>=70 and e.final_score is null))
   and lower(p.domain)=target_domain and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
   and cardinality(roles)>0
   and exists(select from public.startups where id=sid and status='active' and onboarding_completed_at is not null)
   and exists(select from public.subscriptions where startup_id=sid and status in ('active','trialing')
      and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share)
   and not exists(select from public.prospect_evaluations x where x.startup_id=sid and x.prospect_id=pid
      and x.icp_id=i.id and x.id<>eid and x.created_at>=e.created_at)
   and not exists(select from public.hunter_suppressions where domain=target_domain)
   and not exists(select from public.outreach_restrictions r where r.startup_id=sid and r.domain=target_domain and r.state='suppressed')
   and exists(select from public.discovery_items d where d.startup_id=sid and d.job_id=jid and d.prospect_id=pid
      and not d.dm_done and cardinality(d.contact_ids)=0 and d.observation->>'domain'=target_domain
      and d.observed_at+interval '30 days'>clock_timestamp() for update);
 if payload is null then
   if valid is not true then return '{"status":"ineligible"}'; end if;
   if (policy->>'unit' ~ '^[A-Za-z0-9_.-]{1,48}$' and policy->>'rate' ~ '^[0-9]{1,8}([.][0-9]{1,8})?$'
      and policy->>'maxInr' ~ '^[0-9]{1,8}([.][0-9]{1,2})?$'
      and (policy->>'rate')::numeric>0 and (policy->>'maxInr')::numeric>=(policy->>'rate')::numeric) is not true
      then raise exception 'DM_COST_UNVERIFIED'; end if;
   result:=public.reserve_allowance(sid,actor,op,'dm',1,(policy->>'maxInr')::numeric);
   if result is distinct from 'reserved' then return jsonb_build_object('status',result); end if;
   secret:=gen_random_uuid();
   insert into public.hunter_requests(startup_id,operation,discovery_op,dispatched_domain,dm_evaluation,dm_reserved_credits,dm_ticket_hash,dm_policy)
    values(sid,'domain-search',op,target_domain,eid,1,sha256(uuid_send(secret)),policy);
   return jsonb_build_object('status','reserved','ticket',secret,'op',op,'roles',roles,'domain',target_domain);
 end if;

 observation_start:=h.requested_at;
 code:=(payload->>'http')::integer;
 state:='uncertain';
 if code=451 then
   insert into public.hunter_suppressions(domain) values(target_domain) on conflict do nothing;
 end if;
 if payload->>'unit'=policy->>'unit' and payload->>'credits' ~ '^[0-9]{1,9}([.][0-9]{1,8})?$' then
   credits:=(payload->>'credits')::numeric;
   amount:=credits*(policy->>'rate')::numeric;
   if credits in (0,1) and credits<=h.dm_reserved_credits and amount<=u.reserved_cost and amount=round(amount,2) then
     if code=200 and payload->>'returned' ~ '^([0-9]|10)$'
       and (credits=1 or (credits=0 and (payload->>'returned'='0' or payload->>'billingSource'='header')))
       and payload->>'state'='confirmed' and jsonb_typeof(payload->'items')='array'
       and jsonb_array_length(payload->'items')<=least(3,(payload->>'returned')::int) then state:='confirmed';
     elsif code in (400,401,403,422,429,451) and payload->>'state'='failed' then state:='failed'; end if;
   end if;
 end if;
 if state='uncertain' then amount:=null; end if;
 result:=public.settle_allowance(sid,actor,op,state,case when state='confirmed' then 1 else 0 end,amount);
 if result is distinct from 'settled' then raise exception 'Settlement conflict'; end if;
 contacts:=0;
 -- A verified page can be used once even when repeat-query billing is unknown.
 -- Keep the BC07 and global holds until independent billing evidence arrives.
 if (state='confirmed' or (state='uncertain' and code=200 and payload->>'state'='confirmed'
      and payload->>'billingSource'='unmetered' and payload->>'unit'=policy->>'unit'
      and payload->'credits'='null'::jsonb and payload->>'returned' ~ '^([1-9]|10)$'
      and jsonb_typeof(payload->'items')='array'
      and jsonb_array_length(payload->'items')<=least(3,(payload->>'returned')::int)))
    and valid is true and observation_start+interval '30 days'>clock_timestamp() then
       for v in select value from jsonb_array_elements(payload->'items') loop
         if not exists(select from unnest(roles) r where lower(btrim(r))=lower(btrim(v->>'position'))) or nullif(btrim(v->>'name'),'') is null or v->>'email' is null
           or lower(v->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+$'
           or split_part(lower(v->>'email'),'@',2)<>target_domain then continue; end if;
         select id into cid from public.decision_makers where prospect_id=pid and startup_id=sid
           and lower(email)=lower(v->>'email') and lower(btrim(position))=lower(btrim(v->>'position'))
           and (data_expires_at is null or data_expires_at>clock_timestamp());
         if cid is null then
         select count(*) into contacts from public.decision_makers where prospect_id=pid;
         if contacts>=3 then continue; end if;
         insert into public.decision_makers(startup_id,prospect_id,name,first_name,last_name,email,position,department,seniority,
           is_decision_maker,is_primary,confidence,verification,provenance,linkedin_url,data_expires_at)
         values(sid,pid,v->>'name',v->>'first',v->>'last',v->>'email',v->>'position',v->>'department',v->>'seniority',
           true,(v->>'primary')::boolean and not exists(select from public.decision_makers where prospect_id=pid and is_primary),
           (v->>'confidence')::integer,v->>'verification','Hunter',v->>'linkedin',observation_start+interval '30 days')
         on conflict do nothing returning id into cid;
         end if;
         if cid is not null then
           update public.discovery_items set contact_ids=array_append(contact_ids,cid),
             preferred_id=case when (v->>'primary')::boolean then cid else preferred_id end
             where job_id=jid and prospect_id=pid and not (cid=any(contact_ids)) and cardinality(contact_ids)<3;
         end if;
       end loop;

   update public.discovery_items set dm_done=true,issue=payload->>'issue'
    where startup_id=sid and job_id=jid and prospect_id=pid returning cardinality(contact_ids) into strict contacts;
 end if;
 answer:=jsonb_build_object('status',case when state='confirmed' and valid is not true then 'stale' else state end,
    'count',contacts,'issue',payload->>'issue');
 if payload->>'billingSource' in ('header','empty','unmetered') then
   answer:=answer||jsonb_build_object('returned',payload->'returned','available',payload->'available',
     'approximate',payload->'approximate','billingSource',payload->>'billingSource');
 end if;
 update public.hunter_requests set http_status=code,reported_credits=credits,credit_unit=payload->>'unit',
   dm_receipt_hash=digest,dm_result=answer where id=h.id;
 return answer;
end $$;
revoke all on function public.controlled_domain_search(uuid,uuid,uuid,uuid,text,jsonb,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.controlled_domain_search(uuid,uuid,uuid,uuid,text,jsonb,uuid,jsonb) to service_role;

-- Owner-only record of an independently verified one-credit dashboard debit.
create table public.hunter_dm_reconciliations(
 operation_key text primary key, startup_id uuid not null, domain text not null, requested_at timestamptz not null,
 evidence_ref text not null unique, balance_before integer not null, balance_after integer not null,
 previous_result jsonb not null, receipt_hash bytea not null, provider_period uuid,
 internal_inr numeric not null, recorded_by name not null default current_user,
 login_role name not null default session_user, recorded_at timestamptz not null default clock_timestamp(),
 check(balance_after>=0 and balance_before>balance_after and balance_before-balance_after=1)
);
alter table public.hunter_dm_reconciliations enable row level security;
revoke all on public.hunter_dm_reconciliations from public,anon,authenticated,service_role;
create trigger immutable_dm_reconciliations before update or delete or truncate on public.hunter_dm_reconciliations
 for each statement execute function public.guard_hunter_period_history();

create function public.reconcile_hunter_dm_debit(sid uuid,op text,target_domain text,requested timestamptz,
 evidence text,prior_balance integer,remaining integer) returns text
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare h public.hunter_requests; u public.usage_events; c public.hunter_credit_reservations;
 a public.hunter_dm_reconciliations; amount numeric;
begin
 if current_user<>pg_get_userbyid((select relowner from pg_class where oid='public.hunter_dm_reconciliations'::regclass))
 then raise exception 'Owner required' using errcode='42501'; end if;
 if (length(btrim(evidence)) between 8 and 256 and evidence=btrim(evidence)
     and remaining>=0 and prior_balance::bigint-remaining=1) is not true then raise exception 'Invalid debit evidence'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_domain,1));
 perform public.lock_ai_domains(target_domain);
 perform 1 from public.startups where id=sid for update;
 select * into strict h from public.hunter_requests where startup_id=sid and discovery_op=op
    and operation='domain-search' and dispatched_domain=target_domain and requested_at=requested
    and discovery_op='hunter:dm:'||dm_evaluation and dm_ticket_hash is not null and dm_receipt_hash is not null
    and dm_reserved_credits=1 and http_status=200 for update;
 select * into a from public.hunter_dm_reconciliations where operation_key=op;
 if found then
   if (a.startup_id,a.domain,a.requested_at,a.evidence_ref,a.balance_before,a.balance_after,a.receipt_hash)
      is distinct from (sid,target_domain,requested,evidence,prior_balance,remaining,h.dm_receipt_hash)
   then raise exception 'Debit evidence conflict'; end if;
   return 'duplicate';
 end if;
 select * into strict u from public.usage_events where startup_id=sid and operation_key=op and allowance_category='dm'
    and outcome='uncertain' and units=0 and reserved_units=1 and cost_inr is null for update;
 select * into strict c from public.hunter_credit_reservations where startup_id=sid and operation_key=op and state='held' for update;
 amount:=(h.dm_policy->>'rate')::numeric;
 if (h.dm_result->>'status'='uncertain' and h.reported_credits is null
    and amount>0 and amount=round(amount,2) and amount<=u.reserved_cost
    and u.reserved_cost=(h.dm_policy->>'maxInr')::numeric) is not true then raise exception 'Ineligible debit'; end if;
 insert into public.hunter_dm_reconciliations(operation_key,startup_id,domain,requested_at,evidence_ref,
   balance_before,balance_after,previous_result,receipt_hash,provider_period,internal_inr)
 values(op,sid,target_domain,requested,evidence,prior_balance,remaining,h.dm_result,h.dm_receipt_hash,c.period_id,amount);
 if public.settle_allowance(sid,u.user_id,op,'confirmed',1,amount) is distinct from 'settled'
 then raise exception 'Debit settlement conflict'; end if;
 -- Keep the original receipt hash. Never replay dispatch or recreate contacts.
 update public.hunter_requests set reported_credits=1,credit_unit=h.dm_policy->>'unit',
   dm_result=h.dm_result||jsonb_build_object('status','confirmed','billingSource','dashboard',
     'issue',case when h.dm_result->>'billingSource'='unmetered' then h.dm_result->>'issue' else 'RESPONSE_UNAVAILABLE' end)
 where id=h.id;
 if not exists(select from public.hunter_credit_reservations where startup_id=sid and operation_key=op and state='spent')
 then raise exception 'Provider debit not settled'; end if;
 return 'reconciled';
end $$;
revoke all on function public.reconcile_hunter_dm_debit(uuid,text,text,timestamptz,text,integer,integer)
 from public,anon,authenticated,service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 46 $$;
notify pgrst,'reload schema';
commit;
