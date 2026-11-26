# BlueCode-OS — pre-AWS integration checkpoint 1
Development only. Not a production release. Use a new test database and synthetic data. No AWS resources or live email sends are required. Original ZIPs are unchanged.

## Windows setup (Node.js 22)
1. Extract this ZIP and open bluecode_release in VS Code.
2. In terminal 1: `cd server`, `npm ci`, `Copy-Item .env.example .env` (PowerShell). Set MONGODB_URI to a dedicated test MongoDB database. Generate JWT_SECRET with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Keep secrets private. Leave Hunter and OpenRouter keys empty initially. Set CLIENT_ORIGIN=http://localhost:5173.
3. Run `npm run dev` in server. Open http://localhost:4000/api/health; expect {"ok":true}.
4. In terminal 2 at bluecode_release: `npm ci`, `npm run dev`. Open http://localhost:5173/login. Do not open Vite on another port without updating CLIENT_ORIGIN. Run `npm run build` separately to verify compilation.
5. Register a synthetic account, accept demo agreements, complete startup profile, ICP review and HTTPS booking URL. Wait at least 2 seconds after each save before refresh/logout. Verify data survives refresh. Register a second account and verify no first-account data appears. Verify logout and direct protected URL redirect.
6. Only after foundation passes, configure Hunter and OpenRouter keys in server/.env and restart. Test one known domain and one draft. Hunter is known-domain lookup only; no broad discovery. Never share keys or .env.

## Changes
Approved CSS, report page, layout structure and settings screen preserved; login uses server auth, workspace loads without local demo seeds, save errors displayed, logout clears cookie, portfolio request limit raised, agreement version/hash and server timestamp recorded (demo documents, unverified email), basic workspace capacity checks, domain lookup adds company to workspace, AI regenerate calls server, AI provider separated. Live mailbox routes disabled. Existing mail code retained but not mounted.

## Pending / limitations
No live MongoDB or provider tests were performed here. No full Vite build: dependencies unavailable in this environment. Static syntax checks only. No production approval. Password recovery and email verification, session revocation, full schema validation, concurrency-safe persistence, cookie preference UI, approved legal documents and full audit metadata, monthly quotas, Hunter retention and opt-out compliance, broad discovery, contact persistence, durable follow-up jobs, actual reply ingestion, AI reply UI integration, report eligibility, admin/payment integration and production security tests remain pending. Existing demo actions must not be used as evidence of real sending. Do not use real customer data until retention and compliance are implemented. Capacity checks are record counts, not monthly quotas. Deployment requires same-site HTTPS frontend/API routing and further security review.
