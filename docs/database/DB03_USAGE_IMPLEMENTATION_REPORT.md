# DB-03 implementation

Local schema version **11** extends the existing ledger with operation_key and outcome. There are 30 business tables and 326 table columns. New SQL objects are a workspace-scoped unique constraint and state check, the guard_usage_transition trigger function and trigger, the service-role usage_accounting view, and the service-role allowance_usage aggregate. Existing founder_usage, admin_metrics and admin_user_usage now use the read view. Existing rows keep their IDs, raw costs and timestamps. No speculative historical events are inserted.

## Application changes

- `backend/src/shared/usageOperation.js` implements backend reservation and settlement. `shared/helpers.js` and `modules/outreach/routes/index.js` remove the client-driven writer. The Hunter client and Gmail delivery service report receipt-persistence failures. Only the future paid AI path needs a new operation key. Hunter and Gmail continue using their existing durable records.
- `backend/src/modules/founder/reads.js` adds usage to GET /api/reports when eligible. A locked report returns null usage. The pilot uses its trial catalog row. Section 07 in `frontend/src/pages/Reports.jsx` renders the seven used/allowed pairs in the original cards. Live eligibility, monthly locking and the report navigation remain intact.
- `backend/src/modules/dashboard/routes/index.js` removes estimatedCostInr from Founder /usage. The startup and usage endpoints explicitly select public plan columns. The cost removal is an intentional change to the Founder API.
- `backend/src/modules/admin/services/projections.js`, the Admin OpenAPI schemas, Dashboard, AdminPages, EmailCampaignsPage and StartupReportView use the updated projections. The UI identifies research charges by cycle start, shows current inventory separately and includes first/second submissions. Page requests still pass through the existing Admin service.
- The canonical SQL, separate upgrade, readiness check, Supabase README, runtime and exported OpenAPI, field matrix and data dictionary reflect the approved local schema. The disposable harness and db03-disposable.mjs test the upgrade, seed and accounting paths.

## Deployment boundary

For a fresh database, the canonical schema precedes the standard plan seed. For an existing version 10 Admin database, the upgrade is [20261211_db03_usage.sql](../../backend/sql-upgrades/20261211_db03_usage.sql). Its transaction changes only accounting objects and the readiness version. Coordinate backend and database deployment because the new backend requires version 11. Verify the target's baseline, backup, service-role grants, API schema cache and readiness before enabling clients. Development seeding is separate from deployment.

Hosted execution has not been authorized. Future paid AI integrations still need provider-specific receipt lookup or provider idempotency, reconciliation ownership and a reliable source for actual INR costs. A database reservation alone cannot guarantee exactly-once execution at a remote provider. The implementation makes no retrospective claim about legacy zero costs, lifetime usage after retention, paid-month eligibility or quota resets. [Field and operation mapping](DB03_USAGE_FIELD_MAPPING.md) · [Validation](DB03_VALIDATION_REPORT.md)

## Validation checkpoint · 11 December 2026

The interrupted Chrome run completed with exit code 0. The final trace showed HTTP 200 for Admin report cards and all three Founder pilot reads. The browser compared every Section 07 value with the backend response. The completed-trial fixture also holds an active subscription because expired-only access correctly returns 403. One earlier Admin Analytics request returned 503. The saved network metadata does not identify its upstream cause.

Fresh and upgraded public schemas matched. Both seed runs used the same IDs. The mock dispatch, cost and reconciliation assertions passed, along with 31 backend tests, 73 Admin tests, four Founder scripts, OpenAPI validation and both production builds. [Results and limits](DB03_VALIDATION_REPORT.md)
