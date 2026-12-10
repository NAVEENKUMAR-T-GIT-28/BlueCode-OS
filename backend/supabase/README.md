# Fresh Supabase installation

Use an empty Supabase project with the standard anon, authenticated and service_role roles. The database must support pgcrypto and pg_cron. Enable Supabase Cron for the target database and use a database role permitted to create the schema objects and schedule the retention job.

1. Run 01_schema.sql in full. Stop on the first error.
2. After it succeeds, run 02_seed.sql to install the five reference plans.

Existing installations at the prior RC2 baseline use the [retention permissions upgrade](../sql-upgrades/20261210_retention_permissions.sql). Verify the cron job owner and database permissions first, as described in the [migration plan](../../docs/database/DB_MIGRATION_PLAN.md).

Verify that bluecode_schema_version() returns 10, plans contains trial, starter, growth, pro and testing, and cron.job contains the hunter-retention schedule. Confirm execution through cron.job_run_details. Historical migrations are archived externally and are unnecessary for a fresh install.

For Phase 2 on an existing installation, review [preflight](../../docs/database/DB_UPGRADE_PREFLIGHT.sql), then apply [tenant and usage integrity](../sql-upgrades/20261210_phase2.sql) once and [Testing Plan](../sql-upgrades/20261210_testing_plan.sql). Stop on errors. The catalog upgrade can be rerun and rejects conflicting values.
