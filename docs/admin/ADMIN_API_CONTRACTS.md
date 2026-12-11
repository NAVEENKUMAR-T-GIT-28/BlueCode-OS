# Standalone Admin API contracts
All routes below use /api/admin. The only public operation is POST /auth/login. All other operations require an active, database-validated super_admin session. See [OpenAPI](../../backend/docs/openapi.json).

| Operation | Paths or behavior |
|---|---|
| Sessions | POST auth/login returns token, expiresAt and user. GET auth/me validates identity and exposes the calling session ID. POST auth/logout revokes it. GET auth/sessions lists up to 100 owned sessions. DELETE auth/sessions/{id} revokes an owned active session and returns 204. |
| Directories | users, startups, workspaces, plans, subscriptions, activity, prospect-activity, ai-usage, email-activity, email-campaigns, followups, audit-events, dashboard/recent-activity, providers/hunter/usage, reports/startups, users/{id}/activity, users/{id}/usage, startups/{id}/users, startups/{id}/usage, startups/{id}/subscriptions, email-campaigns/{id}/deliveries, founder-audit. Return data[] and pagination with page, pageSize and total. |
| Details | users/{id}, startups/{id}, workspaces/{id}, plans/{code}, subscriptions/{id}, email-campaigns/{id}, audit-events/{id}, system/status, audit-events/{id}/changes. Return data. User detail includes recorded 30-day usage. Audit changes allowlist status, plan_code and ends_at. |
| Aggregate projections | dashboard, dashboard/trends, dashboard/feature-usage, activity/summary, activity/features, prospect-activity/summary, prospect-activity/{startupId}, ai-usage/summary, providers, providers/{provider}/summary, email-activity/summary, followups/summary, reports/summary, reports/usage, reports/email, reports/providers, startups/{id}/report. Return data plus UTC period. The startup report also includes workspace and recentActivity. |
| Workspace mutation | PATCH startups/{id}/status accepts active or suspended. |
| Assignment mutation | PATCH subscriptions/{id} accepts at least one of status, planCode, endsAt. Explicit null clears endsAt. Catalog existence and timestamp syntax are validated. |
| Export | GET exports/{dataset} applies the directory's filters and exact page. The browser serializes that page to CSV, quotes fields and neutralizes spreadsheet formula prefixes. Scope is displayed as current page. |
| Compatibility paths | GET overview returns the dashboard metric envelope. GET usage returns workflow usage metrics. The legacy mock-shaped hydration payload is retired. |

Default directory page size is 25; maximum 100. Exact totals come from PostgreSQL. Search is literal case-insensitive matching on the projection's declared search field. Sort columns are allowlisted with a stable primary key tie-breaker. UUIDs, date bounds, status values, sort direction and page sizes are validated. UTC dateFrom/dateTo must be paired and cannot accompany range. Valid presets are 7d, 30d and 90d. Custom periods are limited to 366 days. List dates apply to the listed timestamp field. An omitted directory range includes all records.

Sensitive exports require a successful audit insertion before release. Failure responses retain the shared Express error envelope. Database errors do not produce demo data. Source projection fields and search/sort support are defined in [Admin projection service](../../backend/src/modules/admin/services/projections.js).
