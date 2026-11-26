-- Persist registration agreements and internal mock-service activity.
-- Apply after 0001_initial_schema.sql and 0002_atomic_registration.sql.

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

create table if not exists mock_mail_events (
  id uuid primary key default gen_random_uuid(),
  startup_id uuid not null references startups(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  provider text not null check (provider in ('google', 'microsoft')),
  recipient text not null,
  subject text not null,
  body text not null,
  status text not null default 'recorded' check (status in ('recorded', 'cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists mock_mail_events_startup_idx
  on mock_mail_events (startup_id, created_at desc);
alter table mock_mail_events enable row level security;

create table if not exists mailbox_connections (
  startup_id uuid not null references startups(id) on delete cascade,
  provider text not null check (provider in ('google', 'microsoft')),
  connected boolean not null default false,
  email text,
  updated_at timestamptz not null default now(),
  primary key (startup_id, provider)
);
alter table mailbox_connections enable row level security;
insert into mailbox_connections (startup_id, provider)
select s.id, p.provider from startups s cross join (values ('google'), ('microsoft')) as p(provider)
on conflict (startup_id, provider) do nothing;

create or replace function bluecode_schema_version() returns integer
language sql stable security definer set search_path = public, pg_temp
as $$ select 3 $$;
revoke all on function bluecode_schema_version() from public, anon, authenticated;
grant execute on function bluecode_schema_version() to service_role;

-- Keep registration atomic while recording all four explicit agreement choices.
drop function if exists register_startup_user(text, text, text, timestamptz);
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
