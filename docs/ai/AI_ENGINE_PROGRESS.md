# AI engine checkpoint — 11 December 2026

Branch `feature/ai-engine-mvp`. AI-01C disposable accounting checks passed. AI-01D export and AI-01E Founder outreach are implemented. Local development inference is verified.

## Changes in D and E

- `backend/src/ai/{config,engine,errors,observability}.js` implement bounded Langfuse export and a draft persistence step before business-unit settlement. Trace and generation events use the run ID and allowlisted metadata. User IDs use a keyed pseudonym.
- `backend/src/modules/outreach/routes/index.js`, `services/generation.js` and `services/delivery.js` connect the authenticated endpoint and guard the common send path. Generation uses one operation key per draft and a version-checked update. An unacknowledged write retains the provider usage for reconciliation.
- `backend/src/modules/workspace/routes/index.js` preserves generation provenance during sync. `backend/src/docs-openapi.js` describes the endpoint. `frontend/src/pages/Outreach.jsx` enables the existing generation control in development and explains blocked mock delivery.
- Tests changed under `backend/tests/`: `ai-engine.test.js`, `ai-observability.test.js`, `ai-usage.integration.js`, `outreach-email.test.js` and `followup-worker.test.js`.

## Evidence

- From backend, `node --test tests/*.test.js` yielded 49 passed, 1 optional tenant-helper integration test skipped, 0 failed. HTTP tests required loopback access.
- From the repository root, `python backend/tests/ai-usage-local.py --live` yielded 7/7 passed with local PostgreSQL, PostgREST and Ollama. Set `POSTGREST_BIN` to the local executable. Founder generation saved an editable draft with 82 input and 81 output tokens, 25,525 ms and one DB03 draft unit. The receipt matched the raw response. Mock generation consumed zero tokens and zero draft units. Tests exercised scoped access, duplicates, recovery, both offline fallback settings and the delivery guard for initial, reply and follow-up keys.
- From frontend, `npm run build` passed with a chunk-size warning.

## Remaining

Authenticated Langfuse ingestion is unverified. The health probe did not return successfully, and the backend environment lacked the project key pair. With local Langfuse reachable, supply `LANGFUSE_ENABLED=true`, `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` in the backend environment. Generate one development draft and verify the trace and generation against its DB03 run ID.

Production token reset policy is unresolved. Current caps span each subscription ID across billing cycles. Production AI execution stays disabled.

## AI-01F targeted review

The references below identify the inspected or corrected code in the current working tree. Severity reflects local MVP impact.

| ID | Finding | Severity | Evidence and disposition |
|---|---|---|---|
| F01 | CONFIRMED | Medium | `backend/.env.example:48` and `backend/src/ai/config.js:11`. Added the missing AI, Ollama and Langfuse settings. |
| F02 | CONFIRMED | Medium | `backend/src/ai/observability.js:21`. HTTP failures and partial batch failures were discarded. Diagnostics now contain only a fixed message, run ID and HTTP status when available. |
| F03 | CONFIRMED | Medium | `backend/src/ai/config.js:14`. Fallback previously defaulted to true. It now requires explicit opt-in. |
| F04 | CONFIRMED | High | `backend/src/modules/outreach/services/generation.js:20`. One permanent key blocked retries of failed attempts. Only a terminal failed row permits a new request, using its database ID to derive a unique successor. |
| F05 | CONFIRMED | Medium | `backend/src/modules/outreach/routes/index.js:90` and `services/generation.js:40`. Closing the response now signals cancellation. Accounting continues until settlement. |
| F06 | CONFIRMED | High | `backend/src/ai/engine.js:73,87,104` and `backend/src/modules/outreach/services/generation.js:31`. Reported tokens are initially in process memory. A crash can leave a pending reservation with missing measurements or a saved draft without its settlement. Recovery tested for an interrupted acknowledgement assumes an available receipt. |
| F07 | CONFIRMED | Policy | `backend/sql-upgrades/20261211_ai_engine.sql:85,89`. The cycle is attributed at reservation. The positive token cap spans the subscription ID. Reset cadence requires a business decision. |
| F08 | CONFIRMED | Low | `backend/src/ai/engine.js:112`, `backend/src/ai/observability.js:18`. Export is awaited and uses an abort deadline (default 3 s, maximum 10 s). Accepted MVP latency trade-off. |

### Configuration validation

Backend startup loads dotenv from the backend working directory. The example contains all supported AI fields with development defaults. Flags take lowercase `true` or `false`. Real mode allows only `ollama`. Timeout, context length and max output are positive integers capped at 300000 ms, 131072 and 8192 respectively. Output must be smaller than context. Temperature ranges from 0 to 2 inclusive. Keep-alive is digits followed by ms, s, m or h. HTTP(S) URLs exclude credentials, queries and fragments. Enabled tracing requires nonempty keys and a positive integer timeout of at most 10000 ms. Production execution stays disabled.

### AI-01F verification evidence

- `node --test tests/*.test.js` from backend: 49 passed, 0 failed, one optional database repository helper skipped.
- `python backend/tests/ai-usage-local.py`: 6 passed, 0 failed, one opt-in live inference case skipped. Added actual HTTP disconnect, explicit retry and duplicate retry coverage using disposable PostgreSQL/PostgREST and controlled provider responses.
- Separate live check using the disposable Founder Windows browser harness and Vite development server: Chrome login and generation POST succeeded. Chrome displayed the generated subject and editable body. DB03 confirmed one draft unit for run `53fd544b-a4d5-44b1-9860-f226c461e8d7`, Ollama `qwen3:4b`, 82 input + 79 output = 161 persisted tokens, 26,695 ms and fallback disabled. Network evidence: `%TEMP%/bluecode-ai01f-browser/browser-network.json`.
- Langfuse health returned HTTP 200 and version 4.94.0. Its ingestion API returned 401 for an unauthenticated request and deliberately invalid fixture credentials. Both project key fields were absent from the backend environment. Successful ingestion, trace retrieval and end-to-end Langfuse correlation remain unverified.

### Proposed F06 transaction

Extend the existing ledger guard and service-role RPCs to checkpoint known provider token fields durably on a pending run before validating output. Key the checkpoint by tenant, actor, operation key and run ID, allowing exact replay and rejecting conflicting measurements. Add a transactional finalize RPC that version-checks the draft, writes its validated content and provenance, and settles the corresponding DB03 event in the same transaction. On a version conflict retain reported tokens with zero draft units. Reconcile stored receipts without dispatching another inference. A crash before the first durable receipt must retain an uncertain reservation with unknown measurements. Test process termination after receipt, after validation and before and after commit on disposable databases. This requires coordinated changes to the canonical schema, upgrade and ledger trigger. Approval is pending.
