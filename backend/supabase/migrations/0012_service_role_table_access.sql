-- The backend connects with the Supabase service-role key. RLS bypass does not
-- replace PostgreSQL object privileges, so grant access to its public schema.
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

-- Keep future migration-created tables and sequences accessible to the backend.
alter default privileges in schema public
  grant all privileges on tables to service_role;
alter default privileges in schema public
  grant all privileges on sequences to service_role;
