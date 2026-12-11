# Fresh Supabase installation

Use an empty Supabase project with the standard anon, authenticated and service_role roles. The database must support pgcrypto and pg_cron. Enable Supabase Cron for the target database and use a database role permitted to create the schema objects and schedule the retention job.

1. Run 01_schema.sql in full. Stop on the first error.
2. After it succeeds, run 02_seed.sql to install the four production plans.

Existing installations at the prior RC2 baseline use the [retention permissions upgrade](../sql-upgrades/20261210_retention_permissions.sql). Verify the cron job owner and database permissions first, as described in the [migration plan](../../docs/database/DB_MIGRATION_PLAN.md).

Verify that bluecode_schema_version() returns 11, plans contains trial, starter, growth and pro, and cron.job contains the hunter-retention schedule. Confirm execution through cron.job_run_details. Historical migrations are archived externally and are unnecessary for a fresh install.

For Phase 2 on an existing installation, review [preflight](../../docs/database/DB_UPGRADE_PREFLIGHT.sql), then apply [tenant and usage integrity](../sql-upgrades/20261210_phase2.sql) once. The historical Testing Plan upgrade is only needed to reproduce the former Phase 2 baseline.

After Phase 2, use the Admin deployment guide in docs/admin. The new canonical install omits the Testing Plan and mock table. Existing installations require separate retirement preflight.

For an existing version 10 Admin installation, the local DB-03 upgrade is [20261211_db03_usage.sql](../sql-upgrades/20261211_db03_usage.sql). Hosted application requires separate approval. Version 11 backend readiness checks require this upgrade or the fresh canonical installation.
