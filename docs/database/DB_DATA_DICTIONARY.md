# Database data dictionary

## Phase 2 delta

The [current catalog](evidence/phase2/database-catalog.json) supersedes the baseline below for keys, indexes, checks and columns. campaign_deliveries.startup_id is a required UUID. Its BEFORE INSERT trigger calls fill_campaign_delivery_tenant() when an older writer omits the tenant. Its two parent FKs validate that tenant. For exact DDL, supporting unique keys and new checks see the [integrity upgrade](../../backend/sql-upgrades/20261210_phase2.sql). The field matrix covers the updated 327 columns.

Disposable PostgreSQL 18 catalog of the pre-correction schema. Exact sequence definitions, grants, default privileges, views, functions and trigger bodies are in [public DDL](evidence/public-ddl.sql). The application schema also requires pgcrypto and pg_cron. The scheduled hunter-retention job calls purge_expired_provider_data every minute. Extension-owned system objects are outside the application inventory.

## activities

Founder-visible activity feed. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | bigint | no | identity a |
| startup_id | uuid | no | — |
| user_id | uuid | yes | — |
| title | text | no | — |
| detail | text | no | ''::text |
| kind | text | no | 'mail'::text |
| prospect_id | uuid | yes | — |
| created_at | timestamp with time zone | no | now() |
| client_ref | text | yes | — |

RLS enabled: True. Policies: [].

- activities_created_at_not_null — NOT NULL created_at
- activities_detail_not_null — NOT NULL detail
- activities_id_not_null — NOT NULL id
- activities_kind_not_null — NOT NULL kind
- activities_pkey — PRIMARY KEY (id)
- activities_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- activities_startup_id_not_null — NOT NULL startup_id
- activities_title_not_null — NOT NULL title
- activities_user_id_fkey — FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
- CREATE UNIQUE INDEX activities_client_ref_key ON public.activities USING btree (startup_id, client_ref) WHERE (client_ref IS NOT NULL)
- CREATE INDEX activities_feed_idx ON public.activities USING btree (startup_id, created_at DESC)
- CREATE UNIQUE INDEX activities_pkey ON public.activities USING btree (id)

## admin_audit_events

Administrative action history. Ownership: Administrative or shared scope.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | bigint | no | identity a |
| admin_user_id | uuid | yes | — |
| action | text | no | — |
| resource_type | text | yes | — |
| resource_id | text | yes | — |
| details | jsonb | no | '{}'::jsonb |
| ip | inet | yes | — |
| user_agent | text | yes | — |
| created_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- admin_audit_events_action_not_null — NOT NULL action
- admin_audit_events_admin_user_id_fkey — FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE SET NULL
- admin_audit_events_created_at_not_null — NOT NULL created_at
- admin_audit_events_details_not_null — NOT NULL details
- admin_audit_events_id_not_null — NOT NULL id
- admin_audit_events_pkey — PRIMARY KEY (id)
- CREATE INDEX admin_audit_events_created_idx ON public.admin_audit_events USING btree (created_at DESC)
- CREATE UNIQUE INDEX admin_audit_events_pkey ON public.admin_audit_events USING btree (id)
- CREATE INDEX admin_audit_events_user_idx ON public.admin_audit_events USING btree (admin_user_id, created_at DESC)

## admin_mock_datasets

Admin preview datasets. Ownership: Administrative or shared scope.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| dataset_key | text | no | — |
| payload | jsonb | no | — |
| updated_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- admin_mock_datasets_dataset_key_not_null — NOT NULL dataset_key
- admin_mock_datasets_payload_not_null — NOT NULL payload
- admin_mock_datasets_pkey — PRIMARY KEY (dataset_key)
- admin_mock_datasets_updated_at_not_null — NOT NULL updated_at
- CREATE UNIQUE INDEX admin_mock_datasets_pkey ON public.admin_mock_datasets USING btree (dataset_key)

## admin_sessions

Administrative sign-in sessions. Ownership: Administrative or shared scope.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | — |
| admin_user_id | uuid | no | — |
| token_version | integer | no | — |
| expires_at | timestamp with time zone | no | — |
| revoked_at | timestamp with time zone | yes | — |
| ip | inet | yes | — |
| user_agent | text | yes | — |
| created_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- admin_sessions_admin_user_id_fkey — FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE CASCADE
- admin_sessions_admin_user_id_not_null — NOT NULL admin_user_id
- admin_sessions_created_at_not_null — NOT NULL created_at
- admin_sessions_expires_at_not_null — NOT NULL expires_at
- admin_sessions_id_not_null — NOT NULL id
- admin_sessions_pkey — PRIMARY KEY (id)
- admin_sessions_token_version_not_null — NOT NULL token_version
- CREATE UNIQUE INDEX admin_sessions_pkey ON public.admin_sessions USING btree (id)
- CREATE INDEX admin_sessions_user_expiry_idx ON public.admin_sessions USING btree (admin_user_id, expires_at DESC)

## admin_users

Admin identities. Ownership: Administrative or shared scope.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| name | text | no | 'BlueCode Administrator'::text |
| email | text | no | — |
| password_hash | text | no | — |
| role | text | no | 'super_admin'::text |
| is_active | boolean | no | true |
| token_version | integer | no | 1 |
| last_login_at | timestamp with time zone | yes | — |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- admin_users_created_at_not_null — NOT NULL created_at
- admin_users_email_not_null — NOT NULL email
- admin_users_id_not_null — NOT NULL id
- admin_users_is_active_not_null — NOT NULL is_active
- admin_users_name_not_null — NOT NULL name
- admin_users_password_hash_not_null — NOT NULL password_hash
- admin_users_pkey — PRIMARY KEY (id)
- admin_users_role_check — CHECK ((role = 'super_admin'::text))
- admin_users_role_not_null — NOT NULL role
- admin_users_token_version_not_null — NOT NULL token_version
- admin_users_updated_at_not_null — NOT NULL updated_at
- CREATE UNIQUE INDEX admin_users_email_key ON public.admin_users USING btree (lower(email))
- CREATE UNIQUE INDEX admin_users_pkey ON public.admin_users USING btree (id)

## audit_events

Backend operational audit trail. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | bigint | no | identity a |
| startup_id | uuid | yes | — |
| user_id | uuid | yes | — |
| action | text | no | — |
| meta | jsonb | no | '{}'::jsonb |
| created_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- audit_events_action_not_null — NOT NULL action
- audit_events_created_at_not_null — NOT NULL created_at
- audit_events_id_not_null — NOT NULL id
- audit_events_meta_not_null — NOT NULL meta
- audit_events_pkey — PRIMARY KEY (id)
- audit_events_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE SET NULL
- audit_events_user_id_fkey — FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
- CREATE UNIQUE INDEX audit_events_pkey ON public.audit_events USING btree (id)

## campaign_deliveries

Campaign delivery jobs. Ownership: Inherited through template and prospect.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| template_id | uuid | no | — |
| prospect_id | uuid | no | — |
| created_at | timestamp with time zone | no | now() |
| status | text | no | 'claimed'::text |
| provider_id | text | yes | — |

RLS enabled: True. Policies: [].

- campaign_deliveries_created_at_not_null — NOT NULL created_at
- campaign_deliveries_id_not_null — NOT NULL id
- campaign_deliveries_pkey — PRIMARY KEY (id)
- campaign_deliveries_prospect_id_fkey — FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE CASCADE
- campaign_deliveries_prospect_id_not_null — NOT NULL prospect_id
- campaign_deliveries_status_not_null — NOT NULL status
- campaign_deliveries_template_id_fkey — FOREIGN KEY (template_id) REFERENCES campaign_templates(id) ON DELETE CASCADE
- campaign_deliveries_template_id_not_null — NOT NULL template_id
- campaign_deliveries_template_id_prospect_id_key — UNIQUE (template_id, prospect_id)
- CREATE UNIQUE INDEX campaign_deliveries_pkey ON public.campaign_deliveries USING btree (id)
- CREATE UNIQUE INDEX campaign_deliveries_template_id_prospect_id_key ON public.campaign_deliveries USING btree (template_id, prospect_id)

## campaign_senders

Authorized campaign sender. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| startup_id | uuid | no | — |
| address | text | no | — |

RLS enabled: True. Policies: [].

- campaign_senders_address_not_null — NOT NULL address
- campaign_senders_pkey — PRIMARY KEY (startup_id)
- campaign_senders_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- campaign_senders_startup_id_not_null — NOT NULL startup_id
- CREATE UNIQUE INDEX campaign_senders_pkey ON public.campaign_senders USING btree (startup_id)

## campaign_templates

Scheduled campaign content. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| founder_id | uuid | no | — |
| cycle | timestamp with time zone | no | — |
| subject | text | no | — |
| body | text | no | — |
| approved_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- campaign_templates_approved_at_not_null — NOT NULL approved_at
- campaign_templates_body_not_null — NOT NULL body
- campaign_templates_cycle_not_null — NOT NULL cycle
- campaign_templates_founder_id_fkey — FOREIGN KEY (founder_id) REFERENCES users(id)
- campaign_templates_founder_id_not_null — NOT NULL founder_id
- campaign_templates_id_not_null — NOT NULL id
- campaign_templates_pkey — PRIMARY KEY (id)
- campaign_templates_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- campaign_templates_startup_id_not_null — NOT NULL startup_id
- campaign_templates_subject_not_null — NOT NULL subject
- CREATE UNIQUE INDEX campaign_templates_pkey ON public.campaign_templates USING btree (id)

## decision_makers

