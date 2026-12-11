# Database inventory

31 physical public tables from disposable PostgreSQL after ordered migration replay. The catalog records deployed types, nullability, physical constraints, indexes and policies for each table. Named source references below are static evidence. Dynamic SQL and RPC callers can add indirect consumers.

## activities

Founder-visible activity feed. Ownership: startup_id.

Columns: id bigint, startup_id uuid, user_id uuid, title text, detail text, kind text, prospect_id uuid, created_at timestamp with time zone, client_ref text.

Constraints: NOT NULL created_at • NOT NULL detail • NOT NULL id • NOT NULL kind • PRIMARY KEY (id) • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • NOT NULL title • FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL.

Indexes: activities_client_ref_key, activities_feed_idx, activities_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/docs-openapi.js, backend/src/bootstrap/startupLogger.js, backend/src/shared/helpers.js, backend/src/modules/founder/reads.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/services/demoSeed.js, backend/src/modules/dashboard/routes/index.js, backend/src/modules/admin/services/overview.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## admin_audit_events

Administrative action history. Ownership: Administrative or shared scope.

Columns: id bigint, admin_user_id uuid, action text, resource_type text, resource_id text, details jsonb, ip inet, user_agent text, created_at timestamp with time zone.

Constraints: NOT NULL action • FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE SET NULL • NOT NULL created_at • NOT NULL details • NOT NULL id • PRIMARY KEY (id).

Indexes: admin_audit_events_created_idx, admin_audit_events_pkey, admin_audit_events_user_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/app.js, backend/src/modules/admin/services/overview.js, backend/src/core/middleware/adminAuth.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## admin_mock_datasets

Admin preview datasets. Ownership: Administrative or shared scope.

Columns: dataset_key text, payload jsonb, updated_at timestamp with time zone.

Constraints: NOT NULL dataset_key • NOT NULL payload • PRIMARY KEY (dataset_key) • NOT NULL updated_at.

Indexes: admin_mock_datasets_pkey. RLS enabled: True. Policies: None.

Backend references: See SQL functions and migrations for indirect access.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## admin_sessions

Administrative sign-in sessions. Ownership: Administrative or shared scope.

Columns: id uuid, admin_user_id uuid, token_version integer, expires_at timestamp with time zone, revoked_at timestamp with time zone, ip inet, user_agent text, created_at timestamp with time zone.

Constraints: FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE CASCADE • NOT NULL admin_user_id • NOT NULL created_at • NOT NULL expires_at • NOT NULL id • PRIMARY KEY (id) • NOT NULL token_version.

Indexes: admin_sessions_pkey, admin_sessions_user_expiry_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/app.js, backend/src/modules/admin/routes/auth.js, backend/src/core/middleware/adminAuth.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## admin_users

Admin identities. Ownership: Administrative or shared scope.

Columns: id uuid, name text, email text, password_hash text, role text, is_active boolean, token_version integer, last_login_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone.

Constraints: NOT NULL created_at • NOT NULL email • NOT NULL id • NOT NULL is_active • NOT NULL name • NOT NULL password_hash • PRIMARY KEY (id) • CHECK ((role = 'super_admin'::text)) • NOT NULL role • NOT NULL token_version • NOT NULL updated_at.

Indexes: admin_users_email_key, admin_users_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/app.js, backend/src/modules/admin/routes/auth.js, backend/src/modules/admin/services/seedSuperAdmin.js, backend/src/core/middleware/adminAuth.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## audit_events

Backend operational audit trail. Ownership: startup_id.

Columns: id bigint, startup_id uuid, user_id uuid, action text, meta jsonb, created_at timestamp with time zone.

Constraints: NOT NULL action • NOT NULL created_at • NOT NULL id • NOT NULL meta • PRIMARY KEY (id) • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE SET NULL • FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL.

Indexes: audit_events_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/admin/services/overview.js, backend/src/infrastructure/database/supabase.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## campaign_deliveries

Campaign delivery jobs. Ownership: Inherited through template and prospect.

Columns: id uuid, template_id uuid, prospect_id uuid, created_at timestamp with time zone, status text, provider_id text.

