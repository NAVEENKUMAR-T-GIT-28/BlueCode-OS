-- Operator-only, separate transaction. Run periodically after schema 33.
-- Repeat in separate transactions until fewer than 1000 rows are removed.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '10s';
with expired as (
 select action,scope,key_digest from public.recovery_limits
 where window_start < statement_timestamp()-interval '24 hours'
 order by window_start,action,scope,key_digest
 limit 1000 for update skip locked
)
delete from public.recovery_limits r using expired e
where (r.action,r.scope,r.key_digest)=(e.action,e.scope,e.key_digest);
commit;
