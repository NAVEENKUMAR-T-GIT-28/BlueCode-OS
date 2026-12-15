# Next.js Founder architecture and contracts

## Architecture
Mounted under `next-frontend/`, separate from original `frontend/` and `admin/`. Next.js 16.5.1, JavaScript/JSX, static export, TanStack Query. Preserve the original Founder visual design and page-wise API contracts. No server proxy or replacement backend. Express and schema 46 remain authoritative for tenant ownership, subscriptions, qualification, accounting and delivery.

```mermaid
flowchart TD
 UI[Next.js routes and Founder shell] --> A[AuthProvider and route gate]
 A --> Q[Session-scoped query provider]
 Q --> C[Controller and endpoint policy]
 C --> T[Cookie and CSRF transport]
 T --> M{Explicit execution mode}
 M -->|Passive| P[No dispatch]
 M -->|Fixture| F[Synthetic HTTP API 4199]
 M -->|Restricted local| E[Express gate 4000]
 E --> R[PostgREST loopback 54042]
 R --> D[Disposable PostgreSQL schema 46]
```

## Source navigation
- `src/config/`: ports, passive default, execution-mode, fixture-browser, restricted-browser.
- `src/features/auth/`: session lifecycle, registration, sign-in, route gate. Backend identity and onboarding determine navigation. Failed logout locks recovery; old session results cannot publish.
- `src/shared/api/`: transport, integration, endpoint policy, session. Cookie credentials, CSRF header, exact destinations, no bearer injection, single-flight refresh for reads, no automatic mutation replay.
- `src/shared/query/`: session cache, provider, read policy and invalidation helpers. Rotate cache on identity/session replacement, cancel and clear retired queries; do not assume every mutation is wired to invalidation.
- `src/features/`: dashboard, discovery, ICP, outreach, follow-ups, analytics, settings, subscriptions, onboarding and tour. Preserve zero versus unknown, exact UUID and revision binding, server-owned eligibility.
- `api-fixture/`: synthetic stateful HTTP API; `mock-preview/`: separate mock presentation; `tests/`: regression contracts.
- `backend/scripts/restricted-*.mjs`: disposable runtime and browser harness; not production middleware.

## Page contracts
See the original Phase 11 report endpoint inventory for all page families. Registration, startup/onboarding, ICP approval, evidence edits, contact selection, outreach revisions, follow-up changes and subscription cancellation have synthetic/controller coverage; this does not authorize real writes. Prospect detail uses exported `/prospects?prospectId=...&icpId=...`. Reports remain locked without server eligibility; PDF export and checkout deferred. Approval is not delivery. Gmail submission is not delivery. No fabricated balances or inferred meetings.

## Phase 12A mode hardening
Five files changed: `next.config.mjs`, `src/config/execution-mode.js`, `src/config/restricted-browser.js`, `tests/execution-mode.test.js`, `tests/restricted-browser.test.js` (all under next-frontend). Shared browserMode validation rejects invalid flags, simultaneous modes and nondevelopment fixture/restricted activation. Passive rejects any injected transport or authorization; fixture rejects local transport/authorization; restricted requires exact canonical base and explicit read-only-local-test authorization. These are configuration boundaries, not OS sandboxing or production authorization.