Constraints: NOT NULL created_at • NOT NULL id • PRIMARY KEY (id) • FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE CASCADE • NOT NULL prospect_id • NOT NULL status • FOREIGN KEY (template_id) REFERENCES campaign_templates(id) ON DELETE CASCADE • NOT NULL template_id • UNIQUE (template_id, prospect_id).

Indexes: campaign_deliveries_pkey, campaign_deliveries_template_id_prospect_id_key. RLS enabled: True. Policies: None.

Backend references: See SQL functions and migrations for indirect access.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## campaign_senders

Authorized campaign sender. Ownership: startup_id.

Columns: startup_id uuid, address text.

Constraints: NOT NULL address • PRIMARY KEY (startup_id) • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id.

Indexes: campaign_senders_pkey. RLS enabled: True. Policies: None.

Backend references: See SQL functions and migrations for indirect access.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## campaign_templates

Scheduled campaign content. Ownership: startup_id.

Columns: id uuid, startup_id uuid, founder_id uuid, cycle timestamp with time zone, subject text, body text, approved_at timestamp with time zone.

Constraints: NOT NULL approved_at • NOT NULL body • NOT NULL cycle • FOREIGN KEY (founder_id) REFERENCES users(id) • NOT NULL founder_id • NOT NULL id • PRIMARY KEY (id) • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • NOT NULL subject.

Indexes: campaign_templates_pkey. RLS enabled: True. Policies: None.

Backend references: See SQL functions and migrations for indirect access.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## decision_makers

Researched prospect contacts. Ownership: startup_id.

Columns: id uuid, startup_id uuid, prospect_id uuid, first_name text, last_name text, name text, email text, position text, department text, seniority text, is_decision_maker boolean, is_primary boolean, confidence integer, verification text, provenance text, sources jsonb, data_expires_at timestamp with time zone, created_at timestamp with time zone.

Constraints: CHECK (((confidence >= 0) AND (confidence <= 100))) • NOT NULL created_at • NOT NULL id • UNIQUE (id, startup_id) • NOT NULL is_decision_maker • NOT NULL is_primary • NOT NULL name • PRIMARY KEY (id) • NOT NULL prospect_id • FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE • NOT NULL sources • NOT NULL startup_id.

Indexes: decision_makers_id_startup_id_key, decision_makers_pkey, decision_makers_tenant_idx, dm_email_key, dm_one_primary_idx, dm_prospect_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/followups/fields.js, backend/src/modules/followups/worker.js, backend/src/modules/founder/reads.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/services/demoSeed.js, backend/src/modules/workspace/shared/workspaceMap.js, backend/src/modules/prospects/routes/index.js, backend/src/modules/outreach/routes/index.js, backend/src/modules/outreach/services/delivery.js, backend/src/modules/admin/services/overview.js.

Retention: Observe provider expiration and scheduled purge rules. Cleanup decision: retain.

## documents

Startup attachments and content. Ownership: startup_id.

Columns: id uuid, startup_id uuid, client_ref text, name text, category text, mime_type text, size_bytes bigint, content_data text, uploaded_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone.

Constraints: NOT NULL category • NOT NULL client_ref • NOT NULL content_data • NOT NULL created_at • NOT NULL id • NOT NULL mime_type • NOT NULL name • PRIMARY KEY (id) • CHECK (((size_bytes >= 0) AND (size_bytes <= 1048576))) • NOT NULL size_bytes • UNIQUE (startup_id, client_ref) • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • NOT NULL updated_at • NOT NULL uploaded_at.

Indexes: documents_pkey, documents_startup_id_client_ref_key, documents_startup_order_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/app.js, backend/src/docs-openapi.js, backend/src/modules/founder/profile.js, backend/src/modules/founder/routes.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/services/demoSeed.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## email_events

Outreach tracking history. Ownership: startup_id.

Columns: id bigint, startup_id uuid, outreach_id uuid, event_type text, provider_id text, occurred_at timestamp with time zone, raw jsonb.

