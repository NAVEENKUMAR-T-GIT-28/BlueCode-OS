# Verify actual schema and relationship inventory

The static atlas is deliberately not labelled a live ERD. Run these read-only queries only against the explicitly identified local managed database. Export results into the documentation archive after reviewing for sensitive metadata. No business rows are queried.

```sql
BEGIN READ ONLY;
SELECT public.bluecode_schema_version();
SELECT table_name,column_name,ordinal_position,data_type,is_nullable,column_default
FROM information_schema.columns WHERE table_schema='public'
ORDER BY table_name,ordinal_position;
SELECT conrelid::regclass AS referencing_table, confrelid::regclass AS referenced_table,
 conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace
ORDER BY 1,3;
SELECT schemaname,tablename,policyname,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname;
SELECT routine_name,grantee,privilege_type FROM information_schema.routine_privileges
WHERE routine_schema='public' ORDER BY routine_name,grantee;
COMMIT;
```
Compare these results to the static declarations and regenerate the definitive ERD. Do not infer live RLS or effective privileges solely from a historical CREATE statement. No PostgreSQL server was available for this documentation build.