Researched prospect contacts. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| prospect_id | uuid | no | — |
| first_name | text | yes | — |
| last_name | text | yes | — |
| name | text | no | — |
| email | text | yes | — |
| position | text | yes | — |
| department | text | yes | — |
| seniority | text | yes | — |
| is_decision_maker | boolean | no | false |
| is_primary | boolean | no | false |
| confidence | integer | yes | — |
| verification | text | yes | — |
| provenance | text | yes | — |
| sources | jsonb | no | '[]'::jsonb |
| data_expires_at | timestamp with time zone | yes | — |
| created_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- decision_makers_confidence_check — CHECK (((confidence >= 0) AND (confidence <= 100)))
- decision_makers_created_at_not_null — NOT NULL created_at
- decision_makers_id_not_null — NOT NULL id
- decision_makers_id_startup_id_key — UNIQUE (id, startup_id)
- decision_makers_is_decision_maker_not_null — NOT NULL is_decision_maker
- decision_makers_is_primary_not_null — NOT NULL is_primary
- decision_makers_name_not_null — NOT NULL name
- decision_makers_pkey — PRIMARY KEY (id)
- decision_makers_prospect_id_not_null — NOT NULL prospect_id
- decision_makers_prospect_id_startup_id_fkey — FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE
- decision_makers_sources_not_null — NOT NULL sources
- decision_makers_startup_id_not_null — NOT NULL startup_id
- CREATE UNIQUE INDEX decision_makers_id_startup_id_key ON public.decision_makers USING btree (id, startup_id)
- CREATE UNIQUE INDEX decision_makers_pkey ON public.decision_makers USING btree (id)
- CREATE INDEX decision_makers_tenant_idx ON public.decision_makers USING btree (startup_id, prospect_id)
- CREATE UNIQUE INDEX dm_email_key ON public.decision_makers USING btree (prospect_id, lower(email)) WHERE (email IS NOT NULL)
- CREATE UNIQUE INDEX dm_one_primary_idx ON public.decision_makers USING btree (prospect_id) WHERE is_primary
- CREATE INDEX dm_prospect_idx ON public.decision_makers USING btree (prospect_id)

## documents

Startup attachments and content. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| client_ref | text | no | — |
| name | text | no | — |
| category | text | no | — |
| mime_type | text | no | — |
| size_bytes | bigint | no | — |
| content_data | text | no | — |
| uploaded_at | timestamp with time zone | no | now() |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- documents_category_not_null — NOT NULL category
- documents_client_ref_not_null — NOT NULL client_ref
- documents_content_data_not_null — NOT NULL content_data
- documents_created_at_not_null — NOT NULL created_at
- documents_id_not_null — NOT NULL id
- documents_mime_type_not_null — NOT NULL mime_type
- documents_name_not_null — NOT NULL name
- documents_pkey — PRIMARY KEY (id)
- documents_size_bytes_check — CHECK (((size_bytes >= 0) AND (size_bytes <= 1048576)))
- documents_size_bytes_not_null — NOT NULL size_bytes
- documents_startup_id_client_ref_key — UNIQUE (startup_id, client_ref)
- documents_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- documents_startup_id_not_null — NOT NULL startup_id
- documents_updated_at_not_null — NOT NULL updated_at
- documents_uploaded_at_not_null — NOT NULL uploaded_at
- CREATE UNIQUE INDEX documents_pkey ON public.documents USING btree (id)
- CREATE UNIQUE INDEX documents_startup_id_client_ref_key ON public.documents USING btree (startup_id, client_ref)
- CREATE INDEX documents_startup_order_idx ON public.documents USING btree (startup_id, uploaded_at, id)

## email_events

Outreach tracking history. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | bigint | no | identity a |
| startup_id | uuid | no | — |
| outreach_id | uuid | no | — |
| event_type | text | no | — |
| provider_id | text | yes | — |
| occurred_at | timestamp with time zone | no | now() |
| raw | jsonb | yes | — |

RLS enabled: True. Policies: [].

- email_events_event_type_check — CHECK ((event_type = ANY (ARRAY['sent'::text, 'delivered'::text, 'open'::text, 'click'::text, 'bounce'::text, 'complaint'::text, 'reply'::text])))
- email_events_event_type_not_null — NOT NULL event_type
- email_events_id_not_null — NOT NULL id
- email_events_occurred_at_not_null — NOT NULL occurred_at
- email_events_outreach_id_not_null — NOT NULL outreach_id
- email_events_outreach_id_startup_id_fkey — FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE
- email_events_pkey — PRIMARY KEY (id)
- email_events_startup_id_not_null — NOT NULL startup_id
- CREATE UNIQUE INDEX email_events_idem_key ON public.email_events USING btree (provider_id, event_type) WHERE (provider_id IS NOT NULL)
- CREATE UNIQUE INDEX email_events_pkey ON public.email_events USING btree (id)

## follow_ups

Scheduled follow-up records. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| outreach_id | uuid | no | — |
| sequence_no | integer | no | — |
| subject | text | yes | — |
| body | text | yes | — |
| status | text | no | 'pending'::text |
| due_at | timestamp with time zone | yes | — |
| completed_at | timestamp with time zone | yes | — |
| created_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- follow_ups_created_at_not_null — NOT NULL created_at
- follow_ups_id_not_null — NOT NULL id
- follow_ups_outreach_id_not_null — NOT NULL outreach_id
- follow_ups_outreach_id_sequence_no_key — UNIQUE (outreach_id, sequence_no)
- follow_ups_outreach_id_startup_id_fkey — FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE
- follow_ups_pkey — PRIMARY KEY (id)
- follow_ups_sequence_no_check — CHECK ((sequence_no = ANY (ARRAY[1, 2])))
- follow_ups_sequence_no_not_null — NOT NULL sequence_no
- follow_ups_startup_id_not_null — NOT NULL startup_id
- follow_ups_status_check — CHECK ((status = ANY (ARRAY['pending'::text, 'recorded'::text, 'sent'::text, 'cancelled'::text])))
- follow_ups_status_not_null — NOT NULL status
- CREATE UNIQUE INDEX follow_ups_outreach_id_sequence_no_key ON public.follow_ups USING btree (outreach_id, sequence_no)
- CREATE UNIQUE INDEX follow_ups_pkey ON public.follow_ups USING btree (id)
- CREATE INDEX followups_due_idx ON public.follow_ups USING btree (startup_id, status, due_at)

## followup_sequences

Leased follow-up workflow state. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| outreach_id | uuid | no | — |
| original_id | uuid | no | — |
| original_sent_at | timestamp with time zone | no | — |
| stage | smallint | no | 1 |
| status | text | no | 'new'::text |
| approved | boolean | no | false |
| first_body | text | no | — |
| final_body | text | no | — |
| first_sent_at | timestamp with time zone | yes | — |
| second_sent_at | timestamp with time zone | yes | — |
| next_at | timestamp with time zone | yes | — |
| retry_at | timestamp with time zone | yes | — |
| lease_until | timestamp with time zone | yes | — |
| lease_id | uuid | yes | — |
| available_at | timestamp with time zone | yes | GREATEST(next_at, retry_at, lease_until) |
| last_error | text | yes | — |
| history | jsonb | no | '[]'::jsonb |
| review_until | timestamp with time zone | yes | — |
| parent_message_header | text | yes | — |

RLS enabled: True. Policies: [].

- followup_sequences_approved_not_null — NOT NULL approved
- followup_sequences_final_body_not_null — NOT NULL final_body
- followup_sequences_first_body_not_null — NOT NULL first_body
- followup_sequences_history_not_null — NOT NULL history
- followup_sequences_id_not_null — NOT NULL id
- followup_sequences_original_id_fkey — FOREIGN KEY (original_id) REFERENCES mail_messages(id) ON DELETE CASCADE
- followup_sequences_original_id_not_null — NOT NULL original_id
- followup_sequences_original_sent_at_not_null — NOT NULL original_sent_at
- followup_sequences_outreach_id_key — UNIQUE (outreach_id)
- followup_sequences_outreach_id_not_null — NOT NULL outreach_id
- followup_sequences_outreach_id_startup_id_fkey — FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE
- followup_sequences_pkey — PRIMARY KEY (id)
- followup_sequences_stage_check — CHECK (((stage >= 1) AND (stage <= 3)))
- followup_sequences_stage_not_null — NOT NULL stage
- followup_sequences_startup_id_not_null — NOT NULL startup_id
- followup_sequences_status_check — CHECK ((status = ANY (ARRAY['new'::text, 'waiting'::text, 'due'::text, 'paused'::text, 'cancelled'::text, 'replied'::text, 'completed_no_reply'::text])))
- followup_sequences_status_not_null — NOT NULL status
- CREATE INDEX followup_sequences_deadline ON public.followup_sequences USING btree (available_at) WHERE (status = ANY (ARRAY['new'::text, 'waiting'::text, 'due'::text]))
- CREATE UNIQUE INDEX followup_sequences_outreach_id_key ON public.followup_sequences USING btree (outreach_id)
- CREATE UNIQUE INDEX followup_sequences_pkey ON public.followup_sequences USING btree (id)
- CREATE INDEX followup_sequences_queue ON public.followup_sequences USING btree (startup_id, stage, status, next_at)
- CREATE INDEX followup_sequences_work ON public.followup_sequences USING btree (next_at) WHERE (status = ANY (ARRAY['new'::text, 'waiting'::text, 'due'::text]))

## hunter_allowances

Provider quota and deduplication. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| startup_id | uuid | no | — |
| cycle | timestamp with time zone | no | — |
| kind | text | no | — |
| item_hash | text | no | — |

RLS enabled: True. Policies: [].

- hunter_allowances_cycle_not_null — NOT NULL cycle
- hunter_allowances_item_hash_not_null — NOT NULL item_hash
- hunter_allowances_kind_not_null — NOT NULL kind
- hunter_allowances_pkey — PRIMARY KEY (startup_id, cycle, kind, item_hash)
- hunter_allowances_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- hunter_allowances_startup_id_not_null — NOT NULL startup_id
- CREATE UNIQUE INDEX hunter_allowances_pkey ON public.hunter_allowances USING btree (startup_id, cycle, kind, item_hash)

## hunter_requests

Discovery requests and outcomes. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | bigint | no | identity a |
| startup_id | uuid | no | — |
| operation | text | no | — |
| requested_at | timestamp with time zone | no | now() |
| http_status | integer | yes | — |
| reported_credits | numeric | yes | — |

RLS enabled: True. Policies: [].

