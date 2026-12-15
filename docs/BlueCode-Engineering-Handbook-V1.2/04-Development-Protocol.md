# Development protocol and successor handoff

## Working rules
Preserve the modular monolith and database-owned authority. Inspect actual source before changing it. Read relevant HLD/LLD, current API contract, tests and latest history. Resolve conflicts with owner-approved decisions, not assumptions. Keep work small and reversible. Do not modify stable modules just for style. Protect original Founder and Admin applications unless explicitly assigned. Do not touch hosted DB, credentials, provider quotas, production, migrations or Git history without appropriate approval.

## Standard implementation cycle
1. Verify branch, HEAD, clean tree and exact schema. Record baseline.
2. Reproduce issue using isolated fixture; identify root cause and invariant.
3. Propose bounded file list, behavior and test plan. Request approval for material policy/schema/provider changes.
4. Implement minimal coherent change, preserving API compatibility, tenant ownership, revision identity, accounting and recovery.
5. Run focused tests and negative cases, then consolidated regression for accepted sprint. Record actual commands, exit codes, counts and skips.
6. Package only changed/new files with manifest and hashes, safe PowerShell apply script, target validation, backups outside repo and no automatic database/provider operations. Reject unexpected local changes. Never overwrite .env or delete unrelated files.
7. Independent review: compare patch inventory, inspect source and tests, verify checksum, apply/reverse-apply as appropriate, verify protected paths and secrets. Report blockers honestly.
8. After explicit owner acceptance only: stage reviewed paths, check staged diff, commit, annotate checkpoint and verify recovery bundle. No automatic push.
9. Append development history and known issues with decisions, evidence, migration version and remaining gates. Never erase historical failures.

## Regression strategy
Unit tests for pure transformations and contracts; route tests for auth/CSRF/tenant scope; disposable SQL tests for transactional invariants; independent concurrent sessions for leases and accounting; offline browser fixtures for rendered behavior; actual provider acceptance only under separate authorization. Test duplicate request, lost response, stale revision, exhausted entitlement, suppression, interrupted worker, uncertain settlement and recovery. No live inference or send to compensate for a missing fixture.

## Successor agent directive (copyable)
You are maintaining BlueCode OS at the accepted Phase 10 internal RC1 checkpoint. Read START-HERE and the relevant module references, verify source and Git baseline, then reproduce the assigned issue with isolated tests. Preserve Schema 46, scoring v1, approved revisions, durable provider accounting and tenant isolation. Do not enable providers, deploy, change credentials, alter hosted data, broaden eligibility or commit without explicit owner approval. Deliver actual changed files or a verified incremental patch, exact tests and results, remaining blockers and rollback instructions. Do not claim full release acceptance from synthetic data. Ask for decisions only when a material authorization or policy is missing. The account/chat is not required to continue; the repository and this dossier are the reference.

## Documentation maintenance
Update this dossier at each accepted checkpoint. Keep source archive/bundle separate, hash both, retain encrypted database backup and secret recovery plan separately. Regenerate route/schema/file indexes from the actual accepted source, and record extraction method. Verify restore on a clean machine periodically. A Git bundle is not a backup of live database or untracked files. Do not distribute historical logs with personal data or credentials.
