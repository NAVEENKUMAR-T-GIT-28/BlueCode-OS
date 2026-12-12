# DB-02 through DB-05 consolidated foundation

Registration no longer creates a trial; claim RPC checks completed onboarding and serializes on workspace. Existing registration signature retained temporarily. Initial ICP allowed without subscription; multi-ICP CRUD and capacity enforcement still require new RPCs.

New backend-only tables: founder_sessions, auth_challenges, discovery_jobs, prospect_icps, prospect_evaluations, outreach_batches, outreach_draft_revisions, outreach_restrictions. Existing message, template, subscription and tracking tables extended. Existing plan seed unchanged. Old automatic dispatch RPCs revoked from service_role.

Remaining: transactional allowance reservation across all providers, immutable approval and sent-content enforcement, permanent restriction acquisition/settlement, historical mailbox identity, manual follow-up scheduling/dispatch, paid lifecycle, report projections, OTP/session RPCs, legacy RPC cleanup, tenant relationship refinements and database runtime tests. Existing schema retains legacy objects intentionally pending backend rewrite. Do not deploy as final production schema.

Validation: source archive and patch hashes checked; PostgreSQL and Windows PowerShell execution not available. DB-05 runtime gate remains open.
