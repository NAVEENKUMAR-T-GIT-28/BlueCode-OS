# Outreach Gmail setup

The React frontend uses the Outreach API in the modular Supabase backend. Follow the [Gmail setup instructions](../backend/README.md#gmail-and-the-email-tracker) and [Outreach API reference](../backend/docs/API.md).

The local Google callback is `http://localhost:5173/oauth/gmail/callback`. Open Outreach or Settings to connect the workspace mailbox. **Refresh tracker** reads saved events. **Check Gmail thread** checks Google for new replies and delivery failures.
