-- Admin dashboard preview data is synthetic and only served in development.
create table if not exists admin_mock_datasets (
  dataset_key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
alter table admin_mock_datasets enable row level security;

create or replace function bluecode_schema_version() returns integer
language sql stable security definer set search_path = public, pg_temp
as $$ select 5 $$;
revoke all on function bluecode_schema_version() from public, anon, authenticated;
grant execute on function bluecode_schema_version() to service_role;
