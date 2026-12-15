# Security threat model and release controls

Design review, not a penetration test or certification. Scope: accepted Founder API, database, workers and external provider boundaries. Admin activation is excluded. Trust boundaries: browser/API; API/service-role database; workers/providers; optional telemetry; operator/backup storage.

| Threat | Existing design control | Required verification before production |
|---|---|---|
| Cross-tenant object access | Authenticated context, owner filters, SQL ownership | Two-tenant negative tests for every read and mutation, including exports |
| CSRF | Exact origin and browser CSRF header | Reject missing/wrong header and untrusted origins; check OAuth callback exceptions |
| Session theft/replay | HttpOnly cookies, refresh rotation, revocation | Concurrent refresh, expired/revoked session, production TLS/cookie checks |
| Service-role misuse | Server-only credentials, scoped RPCs | Review grants, SECURITY DEFINER search paths and every privileged call |
| Prompt injection and false claims | Structured validation and Founder review | Adversarial relevance and outreach corpus; semantic quality gate still open |
| Duplicate provider dispatch | Durable request identity, claim/lease and receipt reconciliation | Concurrent requests, crash before/after dispatch, lost acknowledgement |
| Unauthorized mail recipient | Explicit approval, controlled recipient policy | Verify actual launcher guard, revision match and cost policy |
| OAuth replay/token leakage | Expiring single-use state, encrypted mailbox tokens | Replay, cancellation, disconnect race, redacted logs and key recovery |
| Tracking abuse | Validated destination and scoped observations | Balanced URL punctuation defect, redirect validation and rate limits |
| Resource exhaustion | Bounded jobs and entitlement reservations | Load tests, queue limits, provider timeout and graceful shutdown |
| Backup exposure | Exclude secrets from source archives | Encrypt backups, test access controls and recovery key custody |
| Supply chain | Lockfiles and reproducible installation | Dependency audit, licence review, pinned image digests and update policy |

## Incident response
1. Stop affected managed workers and disable new external dispatch without destroying state.
2. Record UTC time, commit, schema, request/operation identifiers and redacted logs. Preserve uncertain holds and original receipts.
3. Determine affected tenant and provider scope; do not print secrets or email bodies into shared reports.
4. Contain credential compromise with authorized rotation/revocation. Preserve encryption-key recovery strategy for existing encrypted data.
5. Reconcile using authoritative provider evidence and audited owner transitions, not ad hoc ledger edits.
6. Reproduce in disposable environment, patch minimally, run focused and cumulative regression, obtain release approval.

Production gate: independent hosted authorization review, threat-model review, secret scan, dependency scan, backup restoration, operational monitoring and genuine qualification acceptance. No production approval is implied by this document.
