# Fresh Supabase installation

Use an empty Supabase project with the standard anon, authenticated and service_role roles. The database must support pgcrypto and pg_cron. Enable Supabase Cron for the target database and use a database role permitted to create the schema objects and schedule the retention job.

1. Run 01_schema.sql in full. Stop on the first error.
2. After it succeeds, run 02_seed.sql to install the four production plans.

Fresh installations include the current Founder registration agreement contract. Existing installations with the legacy registration RPC require the transactional [APP-01 registration upgrade](../sql-upgrades/20261212_app01_registration.sql). It retains historical acceptance records, including the original AI agreement.

Existing installations at the prior RC2 baseline use the [retention permissions upgrade](../sql-upgrades/20261210_retention_permissions.sql). Verify the cron job owner and database permissions first, as described in the [migration plan](../../docs/database/DB_MIGRATION_PLAN.md).

Verify that bluecode_schema_version() returns 13, plans contains trial, starter, growth and pro, and cron.job contains the hunter-retention schedule. Confirm execution through cron.job_run_details. Historical migrations are archived externally and are unnecessary for a fresh install.

For an existing installation, first verify schema version 12 and the APP-01 registration contract. If the legacy registration RPC is still installed, run the [APP-01 registration upgrade](../sql-upgrades/20261212_app01_registration.sql) first. In the target project's SQL editor, execute the entire [APP-02 migration](../sql-upgrades/20261212_app02_onboarding.sql) once as the schema owner. Verify `select public.bluecode_schema_version();` returns 13 and `select has_function_privilege('service_role','public.founder_write_icp(uuid,uuid,jsonb,timestamptz)','execute');` returns true. Deploy the matching API and Founder frontend, then check `GET /api/ready`. The migration adds functions and a trigger and changes no historical data or columns.

For Phase 2 on an existing installation, review [preflight](../../docs/database/DB_UPGRADE_PREFLIGHT.sql), then apply [tenant and usage integrity](../sql-upgrades/20261210_phase2.sql) once. The historical Testing Plan upgrade is only needed to reproduce the former Phase 2 baseline.

After Phase 2, use the Admin deployment guide in docs/admin. The new canonical install omits the Testing Plan and mock table. Existing installations require separate retirement preflight.

For an existing version 10 Admin installation, the local DB-03 upgrade is [20261211_db03_usage.sql](../sql-upgrades/20261211_db03_usage.sql). Hosted application requires separate approval. After DB-03, the [AI-01A upgrade](../sql-upgrades/20261211_ai_engine.sql) moves version 11 to 12. Fresh installs already include it. A NULL or zero subscription ai_token_limit denies real token reservations. A positive limit applies across that subscription ID with no automatic reset. Pending, uncertain and unknown totals hold their budget until reconciled. Reported tokens are retained separately from draft units. Hosted execution requires separate authorization.
### AI-01C accounting on an existing version 12 installation

Apply the `CREATE OR REPLACE FUNCTION public.reserve_ai_run` statement between the AI-01C markers in [the AI upgrade](../sql-upgrades/20261211_ai_engine.sql) inside a transaction. The fresh schema and the version 11 upgrade already include this definition.

Each new AI reservation stores `ai_run.cycleStart` using the existing UTC billing cycle function and the subscription start time. Settlement keeps the original subscription and cycle, including after renewal. Earlier reservations retain their original metadata and continue to count toward the subscription limit. The cycle timestamp supports attribution. The token cap spans the subscription ID across cycles.

For an interrupted settlement with a known provider receipt, the server can pass the engine error’s `settlement` to the accounting adapter’s `reconcile` method. Repeating the same settlement is safe. Leave pending and uncertain reservations held when evidence is unavailable.
