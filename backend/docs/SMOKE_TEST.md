# Manual local smoke sequence

This checklist is for a configured development database. Use only a test Supabase project and test credentials. Migrations and the demo seed modify database rows.

1. Start the API and verify `GET /api/health` returns `{success:true,status:"ok"}`.
2. Verify `GET /api/ready` reports Supabase connectivity and schema version 9. A `DATABASE_SCHEMA_OUTDATED` response means apply the missing SQL migrations.
3. Set a dedicated `DEMO_USER_EMAIL` and strong `DEMO_USER_PASSWORD`, then run `npm run seed:demo` from `backend/` once.
4. In the frontend, sign in with that demo account. Confirm the dashboard, prospect list, outreach and follow-up records appear after loading.
5. Change a harmless workspace field and refresh. Confirm `GET /api/workspace` returns the updated value.
6. With the Hunter placeholder, check that discovery returns a configuration error. Use a separately authorized development provider key for live checks.
7. Generate an outreach draft. It should return deterministic text based on stored startup/prospect data and then persist when the workspace saves.
8. Open mailbox settings. Providers should show as disconnected. Submit a mock email event using test content; the response must say `sent:false` and the record should be in `mock_mail_events`.
9. Confirm missing/invalid tokens receive 401, invalid payloads receive 400 with a request ID, and another tenant's UUID cannot be fetched or edited.
10. Run `npm run seed:demo`, then sign in at `/admin/login` with `ADMIN_USER_EMAIL` and `ADMIN_USER_PASSWORD`. Confirm the Super Admin is not present in the founder `users` table, loads global dashboard records, and can suspend/reactivate a test startup. Sign out and confirm the admin session is revoked.

No external provider credentials are used in these steps. Do not use real recipient data or mailbox content in the mock-send form.
