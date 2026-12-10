# Fresh Supabase installation

Use an empty Supabase project with the standard anon, authenticated and service_role roles. The database must support pgcrypto and pg_cron. Enable Supabase Cron for the target database and use a database role permitted to create the schema objects and schedule the retention job.

1. Run 01_schema.sql in full. Stop on the first error.
2. After it succeeds, run 02_seed.sql to install the four reference plans.

Verify that bluecode_schema_version() returns 10, plans contains four rows, and cron.job contains the hunter-retention schedule. Confirm execution through cron.job_run_details. Historical migrations are archived externally and are unnecessary for a fresh install.
