# Admin UI recovery

## Source and scope

The December 6 owner archive, `BlueCode-OS-Admin-Panel-Latest-2026-12-06.zip`, has SHA-256 `33373DDAD9D8E4294EE11DCCECD13CD3535774E4F0AB841B0AF4351C9C5242EC`. Git commit `fd5bebb36e0099ae0e8cc96835a6537301388623` introduced the original UI. Commit `083fe53f95ec655d7521917aac3b2ec26e27b960` still contained that source. The archive JSX, stylesheet and shared Button matched the historical source line for line. The five retained fixture components had adjusted relative imports for search and engagement. The generic LiveConsole implementation was a local change.

## Production files

| Location | Files touched for recovery | Purpose |
| --- | --- | --- |
| `admin/src/admin/` | `AdminApp.jsx`, `StandaloneAdminApp.jsx` | Original sidebar, top bar, mobile navigation and 13 primary destinations behind the existing Admin sign-in |
| `admin/src/admin/` | `UserManagement.jsx`, `StartupReportView.jsx`, `EmailCampaignsPage.jsx`, `DocumentAcceptancePage.jsx` | Original page locations, adapted for live data or explicit unavailability |
| `admin/src/admin/` | `Dashboard.jsx`, `AdminPages.jsx`, `DirectoryPanel.jsx`, `AdminPresentation.jsx` | Dashboard, operational pages and shared presentation extracted from the original page structure, with explicit columns and metric labels |
| `admin/src/admin/` | `useAdminData.js`, `api-mappers.js`, `api-service.js` | Cancellable reads, live chart projections and compatibility export |
| `admin/src/services/` | `api.js` | Authenticated HTTP client |
| Tests | `admin/src/admin/live-projections.test.js`, `admin/tests/verify_recovered_ui.py`, `backend/tests/validate-founder-windows.py` | Live projections, production browser controls and disposable test setup |
| Evidence | `docs/admin/ADMIN_UI_RECOVERY_REPORT.md`, `docs/admin/ui-recovery/` | This report, reference and restored captures, comparison sheets, network results and test output |

The original page directory, branding, stylesheet and shared Button are retained. Preview components and sample records remain under `admin/tests/fixtures/` for comparison. Production components import neither the fixtures nor mock data. The standalone entry mounts AdminApp. LiveConsole remains unmounted.

## API mapping

The client reads `VITE_ADMIN_API_URL`, defaulting to `/api/admin` through the existing Vite proxy. The Admin bearer token resides in session storage under its own key. All production Admin HTTP requests use this client. The client serializes queries, propagates cancellation, handles unauthorized responses and requests the authorized export before generating a CSV for the current page.

| Screen | Routes relative to the Admin API |
| --- | --- |
| Sign-in and profile | `auth/login`, `auth/me`, `auth/logout`, `auth/sessions`, `auth/sessions/:id` |
| Dashboard | `dashboard`, `dashboard/trends`, `dashboard/feature-usage`, `dashboard/recent-activity` |
| Users | `users`, `users/:id`, user activity and usage |
| Startups and workspaces | `startups`, `workspaces`, their detail routes, startup report, users, usage, subscriptions and status |
| Plans and subscriptions | `plans`, `subscriptions`, detail routes and supported subscription updates |
| Activity, AI and prospects | `activity`, `ai-usage`, `prospect-activity`, their summaries and activity feature counts |
| Email and providers | `email-activity`, `email-campaigns`, campaign details and deliveries, `followups`, `providers` and Hunter usage |
| Reports, audit and exports | `reports/{summary,usage,startups,email,providers}`, `audit-events`, event changes, `founder-audit`, `system/status`, `exports/:dataset` |

## Visual comparison

The left column shows the December 6 reference with preview data. The right shows the production build with disposable database records. Desktop captures use 1440 × 900 and mobile uses 390 × 844. The desktop and mobile shells, original navigation, card styling, typography and chart treatment are recognizable. Counts, chart shapes and table density depend on the recorded data. The demo banner has been removed. User, startup and campaign details show the available backend fields. The layouts on these pages are adapted and have fewer populated sections than the original preview.

[Dashboard, users and campaign detail](ui-recovery/comparison-dashboard.jpg) · [Subscriptions, AI usage and startup detail](ui-recovery/comparison-subscriptions.jpg) · [Workspaces, analytics and mobile](ui-recovery/comparison-workspace.jpg) · [Original captures](ui-recovery/reference/) · [Restored captures](ui-recovery/restored/)

## Validation and limits

The browser also reopened a protected page with a revoked disposable session. Express returned HTTP 401, the frontend cleared its Admin token and the login form appeared. The normal developer services on ports 5174 and 4000 did not respond during the final check. Authenticated browser results below apply to the isolated production builds with real Express and PostgREST.

- Admin Vitest passed 40 tests. The production browser run independently exercised all 13 destinations, mobile navigation, login, profile lookup, logout, search, status filtering, sorting, pagination, authorized export requests, empty results and recovery from an injected failed GET.
- Production browser checks also opened user, startup and campaign details, suspended and reactivated a disposable workspace, and changed a disposable subscription assignment. The export check observed the authorized request. It did not compare the downloaded CSV bytes.
- All 30 backend tests and all four Founder validation scripts passed. Admin and Founder production builds passed with bundle-size warnings. Two synthetic Founders passed PostgREST, Express and browser isolation checks. The Admin integration suite checked credentials, session validity, origin and realm isolation, safe projections and audited updates.
- Live DB writes, provider operations and deployment were outside this validation. Legal document management, SES billing, unreported credit totals, token consumption, collected revenue and worker heartbeat remain unavailable where the backend supplies no measurement or operation.

[Backend test results](ui-recovery/restored/backend-tests.txt) · [Admin integration results](ui-recovery/restored/admin-integration.txt) · [Browser HTTP evidence](ui-recovery/restored/browser-network.json)