- hunter_requests_id_not_null — NOT NULL id
- hunter_requests_operation_not_null — NOT NULL operation
- hunter_requests_pkey — PRIMARY KEY (id)
- hunter_requests_requested_at_not_null — NOT NULL requested_at
- hunter_requests_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- hunter_requests_startup_id_not_null — NOT NULL startup_id
- CREATE UNIQUE INDEX hunter_requests_pkey ON public.hunter_requests USING btree (id)

## hunter_suppressions

Suppressed provider domains. Ownership: Administrative or shared scope.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| domain | text | no | — |

RLS enabled: True. Policies: [].

- hunter_suppressions_domain_not_null — NOT NULL domain
- hunter_suppressions_pkey — PRIMARY KEY (domain)
- CREATE UNIQUE INDEX hunter_suppressions_pkey ON public.hunter_suppressions USING btree (domain)

## icps

Customer profile and approval. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| name | text | no | 'Primary ICP'::text |
| industries | text[] | no | '{}'::text[] |
| company_size | text | no | ''::text |
| geography | text | no | ''::text |
| roles | text[] | no | '{}'::text[] |
| pain_points | text | no | ''::text |
| exclusions | text | no | ''::text |
| objective | text | no | 'Book qualified discovery conversations'::text |
| is_approved | boolean | no | false |
| approved_at | timestamp with time zone | yes | — |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| target_company_types | text | yes | — |

RLS enabled: True. Policies: [].

- icps_company_size_not_null — NOT NULL company_size
- icps_created_at_not_null — NOT NULL created_at
- icps_exclusions_not_null — NOT NULL exclusions
- icps_geography_not_null — NOT NULL geography
- icps_id_not_null — NOT NULL id
- icps_id_startup_id_key — UNIQUE (id, startup_id)
- icps_industries_not_null — NOT NULL industries
- icps_is_approved_not_null — NOT NULL is_approved
- icps_name_not_null — NOT NULL name
- icps_objective_check — CHECK ((objective = 'Book qualified discovery conversations'::text))
- icps_objective_not_null — NOT NULL objective
- icps_pain_points_not_null — NOT NULL pain_points
- icps_pkey — PRIMARY KEY (id)
- icps_roles_not_null — NOT NULL roles
- icps_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- icps_startup_id_not_null — NOT NULL startup_id
- icps_updated_at_not_null — NOT NULL updated_at
- CREATE UNIQUE INDEX icps_id_startup_id_key ON public.icps USING btree (id, startup_id)
- CREATE UNIQUE INDEX icps_one_active_idx ON public.icps USING btree (startup_id) WHERE is_approved
- CREATE UNIQUE INDEX icps_pkey ON public.icps USING btree (id)
- CREATE INDEX icps_startup_idx ON public.icps USING btree (startup_id)

## legal_acceptances

Versioned legal consent. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| user_id | uuid | no | — |
| document_id | text | no | — |
| document_title | text | no | — |
| document_version | text | no | — |
| accepted | boolean | no | — |
| opened_at | timestamp with time zone | yes | — |
| read_at | timestamp with time zone | yes | — |
| accepted_at | timestamp with time zone | no | now() |
| ip | inet | yes | — |
| user_agent | text | yes | — |
| session_id | uuid | no | — |
| created_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- legal_acceptances_accepted_at_not_null — NOT NULL accepted_at
- legal_acceptances_accepted_check — CHECK (accepted)
- legal_acceptances_accepted_not_null — NOT NULL accepted
- legal_acceptances_created_at_not_null — NOT NULL created_at
- legal_acceptances_document_id_check — CHECK ((document_id = ANY (ARRAY['terms'::text, 'privacy'::text, 'ai'::text, 'email'::text])))
- legal_acceptances_document_id_not_null — NOT NULL document_id
- legal_acceptances_document_title_not_null — NOT NULL document_title
- legal_acceptances_document_version_not_null — NOT NULL document_version
- legal_acceptances_id_not_null — NOT NULL id
- legal_acceptances_pkey — PRIMARY KEY (id)
- legal_acceptances_session_id_not_null — NOT NULL session_id
- legal_acceptances_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- legal_acceptances_startup_id_not_null — NOT NULL startup_id
- legal_acceptances_user_id_document_id_document_version_sess_key — UNIQUE (user_id, document_id, document_version, session_id)
- legal_acceptances_user_id_fkey — FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
- legal_acceptances_user_id_not_null — NOT NULL user_id
- CREATE UNIQUE INDEX legal_acceptances_pkey ON public.legal_acceptances USING btree (id)
- CREATE INDEX legal_acceptances_startup_idx ON public.legal_acceptances USING btree (startup_id, accepted_at DESC)
- CREATE UNIQUE INDEX legal_acceptances_user_id_document_id_document_version_sess_key ON public.legal_acceptances USING btree (user_id, document_id, document_version, session_id)

## mail_messages

Submission receipts and tracking tokens. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| request_key | text | no | — |
| outreach_id | uuid | yes | — |
| sender | text | no | — |
| recipient | text | no | — |
| subject | text | no | — |
| gmail_id | text | yes | — |
| thread_id | text | yes | — |
| next_check_at | timestamp with time zone | no | now() |
| tracking_token | uuid | no | gen_random_uuid() |
| links | jsonb | no | '[]'::jsonb |
| submission | text | no | 'SENDING'::text |
| created_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- mail_messages_created_at_not_null — NOT NULL created_at
- mail_messages_id_not_null — NOT NULL id
- mail_messages_links_not_null — NOT NULL links
- mail_messages_next_check_at_not_null — NOT NULL next_check_at
- mail_messages_outreach_id_startup_id_fkey — FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE SET NULL (outreach_id)
- mail_messages_pkey — PRIMARY KEY (id)
- mail_messages_recipient_not_null — NOT NULL recipient
- mail_messages_request_key_not_null — NOT NULL request_key
- mail_messages_sender_not_null — NOT NULL sender
- mail_messages_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- mail_messages_startup_id_not_null — NOT NULL startup_id
- mail_messages_startup_id_request_key_key — UNIQUE (startup_id, request_key)
- mail_messages_subject_not_null — NOT NULL subject
- mail_messages_submission_check — CHECK ((submission = ANY (ARRAY['SENDING'::text, 'SUBMITTED'::text, 'SEND_FAILED'::text, 'DELIVERY_UNKNOWN'::text])))
- mail_messages_submission_not_null — NOT NULL submission
- mail_messages_tracking_token_key — UNIQUE (tracking_token)
- mail_messages_tracking_token_not_null — NOT NULL tracking_token
- CREATE INDEX mail_messages_due ON public.mail_messages USING btree (next_check_at) WHERE (thread_id IS NOT NULL)
- CREATE UNIQUE INDEX mail_messages_pkey ON public.mail_messages USING btree (id)
- CREATE INDEX mail_messages_recent ON public.mail_messages USING btree (startup_id, created_at DESC)
- CREATE UNIQUE INDEX mail_messages_startup_id_request_key_key ON public.mail_messages USING btree (startup_id, request_key)
- CREATE UNIQUE INDEX mail_messages_tracking_token_key ON public.mail_messages USING btree (tracking_token)

## mail_observations

Message-level provider observations. Ownership: Inherited from mail_messages.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| message_id | uuid | no | — |
| event_key | text | no | — |
| kind | text | no | — |
| excerpt | text | yes | — |
| reply_header | text | yes | — |
| provider_message_id | text | yes | — |
| observed_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- mail_observations_event_key_not_null — NOT NULL event_key
- mail_observations_kind_check — CHECK ((kind = ANY (ARRAY['OPENED'::text, 'CLICKED'::text, 'REPLIED'::text, 'BOUNCED'::text, 'ADDRESS_NOT_FOUND'::text])))
- mail_observations_kind_not_null — NOT NULL kind
- mail_observations_message_id_fkey — FOREIGN KEY (message_id) REFERENCES mail_messages(id) ON DELETE CASCADE
- mail_observations_message_id_not_null — NOT NULL message_id
- mail_observations_observed_at_not_null — NOT NULL observed_at
- mail_observations_pkey — PRIMARY KEY (message_id, event_key)
- CREATE UNIQUE INDEX mail_observations_pkey ON public.mail_observations USING btree (message_id, event_key)

## mailbox_connections

Tenant mailbox authorization. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| startup_id | uuid | no | — |
| provider | text | no | — |
| connected | boolean | no | false |
| email | text | yes | — |
| updated_at | timestamp with time zone | no | now() |
| gmail_refresh_cipher | text | yes | — |

RLS enabled: True. Policies: [].

- mailbox_connections_connected_not_null — NOT NULL connected
- mailbox_connections_pkey — PRIMARY KEY (startup_id, provider)
- mailbox_connections_provider_check — CHECK ((provider = ANY (ARRAY['google'::text, 'microsoft'::text])))
- mailbox_connections_provider_not_null — NOT NULL provider
- mailbox_connections_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- mailbox_connections_startup_id_not_null — NOT NULL startup_id
- mailbox_connections_updated_at_not_null — NOT NULL updated_at
- CREATE UNIQUE INDEX mailbox_connections_pkey ON public.mailbox_connections USING btree (startup_id, provider)

## outreach

Outreach drafts and message state. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| prospect_id | uuid | no | — |
| decision_maker_id | uuid | yes | — |
| subject | text | no | ''::text |
| body | text | no | ''::text |
| status | text | no | 'draft'::text |
| approved_at | timestamp with time zone | yes | — |
| sent_at | timestamp with time zone | yes | — |
| draft_provider | text | yes | — |
| draft_model | text | yes | — |
| draft_generated_at | timestamp with time zone | yes | — |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| client_ref | text | yes | — |
| ui | jsonb | no | '{}'::jsonb |
| sync_hash | text | yes | — |
| sort_order | bigint | no | 0 |

RLS enabled: True. Policies: [].

