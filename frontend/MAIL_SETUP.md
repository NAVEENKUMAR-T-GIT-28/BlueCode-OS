# Founder-owned Gmail and Outlook integration

## Implemented
- Each signed-in founder can connect their own Google or Microsoft mailbox via OAuth 2.0 authorization code + PKCE.
- Single-use OAuth state, 10-minute expiry, session-bound callback; tokens encrypted at rest with AES-256-GCM.
- Refresh expired access tokens, list and disconnect connected mailboxes.
- Settings page lets the founder explicitly approve and send a plain-text email; backend sends through Gmail API or Microsoft Graph and stores a per-owner sent record.
- No passwords, provider tokens or BlueCode-OS Hunter key are exposed to the frontend.

## Setup
1. `cd server && npm install && cp .env.example .env` (on Windows: `copy .env.example .env`).
2. Configure MongoDB, JWT_SECRET (32+ characters), CLIENT_ORIGIN and API_PUBLIC_URL.
3. Generate MAIL_ENCRYPTION_KEY as 32 random bytes in hexadecimal. Keep it secret and stable; changing it makes stored tokens unreadable.
4. In Google Cloud create OAuth Web client credentials, enable Gmail API, configure OAuth consent screen and required scopes (`openid`, `email`, `gmail.send`). Add authorized redirect URI `http://localhost:4000/api/mail/oauth/google/callback`. Gmail restricted scope verification/security requirements may apply before public launch.
5. In Microsoft Entra register a multi-tenant application supporting organizational and personal Microsoft accounts, add Web redirect URI `http://localhost:4000/api/mail/oauth/microsoft/callback`, and configure delegated `User.Read`, `Mail.Send`, `offline_access`, `openid`, `email` permissions. Set client ID and secret in server/.env.
6. Run backend `npm run dev` in `server`; frontend `npm install && npm run dev` in project root. Vite proxy must forward `/api` to port 4000 (see vite.config.js).
7. Sign in, go to Settings, connect a mailbox, then use the explicit send form. For deployment use HTTPS backend callback URLs and add them to both provider dashboards.

## Production caveats / not yet implemented
- Reply synchronization, positive intent from real inbox replies, automated follow-up 1/2, Calendly sending, and subscription billing are NOT implemented. Current AI intent endpoint classifies manually supplied text only.
- No scheduled delivery or unsubscribe automation. Implement consent, suppression lists, send limits, webhook/polling synchronization and provider-specific compliance before any automated campaigns.
- OAuth and cookie sessions should ideally use a shared custom domain with `/api` reverse proxy. Cross-site third-party cookie restrictions may otherwise break callback/session flows.
- Email provider accepting a send request is not proof of recipient delivery. Logs store `submitted` status only.
- For public launch: OAuth verification, security review, data retention, privacy policy, and real subscription enforcement are required.
