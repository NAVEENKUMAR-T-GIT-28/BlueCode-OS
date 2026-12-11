# Outreach Email Delivery Integration Fix

## 1. Confirmed Root Cause
- **Issue location:** **Frontend only** (`frontend/src/pages/Outreach.jsx` and `frontend/src/components/AppLayout.jsx`).
- **Why `Send Email` was missing:**
  - In `frontend/src/pages/Outreach.jsx`, `Conversation` sets `editable = ["draft", "drafted", "needs review"].includes(record.status.toLowerCase())`.
  - After clicking `Approve draft`, `record.status` changes to `"approved"`, which sets `editable` to `false` and hides the draft action buttons.
  - In live mode (`VITE_USE_MOCK !== "true"`), `.email-editor-actions` had no UI branch for `status === "approved"` to render a `Send Email` button, even though:
    - `backend/src/modules/outreach/routes/delivery.js` already exposes `POST /api/outreach/messages/:id/sync` with `action: "send"`.
    - `Outreach.jsx` already fetched `mailbox` from `GET /api/integrations/status` and already wired `onSubmission` to display `"Gmail accepted the email."` when `message.submission === "SUBMITTED"`.
- **Why the header displayed `Interactive demo`:**
  - `frontend/src/components/AppLayout.jsx` hardcoded `"Interactive demo"` in both the topbar (`.prototype-label`) and footer (`.app-footer`) instead of checking `import.meta.env.VITE_USE_MOCK === "true"`.

