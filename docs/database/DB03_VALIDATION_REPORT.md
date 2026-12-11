# DB-02 and DB-03 local validation

## Interrupted checkpoint

The earlier `bluecode-db03-local` trace recorded HTTP 503 for GET /api/admin/reports/cards?range=30d. Admin Analytics displayed an error and the browser timed out waiting for a settled panel. Both earlier Founder pilot requests returned 200. The HTTP trace contains no upstream error body, so the cause of that isolated 503 is unconfirmed.

The previously running `bluecode-db03-final` process subsequently exited successfully. Its report-card request and all three pilot requests returned 200. The eligible report test compares the displayed plan and all seven used/allowed pairs against the exact API response. The expired-only fixture receives 403. A completed trial with a current active subscription permits viewing the historical pilot. No production entitlement rule was changed.

## Evidence

The requested independent confirmation run in `bluecode-db03-confirmed` exited 0. It reproduced all seven allowance comparisons, three successful Founder pilot GETs and a successful Admin report-card GET. Both seed CLI calls returned the same prospect and contact IDs. The evidence linked below comes from that run.

| Check | Observed result |
| --- | --- |
| Database | Fresh canonical installation and populated upgrade passed. Version 11, 30 tables, 326 columns. Five SQL fixtures ran on each path. Public schema and grants matched. A legacy unkeyed event retained its units and original timestamp semantics. |
| Development seed | Two CLI runs returned the same IDs and seeded true then false. One prospect and zero usage rows remained. The separate service test retained one contact, one outreach, one reply and one mail record, with zero signals. |
| Accounting | Five concurrent reservations produced one mock dispatch. A rejected write left the reservation in place. Reconciliation and repeated settlement succeeded. A conflicting terminal transition was rejected. Confirmed consumption totaled two units. The failed operation contributed INR 1.25. Unknown and explicit zero costs remained distinct. |
| Founder | The eligible trial showed 1/1 team members, 1/400 prospect items and 1/200 each for qualified leads, decision makers, initial mail and both follow-ups. Monthly usage stayed locked. The other Founder could not see the eligible report. Founder usage and report responses excluded costs. |
| Admin | All 13 destinations, directory controls, cancellation, authenticated session transitions and workspace accounting passed. The provider test recorded a rejected response's reported zero credits and surfaced a receipt-write failure without redispatch. |
| Regression | 31 backend tests, 73 Admin tests and four Founder scripts passed. OpenAPI structural validation passed for 116 paths. Both production builds passed with bundle-size warnings. |

The local harness excludes pg_cron scheduling. Provider responses and receipts were synthetic. Hosted schema compatibility, live provider reconciliation and production performance remain unverified. Database idempotency protects ledger rows. Future paid integrations still require provider-specific reconciliation.

[Section 07 screenshot](evidence/db03/founder-db03-section07.png) · [Browser network](evidence/db03/browser-network.json) · [Backend results](evidence/db03/backend-tests.txt) · [Admin integration](evidence/db03/admin-integration.txt) · [Upgrade](evidence/db03/upgrade.txt)