- outreach_body_not_null — NOT NULL body
- outreach_created_at_not_null — NOT NULL created_at
- outreach_decision_maker_id_startup_id_fkey — FOREIGN KEY (decision_maker_id, startup_id) REFERENCES decision_makers(id, startup_id) ON DELETE SET NULL (decision_maker_id)
- outreach_id_not_null — NOT NULL id
- outreach_id_startup_id_key — UNIQUE (id, startup_id)
- outreach_pkey — PRIMARY KEY (id)
- outreach_prospect_id_not_null — NOT NULL prospect_id
- outreach_prospect_id_startup_id_fkey — FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE
- outreach_sort_order_not_null — NOT NULL sort_order
- outreach_startup_id_not_null — NOT NULL startup_id
- outreach_status_not_null — NOT NULL status
- outreach_subject_not_null — NOT NULL subject
- outreach_ui_not_null — NOT NULL ui
- outreach_updated_at_not_null — NOT NULL updated_at
- CREATE UNIQUE INDEX outreach_client_ref_key ON public.outreach USING btree (startup_id, client_ref) WHERE (client_ref IS NOT NULL)
- CREATE UNIQUE INDEX outreach_id_startup_id_key ON public.outreach USING btree (id, startup_id)
- CREATE UNIQUE INDEX outreach_pkey ON public.outreach USING btree (id)
- CREATE INDEX outreach_prospect_idx ON public.outreach USING btree (startup_id, prospect_id)
- CREATE INDEX outreach_status_idx ON public.outreach USING btree (startup_id, status)

## outreach_replies

Recorded replies and intent. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| outreach_id | uuid | no | — |
| body | text | no | — |
| intent | text | no | 'unknown'::text |
| intent_reason | text | yes | — |
| intent_source | text | yes | — |
| received_at | timestamp with time zone | no | now() |
| response_subject | text | yes | — |
| response_body | text | yes | — |
| response_saved | boolean | no | false |
| created_at | timestamp with time zone | no | now() |
| provider_message_id | text | yes | — |

RLS enabled: True. Policies: [].

- outreach_replies_body_not_null — NOT NULL body
- outreach_replies_created_at_not_null — NOT NULL created_at
- outreach_replies_id_not_null — NOT NULL id
- outreach_replies_intent_check — CHECK ((intent = ANY (ARRAY['positive'::text, 'neutral'::text, 'negative'::text, 'unknown'::text])))
- outreach_replies_intent_not_null — NOT NULL intent
- outreach_replies_outreach_id_not_null — NOT NULL outreach_id
- outreach_replies_outreach_id_startup_id_fkey — FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE
- outreach_replies_pkey — PRIMARY KEY (id)
- outreach_replies_received_at_not_null — NOT NULL received_at
- outreach_replies_response_saved_not_null — NOT NULL response_saved
- outreach_replies_startup_id_not_null — NOT NULL startup_id
- CREATE UNIQUE INDEX outreach_replies_pkey ON public.outreach_replies USING btree (id)
- CREATE UNIQUE INDEX outreach_replies_provider_message_key ON public.outreach_replies USING btree (startup_id, provider_message_id)
- CREATE INDEX replies_outreach_idx ON public.outreach_replies USING btree (outreach_id, received_at DESC)

## plans

Reference subscription catalog. Ownership: Administrative or shared scope.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| code | text | no | — |
| name | text | no | — |
| price_inr | integer | no | 0 |
| max_users | integer | no | — |
| max_icps | integer | no | — |
| max_prospects | integer | no | — |
| max_qualified_leads | integer | no | — |
| max_dm_searches | integer | no | — |
| max_initial_emails | integer | no | — |
| max_first_follow_ups | integer | no | — |
| max_second_follow_ups | integer | no | — |
| max_emails | integer | no | — |
| api_cost_cap_inr | integer | no | — |
| duration_days | integer | yes | — |
| monthly_template_approvals | integer | no | 0 |

RLS enabled: True. Policies: [].

- plans_api_cost_cap_inr_not_null — NOT NULL api_cost_cap_inr
- plans_code_not_null — NOT NULL code
- plans_max_dm_searches_not_null — NOT NULL max_dm_searches
- plans_max_emails_not_null — NOT NULL max_emails
- plans_max_first_follow_ups_not_null — NOT NULL max_first_follow_ups
- plans_max_icps_not_null — NOT NULL max_icps
- plans_max_initial_emails_not_null — NOT NULL max_initial_emails
- plans_max_prospects_not_null — NOT NULL max_prospects
- plans_max_qualified_leads_not_null — NOT NULL max_qualified_leads
- plans_max_second_follow_ups_not_null — NOT NULL max_second_follow_ups
- plans_max_users_not_null — NOT NULL max_users
- plans_monthly_template_approvals_check — CHECK ((monthly_template_approvals >= 0))
- plans_monthly_template_approvals_not_null — NOT NULL monthly_template_approvals
- plans_name_not_null — NOT NULL name
- plans_pkey — PRIMARY KEY (code)
- plans_price_inr_not_null — NOT NULL price_inr
- CREATE UNIQUE INDEX plans_pkey ON public.plans USING btree (code)

## prospect_signals

Research evidence by prospect. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| prospect_id | uuid | no | — |
| signal_type | text | no | — |
| description | text | no | — |
| evidence | text | yes | — |
| evidence_url | text | yes | — |
| confidence | text | yes | — |
| observed_at | timestamp with time zone | yes | — |
| created_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- prospect_signals_confidence_check — CHECK ((confidence = ANY (ARRAY['verified'::text, 'likely'::text, 'unverified'::text])))
- prospect_signals_created_at_not_null — NOT NULL created_at
- prospect_signals_description_not_null — NOT NULL description
- prospect_signals_id_not_null — NOT NULL id
- prospect_signals_pkey — PRIMARY KEY (id)
- prospect_signals_prospect_id_not_null — NOT NULL prospect_id
- prospect_signals_prospect_id_startup_id_fkey — FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE
- prospect_signals_signal_type_check — CHECK ((signal_type = ANY (ARRAY['trigger'::text, 'buying_signal'::text, 'intent'::text])))
- prospect_signals_signal_type_not_null — NOT NULL signal_type
- prospect_signals_startup_id_not_null — NOT NULL startup_id
- CREATE UNIQUE INDEX prospect_signals_pkey ON public.prospect_signals USING btree (id)
- CREATE INDEX prospect_signals_tenant_idx ON public.prospect_signals USING btree (startup_id, prospect_id)
- CREATE INDEX signals_prospect_idx ON public.prospect_signals USING btree (prospect_id, signal_type)

## prospects

Company research and scoring. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| icp_id | uuid | yes | — |
| company | text | no | — |
| domain | text | yes | — |
| website | text | yes | — |
| industry | text | yes | — |
| location | text | yes | — |
| company_size | text | yes | — |
| description | text | yes | — |
| source | text | no | 'manual'::text |
| icp_fit_score | integer | yes | — |
| priority | text | yes | 
CASE
    WHEN (icp_fit_score IS NULL) THEN NULL::text
    WHEN (icp_fit_score >= 90) THEN 'Hot'::text
    WHEN (icp_fit_score >= 70) THEN 'High'::text
    WHEN (icp_fit_score >= 50) THEN 'Medium'::text
    ELSE 'Low'::text
END |
| score_source | text | yes | — |
| icp_evaluated | boolean | no | false |
| fit_reasons | text[] | no | '{}'::text[] |
| evaluation | jsonb | yes | — |
| pipeline_status | text | no | 'Target'::text |
| status_changed_at | timestamp with time zone | no | now() |
| why_now | text | yes | — |
| data_expires_at | timestamp with time zone | yes | — |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| client_ref | text | yes | — |
| ui | jsonb | no | '{}'::jsonb |
| sync_hash | text | yes | — |
| sort_order | bigint | no | 0 |

RLS enabled: True. Policies: [].

- prospects_company_not_null — NOT NULL company
- prospects_created_at_not_null — NOT NULL created_at
- prospects_fit_reasons_not_null — NOT NULL fit_reasons
- prospects_icp_evaluated_not_null — NOT NULL icp_evaluated
- prospects_icp_fit_score_check — CHECK (((icp_fit_score >= 0) AND (icp_fit_score <= 100)))
- prospects_icp_id_startup_id_fkey — FOREIGN KEY (icp_id, startup_id) REFERENCES icps(id, startup_id) ON DELETE SET NULL (icp_id)
- prospects_id_not_null — NOT NULL id
- prospects_id_startup_id_key — UNIQUE (id, startup_id)
- prospects_pipeline_status_not_null — NOT NULL pipeline_status
- prospects_pkey — PRIMARY KEY (id)
- prospects_sort_order_not_null — NOT NULL sort_order
- prospects_source_not_null — NOT NULL source
- prospects_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- prospects_startup_id_not_null — NOT NULL startup_id
- prospects_status_changed_at_not_null — NOT NULL status_changed_at
- prospects_ui_not_null — NOT NULL ui
- prospects_updated_at_not_null — NOT NULL updated_at
- CREATE UNIQUE INDEX prospects_client_ref_key ON public.prospects USING btree (startup_id, client_ref) WHERE (client_ref IS NOT NULL)
- CREATE UNIQUE INDEX prospects_domain_key ON public.prospects USING btree (startup_id, lower(domain)) WHERE (domain IS NOT NULL)
- CREATE INDEX prospects_expiry_idx ON public.prospects USING btree (data_expires_at)
- CREATE UNIQUE INDEX prospects_id_startup_id_key ON public.prospects USING btree (id, startup_id)
- CREATE UNIQUE INDEX prospects_pkey ON public.prospects USING btree (id)
- CREATE INDEX prospects_rank_idx ON public.prospects USING btree (startup_id, icp_fit_score DESC)
- CREATE INDEX prospects_status_idx ON public.prospects USING btree (startup_id, pipeline_status)

## startups

Tenant identity and profile. Ownership: Tenant root.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| company_name | text | no | ''::text |
| product | text | no | ''::text |
| geography | text | no | 'India'::text |
| customers | text | no | ''::text |
| sales_objective | text | no | 'Book qualified discovery conversations'::text |
| booking_url | text | yes | — |
| setup_complete | boolean | no | false |
| status | text | no | 'active'::text |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| ui | jsonb | no | '{}'::jsonb |
| industry | text | yes | — |
| custom_industry | text | yes | — |
| company_size | text | yes | — |
| country | text | yes | — |
| business_address | text | yes | — |
| website | text | yes | — |
| problem_solved | text | yes | — |
| portfolio_url | text | yes | — |
| portfolio_link_name | text | yes | — |
| sender_email | text | yes | — |
| sending_domain | text | yes | — |

