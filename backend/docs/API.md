# Internal API contract

Base URL in local development: `http://localhost:4000/api` by default (`PORT` in `backend/.env`). JSON requests and responses use UTF-8. Authenticated routes require `Authorization: Bearer <token>` from register/login. Tokens are stored by the frontend in local storage and sent only to the configured API origin. All tenant reads and writes are constrained by the startup ID in the verified token.

## Success and errors

Success responses keep a stable resource key and use ISO-8601 timestamps. Errors are `{ "success": false, "error": "...", "code": "...", "requestId": "...", "details": {} }`. Validation errors are 400, auth errors 401/403, duplicate records 409, missing records 404, and unavailable DB/schema 503. `requestId` is also returned in the `X-Request-ID` response header.

## Auth and workspace

| Method and path | Body | Response |
| --- | --- | --- |
| `POST /auth/register` | `{name,email,password,legalConsents:[four accepted versioned records]}` | 201 `{token,user}`; creates user, startup, 15-day trial and consent records atomically |
| `POST /auth/login` | `{email,password}` | `{token,user}` |
| `GET /auth/me` | — | `{user}` |
| `POST /auth/logout` | `{}` | `{loggedOut:true}`; frontend clears its stateless token |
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
| `GET/POST/PATCH/DELETE /outreach` | drafts and status fields | `{outreach}` |
| `POST /outreach/:id/approve` | — | `{outreach}`; approval does not send |
| `POST /outreach/:id/replies` | `{body,intent?}` | 201 `{reply}` |
| `POST /outreach/:id/follow-ups` | sequence/body/due/status | 201 `{followUp}`; records only |
| `GET /dashboard`, `/activities`, `/follow-ups`, `/usage` | optional filters | resource-specific counters and records |

## Provider and administration routes

Hunter routes require an approved ICP, schema 9 and a configured backend key.

| Method and path | Body | Response |
| --- | --- | --- |
| `POST /outreach/campaign-templates` | `{subject,body}` | Approve a reusable template for the current subscription cycle |
| `POST /discover` | `{domain?,offset?}` | `{companies,nextOffset,source:"Hunter"}` from Hunter discovery or domain lookup |
| `POST /contacts/find` | `{domain}` | `{contacts,source:"Hunter"}` with up to one role-matched contact |
| `POST /ai/draft` | `{prospectId}` | `{subject,body,provider:"mock",source:"database-mock"}` |
| `GET /integrations/status` | — | mock/configuration flags and stored mailbox states |
| `GET /mail/status` | — | `{connections,mode:"mock"}` |
| `GET /mail/oauth/:provider/start` | — | mock disabled status, no OAuth redirect |
| `DELETE /mail/:provider` | — | updated mock connection state |
| `POST /mail/send` | `{provider,to,subject,body,confirm:true}` | 201 `{mock:true,sent:false,event}`; activity is stored and no email is sent |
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
