-- Fresh installation. Requires PostgreSQL 15+, Supabase roles, pgcrypto and pg_cron.
-- 0014_workspace.sql
-- Workspace, subscriptions, outreach drafts and founder registration.
-- Fresh Supabase installations only. See DATABASE_SCHEMA.md before applying to an existing project.
begin;

create extension if not exists pgcrypto;

create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ───────────── 1. TENANT + USERS ─────────────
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

-- ───────────── 2. PLANS / TRIAL / USAGE ─────────────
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

-- ───────────── 3. ICP ─────────────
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
create unique index icps_one_active_idx on icps (startup_id) where is_approved;  -- one approved ICP per startup (MVP)

-- ───────────── 4. PROSPECTS ─────────────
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

-- ───────────── 5. OUTREACH ─────────────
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

-- ───────────── 6. ACTIVITY + AUDIT ─────────────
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

-- ───────────── 7. HOUSEKEEPING ─────────────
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


-- ───────────── 8. WORKSPACE COMPATIBILITY FIELDS ─────────────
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
  document_id text not null check (document_id in ('terms', 'privacy', 'ai', 'email')),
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

create or replace function register_startup_user(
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

revoke all on function register_startup_user(text, text, text, timestamptz, jsonb, text, text) from public, anon, authenticated;
grant execute on function register_startup_user(text, text, text, timestamptz, jsonb, text, text) to service_role;

commit;

-- 0015_admin_and_campaigns.sql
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

-- 0016_gmail_and_access.sql
-- Gmail delivery, tracking, schema readiness and service role privileges.
-- Fresh Supabase installations only. See DATABASE_SCHEMA.md before applying to an existing project.
begin;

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
language sql stable security definer set search_path = public, pg_temp as $$ select 10 $$;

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

commit;

-- 0017_followup_sequences.sql
begin;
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
 'Hello, I wanted to follow up on my earlier email about ' || p.company || '. Would a brief conversation be useful?',
 'Hello, one final follow-up on my earlier note about ' || p.company || '. If the timing is not right, I will leave it here. Thank you for your time.'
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
commit;

-- 0018_followup_deadlines.sql
begin;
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

commit;

-- 0019_hunter_contact_refresh.sql
begin;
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
commit;

-- 202612100001_founder_pages.sql
-- Founder projections and targeted writes. Apply after validating the deployment ledger.
begin;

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

create function founder_usage(p_startup uuid,p_since timestamptz,p_until timestamptz)
returns table(kind text,units bigint,cost numeric) language sql stable security invoker set search_path=public,pg_temp as $$
  select u.kind,sum(u.units),sum(u.cost_inr) from usage_events u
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

commit;

-- Phase 2 tenant and resource accounting integrity.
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
