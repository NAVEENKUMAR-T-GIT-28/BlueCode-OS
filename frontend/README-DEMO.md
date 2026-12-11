# BlueCode-OS founder interactive preview
Standalone frontend only. Do not merge into the production branch. Demo mode is forced in Vite configuration. No backend or API keys required. Admin routes are excluded from the preview.

Run `npm ci` then `npm run dev`. For deployment run `npm run build` and `npm run preview` to check the build first. Vercel: create a separate project, Vite framework, output dist. 

Create a test account with any valid email and a new fictional password (8+ characters), or use founder@example.com / Demo@123 for a seeded workspace. Accounts and data stay in browser local storage, not shared between devices. Password verifier is only for demo interaction, not secure authentication. Do not enter real passwords, confidential documents or sensitive information. Clear site data to reset.

Search sample companies by approved ICP (illustrative results, not actual ICP matching) or sample domain. Contact lookup example: northstarlabs.example. Draft generation, approvals and follow-up edits are local simulations. Live sending, payment, Gmail and password recovery are unavailable by design. No real emails or charges occur. Some dashboard/report statistics are illustrative. 

Validation: run `node tests/mock-smoke.mjs`. Full npm build and browser tests must be performed locally because dependencies were unavailable in the preparation environment.

Revision: v4 uses a fresh local demo account store. Existing v3 accounts must be recreated. No live sends. Build and browser checks pending.

Latest preview: campaign samples link to a single conversation editor. Attachments are metadata-only in the preview; no files are transmitted. Approval queues simulated batches only. Booking responses show the configured link and founder signature. Follow-up stages support local edits. Run `node tests/mock-smoke.mjs`, `npm ci`, `npm run build`, then browser-test before deploying. No live delivery, billing or production authentication.

Final UI revision: removed attachment download links; file picker and selection remain available for editable drafts only (approved/sent messages are locked). Follow-up cards are compact by default; Manage expands the existing controls. View prospect retains the conversation ID. Automation summary clearly indicates preview mode. Mock smoke tests passed; dependency installation blocked by missing offline cache, so build/browser validation remains required.

### Domain authentication preview
Startup Setup accepts a matching sender email and domain, generates three fictional CNAME records, supports copying, and explicitly simulates verification. Sample targets use the reserved .invalid suffix; do not publish them. Preview status resets on leaving the page or changing inputs. No SES calls or real verification occur. Production must use tenant-authorized server-side SES identity creation and status checks, plus sender inbox verification where required.