Constraints: CHECK ((event_type = ANY (ARRAY['sent'::text, 'delivered'::text, 'open'::text, 'click'::text, 'bounce'::text, 'complaint'::text, 'reply'::text]))) • NOT NULL event_type • NOT NULL id • NOT NULL occurred_at • NOT NULL outreach_id • FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE • PRIMARY KEY (id) • NOT NULL startup_id.

Indexes: email_events_idem_key, email_events_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/admin/services/overview.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## follow_ups

Scheduled follow-up records. Ownership: startup_id.

Columns: id uuid, startup_id uuid, outreach_id uuid, sequence_no integer, subject text, body text, status text, due_at timestamp with time zone, completed_at timestamp with time zone, created_at timestamp with time zone.

Constraints: NOT NULL created_at • NOT NULL id • NOT NULL outreach_id • UNIQUE (outreach_id, sequence_no) • FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE • PRIMARY KEY (id) • CHECK ((sequence_no = ANY (ARRAY[1, 2]))) • NOT NULL sequence_no • NOT NULL startup_id • CHECK ((status = ANY (ARRAY['pending'::text, 'recorded'::text, 'sent'::text, 'cancelled'::text]))) • NOT NULL status.

Indexes: follow_ups_outreach_id_sequence_no_key, follow_ups_pkey, followups_due_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/outreach/routes/index.js, backend/src/modules/outreach/services/delivery.js, backend/src/modules/dashboard/routes/index.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## followup_sequences

Leased follow-up workflow state. Ownership: startup_id.

Columns: id uuid, startup_id uuid, outreach_id uuid, original_id uuid, original_sent_at timestamp with time zone, stage smallint, status text, approved boolean, first_body text, final_body text, first_sent_at timestamp with time zone, second_sent_at timestamp with time zone, next_at timestamp with time zone, retry_at timestamp with time zone, lease_until timestamp with time zone, lease_id uuid, available_at timestamp with time zone, last_error text, history jsonb, review_until timestamp with time zone, parent_message_header text.

Constraints: NOT NULL approved • NOT NULL final_body • NOT NULL first_body • NOT NULL history • NOT NULL id • FOREIGN KEY (original_id) REFERENCES mail_messages(id) ON DELETE CASCADE • NOT NULL original_id • NOT NULL original_sent_at • UNIQUE (outreach_id) • NOT NULL outreach_id • FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE • PRIMARY KEY (id) • CHECK (((stage >= 1) AND (stage <= 3))) • NOT NULL stage • NOT NULL startup_id • CHECK ((status = ANY (ARRAY['new'::text, 'waiting'::text, 'due'::text, 'paused'::text, 'cancelled'::text, 'replied'::text, 'completed_no_reply'::text]))) • NOT NULL status.

Indexes: followup_sequences_deadline, followup_sequences_outreach_id_key, followup_sequences_pkey, followup_sequences_queue, followup_sequences_work. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/followups/routes.js, backend/src/modules/followups/worker.js, backend/src/modules/outreach/routes/index.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## hunter_allowances

Provider quota and deduplication. Ownership: startup_id.

Columns: startup_id uuid, cycle timestamp with time zone, kind text, item_hash text.

Constraints: NOT NULL cycle • NOT NULL item_hash • NOT NULL kind • PRIMARY KEY (startup_id, cycle, kind, item_hash) • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id.

Indexes: hunter_allowances_pkey. RLS enabled: True. Policies: None.

Backend references: See SQL functions and migrations for indirect access.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## hunter_requests

Discovery requests and outcomes. Ownership: startup_id.

Columns: id bigint, startup_id uuid, operation text, requested_at timestamp with time zone, http_status integer, reported_credits numeric.

Constraints: NOT NULL id • NOT NULL operation • PRIMARY KEY (id) • NOT NULL requested_at • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id.

Indexes: hunter_requests_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/infrastructure/providers/hunter/client.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## hunter_suppressions

Suppressed provider domains. Ownership: Administrative or shared scope.

Columns: domain text.

Constraints: NOT NULL domain • PRIMARY KEY (domain).

Indexes: hunter_suppressions_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/followups/worker.js, backend/src/modules/prospects/services/discovery.js, backend/src/modules/outreach/services/delivery.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## icps

