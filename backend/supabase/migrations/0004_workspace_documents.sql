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

-- Existing UI snapshots remain readable during rollout. New saves use this table.
create or replace function bluecode_schema_version() returns integer
language sql stable security definer set search_path = public, pg_temp
as $$ select 4 $$;
revoke all on function bluecode_schema_version() from public, anon, authenticated;
grant execute on function bluecode_schema_version() to service_role;