RLS enabled: True. Policies: [].

- startups_booking_url_check — CHECK (((booking_url IS NULL) OR (booking_url ~* '^https://\S+$'::text)))
- startups_company_name_not_null — NOT NULL company_name
- startups_created_at_not_null — NOT NULL created_at
- startups_customers_not_null — NOT NULL customers
- startups_geography_not_null — NOT NULL geography
- startups_id_not_null — NOT NULL id
- startups_pkey — PRIMARY KEY (id)
- startups_product_not_null — NOT NULL product
- startups_sales_objective_check — CHECK ((sales_objective = 'Book qualified discovery conversations'::text))
- startups_sales_objective_not_null — NOT NULL sales_objective
- startups_setup_complete_not_null — NOT NULL setup_complete
- startups_status_check — CHECK ((status = ANY (ARRAY['active'::text, 'suspended'::text])))
- startups_status_not_null — NOT NULL status
- startups_ui_not_null — NOT NULL ui
- startups_updated_at_not_null — NOT NULL updated_at
- CREATE UNIQUE INDEX startups_pkey ON public.startups USING btree (id)

## subscriptions

Subscription periods and entitlement. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| plan_code | text | no | — |
| status | text | no | 'trialing'::text |
| started_at | timestamp with time zone | no | now() |
| ends_at | timestamp with time zone | yes | — |
| created_at | timestamp with time zone | no | now() |

RLS enabled: True. Policies: [].

- subscriptions_created_at_not_null — NOT NULL created_at
- subscriptions_id_not_null — NOT NULL id
- subscriptions_pkey — PRIMARY KEY (id)
- subscriptions_plan_code_fkey — FOREIGN KEY (plan_code) REFERENCES plans(code)
- subscriptions_plan_code_not_null — NOT NULL plan_code
- subscriptions_started_at_not_null — NOT NULL started_at
- subscriptions_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- subscriptions_startup_id_not_null — NOT NULL startup_id
- subscriptions_status_check — CHECK ((status = ANY (ARRAY['trialing'::text, 'active'::text, 'expired'::text, 'cancelled'::text])))
- subscriptions_status_not_null — NOT NULL status
- CREATE UNIQUE INDEX subscriptions_pkey ON public.subscriptions USING btree (id)
- CREATE INDEX subscriptions_startup_idx ON public.subscriptions USING btree (startup_id, status)

## usage_events

Metered units and cost. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | bigint | no | identity a |
| startup_id | uuid | no | — |
| user_id | uuid | yes | — |
| kind | text | no | — |
| units | integer | no | 1 |
| cost_inr | numeric(10,2) | yes | NULL (unknown) |
| created_at | timestamp with time zone | no | now() |
| operation_key | text | yes | NULL for historical writers |
| outcome | text | no | confirmed (legacy insert default) |

RLS enabled: True. Policies: [].

- Unique (startup_id, operation_key). New keyed operations start pending with zero units. A trigger enforces transitions and immutable known costs. See [field mapping](DB03_USAGE_FIELD_MAPPING.md).
- usage_events_created_at_not_null — NOT NULL created_at
- usage_events_id_not_null — NOT NULL id
- usage_events_kind_check — CHECK ((kind = ANY (ARRAY['ai_prospect'::text, 'dm_search'::text, 'email_draft'::text, 'ai_evaluation'::text, 'email_sent'::text, 'follow_up'::text])))
- usage_events_kind_not_null — NOT NULL kind
- usage_events_pkey — PRIMARY KEY (id)
- usage_events_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- usage_events_startup_id_not_null — NOT NULL startup_id
- usage_events_units_not_null — NOT NULL units
- usage_events_user_id_fkey — FOREIGN KEY (user_id, startup_id) REFERENCES users(id, startup_id) ON DELETE SET NULL (user_id)
- CREATE UNIQUE INDEX usage_events_pkey ON public.usage_events USING btree (id)
- CREATE INDEX usage_startup_kind_idx ON public.usage_events USING btree (startup_id, kind, created_at)

## users

Founder identities and contact profile. Ownership: startup_id.

| Column | Type | Nullable | Default or generation expression |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| startup_id | uuid | no | — |
| name | text | no | — |
| email | text | no | — |
| password_hash | text | no | — |
| role | text | no | 'owner'::text |
| last_login_at | timestamp with time zone | yes | — |
| created_at | timestamp with time zone | no | now() |
| designation | text | yes | — |
| mobile_number | text | yes | — |
| contact_email | text | yes | — |
| notification_preferences | jsonb | no | '{"campaignCompletion": true, "subscriptionReminders": true}'::jsonb |

RLS enabled: True. Policies: [].

- users_created_at_not_null — NOT NULL created_at
- users_email_not_null — NOT NULL email
- users_id_not_null — NOT NULL id
- users_name_not_null — NOT NULL name
- users_notification_preferences_not_null — NOT NULL notification_preferences
- users_password_hash_not_null — NOT NULL password_hash
- users_pkey — PRIMARY KEY (id)
- users_role_check — CHECK ((role = ANY (ARRAY['owner'::text, 'member'::text])))
- users_role_not_null — NOT NULL role
- users_startup_id_fkey — FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- users_startup_id_not_null — NOT NULL startup_id
- CREATE UNIQUE INDEX users_email_key ON public.users USING btree (lower(email))
- CREATE UNIQUE INDEX users_one_user_per_startup_key ON public.users USING btree (startup_id)
- CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id)

## Views

### founder_contacts

Referenced tables: decision_makers, prospects.

```sql
 SELECT d.startup_id,
    d.id,
    d.prospect_id AS "prospectId",
    p.company,
    p.industry,
    d.name AS person,
    d."position" AS role,
    d.email,
    p.icp_fit_score AS score,
    d.is_primary AS "isPrimary",
    d.verification
   FROM (decision_makers d
     JOIN prospects p ON (((p.startup_id = d.startup_id) AND (p.id = d.prospect_id))))
  WHERE (p.source !~~* 'Illustrative mock record%'::text);
```

### founder_pipeline_rows

Referenced tables: follow_ups, mail_messages, outreach, outreach_replies, prospects.

```sql
 SELECT c.startup_id,
    c.id,
    c.company,
    c.industry,
    c.person,
    c.score,
    c.status,
    r.intent,
    evidence.booked AS "meetingBooked",
    evidence.booking AS "bookingLinkSent",
    evidence.due AS "followUpDue",
        CASE
            WHEN evidence.booked THEN 'Meeting booked'::text
            WHEN ((r.intent = 'negative'::text) OR (lower(c.status) = ANY (ARRAY['not interested'::text, 'rejected'::text, 'do not contact'::text]))) THEN 'Not interested'::text
            WHEN evidence.booking THEN 'Booking link sent'::text
            WHEN ((r.intent = 'positive'::text) OR (lower(c.status) = 'interested'::text)) THEN 'Interested'::text
            WHEN (evidence.sent OR (r.intent IS NOT NULL) OR (lower(c.status) = 'contacted'::text)) THEN 'Contacted'::text
            ELSE 'Ready to contact'::text
        END AS stage
   FROM (((founder_prospect_cards c
     JOIN prospects p ON (((p.id = c.id) AND (p.startup_id = c.startup_id))))
     LEFT JOIN LATERAL ( SELECT rr.intent
           FROM (outreach o
             JOIN outreach_replies rr ON (((rr.startup_id = o.startup_id) AND (rr.outreach_id = o.id))))
          WHERE ((o.startup_id = c.startup_id) AND (o.prospect_id = c.id))
          ORDER BY rr.received_at DESC, rr.id
         LIMIT 1) r ON (true))
     CROSS JOIN LATERAL ( SELECT ((lower(c.status) = ANY (ARRAY['booked'::text, 'meeting booked'::text])) OR (COALESCE((p.ui ->> 'meetingBooked'::text), ''::text) = 'true'::text) OR (NULLIF((p.ui ->> 'meetingBookedAt'::text), ''::text) IS NOT NULL)) AS booked,
            ((lower(c.status) = ANY (ARRAY['booking link sent'::text, 'link sent'::text])) OR (COALESCE((p.ui ->> 'bookingLinkSent'::text), ''::text) = 'true'::text) OR (NULLIF((p.ui ->> 'bookingLinkSentAt'::text), ''::text) IS NOT NULL)) AS booking,
            (EXISTS ( SELECT 1
                   FROM (outreach o
                     JOIN follow_ups f ON (((f.startup_id = o.startup_id) AND (f.outreach_id = o.id))))
                  WHERE ((o.startup_id = c.startup_id) AND (o.prospect_id = c.id) AND (f.status = 'pending'::text) AND (f.due_at <= now())))) AS due,
            (EXISTS ( SELECT 1
                   FROM outreach o
                  WHERE ((o.startup_id = c.startup_id) AND (o.prospect_id = c.id) AND ((o.sent_at IS NOT NULL) OR (EXISTS ( SELECT 1
                           FROM mail_messages m
                          WHERE ((m.startup_id = o.startup_id) AND (m.outreach_id = o.id) AND (m.submission = 'SUBMITTED'::text)))))))) AS sent) evidence);
```

### founder_prospect_cards

Referenced tables: decision_makers, prospects.

```sql
 SELECT p.startup_id,
    p.id,
    p.company,
    p.industry,
    p.location,
    p.company_size AS size,
    p.domain,
    p.icp_fit_score AS score,
    COALESCE(p.priority, 'Unscored'::text) AS priority,
    p.pipeline_status AS status,
    p.fit_reasons[1:2] AS fit,
    p.why_now AS "whyNow",
    d.name AS person,
    d."position" AS role
   FROM (prospects p
     LEFT JOIN decision_makers d ON (((d.startup_id = p.startup_id) AND (d.prospect_id = p.id) AND d.is_primary)))
  WHERE (p.source !~~* 'Illustrative mock record%'::text);
```

## Functions

### approve_campaign_template

