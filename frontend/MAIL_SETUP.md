# Outreach Gmail setup

The React frontend uses the Outreach API in the modular Supabase backend. Follow the [Gmail setup instructions](../backend/README.md#gmail-and-the-email-tracker) and [Outreach API reference](../backend/docs/API.md).

For the Founder launcher and HostedRC, register `http://127.0.0.1:5173/oauth/gmail/callback` as an authorized redirect URI in the Google Cloud web client. Add the exact origin `http://127.0.0.1:5173` if using authorized JavaScript origins. The hostname, port and path must match. Keep other active redirects until their clients are retired. Restart consent after switching environments. HostedRC still requires explicit Gmail authorization.

For a new local setup, register `http://127.0.0.1:4000/api/mail/auth/callback` with Google and use `127.0.0.1` for both the frontend and API. Use the frontend callback above instead when starting through the Founder launcher. Open Outreach or Settings to connect the workspace mailbox. **Refresh history** reads saved events. **Sync** checks Google for new replies and delivery failures.
