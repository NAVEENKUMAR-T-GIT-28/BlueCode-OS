> Historical preview handoff. The current console uses authenticated HTTP only. See [current Admin deployment guide](../docs/admin/ADMIN_DEPLOYMENT_GUIDE.md).

# BlueCode OS Admin Panel – Frontend Implementation Handoff

## Scope

This standalone React + Vite + Tailwind CSS project contains the BlueCode OS Admin Panel frontend only. It runs independently without depending on the main BlueCode OS website or backend, using local illustrative demo data by default while providing a clean HTTP API client and response-mapping layer ready for backend integration.

---

## Architecture & Data Separation

| Layer | File | Purpose |
| --- | --- | --- |
| Illustrative Demo Data | `src/admin/mock-data.js` | Standalone demo datasets for all modules, including Starter/Growth/Pro email plan allowances, email campaigns, batch queues, SES telemetry, 4 official legal documents, and 17 document acceptance records. |
| API Response Mappers | `src/admin/api-mappers.js` | Normalizes raw backend JSON (`snake_case` or `camelCase`) and demo objects into stable frontend view models (`mapEmailCampaign`, `mapEmailCampaignBatch`, `mapEmailCampaignStats`, `mapDocumentAcceptanceLog`, `mapLegalComplianceSummary`, `mapDocumentVersion`, `mapStartup`, `mapUser`, `mapSubscription`, etc.). |
| API Service & Transport | `src/admin/api-service.js` | Separates demo data from live HTTP calls (`apiRequest` via `fetch`). Reads `VITE_API_BASE_URL` and `VITE_USE_DEMO_DATA`; defaults to mapped demo mode when `VITE_API_BASE_URL` is unset or `VITE_USE_DEMO_DATA=true`. |
| Email Campaigns UI | `src/admin/EmailCampaignsPage.jsx` | Complete Email Campaigns & Batch Monitoring frontend (`/email`). |
| Document Acceptance UI | `src/admin/DocumentAcceptancePage.jsx` | Complete Legal & Compliance Document Acceptance frontend (`/document-acceptance`, `/clickthrough`). |
| Core Shell & Modules | `src/admin/AdminApp.jsx`, `src/admin/UserManagement.jsx`, `src/admin/StartupReportView.jsx`, `src/admin/AdminLoginPage.jsx`, `src/admin/StandaloneAdminApp.jsx` | Preserves all existing 10 core modules plus User Management, Workspace Management, and Document Acceptance, with filtered CSV export, sortable derived columns, and audit event wiring. |

---

## Frontend Work Completed

### 1. Email Campaigns & Batch Monitoring (`src/admin/EmailCampaignsPage.jsx`)
- Separated `EMAIL_PLAN_LIMITS` out of UI code into `src/admin/mock-data.js` and `src/admin/api-mappers.js` (Starter: 300, Growth: 600, Pro: 1,200 total allowances).
- Upgraded the Startup Campaign Directory to support topbar + inline search, Plan filter (`Starter`, `Growth`, `Pro`, `Trial`), Status filter (`Awaiting Approval`, `Scheduled`, `Active`, `Paused`, `Completed`, `Failed`), column sorting, pagination, reset filters, and filtered CSV export.
- Built the full Startup Campaign Detail view:
  - Campaign lifecycle state indicator across all 6 states.
  - Sample approval progress (`approvedSamples / requiredApprovals`) and campaign-settings approval status.
  - Credit utilization progress bar, remaining credits, and billing-period window.
  - Aggregate Amazon SES & outreach telemetry (Initial, Follow-up 1, Follow-up 2, Delivered %, Bounced %, Complaints, Unsubscribes, Replies %) plus a stage breakdown bar chart.
  - Filterable Batch Execution Queue & History table (`Batch ID`, `Stage`, `Batch Size`, `Scheduled Time`, `Completed`, `Pending`, `Failed`, `Next Batch`, `Status`, `Failure Reason`) and per-campaign CSV batch export.
  - Interactive Pause / Resume controls with confirmation dialog, optional audit reason, session-preview state update, audit log recording, and live-API routing via `adminApi.pauseEmailCampaign` / `adminApi.resumeEmailCampaign`.

### 2. Document Acceptance & Legal Compliance (`src/admin/DocumentAcceptancePage.jsx`)
- Defined all four official BlueCode-OS legal documents (`DOC-TOS-2026`, `DOC-PRIV-2026` with legacy alias `DOC-DPA-2026`, `DOC-OUTREACH-2026`, `DOC-BILLING-2026`) with latest published versions, SHA-256 checksums, effective dates, and clause summaries.
- Added founder-level compliance KPIs (`Registered founders`, `Accepted all four`, `Pending / outdated`, `Acceptance records`).
- Added a **Founder Compliance Matrix** tab mapping every founder across all 4 official documents with one-click drill-down into linked records.
- Upgraded **Acceptance Audit Logs** with topbar + inline search, document/version/status/date-range filters, reset filters, column sorting, pagination, and filtered CSV export (with masked IP/Session IDs).
- Upgraded the **13-field Read-Only Record Detail** panel:
  - Displays all 13 required compliance fields, SHA-256 copy button, and version currency indicator.
  - Masks Session ID and IP Address by default with an audited `Reveal IP & Session` toggle (recording a Notice audit event).
  - Includes a **Document Version Snapshot Viewer** (`View accepted document version`) and **Founder Acceptance History** table scoped to that founder.

