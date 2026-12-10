# Database validation · 10 December 2026

## Phase 2 final-source validation

Disposable PostgreSQL 18 fresh install and populated RC2 plus retention upgrade passed. All five rollback-only SQL fixtures passed on both paths. Public schema dumps including ACLs matched. The deliberately inconsistent existing delivery aborted the transaction without losing either row. A consistent historical delivery derived the correct startup_id. Applying the Testing upgrade twice preserved the original four plans. A conflicting Testing price was rejected and preserved. [Upgrade evidence](evidence/phase2/upgrade.txt)

The real API/backend suite passed 30/30. Two synthetic Founders exercised isolation and the follow-up queue embed; browser logout, login and an in-flight response across identities passed. Four Founder regression scripts and 38/38 Admin tests passed. Both production builds succeeded with chunk-size warnings. OpenAPI structural validation passed for 67 paths. [Backend log](evidence/phase2/backend-tests.txt) · [Browser requests](evidence/phase2/browser-network.json)

Direct retention and cascade tests passed. pg_cron execution is blocked in this environment. Actual hosted data quality, external consumers and full provider behavior remain unverified. To repeat the populated upgrade on Windows, set RUN_PHASE2_UPGRADE=1 and supply POSTGREST_BIN and BLUECODE_VALIDATION_OUTPUT to backend/tests/validate-founder-windows.py. Results below are from Phase 1.

| Check | Result |
|---|---|
| Fresh schema and seed | Passed on disposable PostgreSQL 18. Readiness returned 10; four plans installed. Windows pg_cron exception below. |
| Upgrade from fd5bebb | Passed. Applied the separate upgrade to a seeded copy of the previous schema. Full public schema-only dumps matched the fresh target after excluding pg_dump session guard tokens. Both databases retained all four plans. [Upgrade evidence](evidence/corrected/upgrade.txt) |
| Foreign keys and constraints | All 37 FKs had their four enforcement triggers enabled; all public constraints were validated. Definitions matched across install paths. Fixtures exercised selected rejection paths. Individual negative writes for every constraint were not performed. |
| SQL regressions | Four transaction-scoped fixtures passed individually on both databases: founder-database-contract, founder-isolation-usage, founder-profile and founder-reads. Covered subscription status values, invalid status, usage tenant/time boundaries, direct RLS denial, profile synchronization and Founder projections. |
| Retention | anon and authenticated lack EXECUTE; service_role invocation succeeded. Synthetic expired Hunter prospect was removed and expired manual prospect retained in a rolled-back fixture. Scheduled execution and hosted role defaults still require an extension-enabled rehearsal. |
| Backend | 30 passed, zero failed or skipped, including the real PostgREST tenant repository check. [Final test output](evidence/corrected/backend-tests.txt) |
| Founder workflows | Four existing frontend scripts passed. Two synthetic Founders exercised Express/PostgREST reads, writes, references and child ownership. Browser login/logout, targeted requests, an in-flight response across identities and expired-session handling passed on the corrected database. [Network observations](evidence/corrected/browser-network.json) |
| Admin and builds | 38 Admin tests passed. Both production builds passed with bundle-size warnings. No frontend source was changed by the audit. |
| OpenAPI | Structural check passed for 67 paths; backend smoke test passed. Full response conformance for every operation was not tested. |
| Deferred | pg_cron creation, scheduling and job_run_details execution were omitted from the Windows replay. Live provider delivery, production data quality, billing/renewal semantics, and complete end-to-end lineage of dynamic payloads are unverified. |

The correction preserves local application compatibility. Production sign-off is pending mock retirement, scheduler verification, review of cross-tenant integrity gaps and product decisions in [requirements gaps](DB_REQUIREMENTS_GAPS.md). The fixture validates accepted database status values; it does not establish a renewal policy.