Customer profile and approval. Ownership: startup_id.

Columns: id uuid, startup_id uuid, name text, industries text[], company_size text, geography text, roles text[], pain_points text, exclusions text, objective text, is_approved boolean, approved_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, target_company_types text.

Constraints: NOT NULL company_size • NOT NULL created_at • NOT NULL exclusions • NOT NULL geography • NOT NULL id • UNIQUE (id, startup_id) • NOT NULL industries • NOT NULL is_approved • NOT NULL name • CHECK ((objective = 'Book qualified discovery conversations'::text)) • NOT NULL objective • NOT NULL pain_points • PRIMARY KEY (id) • NOT NULL roles • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • NOT NULL updated_at.

Indexes: icps_id_startup_id_key, icps_one_active_idx, icps_pkey, icps_startup_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/founder/profile.js, backend/src/modules/founder/routes.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/services/demoSeed.js, backend/src/modules/prospects/services/discovery.js, backend/src/modules/icp/routes/index.js, backend/src/modules/admin/services/overview.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## legal_acceptances

Versioned legal consent. Ownership: startup_id.

Columns: id uuid, startup_id uuid, user_id uuid, document_id text, document_title text, document_version text, accepted boolean, opened_at timestamp with time zone, read_at timestamp with time zone, accepted_at timestamp with time zone, ip inet, user_agent text, session_id uuid, created_at timestamp with time zone.

Constraints: NOT NULL accepted_at • CHECK (accepted) • NOT NULL accepted • NOT NULL created_at • CHECK ((document_id = ANY (ARRAY['terms'::text, 'privacy'::text, 'ai'::text, 'email'::text]))) • NOT NULL document_id • NOT NULL document_title • NOT NULL document_version • NOT NULL id • PRIMARY KEY (id) • NOT NULL session_id • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • UNIQUE (user_id, document_id, document_version, session_id) • FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE • NOT NULL user_id.

Indexes: legal_acceptances_pkey, legal_acceptances_startup_idx, legal_acceptances_user_id_document_id_document_version_sess_key. RLS enabled: True. Policies: None.

Backend references: backend/src/app.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## mail_messages

Submission receipts and tracking tokens. Ownership: startup_id.

Columns: id uuid, startup_id uuid, request_key text, outreach_id uuid, sender text, recipient text, subject text, gmail_id text, thread_id text, next_check_at timestamp with time zone, tracking_token uuid, links jsonb, submission text, created_at timestamp with time zone.

Constraints: NOT NULL created_at • NOT NULL id • NOT NULL links • NOT NULL next_check_at • FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE SET NULL (outreach_id) • PRIMARY KEY (id) • NOT NULL recipient • NOT NULL request_key • NOT NULL sender • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • UNIQUE (startup_id, request_key) • NOT NULL subject • CHECK ((submission = ANY (ARRAY['SENDING'::text, 'SUBMITTED'::text, 'SEND_FAILED'::text, 'DELIVERY_UNKNOWN'::text]))) • NOT NULL submission • UNIQUE (tracking_token) • NOT NULL tracking_token.

Indexes: mail_messages_due, mail_messages_pkey, mail_messages_recent, mail_messages_startup_id_request_key_key, mail_messages_tracking_token_key. RLS enabled: True. Policies: None.

Backend references: backend/src/app.js, backend/src/modules/followups/fields.js, backend/src/modules/followups/routes.js, backend/src/modules/followups/worker.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/shared/workspaceMap.js, backend/src/modules/outreach/routes/index.js, backend/src/modules/outreach/routes/tracking.js, backend/src/modules/outreach/services/delivery.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## mail_observations

Message-level provider observations. Ownership: Inherited from mail_messages.

Columns: message_id uuid, event_key text, kind text, excerpt text, reply_header text, provider_message_id text, observed_at timestamp with time zone.

