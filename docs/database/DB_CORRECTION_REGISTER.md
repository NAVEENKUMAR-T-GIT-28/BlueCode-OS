# Database correction register · Phase 2

| Finding and affected data | Change and dependency | Verification, rollback and approval |
|---|---|---|
| Testing absent from plans; Admin validator assumed four codes | [Catalog upgrade](../../backend/sql-upgrades/20261210_testing_plan.sql) adds the specified values and zero template approvals. Admin subscription PATCH looks up the code. The Founder plan card reads duration_days. Registration keeps trial. | Populated upgrade, identical retry and conflicting price exercised. All pre-existing plans compared as complete rows. To pause assignment, restrict the assignment path; removing a referenced catalog row requires explicit review. Visibility and assignment policy pending. |
| Independent actor and resource links allowed inconsistent writes | [Integrity upgrade](../../backend/sql-upgrades/20261210_phase2.sql) strengthens seven tables. [Relationship plan](DB_TENANT_INTEGRITY_PLAN.md) identifies previous keys, nullable links, indexes, embeds and delete actions. | Both install paths validated. Mismatch aborts the transaction. After deployment, a reviewed reverse migration must recreate prior FK definitions before removing supporting keys. Keep populated delivery tenant IDs during any application rollback. |
| Negative allowances, units and costs | plans checks nonnegative numeric limits including nullable duration; usage_events rejects negative units, negative cost and numeric NaN. NULL duration still represents open duration. Existing monthly_template_approvals check remains. | Fixtures rejected negative plan limits, units and costs. Preflight reports suspect rows; no historical values are repaired automatically. Rollback would remove only the two named checks after approval. Resource-specific retry semantics await confirmation. |
| Mock dataset table persists | No named runtime consumer found in either UI, backend routes, scripts, fixtures, functions or seed. Generic db.from(table) paths examined include findOwned, scoped Founder reads and follow-up routes with internal table arguments. Current blanket grants include service_role. | Local seed has zero rows; catalog has zero normal incoming dependencies in disposable DB. External consumers and real row counts remain unknown. Retirement staged below for explicit approval. |
| Retention can cascade beyond a provider prospect | Invoker and ACL unchanged in Phase 2. Tested direct purge of synthetic expired Hunter prospect, manual record survival and dependent delivery cascade. | Native Windows PostgreSQL lacks pg_cron, Docker Linux engine pipe unavailable, WSL launcher inaccessible. Job registration, scheduler identity, job_run_details and actual scheduled effects remain unverified. No scheduler change approved. |
| Audit attribution, lifecycle and legal versioning | See [product decisions](DB_PRODUCT_DECISIONS.md). No historic reconstruction, renewal or quota reset changes. | Require policy review, then synthetic migration and API compatibility tests. |

## Mock retirement proposal awaiting approval

1. Read the [preflight](DB_UPGRADE_PREFLIGHT.sql) on an authorized production snapshot. Inspect integration inventories, reporting jobs and recent API/database logs for access to the identifier or payload. Catalog dependencies do not cover external code or dynamic SQL.
2. Use an authorized local client with an access-controlled destination outside the repo. Take a custom-format table backup with `pg_dump --format=custom --table=public.admin_mock_datasets --file=admin_mock_datasets.dump`. Record its SHA-256, restore it into an isolated compatible database and compare the row count and an ordered digest of dataset_key, payload and updated_at under a consistent snapshot. Stop if source data changes before retirement. Keep export contents private.
3. Proposed fresh-install edit removes the comment, CREATE TABLE admin_mock_datasets block and its ALTER TABLE ... ENABLE ROW LEVEL SECURITY immediately before public.admin_users in 01_schema.sql. No seed or application caller change is required.
4. Proposed separate existing-install transaction, held out of the active upgrade path pending approval:

```sql
begin;
set local lock_timeout = '5s';
drop table public.admin_mock_datasets restrict;
commit;
```

Before applying, recheck dependencies and export verification under a write freeze. An unexpected dependency aborts the transaction. Recovery after commit uses the verified export with original ownership and ACLs. This batch leaves the table in both schemas.
