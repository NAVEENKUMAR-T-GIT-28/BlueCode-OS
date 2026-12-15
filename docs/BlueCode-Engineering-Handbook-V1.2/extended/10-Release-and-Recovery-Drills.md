# Release, rollback and recovery drills

Proposed operational procedure; not executed in this documentation task. Use the existing Operations and Recovery guide for exact baseline commands.

## Clean-room recovery acceptance
| Step | Evidence to retain | Stop condition |
|---|---|---|
| Verify bundle checksum and clone into empty directory | SHA256, HEAD, tags, clean tree | mismatch or missing history |
| Install pinned dependencies | runtime versions, npm ci exit codes | lockfile drift or failed install |
| Start isolated local mode | readiness, schema 46, provider locks | unexpected provider enabled |
| Run cumulative regression | full log, exit code, skip explanation | any failure or unexplained skip |
| Restore encrypted data backup into separate disposable DB | backup timestamp, checksum, restore log | wrong environment or schema |
| Validate restored data | tenant counts, catalog, usage reconciliation, integrity | orphaned records or unexplained balance drift |
| Verify secrets recovery without dispatch | key custody and configuration checklist | missing encryption key or unintended live operation |
| Destroy disposable resources only | exact resource identifiers and cleanup evidence | target cannot be proven disposable |

Recovery objectives (RPO/RTO) are not established. Measure restore duration and backup age, then obtain owner-approved targets. Git bundles preserve source history, not database state.

## Production deployment gate (future)
Define hosting, TLS, reverse proxy, exact origins, database backup policy, worker topology, provider budgets, monitoring and on-call ownership. Run migrations first on a restored copy and compare fresh versus upgraded schema. Obtain explicit approval for any hosted migration or provider activation. Do not deploy the current RC1 as production.

## Rollback
Application rollback uses an approved compatible commit or image; database rollback is not automatically safe after a forward migration. Prefer a tested forward correction where data would otherwise be lost. If restoration is necessary, explicitly assess writes after backup, provider receipts and external side effects. Never replay outgoing email simply because a database snapshot predates its receipt.

## Release evidence form
Record baseline and candidate SHA, schema before/after, changed paths, migration hash, environment, test commands and exit codes, provider authorization, known issues, backup checksum, rollback rehearsal, owner approval and final GO/HOLD. Keep internal acceptance separate from production acceptance.
