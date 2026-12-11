# Local validation · 11 December 2026

| Check | Observed result |
|---|---|
| Database | Fresh canonical install and populated upgraded schema matched including public ACLs, apart from the locally unsupported pg_cron extension. Five SQL fixtures passed on both paths. Testing Plan removal aborted when referenced, preserving the assignment. The eligible upgrade produced 30 application tables and four production plan codes. |
| Backend | 30 passed, zero failed or skipped. Real PostgREST and Express checks used two synthetic Founder tenants and a dedicated Admin operator. |
| Admin API | Successful login and invalid credentials, expired JWT, issuer/audience mismatch, disabled account, expired and revoked sessions, negative cross-realm and origin checks, safe fields, real session revocation, allowlisted changes and forced audit rollback passed. |
| Reporting | Two-tenant aggregation, exact total of 1,205, stable disjoint pages, inclusive/exclusive UTC boundaries, Hunter reported credits, Gmail submission versus delivery, and audited filtered export passed. |
| Browser | Chrome visited all 17 supported Admin navigation destinations after sign-in. Each produced its expected successful API response. Logout removed the tab session. Two Founder identities passed page-specific network, logout, in-flight response and expiry checks. |
| Frontends | Four Founder regression scripts passed; 38 Admin regression tests passed, including retained preview fixture tests. Independent production builds passed with bundle-size warnings. Production code imports the authenticated HTTP client. |
| Contract | OpenAPI structural validation passed for 111 paths across the shared backend. Structural coverage does not imply an exhaustive response-schema test. |
| Performance | The dashboard, user directory, bounded usage page and Hunter summary each made three PostgREST requests, including two authorization lookups. Dashboard JSON was under 1 KB. The aggregate query plan used the existing tenant usage index. No new index was introduced. |
| Skipped | Hosted Supabase RLS/grant defaults, production traffic and load, live subdomain deployment, actual provider operations and pg_cron scheduling. The external JSON ZIP was unavailable. Browser coverage is page-level; mutation failure/rollback was exercised at API and database level. |

[Backend tests](evidence/backend-tests.txt) · [Admin integration](evidence/admin-integration.txt) · [Browser network](evidence/browser-network.json) · [Upgrade](evidence/upgrade.txt) · [Request counts and sizes](evidence/admin-performance.json) · [Query plan](evidence/admin-query-plan.txt).
