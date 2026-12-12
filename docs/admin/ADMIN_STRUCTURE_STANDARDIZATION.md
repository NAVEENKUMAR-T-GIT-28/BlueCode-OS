# Admin frontend structure

The December 6 restoration keeps its page hierarchy under `admin/src/admin/`. Previously this directory also contained the response mappers, search and engagement helpers, loading hook, four test files, a compatibility transport export and the older generic console.

## Final layout and moves

| Directory under admin | Contents |
| --- | --- |
| src/admin | AdminApp, StandaloneAdminApp, AdminLoginPage, AdminPages, AdminPresentation, Dashboard, DirectoryPanel, DocumentAcceptancePage, EmailCampaignsPage, StartupReportView and UserManagement |
| src/components/ui | Existing shared Button |
| src/components/states | Feedback, extracted from Dashboard with its loading, error and retry markup. DataTable owns its empty-row presentation. Pages retain their existing unavailable labels. |
| src/services | api.js and relocated api-mappers.js |
| src/hooks | Relocated useAdminData.js and the shared usePeriod.jsx extracted from Dashboard |
| src/utils | Relocated engagement.js and search.js, plus format.js for the existing date, currency and label formatters |
| src/lib | Existing shared class-name utilities |
| tests/unit | Mapper, engagement, search and live projection tests |
| tests/api | Production HTTP service, session and plan cache contracts |
| tests/integration | Retained reference-fixture integration checks from the previous mapper and engagement suites |
| tests/e2e | verify_recovered_ui.py, invoked by the disposable backend and Chrome harness |
| tests/fixtures | Original preview components, reference service and sample data |

The page components, tests, fixture imports and backend browser harness now reference the new locations. The removed production files were `src/admin/api-service.js` and `src/admin/LiveConsole.jsx`. Their contents were checked against the recoverable external source ZIP before removal. The standalone entry renders the authenticated AdminApp. A production source search found a single HTTP transport in `src/services/api.js` and no test files, fixture imports or mock-data imports under `src/`.

The transport owns the configurable base URL, Admin bearer session, query serialization, error and expiry handling, AbortSignal propagation, authorized exports and the session plan cache. Response transformations live in the mapper module.

## Test discovery and visual checks

`npm test` in `admin/` discovers tests under `tests/`. All 40 existing cases were retained. The 33 added service cases bring the total to 73 passing tests across seven files. The Chrome flow runs separately against real Express and PostgREST on disposable records. The backend's 30 tests and all four Founder validation scripts passed. Both production builds passed.

Matching captures at 1440 × 900 and 390 × 844 show the same shell, cards, table structure, chart placement and mobile layout before and after standardization. The December 6 preview column includes demo banners and illustrative data. The restored and standardized columns show authenticated data. All 13 destinations were exercised. [Visual comparison](evidence/api-optimization/comparison.jpg) · [Page-level network results and limits](ADMIN_API_OPTIMIZATION_REPORT.md)

## External recovery files

The external directory `../BlueCode-Archive/admin/` contains verified copies. Each copy passed ZIP integrity and source/destination SHA-256 checks.

- `references/BlueCode-OS-Admin-Panel-Latest-2026-12-06.zip` holds the original UI.
- `references/BlueCode_Current_Source.zip` holds the JSON-driven console reference, identified by its standalone entry point.
- `checkpoints/BlueCode_Admin_Restored_Source.zip` holds the restored implementation checkpoint.
- `evidence/Admin_UI_Visual_Evidence.zip` holds previous visual evidence.

Local acceptance checks passed. Performance measurements are limited to the disposable environment. The staged index retains the user's earlier state and may still show paths removed from the working tree during standardization.
