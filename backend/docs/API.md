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
| `GET /workspace` | — | `{data,meta:{updatedAt,schemaVersion}}` |
| `PUT /workspace` | `{data:<workspace>}` | `{data:{saved:true},meta:{updatedAt}}` |
| `GET /startup`, `PATCH /startup` | profile fields | `{startup,subscription}` / `{startup}` |
| `GET /icp`, `PUT /icp`, `POST /icp/approve` | ICP fields | `{icp}` |

The workspace contract is an adapter over normalized Postgres tables, not a single JSONB workspace document. Presentation-only fields remain in small `ui` JSONB columns while relationships and queryable fields are stored normally.

## Founder work flows

| Method and path | Body/query | Response |
| --- | --- | --- |
| `GET /prospects` | filters `q`, `priority`, `status`, `sort`, `order`, `page`, `limit` | `{data,total,page,limit}` |
| `POST /prospects` | one prospect or `{prospects:[...]}` | 201 `{created,skippedDuplicates}` |
| `GET/PATCH/DELETE /prospects/:id` | UUID and patch fields | `{prospect}` / `{deleted:true}` |
| `GET/POST/PATCH/DELETE /prospects/:id/decision-makers` | contact fields | `{contacts}` |
| `PUT /prospects/:id/signals` | `{signals:[...]}` | `{signals}` |
| `GET /outreach?limit=25&offset=0` | Optional prospect_id and status filters | Page of id, company, subject and status, with total, limit and offset |
| `POST /outreach` | prospect_id, optional subject and body | New draft |
| `GET /outreach/:id` | - | Content, company, contacts, replies, follow-ups, messages and timestamped observations |
| `PATCH /outreach/:id` | subject and/or body | Save editable content; returns 409 after approval |
| `POST /outreach/ai/generate/:id` | - | Save timestamped mock content to a draft |
| `PATCH /outreach/:id` | `{status:"approved"}` | `{outreach}`; approval does not send |
| `GET /dashboard`, `/activities`, `/follow-ups`, `/usage` | optional filters | resource-specific counters and records |

## Follow-up automation

Apply migrations through 0018. The backend schedules a one-time reply check after original submission. An unanswered message creates one suggested follow-up. Approval enables delivery after a fresh reply check. At the final deadline an unanswered sequence becomes `completed_no_reply`, including sequences that never received approval. Development uses two configurable 60-second waits. The scheduler recovers persisted deadlines on startup and sleeps when there is no work.

| Endpoint | Purpose |
| --- | --- |
| `GET /follow-ups?stage=1&limit=20&offset=0` | Use view=due for the review queue or view=all for the full sequence history. |
| `GET /follow-ups/:id` | Tenant-owned sequence, original outreach, Gmail messages, replies and transition history |
| `PATCH /follow-ups/:id` | Supply action approve, edit, pause, resume or cancel. Approve and edit accept first_body for the unsent follow-up. |
| `GET /follow-ups/automation/status` | Worker configuration, counts and next scheduled check for the workspace |

The worker rechecks the Gmail thread before delivery. An uncertain submission is reconciled against the sent message's RFC Message-ID. An unresolved reservation defers further delivery. Legacy record-only clients can still list follow_ups without a stage and update their records without an action.

## Provider and administration routes

Hunter routes require an approved ICP, schema 9 and a configured backend key.

| Method and path | Body | Response |
| --- | --- | --- |
| `POST /discover` | `{domain?,filters?,limit?,offset?}` | `{companies,nextOffset,source:"Hunter"}` from Hunter discovery or domain lookup |
| `POST /contacts/find` | `{domain}` | `{contacts,source:"Hunter",reason?}` with up to one role-matched contact |
| `GET /integrations/status` | — | provider configuration, Gmail connection and tracking status |
| `POST /mail/auth/connect` | — | Returns a consent URL and signed state, and sets the callback cookie. |
| `GET /mail/auth/callback` | Query parameters from Google | Validates the browser and founder, exchanges the code and stores the encrypted refresh token. |
| `POST /mail/auth/disconnect` | — | Clears this workspace's Gmail credential. |
| `POST /outreach/messages/:id/sync` | `{}` or `{action:"sync"}` | Use a stored message ID to check Gmail and load recorded events. |
| Same endpoint, send | `{action:"send",confirm:true,to,subject,body}` | Use the outreach ID. Submits the approved draft once and checks its thread. |
| Same endpoint, reply | `{action:"reply",confirm:true,eventKey,requestId,body}` | Use the parent message ID and a stable request UUID for retries. Returns `{synced,message}`. A submitted message with `synced:false` can be checked later using its message ID. |
| `GET /mail/track/open/:token.gif`, `GET /mail/track/click/:token/:link` | Public email callbacks | Record opens and clicks. Previously sent `/outreach/track` URLs use the same handlers. |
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