Constraints: NOT NULL event_key • CHECK ((kind = ANY (ARRAY['OPENED'::text, 'CLICKED'::text, 'REPLIED'::text, 'BOUNCED'::text, 'ADDRESS_NOT_FOUND'::text]))) • NOT NULL kind • FOREIGN KEY (message_id) REFERENCES mail_messages(id) ON DELETE CASCADE • NOT NULL message_id • NOT NULL observed_at • PRIMARY KEY (message_id, event_key).

Indexes: mail_observations_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/followups/routes.js, backend/src/modules/followups/worker.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/shared/workspaceMap.js, backend/src/modules/outreach/routes/index.js, backend/src/modules/outreach/routes/tracking.js, backend/src/modules/outreach/services/delivery.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## mailbox_connections

Tenant mailbox authorization. Ownership: startup_id.

Columns: startup_id uuid, provider text, connected boolean, email text, updated_at timestamp with time zone, gmail_refresh_cipher text.

Constraints: NOT NULL connected • PRIMARY KEY (startup_id, provider) • CHECK ((provider = ANY (ARRAY['google'::text, 'microsoft'::text]))) • NOT NULL provider • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • NOT NULL updated_at.

Indexes: mailbox_connections_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/app.js, backend/src/modules/outreach/services/delivery.js, backend/src/modules/integrations/routes/index.js, backend/src/modules/integrations/routes/mailAuth.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## outreach

Outreach drafts and message state. Ownership: startup_id.

Columns: id uuid, startup_id uuid, prospect_id uuid, decision_maker_id uuid, subject text, body text, status text, approved_at timestamp with time zone, sent_at timestamp with time zone, draft_provider text, draft_model text, draft_generated_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, client_ref text, ui jsonb, sync_hash text, sort_order bigint.

Constraints: NOT NULL body • NOT NULL created_at • FOREIGN KEY (decision_maker_id, startup_id) REFERENCES decision_makers(id, startup_id) ON DELETE SET NULL (decision_maker_id) • NOT NULL id • UNIQUE (id, startup_id) • PRIMARY KEY (id) • NOT NULL prospect_id • FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE • NOT NULL sort_order • NOT NULL startup_id • NOT NULL status • NOT NULL subject • NOT NULL ui • NOT NULL updated_at.

Indexes: outreach_client_ref_key, outreach_id_startup_id_key, outreach_pkey, outreach_prospect_idx, outreach_status_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/docs-openapi.js, backend/src/bootstrap/modules.js, backend/src/bootstrap/startupLogger.js, backend/src/modules/followups/fields.js, backend/src/modules/followups/worker.js, backend/src/modules/founder/reads.js, backend/src/modules/founder/routes.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/services/demoSeed.js, backend/src/modules/prospects/routes/index.js, backend/src/modules/outreach/routes/index.js, backend/src/modules/outreach/services/delivery.js, backend/src/modules/integrations/routes/mailAuth.js, backend/src/modules/dashboard/routes/index.js, backend/src/modules/admin/services/overview.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## outreach_replies

Recorded replies and intent. Ownership: startup_id.

Columns: id uuid, startup_id uuid, outreach_id uuid, body text, intent text, intent_reason text, intent_source text, received_at timestamp with time zone, response_subject text, response_body text, response_saved boolean, created_at timestamp with time zone, provider_message_id text.

Constraints: NOT NULL body • NOT NULL created_at • NOT NULL id • CHECK ((intent = ANY (ARRAY['positive'::text, 'neutral'::text, 'negative'::text, 'unknown'::text]))) • NOT NULL intent • NOT NULL outreach_id • FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE • PRIMARY KEY (id) • NOT NULL received_at • NOT NULL response_saved • NOT NULL startup_id.

Indexes: outreach_replies_pkey, outreach_replies_provider_message_key, replies_outreach_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/followups/routes.js, backend/src/modules/followups/worker.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/shared/workspaceMap.js, backend/src/modules/outreach/routes/index.js, backend/src/modules/outreach/services/delivery.js, backend/src/modules/admin/services/overview.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## plans

Reference subscription catalog. Ownership: Administrative or shared scope.

