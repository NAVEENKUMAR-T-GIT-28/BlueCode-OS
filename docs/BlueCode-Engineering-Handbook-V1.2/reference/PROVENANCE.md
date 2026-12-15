# Provenance and limitations

Source archive: `BlueCode-RC1-Phase10-Review.zip`

SHA256: `1e5d35be8ac3088178f15e79ed02db42a8904dc58f24f3a0a4a16119a22120c6`

Accepted patch: `BlueCode-RC1-Phase10-25354a2.patch`

SHA256: `246e5a4b5b33b48314c623da3564d07b744a74cf7aa89fc570ffbedbea14ab80`

Source review archive was extracted in a temporary directory. Initial reverse-apply check failed because archive text used CRLF; after normalization of text files, `git apply --reverse --check` exited 0. The archive lacks the complete Git history, so full commit identity cannot be independently verified here. Owner terminal confirms final commit and bundle. Runtime results are reported historical evidence, not newly executed tests. No external providers, live database or local Windows machine accessed.

Reference documents are copied from the archive with line ending normalization and explicit separate frontend references omitted. Older statements are retained as historical context; START-HERE and current guide identify superseded instructions. No application source or SQL migrations are included. Historical architecture diagrams are retained as reference only. The source inventory and SQL indexes are static aids, not authoritative live metadata.

Phase 10 patch paths:
- `.gitignore`
- `backend/.env.example`
- `backend/README.md`
- `backend/docs/API.md`
- `backend/docs/openapi.json`
- `backend/scripts/email-worker.js`
- `backend/src/core/middleware/auth.js`
- `backend/src/modules/founder/onboarding.js`
- `backend/src/modules/founder/reads.js`
- `backend/src/modules/icp/routes/index.js`
- `backend/tests/discovery-db.mjs`
- `backend/tests/openapi.test.js`
- `docs/BLUECODE_DEVELOPMENT_HISTORY.md`
- `docs/BLUECODE_IMPLEMENTATION_PLAN.md`
- `docs/KNOWN_ISSUES.md`
- `frontend/src/pages/Dashboard.jsx`
- `frontend/src/pages/NextBestAction.jsx`
- `frontend/src/pages/SettingsPage.jsx`
- `frontend/src/pages/dashboardView.js`
- `frontend/src/pages/pipelineView.js`
- `frontend/tests/analytics-browser.mjs`
- `frontend/tests/dashboard-view.test.mjs`
- `frontend/tests/pipeline-view.test.mjs`
- `backend/tests/founder-acceptance.test.js`
