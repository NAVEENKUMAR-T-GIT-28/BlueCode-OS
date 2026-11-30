# Team test workspace

Install the normal backend dependencies and configure backend/.env for a migrated development Supabase database. From the repository root:

    cd backend/temp
    npm run seed:test-user
    npm run seed:test-mail-prospect -- teammate@example.com

Replace the sample recipient with your own address. The account seed uses the same bundled ICP, company profile, prospects and activity fixtures as the demo user. It does not copy a live user's changes, mailbox credentials, messages or tracking history.

Sign in as **Bluecode Testing account** with **test@bluecode.com** and **bluecode@123**. Use Outreach to connect your test Gmail mailbox and create a draft for BlueCode Mail Test Labs. The prospect command creates one company/contact per distinct recipient and can be repeated for the same recipient. Everyone using the same database and login shares the same workspace and connected mailbox.

## NOTE the test-user were created in DB no need to run the command 
    npm run seed:test-user

## Run only 

cd backend/temp
npm run seed:test-mail-prospect -- teammate@example.com