Referenced tables: campaign_templates, plans, subscriptions, users.

```sql
CREATE OR REPLACE FUNCTION public.approve_campaign_template(sid uuid, founder uuid, title text, content text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare s subscriptions; template uuid; cycle_start timestamptz; cap int;
begin
 perform pg_advisory_xact_lock(hashtextextended(sid::text,2));
 select * into s from subscriptions where startup_id=sid order by created_at desc limit 1;
 if s.id is null or s.status not in ('active','trialing') or s.ends_at<=now()
 or not exists(select from users where id=founder and startup_id=sid) then raise exception 'search no longer eligible'; end if;
 cycle_start:=billing_cycle_start(s.started_at,now());
 select id into template from campaign_templates where startup_id=sid and cycle=cycle_start and subject=title and body=content;
 if template is not null then return template; end if;
 select monthly_template_approvals into strict cap from plans where code=s.plan_code;
 if (select count(*) from campaign_templates where startup_id=sid and cycle=cycle_start)>=cap then raise exception 'allowance exhausted'; end if;
 insert into campaign_templates(startup_id,founder_id,cycle,subject,body) values(sid,founder,cycle_start,title,content) returning id into template;
 return template;
end $function$

```

### billing_cycle_start

Referenced tables: See definition for indirect dependencies.

```sql
CREATE OR REPLACE FUNCTION public.billing_cycle_start(anchor_at timestamp with time zone, at_time timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE
 SET "TimeZone" TO 'UTC'
AS $function$
  with m as (select (extract(year from at_time)::int-extract(year from anchor_at)::int)*12
    +extract(month from at_time)::int-extract(month from anchor_at)::int as n)
  select anchor_at + make_interval(months => n - (anchor_at + make_interval(months=>n) > at_time)::int) from m
$function$

```

### bluecode_schema_version

Referenced tables: See definition for indirect dependencies.

```sql
CREATE OR REPLACE FUNCTION public.bluecode_schema_version()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select 10 $function$

```

### claim_campaign_delivery

Referenced tables: campaign_deliveries, campaign_senders, campaign_templates, decision_makers, hunter_allowances, hunter_suppressions, icps, outreach, plans, prospect_signals, prospects, startups, subscriptions.

```sql
CREATE OR REPLACE FUNCTION public.claim_campaign_delivery()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare x record; job uuid;
begin
 perform pg_advisory_xact_lock(77132019);
 for x in
 select p.id prospect_id,p.startup_id,p.company,d.email,d.name,t.id template_id,t.subject,t.body,
   ev.description evidence,ev.evidence_url,sender.address, billing_cycle_start(s.started_at,now()) cycle_start,pl.max_initial_emails
 from prospects p
 join startups st on st.id=p.startup_id and st.status='active'
 join campaign_senders sender on sender.startup_id=p.startup_id
 join lateral (select * from subscriptions where startup_id=p.startup_id order by created_at desc limit 1) s on true
 join plans pl on pl.code=s.plan_code
 join lateral (select * from campaign_templates where startup_id=p.startup_id and cycle=billing_cycle_start(s.started_at,now())
   order by approved_at desc limit 1) t on true
 join decision_makers d on d.prospect_id=p.id and d.is_primary and d.provenance='Hunter'
 join lateral (select description,evidence_url from prospect_signals where prospect_id=p.id and confidence='verified'
   and evidence_url like 'https://%' order by observed_at desc nulls last limit 1) ev on true
 where s.status in ('active','trialing') and (s.ends_at is null or s.ends_at>now()) and p.icp_fit_score>=70
 and exists(select from icps where id=p.icp_id and is_approved)
 and p.data_expires_at>now() and d.data_expires_at>now() and d.verification='valid' and d.email is not null
 and not exists(select from hunter_suppressions where domain=p.domain)
 and not exists(select from outreach where prospect_id=p.id and status in ('sent','replied','closed'))
 and not exists(select from hunter_allowances a where a.startup_id=p.startup_id and a.kind='initial_email' and a.item_hash=md5(lower(d.email)))
 and (select count(*) from hunter_allowances a where a.startup_id=p.startup_id and a.kind='initial_email' and a.cycle=t.cycle)<pl.max_initial_emails
 order by t.approved_at,p.id limit 1
 loop
   perform hunter_charge(x.startup_id,x.cycle_start,'initial_email',lower(x.email),x.max_initial_emails);
   insert into campaign_deliveries(template_id,prospect_id) values(x.template_id,x.prospect_id) returning id into job;
   return to_jsonb(x)||jsonb_build_object('id',job);
 end loop;
 return null;
end $function$

```

### claim_due_followup

Referenced tables: followup_sequences.

```sql
CREATE OR REPLACE FUNCTION public.claim_due_followup()
 RETURNS SETOF followup_sequences
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
 with candidate as (
 select id from followup_sequences where status in ('new','waiting','due') and next_at<=now()
 and (retry_at is null or retry_at<=now()) and (lease_until is null or lease_until<=now())
 order by next_at,id limit 1 for update skip locked
 )
 update followup_sequences s set lease_id=gen_random_uuid(), lease_until=now()+interval '3 minutes'
 from candidate where s.id=candidate.id returning s.*
$function$

```

### claim_gmail_thread

Referenced tables: mail_messages, mailbox_connections, startups.

```sql
CREATE OR REPLACE FUNCTION public.claim_gmail_thread()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with due as (
    select m.id from mail_messages m
    join mailbox_connections c on c.startup_id=m.startup_id and c.provider='google' and c.connected and c.email=m.sender
    join startups s on s.id=m.startup_id and s.status='active'
    where m.thread_id is not null and m.next_check_at <= now() and m.created_at >= now() - interval '30 days'
    order by m.next_check_at, m.id limit 1 for update of m skip locked
  ), leased as (
    update mail_messages m set next_check_at=now()+interval '15 minutes' from due where m.id=due.id returning m.*
  ) select to_jsonb(leased) from leased
$function$

```

### followup_history

Referenced tables: See definition for indirect dependencies.

```sql
CREATE OR REPLACE FUNCTION public.followup_history()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
 if tg_op='INSERT' or (old.status,old.stage,old.approved) is distinct from (new.status,new.stage,new.approved) then
  new.history := new.history || jsonb_build_array(jsonb_build_object('at',now(),'status',new.status,'stage',new.stage,'approved',new.approved));
 end if;
 return new;
end $function$

```

### founder_contact_counts

Referenced tables: See definition for indirect dependencies.

```sql
CREATE OR REPLACE FUNCTION public.founder_contact_counts(p_startup uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('total',count(*),'primaryContacts',count(*) filter(where "isPrimary"),
    'verified',count(*) filter(where lower(verification) in ('valid','verified')))
  from founder_contacts where startup_id=p_startup
$function$

```

### founder_counts

Referenced tables: outreach, prospects.

```sql
CREATE OR REPLACE FUNCTION public.founder_counts(p_startup uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('total',count(*),'qualified',count(*) filter(where score>=70),
    'hot',count(*) filter(where priority='Hot'),
    'high',count(*) filter(where priority='High'),
    'medium',count(*) filter(where priority='Medium'),
    'low',count(*) filter(where priority='Low'),
    'unscored',count(*) filter(where priority='Unscored'),
    'contactedStage',count(*) filter(where status in ('Contacted','Interested','Meeting requested','Meeting booked') or status ilike '%follow-up%'),
    'followUpStage',count(*) filter(where status ilike '%follow-up%'),
    'withDraft',(select count(distinct o.prospect_id) from outreach o join prospects p on p.startup_id=o.startup_id and p.id=o.prospect_id
    where o.startup_id=p_startup and p.source not ilike 'Illustrative mock record%'))
  from founder_prospect_cards where startup_id=p_startup
$function$

```

### founder_pipeline_counts

Referenced tables: See definition for indirect dependencies.

```sql
CREATE OR REPLACE FUNCTION public.founder_pipeline_counts(p_startup uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('positiveReplies',count(*) filter(where intent='positive'),
    'bookingLinksSent',count(*) filter(where "bookingLinkSent"),'meetingsBooked',count(*) filter(where "meetingBooked"),
    'followUpsNeeded',count(*) filter(where "followUpDue"),'stages',jsonb_build_object(
    'Ready to contact',count(*) filter(where stage='Ready to contact'),
    'Contacted',count(*) filter(where stage='Contacted'),
    'Interested',count(*) filter(where stage='Interested'),
    'Booking link sent',count(*) filter(where stage='Booking link sent'),
    'Meeting booked',count(*) filter(where stage='Meeting booked'),
    'Not interested',count(*) filter(where stage='Not interested')))
  from founder_pipeline_rows where startup_id=p_startup
$function$

```

### founder_profile_compat

Referenced tables: See definition for indirect dependencies.

```sql
CREATE OR REPLACE FUNCTION public.founder_profile_compat()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  profile jsonb := coalesce(new.ui->'profile','{}'::jsonb);
  previous jsonb := coalesce(old.ui->'profile','{}'::jsonb);
  mapping jsonb := '{"industry":"industry","customIndustry":"custom_industry","companySize":"company_size","country":"country","businessAddress":"business_address","website":"website","problemSolved":"problem_solved","portfolioUrl":"portfolio_url","portfolioLinkName":"portfolio_link_name","senderEmail":"sender_email","sendingDomain":"sending_domain"}';
  entry record;
  changed jsonb := '{}';
begin
  for entry in select key, value from jsonb_each_text(mapping) loop
    if jsonb_typeof(profile->entry.key) = 'string'
       and profile->entry.key is distinct from previous->entry.key then
      changed := changed || jsonb_build_object(entry.value, profile->entry.key);
    elsif to_jsonb(new)->entry.value is distinct from to_jsonb(old)->entry.value then
      profile := profile || jsonb_build_object(entry.key, to_jsonb(new)->entry.value);
    end if;
  end loop;
  new := jsonb_populate_record(new,changed);
  new.ui := jsonb_set(new.ui,'{profile}',profile);
  return new;
end $function$

```

### founder_report

Referenced tables: decision_makers, mail_messages, outreach, outreach_replies, prospects.

