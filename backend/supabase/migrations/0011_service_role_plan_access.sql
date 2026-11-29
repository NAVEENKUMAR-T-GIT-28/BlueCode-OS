-- The backend uses the Supabase service role for plan reads and seed operations.
-- RLS bypass does not grant SQL table privileges, so declare them explicitly.
grant select, insert, update, delete on table public.plans to service_role;