Columns: code text, name text, price_inr integer, max_users integer, max_icps integer, max_prospects integer, max_qualified_leads integer, max_dm_searches integer, max_initial_emails integer, max_first_follow_ups integer, max_second_follow_ups integer, max_emails integer, api_cost_cap_inr integer, duration_days integer, monthly_template_approvals integer.

Constraints: NOT NULL api_cost_cap_inr • NOT NULL code • NOT NULL max_dm_searches • NOT NULL max_emails • NOT NULL max_first_follow_ups • NOT NULL max_icps • NOT NULL max_initial_emails • NOT NULL max_prospects • NOT NULL max_qualified_leads • NOT NULL max_second_follow_ups • NOT NULL max_users • CHECK ((monthly_template_approvals >= 0)) • NOT NULL monthly_template_approvals • NOT NULL name • PRIMARY KEY (code) • NOT NULL price_inr.

Indexes: plans_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/docs-openapi.js, backend/src/modules/founder/reads.js, backend/src/modules/startup/routes/index.js, backend/src/modules/dashboard/routes/index.js, backend/src/modules/admin/services/overview.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## prospect_signals

Research evidence by prospect. Ownership: startup_id.

Columns: id uuid, startup_id uuid, prospect_id uuid, signal_type text, description text, evidence text, evidence_url text, confidence text, observed_at timestamp with time zone, created_at timestamp with time zone.

Constraints: CHECK ((confidence = ANY (ARRAY['verified'::text, 'likely'::text, 'unverified'::text]))) • NOT NULL created_at • NOT NULL description • NOT NULL id • PRIMARY KEY (id) • NOT NULL prospect_id • FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE • CHECK ((signal_type = ANY (ARRAY['trigger'::text, 'buying_signal'::text, 'intent'::text]))) • NOT NULL signal_type • NOT NULL startup_id.

Indexes: prospect_signals_pkey, prospect_signals_tenant_idx, signals_prospect_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/founder/reads.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/services/demoSeed.js, backend/src/modules/workspace/shared/workspaceMap.js, backend/src/modules/prospects/routes/index.js, backend/src/modules/admin/services/overview.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## prospects

Company research and scoring. Ownership: startup_id.

Columns: id uuid, startup_id uuid, icp_id uuid, company text, domain text, website text, industry text, location text, company_size text, description text, source text, icp_fit_score integer, priority text, score_source text, icp_evaluated boolean, fit_reasons text[], evaluation jsonb, pipeline_status text, status_changed_at timestamp with time zone, why_now text, data_expires_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, client_ref text, ui jsonb, sync_hash text, sort_order bigint.

Constraints: NOT NULL company • NOT NULL created_at • NOT NULL fit_reasons • NOT NULL icp_evaluated • CHECK (((icp_fit_score >= 0) AND (icp_fit_score <= 100))) • FOREIGN KEY (icp_id, startup_id) REFERENCES icps(id, startup_id) ON DELETE SET NULL (icp_id) • NOT NULL id • UNIQUE (id, startup_id) • NOT NULL pipeline_status • PRIMARY KEY (id) • NOT NULL sort_order • NOT NULL source • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • NOT NULL status_changed_at • NOT NULL ui • NOT NULL updated_at.

Indexes: prospects_client_ref_key, prospects_domain_key, prospects_expiry_idx, prospects_id_startup_id_key, prospects_pkey, prospects_rank_idx, prospects_status_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/docs-openapi.js, backend/src/bootstrap/modules.js, backend/src/bootstrap/startupLogger.js, backend/src/modules/followups/fields.js, backend/src/modules/followups/worker.js, backend/src/modules/founder/reads.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/services/demoSeed.js, backend/src/modules/prospects/routes/index.js, backend/src/modules/prospects/services/discovery.js, backend/src/modules/outreach/routes/index.js, backend/src/modules/outreach/services/delivery.js, backend/src/modules/integrations/routes/index.js, backend/src/modules/dashboard/routes/index.js, backend/src/modules/admin/services/overview.js.

Retention: Observe provider expiration and scheduled purge rules. Cleanup decision: retain.

## startups

Tenant identity and profile. Ownership: Tenant root.