```sql
CREATE OR REPLACE FUNCTION public.founder_report(p_startup uuid, p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with p as (select id,created_at,icp_fit_score,pipeline_status,status_changed_at from prospects
    where startup_id=p_startup and source not ilike 'Illustrative mock record%'),
  o as (select o.id,o.prospect_id,o.created_at,o.sent_at,o.status from outreach o join p on p.id=o.prospect_id where o.startup_id=p_startup),
  replies as (select distinct o.prospect_id,r.intent from o join outreach_replies r on r.outreach_id=o.id
    where r.startup_id=p_startup and r.received_at>=p_from and r.received_at<p_to),
  sent as (select prospect_id from o where sent_at>=p_from and sent_at<p_to union
    select o.prospect_id from o join mail_messages m on m.outreach_id=o.id and m.startup_id=p_startup
    where m.submission='SUBMITTED' and m.created_at>=p_from and m.created_at<p_to)
  select jsonb_build_object(
    'total',count(*) filter(where created_at>=p_from and created_at<p_to),
    'qualified',count(*) filter(where created_at>=p_from and created_at<p_to and icp_fit_score>=70),
    'drafts',(select count(*) from o where created_at>=p_from and created_at<p_to),
    'queued',(select count(*) from o where created_at>=p_from and created_at<p_to and lower(status) in ('queued','scheduled','approved')),
    'decisionMakers',(select count(*) from decision_makers d join p on p.id=d.prospect_id where d.startup_id=p_startup and d.created_at>=p_from and d.created_at<p_to),
    'contacted',(select count(*) from sent),'replies',(select count(distinct prospect_id) from replies),
    'positive',(select count(*) from replies where intent='positive'),
    'neutral',(select count(*) from replies where intent='neutral'),
    'negative',(select count(*) from replies where intent='negative'),
    'booked',count(*) filter(where lower(pipeline_status)='meeting booked' and status_changed_at>=p_from and status_changed_at<p_to),
    'requested',count(*) filter(where lower(pipeline_status) in ('meeting requested','meeting booked') and status_changed_at>=p_from and status_changed_at<p_to))
  from p
$function$

```

### founder_save_profile

Referenced tables: documents, startups, users.

```sql
CREATE OR REPLACE FUNCTION public.founder_save_profile(p_startup uuid, p_user uuid, p_account jsonb, p_company jsonb, p_preferences jsonb, p_documents jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  change jsonb;
  doc jsonb;
  existing uuid;
begin
  perform 1 from startups where id=p_startup for update;
  perform 1 from users where id=p_user and startup_id=p_startup;
  if not found then raise no_data_found; end if;
  if p_company <> '{}' then
    update startups set
      company_name = case when p_company ? 'companyName' then p_company->>'companyName' else company_name end,
      industry = case when p_company ? 'industry' then p_company->>'industry' else industry end,
      custom_industry = case when p_company ? 'customIndustry' then p_company->>'customIndustry' else custom_industry end,
      company_size = case when p_company ? 'companySize' then p_company->>'companySize' else company_size end,
      country = case when p_company ? 'country' then p_company->>'country' else country end,
      business_address = case when p_company ? 'businessAddress' then p_company->>'businessAddress' else business_address end,
      website = case when p_company ? 'website' then p_company->>'website' else website end,
      product = case when p_company ? 'product' then p_company->>'product' else product end,
      problem_solved = case when p_company ? 'problemSolved' then p_company->>'problemSolved' else problem_solved end,
      customers = case when p_company ? 'customers' then p_company->>'customers' else customers end,
      geography = case when p_company ? 'geography' then p_company->>'geography' else geography end,
      portfolio_url = case when p_company ? 'portfolioUrl' then p_company->>'portfolioUrl' else portfolio_url end,
      portfolio_link_name = case when p_company ? 'portfolioLinkName' then p_company->>'portfolioLinkName' else portfolio_link_name end,
      sender_email = case when p_company ? 'senderEmail' then p_company->>'senderEmail' else sender_email end,
      sending_domain = case when p_company ? 'sendingDomain' then p_company->>'sendingDomain' else sending_domain end,
      booking_url = case when p_company ? 'bookingUrl' then p_company->>'bookingUrl' else booking_url end,
      setup_complete = coalesce((p_company->>'setupComplete')::boolean,setup_complete)
    where id=p_startup;
  end if;
  if p_account <> '{}' or p_preferences <> '{}' then
    update users set
      name = coalesce(p_account->>'name',name),
      designation = coalesce(p_account->>'designation',designation),
      mobile_number = coalesce(p_account->>'mobileNumber',mobile_number),
      contact_email = coalesce(p_account->>'contactEmail',contact_email),
      notification_preferences = notification_preferences || p_preferences
    where id=p_user and startup_id=p_startup;
  end if;
  for change in select value from jsonb_array_elements(p_documents) loop
    doc := change->'document';
    if change->>'op' = 'add' then
      insert into documents(startup_id,client_ref,name,category,mime_type,size_bytes,content_data)
      values(p_startup,doc->>'id',doc->>'name',doc->>'category',doc->>'type',(doc->>'size')::int,doc->>'dataUrl')
      on conflict(startup_id,client_ref) do nothing;
      if not found and not exists(select 1 from documents where startup_id=p_startup and client_ref=doc->>'id'
        and content_data=doc->>'dataUrl' and name=doc->>'name' and category=doc->>'category' and mime_type=doc->>'type') then
        raise unique_violation;
      end if;
    else
      existing := (change->>'id')::uuid;
      if change->>'op'='remove' then
        delete from documents where id=existing and startup_id=p_startup;
      elsif change->>'op'='replace' then
        update documents set name=doc->>'name',category=doc->>'category',mime_type=doc->>'type',
          size_bytes=(doc->>'size')::int,content_data=doc->>'dataUrl', uploaded_at=now()
        where id=existing and startup_id=p_startup;
        if not found then raise no_data_found; end if;
      else raise invalid_parameter_value; end if;
    end if;
  end loop;
  if jsonb_array_length(p_documents)>0 and exists (
    select 1 from documents where startup_id=p_startup having count(*)>10 or sum(size_bytes)>1572864
  ) then raise exception using errcode='22023', message='Document limit exceeded'; end if;
end $function$

```

### founder_usage

Referenced tables: usage_events.

```sql
CREATE OR REPLACE FUNCTION public.founder_usage(p_startup uuid, p_since timestamp with time zone, p_until timestamp with time zone)
 RETURNS TABLE(kind text, units bigint, cost numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select u.kind,sum(u.units),sum(u.cost_inr) from usage_events u
  where u.startup_id=p_startup and u.created_at>=p_since and (p_until is null or u.created_at<p_until)
  group by u.kind
$function$

```

### hunter_charge

Referenced tables: hunter_allowances.

```sql
CREATE OR REPLACE FUNCTION public.hunter_charge(sid uuid, period_start timestamp with time zone, metric text, item text, allowance integer)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  insert into hunter_allowances values(sid,period_start,metric,md5(item)) on conflict do nothing;
  if found and (select count(*) from hunter_allowances where startup_id=sid and cycle=period_start and kind=metric)>allowance
  then raise exception 'allowance exhausted'; end if;
end $function$

```

### hunter_save

Referenced tables: decision_makers, hunter_suppressions, icps, plans, prospects, subscriptions.

```sql
CREATE OR REPLACE FUNCTION public.hunter_save(p_sid uuid, p_icp uuid, p_company jsonb, p_contact jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
 d text:=lower(p_company->>'domain'); s subscriptions; plan plans; p prospects;
 cycle_start timestamptz; score int:=(p_company->>'score')::int;
begin
 perform pg_advisory_xact_lock(hashtextextended(d,1));
 perform pg_advisory_xact_lock(hashtextextended(p_sid::text,2));
 if exists(select 1 from hunter_suppressions where domain=d) then return null; end if;
 select * into s from subscriptions where startup_id=p_sid order by created_at desc limit 1;
 if s.id is null or s.status not in ('active','trialing') or s.ends_at<=now()
 or not exists(select from icps where id=p_icp and startup_id=p_sid and is_approved)
 then raise exception 'search no longer eligible'; end if;
 select * into strict plan from plans where code=s.plan_code;
 cycle_start:=billing_cycle_start(s.started_at,now());
 select * into p from prospects where startup_id=p_sid and lower(domain)=d;
 if p.id is not null and lower(p.source)<>'hunter' then
   if p_contact is not null then return null; end if;
   return to_jsonb(p);
 end if;
 if p.id is null then
   perform hunter_charge(p_sid,cycle_start,'prospect',d,plan.max_prospects);
   insert into prospects(startup_id,company,domain,source) values(p_sid,p_company->>'company',d,'Hunter') returning * into p;
 end if;
 if score>=70 then perform hunter_charge(p_sid,cycle_start,'lead',d,plan.max_qualified_leads); end if;
 if p.data_expires_at>now() and p.icp_fit_score>0 and score=0 and p.icp_id=p_icp and p_contact is null then return to_jsonb(p); end if;
 update prospects set industry=nullif(p_company->>'industry',''),location=nullif(p_company->>'country',''),
   company_size=nullif(p_company->>'size',''),icp_id=p_icp,website='https://'||d,
   icp_fit_score=score,fit_reasons=array(select jsonb_array_elements_text(p_company->'fit')),
   icp_evaluated=true,score_source='hunter-icp',data_expires_at=now()+interval '30 days'
 where id=p.id returning * into p;
 if p_contact is not null then
   if score<70 then raise exception 'search no longer eligible'; end if;
   if exists(select from decision_makers where prospect_id=p.id and provenance is distinct from 'Hunter'
      and (is_primary or lower(email)=lower(p_contact->>'email'))) then return null; end if;
   perform hunter_charge(p_sid,cycle_start,'contact',d,plan.max_dm_searches);
   update decision_makers set is_primary=false where prospect_id=p.id and provenance='Hunter'
     and is_primary and lower(email) is distinct from lower(p_contact->>'email');
   insert into decision_makers(startup_id,prospect_id,name,position,email,confidence,verification,provenance,is_primary,is_decision_maker,data_expires_at)
   values(p_sid,p.id,p_contact->>'name',p_contact->>'position',lower(p_contact->>'email'),(p_contact->>'confidence')::int,
     p_contact->>'verification','Hunter',true,true,now()+interval '30 days')
   on conflict (prospect_id,lower(email)) where email is not null do update set
     name=excluded.name, position=excluded.position, confidence=excluded.confidence,
     verification=excluded.verification, is_primary=true, is_decision_maker=true,
     data_expires_at=excluded.data_expires_at;
 end if;
 return to_jsonb(p);
end $function$

```