### 3. Cross-Module Functionality Audit Fixes
- **`TableTools` & `DataTable` (`AdminApp.jsx`)**: CSV exports and record counts now reflect active search, status, and extra filters; `DataTable` supports `sortValue` for object/derived columns (e.g. `Signals` in Startup Management).
- **Dashboard**: AI operating cost, Hunter credits, and SES cost charts use theme CSS variables, `ChartTooltip`, and dynamic range totals.
- **Workspace Management (`/workspace`)**: Added topbar search, policy-status filter (`Within policy`, `Policy review`, `Unassigned`), CSV export, sorting, pagination, and `View report` drill-down.
- **AI Usage (`/ai-usage`)**: Added provider filter (`Anthropic Claude`, `OpenAI`) and audit logging on exports.
- **Subscriptions (`/subscriptions`)**: Added plan filter, `View details` drawer showing entitlements and payment history, and audit logging on exports.
- **API Management (`/apis`)**: Monitoring toggle actions (`Pause preview` / `Resume preview`) now record audit events in `Support & Audit Logs`.
- **User Activity (`/activity`)**: Dynamic workspace count and average features calculation.
- **Topbar & Controls**: Added outside-click dismissal and mutual exclusion between the Notifications popover and Profile menu; added missing dropdown chevrons in `UserManagement.jsx`; fixed `/login` URL normalization when authenticated in `StandaloneAdminApp.jsx`.

---

## Backend Integration Instructions

### Environment Variables (`.env` / `.env.local`)
See `.env.example`:
- `VITE_API_BASE_URL`: Base URL of the backend admin API (e.g., `https://api.bluecode-os.internal`).
- `VITE_USE_DEMO_DATA`: Set to `"false"` alongside `VITE_API_BASE_URL` to switch async service methods from mapped demo data to live `fetch` calls with `credentials: "include"`.

### Expected Backend Endpoints & Payload Shapes
The mapping layer in `src/admin/api-mappers.js` accepts both `camelCase` and `snake_case` fields and unwraps `{ data }`, `{ items }`, `{ results }`, or direct JSON arrays/objects:

1. **`GET /api/admin/email-campaigns`**
   - Returns list of campaigns (or `{ campaigns: [...] }`) with `id`/`campaign_id`, `campaign_name`, `startup_id`, `startup_name`, `founder_name`, `plan`, `billing_cycle`, `billing_period_label`, `status`, `campaign_settings_approved`, `settings_approved_at`, `required_approvals`, `approved_samples`, `total_allowance`, `used_credits`, `remaining_credits`, `stats`, and `batches`.
2. **`GET /api/admin/email-campaigns/:campaignId`**
3. **`GET /api/admin/email-campaigns/:campaignId/batches`**
   - Returns batch items with `batch_id`, `stage`, `batch_size`, `scheduled_at`, `completed_count`, `pending_count`, `failed_count`, `next_batch_at`, `status`, `failure_reason`.
4. **`GET /api/admin/email-campaigns/:campaignId/statistics`**
   - Returns `drafts`, `approved`, `initial_sent`, `follow_up_1_sent`, `follow_up_2_sent`, `sent`, `delivered`, `bounced`, `complaints`, `unsubscribes`, `replies`.
5. **`POST /api/admin/email-campaigns/:campaignId/pause`** and **`POST /api/admin/email-campaigns/:campaignId/resume`**
   - Accepts `{ reason }` JSON body; enforces Founder Admin RBAC on the server and writes an immutable server-side audit log.
6. **`GET /api/admin/legal-compliance/summary`**
   - Returns `{ registered_founders, accepted_all_four, pending_or_outdated, total_records, accepted_records, not_accepted_records, outdated_records, documents }`.
7. **`GET /api/admin/document-acceptance-logs`**
   - Supports optional query parameters (`documentId`, `version`, `status`, `fromDate`, `toDate`, `search`). Returns append-only records with all 13 compliance fields.
8. **`GET /api/admin/document-acceptance-logs/:id`**
9. **`GET /api/admin/documents/:documentId/versions/:version`**
   - Returns immutable document metadata (`document_id`, `title`, `version`, `sha256`, `effective_date`, `published_at`, `immutable_url`, `summary`, `sections`).

### Security & Privacy Requirements
- Frontend RBAC/session checks (`adminAuth`, `verifyFounderAuthorization`) and IP/Session masking are UX conveniences only; all authorization, tenant isolation (`startup_id`), immutable audit logging, and PII/IP redaction must be enforced by the backend.
- Never store provider API keys or customer secrets in frontend environment variables.
- Enforce the single-user-per-startup rule via a backend database uniqueness constraint on `startup_id`.

---

## Verification

Run in this project root:
```bash
npm install
npm test
npm run build
```
