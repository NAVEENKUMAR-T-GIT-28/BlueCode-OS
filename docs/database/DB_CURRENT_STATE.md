# Current database

Phase 2 adds Testing, tenant and usage constraints, and one derived delivery tenant column. Current totals are 31 tables, 327 fields and 37 foreign keys. Refer to the [correction register](DB_CORRECTION_REGISTER.md) for the active state. The installation described below is the audited baseline.
The fresh schema and reference seed were installed on disposable PostgreSQL 18 with Supabase role names. Catalog inspection found 31 application tables, 326 columns, 37 foreign keys, three views, 24 non-extension functions and ten application triggers. The Windows installation omitted pg_cron. The canonical SQL schedules hunter-retention every minute.

The audit starts at FE-BE-integration, fd5bebb, with local Outreach and AppLayout changes. Source references in the field matrix refer to the working tree. The matrix distinguishes candidate reads, dynamic payloads, router-local endpoint context and direct SQL references. A token match in a component or test is a lead for review, not proof that a response field reaches that component. Blank cells do not authorize removal.

| Domain | Source of record and boundaries |
|---|---|
| Identity | startups owns workspace and sender configuration. users owns login, profile and preferences. A unique startup_id restricts each workspace to one user. The profile trigger maintains compatibility with JSON clients. |
| Plans | plans specifies entitlements, subscriptions records assignments, usage_events records resource consumption. Inventory counts can decrease with retention. Neither inventory nor catalog prices measure cash receipts. |
| Research | icps holds approval, prospects holds company, fit and pipeline state. Leads and priority lists are projections. prospect_signals stores evidence and decision_makers stores contact provenance. Lowercased non-null domains are unique within a tenant. A single approved ICP and a single primary contact per prospect have partial unique indexes. |
| Communication | outreach records the draft and approval. outreach_replies records replies; email_events records provider events. follow_ups tracks numbered steps. followup_sequences controls automated eligibility and scheduling. mailbox_connections holds authorization; mail_messages records attempts and provider identity; mail_observations deduplicates observations on messages. One reply may produce several related records. Counting rows across them double-counts business events. |
| Hunter | hunter_requests records provider requests and reported credits. hunter_allowances tracks reserved/consumed budget for the cycle. hunter_suppressions controls rediscovery. Expiration applies to attributed provider records; cascades need a separate retention decision. |
| Campaigns | campaign_templates records approval, campaign_deliveries claims a template/prospect pair, campaign_senders stores sender configuration. Database infrastructure alone does not demonstrate successful external delivery. |
| Documents and legal | documents holds tenant upload content, metadata, a client reference and a size bound. legal_acceptances records a user's acceptance of a named version in a session. The uploaded document collection is independent of the policy catalog. |
| Activity and Admin | activities powers the Founder feed. audit_events stores system actions. admin_users, admin_sessions and admin_audit_events support privileged operators. admin_mock_datasets is a retirement candidate. Separate Founder and Admin clients must use their own backend contracts; Admin endpoints belong under /api/admin/. |

See [data dictionary](DB_DATA_DICTIONARY.md), [field matrix](DB_FIELD_USAGE_MATRIX.csv) and [physical relationships and diagrams](DB_RELATIONSHIP_MATRIX.md).
