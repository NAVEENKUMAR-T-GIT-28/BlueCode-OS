# BlueCode OS

Founder-focused B2B prospect discovery, qualification and outreach platform.

## Development baseline

This repository preserves the existing React Founder and Admin applications and Express backend. Supabase PostgreSQL is the database. The current source is a starting point, not a claim that the target architecture is implemented.

| Directory | Purpose |
|---|---|
| `frontend/` | Founder React application |
| `backend/` | Express API, workers, providers and SQL |
| `admin/` | Existing standalone Admin; development deferred |
| `docs/architecture/` | HLD and BC-01 through BC-07 LLDs |

## Development order

1. DB-01 through DB-05: assess, standardize and validate the canonical fresh database.
2. Backend foundation and identity/onboarding.
3. Subscription and entitlement enforcement.
4. AI engine and prospect discovery.
5. Outreach, follow-ups and replies.
6. Tracking, analytics and end-to-end validation.
7. Admin (on hold).

Use `backend/supabase/01_schema.sql` and `02_seed.sql` as the canonical schema and reference seeds. These are not yet the finalized target schema. Do not execute against a populated or hosted database. Legacy upgrades are reference material only; no new migration chain is planned for this fresh development baseline.

## Local development

Use Node.js 20+ and pnpm 9.15.0. Review each application's README and environment example before installing or starting it. Keep real credentials outside Git. Use a disposable development database and synthetic fixtures only. Do not run provider operations or database seeds against production.

Backend validation commands (from `backend/`): `pnpm check`, `pnpm test`, `pnpm openapi:validate`. Database tests require separately verified local configuration. Frontend builds: `pnpm build` from each application after dependencies are installed.

## Incremental delivery and Git checkpoints

Inspect → Plan → Implement → Test → Package → Apply → Verify.

Each patch includes only changed files, a manifest with hashes, instructions and `Apply-Patch.ps1`. Backups remain outside the repository. Reject unexpected local changes; never overwrite environment files or execute database commands automatically. Review `git diff` and test results before committing. Commit only intended files; tag validated checkpoints (for example `checkpoint/db-01`). Do not push automatically.

Initial checkpoint: `checkpoint/baseline-00` after reviewing the imported source for secrets and committing it. This checkpoint records the source baseline, not runtime validation. See `docs/refactor/CHECKPOINTS.md`.
