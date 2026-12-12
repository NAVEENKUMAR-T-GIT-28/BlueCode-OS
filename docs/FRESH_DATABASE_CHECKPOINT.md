# Fresh database checkpoint

The active backend/supabase directory contains 01_schema.sql, 02_seed.sql and README.md. Both SQL files matched the originals before and after renaming and matched the verified RC2 ZIP byte for byte. All 31 table declarations and the existing RLS, grants, RPCs, triggers, readiness and pg_cron definitions are preserved.

- Schema SHA-256: 4b2e9d2d9064284a368db617f14dfa37bafa428ee6465daa9f41d76e0a481cc3
- Seed SHA-256: ad099068f59cc2c8d0d11c0be052143a23b40a90dc644c2bc352d781b8c777bd
- Verified history archive: ../BlueCode-Archive/database-history/sql-history-20261210-210851.zip (relative to project root). Seven migration scripts and the historical ZIP were verified before removing active copies.
- Inherited Git branch FE-BE-integration tracks origin/FE-BE-integration. Working tree already had unstaged changes and untracked files. The index contained five .env.example paths and no tracked local env or private-key filenames in the scoped check.
- Next session: run the updated disposable fresh-install harness, then verify the retention job in a pg_cron-enabled disposable environment. Regression and SQL execution were deferred. The Windows harness omits pg_cron scheduling for local replay. No production operations occurred.
