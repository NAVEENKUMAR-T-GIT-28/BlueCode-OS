# Deployment and recovery

## Local development on ports 5173, 5174 and 4000

Use `admin/.env.example` as the template for `admin/.env`. The Admin browser requests `/api/admin` on localhost:5174. Vite forwards that prefix unchanged to `ADMIN_DEV_API_TARGET` on port 4000. Keep `ADMIN_CORS_ORIGINS=http://localhost:5174` in `backend/.env`. The Founder app reads `VITE_API_URL=http://localhost:4000/api` from `frontend/.env`, with localhost:5173 in the backend Founder origin list. Restart the corresponding development servers after changing their environment. Production needs its own API prefix or reverse proxy.

The original local Admin POST ended at Vite with an empty 404 because the Admin env file was absent and Vite had no proxy for the client's relative API prefix. Express also denied that browser origin until its backend allowlist was configured. The disposable browser harness supplied an absolute API URL at build time and set its temporary Admin origin explicitly, so it bypassed both local configuration gaps.

Local Chrome verification through port 5174 returned 200 for login, session validation, dashboard and logout. Reload restored the session, and replay after logout returned 401. The Founder UI on port 5173 returned 200 for login and session validation through port 4000.

## Deployment steps
1. Publish independent Founder and Admin builds on distinct HTTPS origins. Configure the Admin build with VITE_ADMIN_API_URL pointing to the backend /api/admin prefix. Configure ADMIN_CORS_ORIGINS with exact Admin origins and CORS_ORIGINS with Founder origins. Configure trusted proxy handling for the actual deployment topology. Set unique ADMIN_JWT_SECRET and JWT_SECRET through deployment secrets.
2. For a new Supabase project, run the canonical schema then seed with stop-on-error. Use the existing authorized operator seeding script with private inputs. Verify four catalog codes, no mock table, the invoker views, and function ACLs.
3. Existing Phase 2 installations use backend/sql-upgrades/20261211_admin.sql for views and RPCs. Before the separate retirement transaction, inventory external consumers and dependencies, verify recoverable exports, count mock rows and subscriptions with plan_code='testing', and record operator approval. 20261211_retire_mock_testing.sql aborts on references or mock data. Preserve assigned subscriptions for operator review. No live upgrade was executed here.
4. Rehearse on a production-like snapshot and smoke-test both auth realms, an audited reversible mutation, a failed audit write, directory totals and browser sessions. Confirm anonymous/authenticated SQL roles cannot invoke Admin functions or select Admin views. Verify target pg_cron separately.
5. Roll back application builds together with their API contract. Disable Admin access during rollback; keep session, operator and audit records. Restore prior view/function definitions from the verified database backup if applicable. Restore an approved retired catalog/table only from verified exports. Never replay the full canonical install over a populated database.
