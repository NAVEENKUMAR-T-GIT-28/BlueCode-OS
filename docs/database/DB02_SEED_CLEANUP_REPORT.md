# DB-02 development seed

The old development seed imported the Founder's illustrative prospect list and workspace JSON. On an empty workspace it populated prospect, contact, signal, ICP, activity and startup fields. The seed CLI now calls a mail-test fixture service that only creates a missing prospect and contact. The original sample data remains available to the existing mock-mode tests.

The new prospect is **BlueCode Mail Test Labs**, with ICP fit score **95**. Its primary contact is **Naveen**, using the specified development mailbox. New rows reuse the Gmail fixture's SHA-256-derived workspace-specific UUIDs and source marker `dev-gmail-delivery-test-v1`. The older team-test seeder used a different UUID formula and source `team-test-mail`. The seed looks up the company in the target workspace and matches the contact by email before inserting anything. Existing IDs, score and contact fields are preserved. Ambiguous company matches or conflicting contacts stop the seed. A retry can finish an interrupted insert. The seed never resets the workspace, writes communications or creates usage events.

The CLI reuses existing Founder and Admin identities. Rerunning it no longer rotates the existing Admin credential or invalidates that account's sessions. Registration continues to use the existing registration RPC. New-user registration does not call the development seed. The separate Gmail fixture command reuses the same prospect and contact. Its optional draft creation remains explicit.

Implementation files are `backend/scripts/seed-demo.js`, `backend/scripts/dev-gmail-test/fixture.js` and `backend/src/modules/workspace/services/demoSeed.js`. Hosted UUIDs and record counts were not read or changed. [Disposable validation](DB03_VALIDATION_REPORT.md)