Columns: id uuid, company_name text, product text, geography text, customers text, sales_objective text, booking_url text, setup_complete boolean, status text, created_at timestamp with time zone, updated_at timestamp with time zone, ui jsonb, industry text, custom_industry text, company_size text, country text, business_address text, website text, problem_solved text, portfolio_url text, portfolio_link_name text, sender_email text, sending_domain text.

Constraints: CHECK (((booking_url IS NULL) OR (booking_url ~* '^https://\S+$'::text))) • NOT NULL company_name • NOT NULL created_at • NOT NULL customers • NOT NULL geography • NOT NULL id • PRIMARY KEY (id) • NOT NULL product • CHECK ((sales_objective = 'Book qualified discovery conversations'::text)) • NOT NULL sales_objective • NOT NULL setup_complete • CHECK ((status = ANY (ARRAY['active'::text, 'suspended'::text]))) • NOT NULL status • NOT NULL ui • NOT NULL updated_at.

Indexes: startups_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/app.js, backend/src/docs-openapi.js, backend/src/modules/founder/profile.js, backend/src/modules/founder/routes.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/services/demoSeed.js, backend/src/modules/startup/routes/index.js, backend/src/modules/admin/routes/index.js, backend/src/modules/admin/routes/startups.js, backend/src/modules/admin/services/overview.js, backend/src/core/middleware/auth.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## subscriptions

Subscription periods and entitlement. Ownership: startup_id.

Columns: id uuid, startup_id uuid, plan_code text, status text, started_at timestamp with time zone, ends_at timestamp with time zone, created_at timestamp with time zone.

Constraints: NOT NULL created_at • NOT NULL id • PRIMARY KEY (id) • FOREIGN KEY (plan_code) REFERENCES plans(code) • NOT NULL plan_code • NOT NULL started_at • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • CHECK ((status = ANY (ARRAY['trialing'::text, 'active'::text, 'expired'::text, 'cancelled'::text]))) • NOT NULL status.

Indexes: subscriptions_pkey, subscriptions_startup_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/docs-openapi.js, backend/src/modules/founder/profile.js, backend/src/modules/founder/reads.js, backend/src/modules/startup/routes/index.js, backend/src/modules/dashboard/routes/index.js, backend/src/modules/admin/routes/startups.js, backend/src/modules/admin/services/overview.js, backend/src/core/middleware/auth.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## usage_events

Metered units and cost. Ownership: startup_id.

Columns: id bigint, startup_id uuid, user_id uuid, kind text, units integer, cost_inr numeric(10,2), created_at timestamp with time zone.

Constraints: NOT NULL cost_inr • NOT NULL created_at • NOT NULL id • CHECK ((kind = ANY (ARRAY['ai_prospect'::text, 'dm_search'::text, 'email_draft'::text, 'ai_evaluation'::text, 'email_sent'::text, 'follow_up'::text]))) • NOT NULL kind • PRIMARY KEY (id) • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id • NOT NULL units • FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL.

Indexes: usage_events_pkey, usage_startup_kind_idx. RLS enabled: True. Policies: None.

Backend references: backend/src/shared/helpers.js, backend/src/modules/admin/services/overview.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## users

Founder identities and contact profile. Ownership: startup_id.

Columns: id uuid, startup_id uuid, name text, email text, password_hash text, role text, last_login_at timestamp with time zone, created_at timestamp with time zone, designation text, mobile_number text, contact_email text, notification_preferences jsonb.

Constraints: NOT NULL created_at • NOT NULL email • NOT NULL id • NOT NULL name • NOT NULL notification_preferences • NOT NULL password_hash • PRIMARY KEY (id) • CHECK ((role = ANY (ARRAY['owner'::text, 'member'::text]))) • NOT NULL role • FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE • NOT NULL startup_id.

Indexes: users_email_key, users_one_user_per_startup_key, users_pkey. RLS enabled: True. Policies: None.

Backend references: backend/src/modules/followups/worker.js, backend/src/modules/founder/profile.js, backend/src/modules/founder/reads.js, backend/src/modules/workspace/routes/index.js, backend/src/modules/auth/routes/index.js, backend/src/modules/admin/services/overview.js, backend/src/infrastructure/providers/gmail/client.js, backend/src/core/middleware/auth.js.

