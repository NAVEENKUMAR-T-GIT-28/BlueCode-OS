# Architecture decision register

Retrospective reconstruction, not contemporaneous signed ADRs. Status refers to the accepted Phase 10 internal baseline; proposals require owner approval.

| ID | Decision | Rationale and tradeoff | Verification / revisit trigger |
|---|---|---|---|
| ADR-01 | Modular Express monolith | Shared auth and transactions without distributed service complexity; modules must retain boundaries | bootstrap/modules.js; revisit only measured scaling need |
| ADR-02 | PostgreSQL owns claims and accounting | Atomic reservations and concurrency fences; SQL migrations require rigorous tests | both installation paths and concurrent claim fixtures |
| ADR-03 | Founder cookie session | Browser credentials isolated from JS; requires CSRF and origin checks | auth middleware and founder acceptance tests |
| ADR-04 | Immutable evidence and revision-bound evaluation | Auditability and no silent historical rescoring; corrections require new evaluations | discovery DB tests; KI-001 limitations |
| ADR-05 | Central AI runtime | Shared validation, receipts and recovery; valid structure does not prove truth | AI runtime tests and genuine qualification gate |
| ADR-06 | Human approval of exact draft | Prevent autonomous sending; review adds friction | outreach revision and submission tests |
| ADR-07 | Hold ambiguous provider charges | Avoid double spend and duplicate messages; may temporarily reduce available capacity | reconciliation and late settlement tests |
| ADR-08 | Separate provider and customer allowances | Different units and periods; requires independent ledgers | upgrades 44–46 and controlled DM tests |
| ADR-09 | Append-only schema upgrades | Preserve populated installations and historical evidence | canonical versus populated upgrade regression |
| ADR-10 | Default isolated development | Prevent unintended live operations; explicit activation required | launcher/provider guard tests |
| ADR-11 | Admin and payment activation deferred | Avoid implying unaccepted operational capabilities | mounted module registry and release gates |
| ADR-12 | Unknown metrics remain unavailable | Prevent misleading dashboards; fewer headline metrics | projection and browser tests |

## Change decision template
Record date, owner, baseline commit, affected BC modules, problem evidence, alternatives, selected option, security and accounting impact, migration implications, regression evidence, rollback strategy and approval. Never retroactively describe a proposed decision as accepted.
