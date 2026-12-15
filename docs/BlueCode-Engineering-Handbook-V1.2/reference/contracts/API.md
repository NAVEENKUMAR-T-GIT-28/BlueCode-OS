# Internal API contract

Base URL in local development: `http://127.0.0.1:4000/api` (fixed port 4000). JSON requests and responses use UTF-8.

## Founder browser sessions

Registration and login return a public `user` object and set two HttpOnly cookies scoped to `/api` with `SameSite=Lax` and `Secure` in production. `bc_access` holds a 15-minute JWT. `bc_refresh` holds an opaque secret that expires with the server session. Protected Founder routes verify the access cookie, live session, user and active workspace. The Founder client removes the Authorization header and does not store session tokens in local storage.

Send requests with `credentials: 'include'` and `X-CSRF-Token: bluecode-browser`. All Founder auth POSTs require this header, including registration, login, refresh, logout and password recovery. The origin guard requires an exact allowed `Origin` for mutations and rejects unlisted origins whenever supplied. Keep the frontend and API on the same hostname for cookies.

On a 401 outside login, registration, refresh, logout and password recovery, the client shares one in-flight refresh and retries the original request once if refresh succeeds. Refresh rotates the secret and replaces both cookies. Logout revokes the matching refresh session and clears both cookies.

Admin and separately supported legacy clients retain their own authentication contracts. The Super Admin Bearer JWT described below does not authenticate Founder routes.

## Success and errors

Success responses keep a stable resource key and use ISO-8601 timestamps. Errors are `{ "success": false, "error": "...", "code": "...", "requestId": "...", "details": {} }`. Validation errors are 400, auth errors 401/403, duplicate records 409, missing records 404, and unavailable DB/schema 503. `requestId` is also returned in the `X-Request-ID` response header.

## Auth and workspace

| Method and path | Body | Response |
| --- | --- | --- |
| `POST /auth/register` | `{name,email,password,legalConsents:[four accepted versioned records]}` | 201 `{user}` and session cookies. Creates the user, startup and consent records. Trial activation is separate. |
| `POST /auth/login` | `{email,password}` | 200 `{user}` and session cookies |
| `GET /auth/me` | — | `{user}` with optional `navigation` for `?view=founder` |
| `POST /auth/refresh` | `bc_refresh` cookie | 200 `{success:true}` and rotated cookies |
| `POST /auth/logout` | `{}` | `{loggedOut:true}` and expired session cookies |
| `GET/PATCH /startup`, `GET/PATCH /settings` | Scoped profile changes | Founder and company profile. Settings also returns subscription and notification preferences. |
| `GET /icp/profiles` | — | Workspace profiles and discovery compatibility |
| `GET /subscriptions/current`, `GET /subscriptions/usage` | — | Entitlement and current allowance categories |

Founder mutations require the browser header and an allowed origin. Profile, ICP and subscription writes require the owner. Global workspace import and autosave are outside the mounted RC1 API.

## Founder work flows

Use the paths under `/api` in [OpenAPI](openapi.json). Counts, accepted submissions and customer allowance units measure different things.

| Method and path | Contract |
| --- | --- |
| `GET /dashboard?view=founder` | Workspace counts, distinct current approved qualifications, pilot metrics, submission states and active usage. |
| `GET /dashboard?view=actions` | Owner-only counts, active entitlement and pipeline stages for review. No execution authority. |
| `GET /pipeline` | Workspace summary plus filtered, paged rows. Confirmed meetings remain unavailable. |
| `GET /reports` | Completed trial window only. Monthly reports remain gated. The compatibility period parameter does not override server dates. |
| `POST /prospects/discover` | Explicit approved ICP, requested count and idempotency key. Browsing never dispatches. |
| `GET /prospects`, `GET /leads`, `GET /decision-makers` | Scoped discovery projections. Historical rows do not confer current approval. |
| `GET/PUT /prospects/:id/company-evidence`, `POST /prospects/:id/re-evaluate` | KI-001 development-only owner controls. Saving evidence alone never triggers evaluation. |
| `POST /prospects/:id/decision-makers` | Requires the exact eligible evaluation and separately authorized provider capacity. |
| `GET /outreach`, `GET /outreach/:id` | Workspace list and conversation detail with revisions and observed activity. |
| `POST /outreach/generate` | Stable request key and selections. AI generates reviewable drafts only. |
| `POST /outreach/revisions` | Edit, regenerate, approve, revoke or explicitly enqueue a specific revision. Enqueue requires confirm=true. |

## Follow-ups and Gmail

Schema 46 supports two separately authorized stages. A due reminder or an approved draft alone cannot send. Workers recheck Gmail before sending and retain ambiguous submissions for reconciliation. Incoming replies stop the sequence without consuming an email unit.

| Endpoint | Contract |
| --- | --- |
| `GET /follow-ups`, `GET /follow-ups/:id` | Due or all sequences, stage filters, tenant-scoped details and message history. |
| `PATCH /follow-ups/:id` | Stage and revision ID with generate, edit, approve, send, pause, resume or cancel. Generate requires a stable request ID. Send requires explicit confirmation. |
| `GET /follow-ups/automation/status` | Workspace queue and scheduler status. |
| `GET /mail/auth/status`, `POST /mail/auth/connect` | Check mailbox or begin session-bound OAuth. Register the exact Founder redirect `http://127.0.0.1:5173/oauth/gmail/callback`. |
| `GET /mail/auth/callback` | Consume the single-use state and finish the owner exchange. |
| `POST /mail/auth/disconnect` | Fence mailbox use and attempt revocation. Reconcile interrupted revocation before reuse. |
| `POST /outreach/messages/:id/sync` | Use a stored message ID and an empty object to sync or reconcile. Manual replies require action=reply, confirm=true, eventKey, requestId and body. This route cannot enqueue initial mail. |
| `GET /mail/track/open/:token.gif`, `GET /mail/track/click/:token/:link` | Tracking observations only. Legacy outreach tracking links use the same handlers. |

## Separate Admin contract

The following Admin inventory is historical and is not mounted by the RC1 Founder server.

| Method and path | Authorization | Purpose |
| --- | --- | --- |
| `POST /admin/auth/login` | Public credentials | Dedicated Super Admin sign-in; creates an eight-hour revocable admin session |
| `GET /admin/auth/me` | Super Admin Bearer JWT | Validates admin identity and current database-backed session |
| `POST /admin/auth/logout` | Super Admin Bearer JWT | Revokes the current admin session |
| `GET /admin/overview` | Super Admin Bearer JWT | Global startup, activity, usage, subscription, and audit aggregates |
| `GET /admin/startups` | Super Admin Bearer JWT | All startup records and platform usage summaries |
| `PATCH /admin/startups/:id/status` | Super Admin Bearer JWT | Activate or suspend a startup; records an admin audit event |
| `GET /admin/subscriptions` | Super Admin Bearer JWT | All subscription records |
| `PATCH /admin/subscriptions/:id` | Super Admin Bearer JWT | Update subscription status, plan, or end date; records an admin audit event |
| `GET /admin/usage` | Super Admin Bearer JWT | Global usage and cost records |
| `GET /admin/prospect-activity` | Super Admin Bearer JWT | Aggregate prospect workflow counts by startup |
| `GET /admin/email-activity` | Super Admin Bearer JWT | Aggregate email workflow counts by startup |
| `GET /admin/audit-events` | Super Admin Bearer JWT | Founder and admin audit events |

## API reference

The generated OpenAPI contract is at `/openapi.json`; Scalar renders it at `/reference`. Update it whenever route contracts change.