### hunter_suppress

Referenced tables: hunter_suppressions, prospects.

```sql
CREATE OR REPLACE FUNCTION public.hunter_suppress(p_domain text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
 perform pg_advisory_xact_lock(hashtextextended(lower(p_domain),1));
 insert into hunter_suppressions values(lower(p_domain)) on conflict do nothing;
 delete from prospects where lower(domain)=lower(p_domain) and lower(source)='hunter';
end $function$

```

### purge_expired_provider_data

Referenced tables: decision_makers, prospects.

```sql
CREATE OR REPLACE FUNCTION public.purge_expired_provider_data()
 RETURNS void
 LANGUAGE plpgsql
AS $function$
begin
  delete from decision_makers
    where lower(coalesce(provenance, '')) = 'hunter'
      and data_expires_at is not null and data_expires_at < now();
  delete from prospects
    where lower(coalesce(source, '')) = 'hunter'
      and data_expires_at is not null and data_expires_at < now();
end;
$function$

```

### queue_gmail_followup

Referenced tables: follow_ups, followup_sequences, mail_messages, outreach, outreach_replies, prospects.

```sql
CREATE OR REPLACE FUNCTION public.queue_gmail_followup(mid uuid, submitted timestamp with time zone)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
 insert into followup_sequences(startup_id,outreach_id,original_id,original_sent_at,next_at,first_body,final_body)
 select m.startup_id,o.id,m.id,submitted,submitted,
 'Hello, I wanted to follow up on my earlier email about ' || p.company || '. Would a brief conversation be useful?',
 'Hello, one final follow-up on my earlier note about ' || p.company || '. If the timing is not right, I will leave it here. Thank you for your time.'
 from mail_messages m join outreach o on o.id=m.outreach_id and o.startup_id=m.startup_id
 join prospects p on p.id=o.prospect_id
 where m.id=mid and m.submission='SUBMITTED' and m.thread_id is not null and m.gmail_id is not null and m.request_key='outreach:'||o.id
 and not exists(select from follow_ups f where f.outreach_id=o.id and f.status in ('sent','recorded','cancelled'))
 and not exists(select from outreach_replies r where r.outreach_id=o.id)
 on conflict(outreach_id) do nothing
$function$

```

### queue_submitted_outreach

Referenced tables: See definition for indirect dependencies.

```sql
CREATE OR REPLACE FUNCTION public.queue_submitted_outreach()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin perform public.queue_gmail_followup(new.id,now()); return new; end $function$

```

### register_startup_user

Referenced tables: legal_acceptances, mailbox_connections, startups, subscriptions, users.

```sql
CREATE OR REPLACE FUNCTION public.register_startup_user(p_name text, p_email text, p_password_hash text, p_trial_ends_at timestamp with time zone, p_legal_consents jsonb DEFAULT '[]'::jsonb, p_ip text DEFAULT NULL::text, p_user_agent text DEFAULT NULL::text)
 RETURNS SETOF users
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_startup_id uuid;
  v_user users%rowtype;
  v_session_id uuid := gen_random_uuid();
  v_count integer;
begin
  if jsonb_typeof(coalesce(p_legal_consents, '[]'::jsonb)) <> 'array' then
    raise exception 'Legal consents must be an array' using errcode = '22023';
  end if;

  select count(distinct consent->>'documentId') into v_count
  from jsonb_array_elements(coalesce(p_legal_consents, '[]'::jsonb)) as items(consent)
  where consent->>'accepted' = 'true'
    and consent->>'version' = 'demo-2026-11-06'
    and consent->>'documentId' in ('terms', 'privacy', 'ai', 'email');
  if jsonb_array_length(coalesce(p_legal_consents, '[]'::jsonb)) not in (0, 4)
     or (jsonb_array_length(coalesce(p_legal_consents, '[]'::jsonb)) = 4 and v_count <> 4) then
    raise exception 'All current legal agreements must be accepted' using errcode = '22023';
  end if;

  insert into startups default values returning id into v_startup_id;

  insert into users (startup_id, name, email, password_hash, role)
  values (v_startup_id, trim(p_name), lower(trim(p_email)), p_password_hash, 'owner')
  returning * into v_user;

  insert into subscriptions (startup_id, plan_code, status, ends_at)
  values (v_startup_id, 'trial', 'trialing', p_trial_ends_at);

  insert into mailbox_connections (startup_id, provider)
  values (v_startup_id, 'google'), (v_startup_id, 'microsoft');

  if jsonb_array_length(coalesce(p_legal_consents, '[]'::jsonb)) = 4 then
    insert into legal_acceptances (
      startup_id, user_id, document_id, document_title, document_version,
      accepted, opened_at, read_at, accepted_at, ip, user_agent, session_id
    )
    select v_startup_id, v_user.id, consent->>'documentId',
      left(coalesce(consent->>'documentTitle', consent->>'documentId'), 200),
      consent->>'version', true,
      nullif(consent->>'openedAt', '')::timestamptz,
      nullif(consent->>'readAt', '')::timestamptz,
      now(), nullif(p_ip, '')::inet, left(p_user_agent, 1000), v_session_id
    from jsonb_array_elements(p_legal_consents) as items(consent);
  end if;

  return next v_user;
  return;
end;
$function$

```

### reserve_followup_message

Referenced tables: followup_sequences, mail_messages.

```sql
CREATE OR REPLACE FUNCTION public.reserve_followup_message(sequence_id uuid, lease uuid, payload jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare job followup_sequences;
begin
 select * into strict job from followup_sequences where id=sequence_id and lease_id=lease
 and lease_until>now() and approved and status in ('waiting','due') and stage in (1,2) for update;
 if payload->>'request_key' <> 'followup:'||job.outreach_id||':'||job.stage then
   raise exception 'Follow-up stage changed'; end if;
 insert into mail_messages(id,startup_id,outreach_id,request_key,tracking_token,sender,recipient,subject,links)
 values((payload->>'id')::uuid,job.startup_id,job.outreach_id,payload->>'request_key',
 (payload->>'tracking_token')::uuid,payload->>'sender',payload->>'recipient',payload->>'subject',payload->'links');
end $function$

```

### set_updated_at

Referenced tables: See definition for indirect dependencies.

```sql
CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin new.updated_at = now(); return new; end $function$

```

### stop_followup_observation

Referenced tables: followup_sequences, mail_messages.

```sql
CREATE OR REPLACE FUNCTION public.stop_followup_observation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
 update public.followup_sequences s set status=case when new.kind='REPLIED' then 'replied' else 'cancelled' end,
 next_at=null,lease_id=null,lease_until=null,last_error=null
 from public.mail_messages m where m.id=new.message_id and s.outreach_id=m.outreach_id
 and s.status in ('new','waiting','due','paused');
 return new;
end $function$

```

## Triggers

### trg_startups_upd

Referenced tables: startups.

```sql
CREATE TRIGGER trg_startups_upd BEFORE UPDATE ON public.startups FOR EACH ROW EXECUTE FUNCTION set_updated_at()
```

### trg_icps_upd

Referenced tables: icps.

```sql
CREATE TRIGGER trg_icps_upd BEFORE UPDATE ON public.icps FOR EACH ROW EXECUTE FUNCTION set_updated_at()
```

### trg_prospects_upd

Referenced tables: prospects.

```sql
CREATE TRIGGER trg_prospects_upd BEFORE UPDATE ON public.prospects FOR EACH ROW EXECUTE FUNCTION set_updated_at()
```

### trg_outreach_upd

Referenced tables: outreach.

```sql
CREATE TRIGGER trg_outreach_upd BEFORE UPDATE ON public.outreach FOR EACH ROW EXECUTE FUNCTION set_updated_at()
```

### trg_documents_upd

Referenced tables: documents.

```sql
CREATE TRIGGER trg_documents_upd BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION set_updated_at()
```

### admin_users_set_updated_at

Referenced tables: admin_users.

```sql
CREATE TRIGGER admin_users_set_updated_at BEFORE UPDATE ON public.admin_users FOR EACH ROW EXECUTE FUNCTION set_updated_at()
```

### followup_history

Referenced tables: followup_sequences.

```sql
CREATE TRIGGER followup_history BEFORE INSERT OR UPDATE ON public.followup_sequences FOR EACH ROW EXECUTE FUNCTION followup_history()
```

### followup_start

Referenced tables: mail_messages.

```sql
CREATE TRIGGER followup_start AFTER UPDATE OF submission ON public.mail_messages FOR EACH ROW WHEN (((new.submission = 'SUBMITTED'::text) AND (old.submission <> new.submission))) EXECUTE FUNCTION queue_submitted_outreach()
```

### followup_stop

Referenced tables: mail_observations.

```sql
CREATE TRIGGER followup_stop AFTER INSERT ON public.mail_observations FOR EACH ROW WHEN ((new.kind = ANY (ARRAY['REPLIED'::text, 'BOUNCED'::text, 'ADDRESS_NOT_FOUND'::text]))) EXECUTE FUNCTION stop_followup_observation()
```

### founder_profile_sync

Referenced tables: startups.

```sql
CREATE TRIGGER founder_profile_sync BEFORE UPDATE OF ui, industry, custom_industry, company_size, country, business_address, website, problem_solved, portfolio_url, portfolio_link_name, sender_email, sending_domain ON public.startups FOR EACH ROW EXECUTE FUNCTION founder_profile_compat()
```

The [corrected public DDL](evidence/corrected/public-ddl.sql) records final grants and function configuration. The sole catalog delta is the retention function ACL and search path.
