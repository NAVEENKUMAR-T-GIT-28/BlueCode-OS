-- Existing installations only. Confirm the job owner can execute before applying.
begin;
alter function public.purge_expired_provider_data() set search_path = pg_catalog, public, pg_temp;
revoke execute on function public.purge_expired_provider_data() from public, anon, authenticated;
grant execute on function public.purge_expired_provider_data() to service_role;
commit;
