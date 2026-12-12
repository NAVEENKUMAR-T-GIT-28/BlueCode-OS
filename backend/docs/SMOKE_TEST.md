# Manual local smoke sequence

This checklist is for a configured development database. Use only a test Supabase project and test credentials. Migrations and the demo seed modify database rows.

1. Start the API and verify `GET /api/health` returns `{success:true,status:"ok"}`.
2. Verify `GET /api/ready` reports Supabase connectivity and schema version 10. A `DATABASE_SCHEMA_OUTDATED` response means apply the missing SQL migrations.
3. Register a dedicated development Founder through the agreement review screen. Set `DEMO_USER_EMAIL` to that account, then run `npm run seed:demo` from `backend/` once.
4. In the frontend, sign in with that demo account. Confirm the dashboard, prospect list, outreach and follow-up records appear after loading.
5. Change a harmless workspace field and refresh. Confirm `GET /api/workspace` returns the updated value.
6. With the Hunter placeholder, check that discovery returns a configuration error. Use a separately authorized development provider key for live checks.
7. Generate an outreach draft. It should return deterministic text based on stored startup/prospect data and then persist when the workspace saves.
8. Open mailbox settings. Verify Gmail setup status, then select AMAZON_SES in the backend environment and restart. Settings should show “coming soon”. Restore GMAIL_API.
9. Confirm missing/invalid tokens receive 401, invalid payloads receive 400 with a request ID, and another tenant's UUID cannot be fetched or edited.
10. Run `npm run seed:demo`, then sign in at `/admin/login` with `ADMIN_USER_EMAIL` and `ADMIN_USER_PASSWORD`. Confirm the Super Admin is not present in the founder `users` table, loads global dashboard records, and can suspend/reactivate a test startup. Sign out and confirm the admin session is revoked.

For a live Gmail check, connect a test mailbox and send to a controlled recipient. Check the tracker for submission, image and link observations, then reply and select Sync in the outreach conversation.

11. Set EMAIL_PROVIDER=GMAIL_API and configure the Google OAuth Web client, matching frontend redirect URI and token encryption key. Confirm the database baseline is installed before using Gmail. Connect only a controlled test mailbox and recipient.
12. Approve a saved test outreach draft, send through Gmail, confirm its tracker shows SUBMITTED and its outreach status becomes sent. Click a tracked test link and check the recorded event.
13. Reply from the controlled recipient, then check the Gmail thread. Confirm the reply appears in the tracker and the linked outreach record, with pending follow-ups cancelled. Try EMAIL_PROVIDER=AMAZON_SES and verify Settings shows coming soon while Gmail sending returns 501.
