-- Separate website administrators from founder/workspace users.
-- Earlier schema versions allowed a legacy `admin` value in founder users.role.
-- Move those accounts back to the founder owner role; website admins now live
-- only in admin_users and cannot be granted access through founder auth.
update public.users set role = 'owner' where role = 'admin';
alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check check (role in ('owner', 'member'));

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

drop trigger if exists admin_users_set_updated_at on public.admin_users;
create trigger admin_users_set_updated_at before update on public.admin_users
for each row execute function public.set_updated_at();

alter table public.admin_users enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.admin_audit_events enable row level security;
revoke all on public.admin_users, public.admin_sessions, public.admin_audit_events from public, anon, authenticated;
grant all on public.admin_users, public.admin_sessions, public.admin_audit_events to service_role;
grant usage, select on sequence public.admin_audit_events_id_seq to service_role;

create or replace function public.bluecode_schema_version() returns integer
language sql stable as $$ select 6 $$;
grant execute on function public.bluecode_schema_version() to service_role;
