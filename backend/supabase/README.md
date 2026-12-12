# Fresh database foundation (schema 14)

Use a new disposable Supabase PostgreSQL 15+ project with pgcrypto and pg_cron. Run 01_schema.sql then 02_seed.sql. Never run against an existing database. Historical sql-upgrades are reference only. No customer or demo seed is required.

This is a structural foundation, not a completed runtime contract. Existing backend requires refactoring before use. Old automatic dispatch RPC grants are removed.
