# Outreach Gmail setup

The React frontend uses the Outreach API in the modular Supabase backend. Follow the [Gmail setup instructions](../backend/README.md#gmail-and-the-email-tracker) and [Outreach API reference](../backend/docs/API.md).

For a new local setup, register `http://localhost:4000/api/mail/auth/callback` with Google and use `localhost` for both the frontend and API. The previously registered frontend callback at `http://localhost:5173/oauth/gmail/callback` also works with the existing configuration. Open Outreach or Settings to connect the workspace mailbox. **Refresh history** reads saved events. **Sync** checks Google for new replies and delivery failures.
