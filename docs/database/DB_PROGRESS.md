# Database checkpoint · 10 December 2026

## DB-02 and DB-03 local checkpoint · 11 December 2026

Schema version 11 extends usage_events. The disposable catalog contains 30 tables and 326 columns. The hosted audit of 324 columns describes the prior version. Hosted migration and cleanup have not been run. [Implementation](DB03_USAGE_IMPLEMENTATION_REPORT.md) · [Validation](DB03_VALIDATION_REPORT.md)

Completed locally: seed idempotency, migration parity, accounting reconciliation, two-Founder isolation and all seven browser allowance comparisons. The completed run passed 31 backend tests, 73 Admin tests, four Founder scripts, OpenAPI and both builds. Remaining work requires separate hosted approval. Cron execution and live providers were excluded.

Resume from the official repository root. Review saved evidence first. The following PowerShell commands reproduce the disposable checks if the source changes.

```powershell
Get-Content docs/database/DB03_VALIDATION_REPORT.md
git status --short
$env:POSTGREST_BIN='C:\Users\navee\AppData\Local\Temp\bluecode-postgrest-5ee6b5c1-0bef-4601-a586-4eac711881e2\postgrest.exe'
$env:BLUECODE_VALIDATION_OUTPUT=Join-Path $env:TEMP 'bluecode-db03-resume'
$env:RUN_PHASE2_UPGRADE='1'
python backend/tests/validate-founder-windows.py
npm.cmd --prefix admin test
npm.cmd --prefix backend run openapi:validate
foreach ($testFile in (Get-ChildItem frontend/tests/*.mjs)) { node $testFile.FullName }
```

## Phase 2 checkpoint

See the [correction register](DB_CORRECTION_REGISTER.md), [preflight](DB_UPGRADE_PREFLIGHT.sql), [tenant plan](DB_TENANT_INTEGRITY_PLAN.md) and [product decisions](DB_PRODUCT_DECISIONS.md). The new catalog contains 327 fields across 31 tables. Seven child tables have stronger ownership constraints. The Testing catalog entry and dynamic Admin plan validation are implemented. Follow-up message embeds now use the constraint name. The mock table is retained pending approval. Older checkpoint entries below describe the baseline.

| Phase | Checkpoint |
|---|---|
| A | Installed the baseline; captured catalog, grants and object definitions. See [dictionary](DB_DATA_DICTIONARY.md). |
| B | [Field matrix](DB_FIELD_USAGE_MATRIX.csv) contains 326 unique table/column pairs matching the catalog. Explicit selections and static candidates are labeled separately. Dynamic payload lineage remains partial. |
| C | Reviewed all nine domains in [current state](DB_CURRENT_STATE.md) and [requirements gaps](DB_REQUIREMENTS_GAPS.md). |
| D | Recorded retained compatibility dependencies and the approval gate in [legacy analysis](DB_LEGACY_DEPENDENCIES.md). |
| E | Audited tenant FKs, routine ACLs and service-role enforcement. See [security audit](DB_SECURITY_AUDIT.md). |
| F | Captured two synthetic query plans. Larger multi-tenant and concurrent-worker benchmarks remain open. See [performance audit](DB_PERFORMANCE_AUDIT.md). |
| G | Documented [target design](DB_TARGET_ARCHITECTURE.md) and [current and proposed diagrams](DB_RELATIONSHIP_MATRIX.md). |
| H | Implemented the retention permission correction in the canonical schema and separate existing-install upgrade. [Migration plan](DB_MIGRATION_PLAN.md). |
| I | Existing service-role callers keep the same signature; tested the final backend, Founder UI and a rollback-only SQL regression fixture. |
| J | [Validation report](DB_VALIDATION_REPORT.md) records passes and outstanding checks. |

Resume with an extension-enabled disposable database to verify the cron job owner, execution and effects. Review the remaining tenant-link preflights and dynamic field mappings before any schema retirement. Obtain explicit decisions on the mock table, plan and consent rules before deploying or migrating Admin.