Retention: No independent deletion window established in this review. Cleanup decision: retain.

## SQL and worker dependencies

The catalog includes physical keys and policy definitions. This index follows static function definitions and literal table or RPC references in the worker modules. Retention periods without a documented business rule remain open.

- **activities** — SQL functions: none identified. Worker source references: none identified directly.
- **admin_audit_events** — SQL functions: none identified. Worker source references: none identified directly.
- **admin_mock_datasets** — SQL functions: none identified. Worker source references: none identified directly.
- **admin_sessions** — SQL functions: none identified. Worker source references: none identified directly.
- **admin_users** — SQL functions: none identified. Worker source references: none identified directly.
- **audit_events** — SQL functions: none identified. Worker source references: none identified directly.
- **campaign_deliveries** — SQL functions: claim_campaign_delivery. Worker source references: none identified directly.
- **campaign_senders** — SQL functions: claim_campaign_delivery. Worker source references: none identified directly.
- **campaign_templates** — SQL functions: approve_campaign_template, claim_campaign_delivery. Worker source references: none identified directly.
- **decision_makers** — SQL functions: claim_campaign_delivery, founder_report, hunter_save, purge_expired_provider_data. Worker source references: backend/src/modules/followups/worker.js.
- **documents** — SQL functions: founder_save_profile. Worker source references: none identified directly.
- **email_events** — SQL functions: none identified. Worker source references: none identified directly.
- **follow_ups** — SQL functions: queue_gmail_followup. Worker source references: none identified directly.
- **followup_sequences** — SQL functions: claim_due_followup, queue_gmail_followup, reserve_followup_message, stop_followup_observation. Worker source references: backend/src/modules/followups/worker.js.
- **hunter_allowances** — SQL functions: claim_campaign_delivery, hunter_charge. Worker source references: none identified directly.
- **hunter_requests** — SQL functions: none identified. Worker source references: none identified directly.
- **hunter_suppressions** — SQL functions: claim_campaign_delivery, hunter_save, hunter_suppress. Worker source references: backend/src/modules/followups/worker.js.
- **icps** — SQL functions: claim_campaign_delivery, hunter_save. Worker source references: none identified directly.
- **legal_acceptances** — SQL functions: register_startup_user. Worker source references: none identified directly.
- **mail_messages** — SQL functions: claim_gmail_thread, founder_report, queue_gmail_followup, reserve_followup_message, stop_followup_observation. Worker source references: backend/src/modules/followups/worker.js.
- **mail_observations** — SQL functions: none identified. Worker source references: backend/src/modules/followups/worker.js.
- **mailbox_connections** — SQL functions: claim_gmail_thread, register_startup_user. Worker source references: none identified directly.
- **outreach** — SQL functions: claim_campaign_delivery, founder_counts, founder_report, queue_gmail_followup. Worker source references: backend/src/modules/followups/worker.js.
- **outreach_replies** — SQL functions: founder_report, queue_gmail_followup. Worker source references: backend/src/modules/followups/worker.js.
- **plans** — SQL functions: approve_campaign_template, claim_campaign_delivery, hunter_save. Worker source references: none identified directly.
- **prospect_signals** — SQL functions: claim_campaign_delivery. Worker source references: none identified directly.
- **prospects** — SQL functions: claim_campaign_delivery, founder_counts, founder_report, hunter_save, hunter_suppress, purge_expired_provider_data, queue_gmail_followup. Worker source references: backend/src/modules/followups/worker.js.
- **startups** — SQL functions: claim_campaign_delivery, claim_gmail_thread, founder_save_profile, register_startup_user. Worker source references: none identified directly.
- **subscriptions** — SQL functions: approve_campaign_template, claim_campaign_delivery, hunter_save, register_startup_user. Worker source references: none identified directly.
- **usage_events** — SQL functions: founder_usage. Worker source references: none identified directly.
- **users** — SQL functions: approve_campaign_template, founder_save_profile, register_startup_user. Worker source references: backend/src/modules/followups/worker.js.