## 2. Files Changed
- [frontend/src/pages/Outreach.jsx](file:///c:/Users/navee/Downloads/BlueCode-OS-final/BlueCode-OS-Final/frontend/src/pages/Outreach.jsx)
  - Added the `Send Email` button for approved initial drafts in live mode (`!mock && /^approved\b/i.test(record.status)`).
  - Enforced frontend guards before sending: Gmail connected (`mailbox?.connected`), valid recipient email, no unsaved draft changes (`!dirty`), persisted subject/body present, not already `SUBMITTED`/`SENDING`, and not `DELIVERY_UNKNOWN`.
  - Added explicit `window.confirm` prompt showing the recipient email address, plus a synchronous `sendingRef` + `busy` guard to prevent duplicate submissions from rapid clicks.
  - Improved `onSubmission` status messages for `SEND_FAILED` and `DELIVERY_UNKNOWN`.
- [frontend/src/components/AppLayout.jsx](file:///c:/Users/navee/Downloads/BlueCode-OS-final/BlueCode-OS-Final/frontend/src/components/AppLayout.jsx)
  - Updated the topbar and footer mode label to display `"Interactive demo"` only when `import.meta.env.VITE_USE_MOCK === "true"`, and `"Live workspace"` otherwise.

## 3. Existing API Endpoint & Request Payload Reused
- **Endpoint:** `POST /api/outreach/messages/:id/sync` (where `:id` is `record.id`, the `outreach` draft UUID)
- **Client helper:** `post` from `frontend/src/api.js`
- **Request payload:**
```json
{
  "action": "send",
  "confirm": true,
  "to": "naveenkumarsnr28@gmail.com",
  "subject": "<persisted approved record.subject>",
  "body": "<persisted approved record.body>"
}
```

## 4. Before & After Email Workflow
- **Before:** `Draft created` -> `Draft reviewed` -> `Draft approved` -> *(no Send Email button rendered; workflow stopped)*
- **After:** `Draft created` -> `Draft reviewed` -> `Draft approved` -> `Send Email` -> confirmation dialog with recipient -> `POST /api/outreach/messages/:id/sync` (`action: "send"`) -> Gmail accepts message -> `refresh()` reloads outreach record (`status: "sent"`, `sent_at` populated) and `MailActivity` (`Submitted to Gmail`, `Email sent`).

## 5. Related Gmail Integration & Unresolved Findings
1. **Revoke Approval in live mode:** `PATCH /api/outreach/:id` in `backend/src/modules/outreach/routes/index.js` only allows updates when current `status` is in `["draft", "drafted", "DRAFTED", "needs review"]`. Because the backend does not support revoking approval once `status === "approved"`, `Revoke approval` remains hidden in live mode.
2. **Retry after `SEND_FAILED`:** In `backend/src/modules/outreach/services/delivery.js`, `sendDraft` returns any existing `mail_messages` row matching `request_key = 'outreach:' + id` (including `SEND_FAILED`), so retrying the same outreach draft after a 4xx Gmail rejection returns the prior `SEND_FAILED` record rather than re-sending.
3. **Open/Click Tracking:** `backend/src/modules/outreach/routes/tracking.js` and `services/message.js` embed tracking pixels/links only when `PUBLIC_TRACKING_URL` is configured and reachable by the recipient's mail client (a `localhost` URL will not be reachable from external inboxes).
4. **Follow-ups & Reply Cancellation:** `syncThread` in `backend/src/modules/outreach/services/delivery.js` marks `outreach.status = 'replied'` and cancels pending `follow_ups` rows; `backend/src/modules/followups/worker.js` also stops sequences if a reply, bounce, or opt-out is detected.

## 6. Subscription & Usage Quota Enforcement Findings
- **Missing enforcement in email delivery:** `backend/src/modules/outreach/services/delivery.js` (`send`, `sendDraft`, `sendReply`) does **not** check `subscriptions` or `plans` limits (`max_initial_emails`, `max_first_follow_ups`, `max_second_follow_ups`, total email cap, or ₹100 API cost cap) and does **not** call `recordUsage(...)` when emails are sent.
- **Existing behavior elsewhere:**
  - `backend/src/core/middleware/auth.js` (`activeUser`) enforces that a subscription exists and is not `expired`/`cancelled` (and `trialing` `ends_at` has not passed).
  - `backend/src/modules/outreach/routes/index.js` only calls `recordUsage(..., "email_draft")` when creating a draft with `draft_provider`.
  - `backend/src/modules/dashboard/routes/index.js` (`GET /api/usage`) explicitly comments: `// Usage vs plan limits (tracked only; not enforced in this MVP)`.
- **Affected files:** `backend/src/modules/outreach/services/delivery.js`, `backend/src/modules/followups/worker.js`, `backend/src/modules/dashboard/routes/index.js`.

## 7. Automated Test & Build Status
- Shell execution (`run_command`) was unavailable in this tool environment (`powershell` executable not found in `%PATH%`), so automated backend tests and the frontend production build were not executed by the assistant.
- Run these commands locally to verify:
  - Backend tests: `cd backend; pnpm test`
  - Frontend build: `cd frontend; pnpm build`

## 8. Manual Testing Instructions (Live Founder UI)
1. Start the backend (`cd backend; pnpm dev`) and frontend (`cd frontend; pnpm dev` with `VITE_USE_MOCK=false`).
2. Sign in to the Founder workspace (`abc@gmail.com`).
3. Verify the topbar shows **Live workspace** (not **Interactive demo**).
4. Open **Outreach** and ensure Gmail is connected (if disconnected, click **Connect Gmail** and complete OAuth; verify **Send Email** is disabled while disconnected).
5. Select the approved prospect conversation for **BlueCode Mail Test Labs** (**Naveen**, `naveenkumarsnr28@gmail.com`).
6. Verify **Send Email** is visible and enabled under **Initial email**.
7. Click **Send Email**, then click **Cancel** in the confirmation dialog (`Send this approved email to naveenkumarsnr28@gmail.com?`) — verify no network request is sent.
8. Click **Send Email** again and click **OK** — verify:
   - The button disables and shows `Sending…` while in flight.
   - `POST /api/outreach/messages/:id/sync` is called with `action: "send"`, `confirm: true`, `to: "naveenkumarsnr28@gmail.com"`, and the persisted `subject` and `body`.
   - On success, the notice displays `Gmail accepted the email.`, status updates to `sent`, **Send Email** disappears, and **Mail activity** shows `Submitted to Gmail` and `Email sent` along with **Refresh history** and **Sync Gmail thread**.
