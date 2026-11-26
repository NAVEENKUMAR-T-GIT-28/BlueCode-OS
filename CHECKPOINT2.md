# Checkpoint 2 — development handoff, not production release

Changes: header profile logout menu (sidebar logout retained), optional portfolio URL in Startup Setup, portfolio context in draft generation, Hunter Discover query with 20 requested candidates and 10 returned, evidence-based industry/geography/size scoring, contact selection and persistence, accurate development banner.

Install with `npm ci` in this directory and in `server`. Copy your own previous server/.env locally (do not share it). Use the same working database and JWT settings; rotate any exposed secrets. Start `npm run dev` in server and root in separate terminals. Open localhost:5173. Test profile logout, portfolio URL save/refresh, approved ICP, Generate Prospects once, contact search and Use contact, then AI draft. Hunter Discover may only return domains and names; missing metadata stays unknown. No live enrichment or evidence research added. Discover plan access varies. Existing records are not automatically rescored. Existing workspace limits and duplicate prevention remain as before.

Verification: Node syntax checks passed for server/index.js and server/aiProvider.js. Full dependency installation unavailable in build environment (missing cached packages), so no frontend build or browser/runtime/live-provider test was performed here.

Not complete: production mailbox sending/reply ingestion (disabled), automated follow-ups, password reset, full monthly quotas and Hunter retention enforcement, verified trigger/signal/intent research, admin/payments/team integration, deployment and end-to-end security tests. Do not use with real customers until these are finished. API keys alone do not enable all functionality.
