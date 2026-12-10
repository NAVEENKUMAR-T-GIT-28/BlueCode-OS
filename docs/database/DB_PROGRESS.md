# Database checkpoint · 10 December 2026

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
