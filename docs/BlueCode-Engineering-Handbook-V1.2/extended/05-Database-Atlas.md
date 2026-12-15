# Schema 46 table-by-table engineering atlas

Static extraction from canonical 01_schema.sql in the Phase 10 review archive. The canonical file contains historical evolution; CREATE declarations are not final live columns. ALTER history below is a navigation aid, not executable migration guidance. The SVG arrows point from referencing to referenced tables; dropped/replaced constraints may remain represented. Verify against PostgreSQL catalogs before relying on any relationship.

## startups

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `company_name text not null default ''`
- `product text not null default ''`
- `geography text not null default 'India'`
- `customers text not null default ''`
- `sales_objective text not null default 'Book qualified discovery conversations' check (sales_objective = 'Book qualified discovery conversations')`
- `booking_url text check (booking_url is null or booking_url ~* '^https://\S+$')`
- `setup_complete boolean not null default false`
- `status text not null default 'active' check (status in ('active','suspended'))`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

Subsequent ALTER statement locations: 295, 313, 917, 1630.

## users

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null references startups(id) on delete cascade`
- `name text not null`
- `email text not null`
- `password_hash text not null`
- `role text not null default 'owner' check (role in ('owner','member'))`
- `last_login_at timestamptz`
- `created_at timestamptz not null default now()`

Subsequent ALTER statement locations: 296, 911, 1226.

## plans

Initial declaration (column and constraint names):

- `code text primary key`
- `name text not null`
- `price_inr int not null default 0`
- `max_users int not null`
- `max_icps int not null`
- `max_prospects int not null`
- `max_qualified_leads int not null`
- `max_dm_searches int not null`
- `max_initial_emails int not null`
- `max_first_follow_ups int not null`
- `max_second_follow_ups int not null`
- `max_emails int not null`
- `api_cost_cap_inr int not null`
- `duration_days int`

Subsequent ALTER statement locations: 297, 596, 1283.

## subscriptions

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null references startups(id) on delete cascade`
- `plan_code text not null references plans(code)`
- `status text not null default 'trialing' check (status in ('trialing','active','expired','cancelled'))`
- `started_at timestamptz not null default now()`
- `ends_at timestamptz`
- `created_at timestamptz not null default now()`

Subsequent ALTER statement locations: 298, 1418, 1632, 1638, 4166.

## usage_events

Initial declaration (column and constraint names):

- `id bigint generated always as identity primary key`
- `startup_id uuid not null references startups(id) on delete cascade`
- `user_id uuid references users(id) on delete set null`
- `kind text not null check (kind in ('ai_prospect','dm_search','email_draft','ai_evaluation','email_sent','follow_up'))`
- `units int not null default 1`
- `cost_inr numeric(10,2) not null default 0`
- `created_at timestamptz not null default now()`

Subsequent ALTER statement locations: 299, 1041, 1230, 1297, 1419, 1764, 1903, 1904, 3234, 3431, 4274, 5896.

## icps

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null references startups(id) on delete cascade`
- `name text not null default 'Primary ICP'`
- `industries text[] not null default '{}'`
- `company_size text not null default ''`
- `geography text not null default ''`
- `roles text[] not null default '{}'`
- `pain_points text not null default ''`
- `exclusions text not null default ''`
- `objective text not null default 'Book qualified discovery conversations' check (objective = 'Book qualified discovery conversations')`
- `is_approved boolean not null default false`
- `approved_at timestamptz`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`
- `unique (id, startup_id)`

Subsequent ALTER statement locations: 300, 909.

## prospects

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null references startups(id) on delete cascade`
- `icp_id uuid`
- `company text not null`
- `domain text`
- `website text`
- `industry text`
- `location text`
- `company_size text`
- `description text`
- `source text not null default 'manual'`
- `icp_fit_score int check (icp_fit_score between 0 and 100)`
- `priority text generated always as ( case when icp_fit_score is null then null when icp_fit_score >= 90 then 'Hot' when icp_fit_score >= 70 then 'High' when icp_fit_score >= 50 then 'Medium' else 'Low' end) stored`
- `score_source text`
- `icp_evaluated boolean not null default false`
- `fit_reasons text[] not null default '{}'`
- `evaluation jsonb`
- `pipeline_status text not null default 'Target'`
- `status_changed_at timestamptz not null default now()`
- `why_now text`
- `data_expires_at timestamptz`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`
- `unique (id, startup_id)`
- `foreign key (icp_id, startup_id) references icps (id, startup_id) on delete set null (icp_id)`

Subsequent ALTER statement locations: 301, 314, 315, 316, 317.

## prospect_signals

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `prospect_id uuid not null`
- `signal_type text not null check (signal_type in ('trigger','buying_signal','intent'))`
- `description text not null`
- `evidence text`
- `evidence_url text`
- `confidence text check (confidence in ('verified','likely','unverified'))`
- `observed_at timestamptz`
- `created_at timestamptz not null default now()`
- `foreign key (prospect_id, startup_id) references prospects (id, startup_id) on delete cascade`

Subsequent ALTER statement locations: 302.

## decision_makers

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `prospect_id uuid not null`
- `first_name text`
- `last_name text`
- `name text not null`
- `email text`
- `position text`
- `department text`
- `seniority text`
- `is_decision_maker boolean not null default false`
- `is_primary boolean not null default false`
- `confidence int check (confidence between 0 and 100)`
- `verification text`
- `provenance text`
- `sources jsonb not null default '[]'`
- `data_expires_at timestamptz`
- `created_at timestamptz not null default now()`
- `unique (id, startup_id)`
- `foreign key (prospect_id, startup_id) references prospects (id, startup_id) on delete cascade`

Subsequent ALTER statement locations: 303, 1227, 2344.

## outreach

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `prospect_id uuid not null`
- `decision_maker_id uuid`
- `subject text not null default ''`
- `body text not null default ''`
- `status text not null default 'draft'`
- `approved_at timestamptz`
- `sent_at timestamptz`
- `draft_provider text`
- `draft_model text`
- `draft_generated_at timestamptz`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`
- `unique (id, startup_id)`
- `foreign key (prospect_id, startup_id) references prospects (id, startup_id) on delete cascade`
- `foreign key (decision_maker_id, startup_id) references decision_makers (id, startup_id) on delete set null (decision_maker_id)`

Subsequent ALTER statement locations: 304, 318, 319, 320, 321, 1244, 1693.

## outreach_replies

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `outreach_id uuid not null`
- `body text not null`
- `intent text not null default 'unknown' check (intent in ('positive','neutral','negative','unknown'))`
- `intent_reason text`
- `intent_source text`
- `received_at timestamptz not null default now()`
- `response_subject text`
- `response_body text`
- `response_saved boolean not null default false`
- `created_at timestamptz not null default now()`
- `foreign key (outreach_id, startup_id) references outreach (id, startup_id) on delete cascade`

Subsequent ALTER statement locations: 305, 708.

## follow_ups

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `outreach_id uuid not null`
- `sequence_no int not null check (sequence_no in (1,2))`
- `subject text`
- `body text`
- `status text not null default 'pending' check (status in ('pending','recorded','sent','cancelled'))`
- `due_at timestamptz`
- `completed_at timestamptz`
- `created_at timestamptz not null default now()`
- `foreign key (outreach_id, startup_id) references outreach (id, startup_id) on delete cascade`
- `unique (outreach_id, sequence_no)`

Subsequent ALTER statement locations: 306.

## email_events

Initial declaration (column and constraint names):

- `id bigint generated always as identity primary key`
- `startup_id uuid not null`
- `outreach_id uuid not null`
- `event_type text not null check (event_type in ('sent','delivered','open','click','bounce','complaint','reply'))`
- `provider_id text`
- `occurred_at timestamptz not null default now()`
- `raw jsonb`
- `foreign key (outreach_id, startup_id) references outreach (id, startup_id) on delete cascade`

Subsequent ALTER statement locations: 307.

## activities

Initial declaration (column and constraint names):

- `id bigint generated always as identity primary key`
- `startup_id uuid not null references startups(id) on delete cascade`
- `user_id uuid references users(id) on delete set null`
- `title text not null`
- `detail text not null default ''`
- `kind text not null default 'mail'`
- `prospect_id uuid`
- `created_at timestamptz not null default now()`

Subsequent ALTER statement locations: 308, 322, 1234.

## audit_events

Initial declaration (column and constraint names):

- `id bigint generated always as identity primary key`
- `startup_id uuid references startups(id) on delete set null`
- `user_id uuid references users(id) on delete set null`
- `action text not null`
- `meta jsonb not null default '{}'`
- `created_at timestamptz not null default now()`

Subsequent ALTER statement locations: 309.

## documents

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null references startups(id) on delete cascade`
- `client_ref text not null`
- `name text not null`
- `category text not null`
- `mime_type text not null`
- `size_bytes bigint not null check (size_bytes between 0 and 1048576)`
- `content_data text not null`
- `uploaded_at timestamptz not null default now()`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`
- `unique (startup_id, client_ref)`

Subsequent ALTER statement locations: 346.

## legal_acceptances

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null references startups(id) on delete cascade`
- `user_id uuid not null references users(id) on delete cascade`
- `document_id text not null check (document_id in ('terms', 'privacy', 'ai', 'email', 'billing'))`
- `document_title text not null`
- `document_version text not null`
- `accepted boolean not null check (accepted)`
- `opened_at timestamptz`
- `read_at timestamptz`
- `accepted_at timestamptz not null default now()`
- `ip inet`
- `user_agent text`
- `session_id uuid not null`
- `created_at timestamptz not null default now()`
- `unique (user_id, document_id, document_version, session_id)`

Subsequent ALTER statement locations: 367, 1238.

## mailbox_connections

Initial declaration (column and constraint names):

- `startup_id uuid not null references startups(id) on delete cascade`
- `provider text not null check (provider in ('google', 'microsoft'))`
- `connected boolean not null default false`
- `email text`
- `updated_at timestamptz not null default now()`
- `primary key (startup_id, provider)`

Subsequent ALTER statement locations: 377, 672, 3081, 3137, 4790.

## admin_users

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `name text not null default 'BlueCode Administrator'`
- `email text not null`
- `password_hash text not null`
- `role text not null default 'super_admin' check (role = 'super_admin')`
- `is_active boolean not null default true`
- `token_version integer not null default 1`
- `last_login_at timestamptz`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

Subsequent ALTER statement locations: 506.

## admin_sessions

Initial declaration (column and constraint names):

- `id uuid primary key`
- `admin_user_id uuid not null references public.admin_users(id) on delete cascade`
- `token_version integer not null`
- `expires_at timestamptz not null`
- `revoked_at timestamptz`
- `ip inet`
- `user_agent text`
- `created_at timestamptz not null default now()`

Subsequent ALTER statement locations: 507.

## admin_audit_events

Initial declaration (column and constraint names):

- `id bigint generated always as identity primary key`
- `admin_user_id uuid references public.admin_users(id) on delete set null`
- `action text not null`
- `resource_type text`
- `resource_id text`
- `details jsonb not null default '{}'::jsonb`
- `ip inet`
- `user_agent text`
- `created_at timestamptz not null default now()`

Subsequent ALTER statement locations: 508.

## hunter_allowances

Initial declaration (column and constraint names):

- `startup_id uuid not null references startups on delete cascade`
- `cycle timestamptz not null`
- `kind text not null`
- `item_hash text not null`
- `primary key(startup_id,cycle,kind,item_hash)`

Subsequent ALTER statement locations: 525.

## hunter_requests

Initial declaration (column and constraint names):

- `id bigint generated always as identity primary key`
- `startup_id uuid not null references startups on delete cascade`
- `operation text not null`
- `requested_at timestamptz not null default now()`
- `http_status int`
- `reported_credits numeric`

Subsequent ALTER statement locations: 523, 2342, 6224, 7051.

## hunter_suppressions

Initial declaration (column and constraint names):

- `domain text primary key`

Subsequent ALTER statement locations: 526.

## campaign_templates

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null references startups on delete cascade`
- `founder_id uuid not null references users`
- `cycle timestamptz not null`
- `subject text not null`
- `body text not null`
- `approved_at timestamptz not null default now()`

Subsequent ALTER statement locations: 607, 1241, 1252, 1687.

## campaign_deliveries

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `template_id uuid not null references campaign_templates on delete cascade`
- `prospect_id uuid not null references prospects on delete cascade`
- `created_at timestamptz not null default now()`
- `status text not null default 'claimed'`
- `provider_id text`
- `unique(template_id,prospect_id)`

Subsequent ALTER statement locations: 608, 1253, 1263, 1275.

## campaign_senders

Initial declaration (column and constraint names):

- `startup_id uuid primary key references startups on delete cascade`
- `address text not null`

Subsequent ALTER statement locations: 629.

## mail_messages

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null references startups(id) on delete cascade`
- `request_key text not null`
- `outreach_id uuid`
- `sender text not null`
- `recipient text not null`
- `subject text not null`
- `gmail_id text`
- `thread_id text`
- `next_check_at timestamptz not null default now()`
- `tracking_token uuid not null unique default gen_random_uuid()`
- `links jsonb not null default '[]'`
- `submission text not null default 'SENDING' check (submission in ('SENDING','SUBMITTED','SEND_FAILED','DELIVERY_UNKNOWN'))`
- `created_at timestamptz not null default now()`
- `unique(startup_id, request_key)`
- `foreign key (outreach_id, startup_id) references outreach(id, startup_id) on delete set null (outreach_id)`

Subsequent ALTER statement locations: 704, 1228, 1710.

## mail_observations

Initial declaration (column and constraint names):

- `message_id uuid not null references mail_messages(id) on delete cascade`
- `event_key text not null`
- `kind text not null check (kind in ('OPENED','CLICKED','REPLIED','BOUNCED','ADDRESS_NOT_FOUND'))`
- `excerpt text`
- `reply_header text`
- `provider_message_id text`
- `observed_at timestamptz not null default now()`
- `primary key(message_id, event_key)`

Subsequent ALTER statement locations: 705.

## followup_sequences

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `outreach_id uuid not null unique`
- `original_id uuid not null references mail_messages(id) on delete cascade`
- `original_sent_at timestamptz not null`
- `stage smallint not null default 1 check (stage between 1 and 3)`
- `status text not null default 'new' check (status in ('new','waiting','due','paused','cancelled','replied','completed_no_reply'))`
- `approved boolean not null default false`
- `first_body text not null`
- `final_body text not null`
- `first_sent_at timestamptz`
- `second_sent_at timestamptz`
- `next_at timestamptz`
- `retry_at timestamptz`
- `lease_until timestamptz`
- `lease_id uuid`
- `available_at timestamptz generated always as (greatest(next_at,retry_at,lease_until)) stored`
- `last_error text`
- `history jsonb not null default '[]'`
- `foreign key(outreach_id,startup_id) references outreach(id,startup_id) on delete cascade`

Subsequent ALTER statement locations: 762, 838, 1247, 3519, 4789.

## founder_sessions

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `user_id uuid not null`
- `refresh_digest text not null unique`
- `created_at timestamptz not null default now()`
- `expires_at timestamptz not null`
- `revoked_at timestamptz`
- `foreign key(user_id,startup_id) references users(id,startup_id) on delete cascade`
- `check(expires_at>created_at)`

Subsequent ALTER statement locations: None matched by line scanner.

## auth_challenges

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `user_id uuid not null`
- `otp_digest text not null`
- `reset_digest text unique`
- `attempts int not null default 0 check(attempts between 0 and 5)`
- `created_at timestamptz not null default now()`
- `expires_at timestamptz not null`
- `verified_at timestamptz`
- `reset_expires_at timestamptz`
- `consumed_at timestamptz`
- `foreign key(user_id,startup_id) references users(id,startup_id) on delete cascade`
- `check(expires_at>created_at)`

Subsequent ALTER statement locations: 3749, 3754.

## discovery_jobs

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `icp_id uuid not null`
- `criteria_snapshot jsonb not null`
- `request_key text not null`
- `requested_count int not null check(requested_count in (25,50,100))`
- `status text not null default 'queued' check(status in ('queued','discovering','qualifying','finding_contacts','completed','partial','paused','failed','cancelled'))`
- `created_at timestamptz not null default now()`
- `finished_at timestamptz`
- `lease_until timestamptz`
- `last_error text`
- `unique(id,startup_id)`
- `unique(startup_id,request_key)`
- `foreign key(icp_id,startup_id) references icps(id,startup_id)`

Subsequent ALTER statement locations: 2335.

## prospect_icps

Initial declaration (column and constraint names):

- `startup_id uuid not null`
- `prospect_id uuid not null`
- `icp_id uuid not null`
- `created_at timestamptz not null default now()`
- `primary key(startup_id,prospect_id,icp_id)`
- `foreign key(prospect_id,startup_id) references prospects(id,startup_id) on delete cascade`
- `foreign key(icp_id,startup_id) references icps(id,startup_id)`

Subsequent ALTER statement locations: None matched by line scanner.

## prospect_evaluations

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `prospect_id uuid not null`
- `icp_id uuid not null`
- `discovery_job_id uuid`
- `criteria_snapshot jsonb not null`
- `scoring_version text not null`
- `prompt_version text not null`
- `mode text not null check(mode in ('icp_fit_only','full'))`
- `status text not null check(status in ('unscored','fit_processing','fit_passed','fit_failed','insufficient_data','intelligence_pending','intelligence_processing','qualified','not_qualified','failed'))`
- `fit_score int check(fit_score between 0 and 100)`
- `final_score int check(final_score between 0 and 100)`
- `components jsonb not null default '{}'`
- `evidence jsonb not null default '[]'`
- `reason text`
- `operation_key text`
- `created_at timestamptz not null default now()`
- `completed_at timestamptz`
- `unique(id,startup_id)`
- `foreign key(prospect_id,startup_id) references prospects(id,startup_id) on delete cascade`
- `foreign key(icp_id,startup_id) references icps(id,startup_id)`
- `foreign key(discovery_job_id,startup_id) references discovery_jobs(id,startup_id)`
- `foreign key(startup_id,operation_key) references usage_events(startup_id,operation_key)`

Subsequent ALTER statement locations: 1942, 1987.

## outreach_batches

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `user_id uuid not null`
- `request_key text not null`
- `requested_count int not null check(requested_count between 1 and 10)`
- `settings jsonb not null default '{}'`
- `status text not null default 'queued'`
- `created_at timestamptz not null default now()`
- `unique(id,startup_id)`
- `unique(startup_id,request_key)`
- `foreign key(user_id,startup_id) references users(id,startup_id)`

Subsequent ALTER statement locations: None matched by line scanner.

## outreach_draft_revisions

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `outreach_id uuid not null`
- `stage smallint not null default 0 check(stage between 0 and 2)`
- `revision int not null check(revision>0)`
- `subject text not null`
- `body text not null`
- `recipient text not null`
- `content_hash text not null`
- `context_snapshot jsonb not null default '{}'`
- `settings jsonb not null default '{}'`
- `approved_by uuid`
- `approved_at timestamptz`
- `created_at timestamptz not null default now()`
- `unique(outreach_id,stage,revision)`
- `unique(id,startup_id)`
- `foreign key(outreach_id,startup_id) references outreach(id,startup_id) on delete cascade`
- `foreign key(approved_by,startup_id) references users(id,startup_id)`
- `check((approved_by is null)=(approved_at is null))`

Subsequent ALTER statement locations: None matched by line scanner.

## outreach_restrictions

Initial declaration (column and constraint names):

- `startup_id uuid not null references startups(id) on delete cascade`
- `domain text not null`
- `outreach_id uuid`
- `state text not null check(state in ('reserved','uncertain','contacted','suppressed'))`
- `created_at timestamptz not null default now()`
- `first_contacted_at timestamptz`
- `primary key(startup_id,domain)`
- `check(domain=lower(btrim(domain)) and domain<>'')`
- `foreign key(outreach_id,startup_id) references outreach(id,startup_id) on delete set null(outreach_id)`

Subsequent ALTER statement locations: None matched by line scanner.

## discovery_items

Initial declaration (column and constraint names):

- `startup_id uuid not null`
- `job_id uuid not null`
- `prospect_id uuid not null`
- `observed_at timestamptz not null default clock_timestamp()`
- `company_type text`
- `observation jsonb not null`
- `contact_ids uuid[] not null default '{}'`
- `preferred_id uuid`
- `dm_done boolean not null default false`
- `issue text`
- `primary key(job_id,prospect_id)`
- `foreign key(job_id,startup_id) references discovery_jobs(id,startup_id) on delete cascade`
- `foreign key(prospect_id,startup_id) references prospects(id,startup_id) on delete cascade`

Subsequent ALTER statement locations: 2355.

## gmail_oauth_states

Initial declaration (column and constraint names):

- `startup_id uuid not null references public.startups(id) on delete cascade`
- `provider text not null check (provider='google')`
- `founder_id uuid not null`
- `session_id uuid not null`
- `state_hash text not null check (length(state_hash)=64)`
- `origin text not null`
- `expires_at timestamptz not null`
- `created_at timestamptz not null default clock_timestamp()`
- `primary key(startup_id,provider)`

Subsequent ALTER statement locations: 3082, 3087.

## recovery_limits

Initial declaration (column and constraint names):

- `action text not null check(action in ('request','verify','reset'))`
- `scope text not null check(scope in ('ip','account'))`
- `key_digest text not null check(key_digest ~ '^[0-9a-f]{64}$')`
- `window_start timestamptz not null`
- `hits integer not null check(hits>0)`
- `primary key(action,scope,key_digest)`

Subsequent ALTER statement locations: 3813.

## ai_execution_results

Initial declaration (column and constraint names):

- `execution_id bigint primary key references public.usage_events(id) on delete restrict`
- `result jsonb not null check (jsonb_typeof(result)='object' and result <> '{}'::jsonb and octet_length(result::text)<=262144)`
- `created_at timestamptz not null default clock_timestamp()`

Subsequent ALTER statement locations: 4523.

## ai_business_applications

Initial declaration (column and constraint names):

- `id uuid primary key default gen_random_uuid()`
- `startup_id uuid not null`
- `founder_id uuid not null`
- `kind text not null check (kind in ('fit','initial','regenerate','followup'))`
- `operation_key text not null check (length(operation_key) between 1 and 200)`
- `workflow text not null`
- `prompt_version text not null check (length(btrim(prompt_version)) between 1 and 64)`
- `model text not null check (length(btrim(model)) between 1 and 100)`
- `request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$')`
- `intent_hash text not null check (intent_hash ~ '^[0-9a-f]{64}$')`
- `source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$')`
- `development boolean not null`
- `settings jsonb not null check (jsonb_typeof(settings)='object')`
- `request_id uuid`
- `prospect_id uuid not null`
- `evaluation_id uuid`
- `icp_id uuid`
- `icp_revision timestamptz`
- `job_id uuid`
- `batch_id uuid`
- `item_index smallint check (item_index between 1 and 10)`
- `contact_id uuid`
- `outreach_id uuid`
- `sequence_id uuid references public.followup_sequences(id)`
- `original_id uuid`
- `stage smallint`
- `source_revision_id uuid`
- `execution_id bigint unique references public.usage_events(id)`
- `state text not null default 'intent'`
- `created_at timestamptz not null default clock_timestamp()`
- `bound_at timestamptz`
- `effect_revision_id uuid unique`
- `applied_at timestamptz`
- `unique(startup_id,operation_key)`
- `unique(startup_id,kind,request_id)`
- `unique(batch_id,item_index)`
- `unique(batch_id,prospect_id)`
- `foreign key(founder_id,startup_id) references public.users(id,startup_id)`
- `foreign key(prospect_id,startup_id) references public.prospects(id,startup_id)`
- `foreign key(evaluation_id,startup_id) references public.prospect_evaluations(id,startup_id)`
- `foreign key(icp_id,startup_id) references public.icps(id,startup_id)`
- `foreign key(job_id,startup_id) references public.discovery_jobs(id,startup_id)`
- `foreign key(job_id,prospect_id) references public.discovery_items(job_id,prospect_id)`
- `foreign key(batch_id,startup_id) references public.outreach_batches(id,startup_id)`
- `foreign key(contact_id,prospect_id,startup_id) references public.decision_makers(id,prospect_id,startup_id)`
- `foreign key(outreach_id,startup_id) references public.outreach(id,startup_id)`
- `foreign key(original_id,outreach_id,startup_id) references public.mail_messages(id,outreach_id,startup_id)`
- `foreign key(source_revision_id,startup_id) references public.outreach_draft_revisions(id,startup_id)`
- `foreign key(effect_revision_id,startup_id) references public.outreach_draft_revisions(id,startup_id)`
- `constraint ai_application_target check (( workflow=case when kind='fit' then 'intelligence.icp_fit' else 'outreach.generate' end and (kind='followup')=(sequence_id is not null) and (kind='followup')=(original_id is not null) and (kind='initial')=(batch_id is not null) and (kind='initial')=(item_index is not null) and (kind in ('regenerate','followu`
- `constraint ai_application_state check ( (state='intent' and execution_id is null and bound_at is null and applied_at is null and effect_revision_id is null) or (state='bound' and execution_id is not null and bound_at is not null and applied_at is null and effect_revision_id is null) or (state='applied' and execution_id is not null and bound_at is n`

Subsequent ALTER statement locations: 4678.

## ai_rate_cards

Initial declaration (column and constraint names):

- `version text primary key check(btrim(version)<>'')`
- `model text not null check(btrim(model)<>'')`
- `currency text not null check(currency ~ '^[A-Z]{3}$')`
- `input_rate numeric not null`
- `cached_rate numeric not null`
- `output_rate numeric not null`
- `fx numeric not null`
- `fx_source text not null check(btrim(fx_source)<>'')`
- `valid_from timestamptz not null`
- `valid_until timestamptz not null`
- `input_bound bigint not null`
- `output_bound bigint not null`
- `settlement text not null check(settlement in ('ceil_paise','exact_paise'))`
- `check(valid_from<valid_until and isfinite(valid_from) and isfinite(valid_until))`
- `check(input_bound>0 and output_bound>0 and input_bound::numeric+output_bound<=9007199254740991)`
- `check(input_rate>0 and cached_rate>=0 and output_rate>0 and fx>0 and (currency<>'INR' or fx=1) and greatest(input_rate,cached_rate,output_rate,fx)<'Infinity'::numeric and greatest(scale(input_rate),scale(cached_rate),scale(output_rate),scale(fx))<=100)`

Subsequent ALTER statement locations: 5888.

## hunter_credit_periods

Initial declaration (column and constraint names):

- `period_id uuid primary key`
- `starts_at timestamptz not null unique`
- `expires_at timestamptz not null`
- `capacity integer not null check(capacity>=0)`
- `opening_consumed integer not null check(opening_consumed between 0 and capacity)`
- `verification_ref text not null check(length(btrim(verification_ref)) between 1 and 200)`
- `recorded_at timestamptz not null default clock_timestamp()`
- `recorded_by name not null default current_user`
- `login_role name not null default session_user`
- `check(isfinite(starts_at) and isfinite(expires_at) and starts_at<expires_at)`

Subsequent ALTER statement locations: 7238.

## hunter_credit_pool

Initial declaration (column and constraint names):

- `singleton boolean primary key default true check(singleton)`
- `current_period uuid references public.hunter_credit_periods(period_id)`
- `revision bigint not null default 0`

Subsequent ALTER statement locations: 7265.

## hunter_credit_reservations

Initial declaration (column and constraint names):

- `startup_id uuid not null`
- `operation_key text not null`
- `state text not null check(state in ('held','spent','released'))`
- `created_at timestamptz not null default clock_timestamp()`
- `settled_at timestamptz`
- `period_id uuid references public.hunter_credit_periods(period_id)`
- `primary key(startup_id,operation_key)`
- `check((state='held')=(settled_at is null))`

Subsequent ALTER statement locations: 7266.

## hunter_dm_reconciliations

Initial declaration (column and constraint names):

- `operation_key text primary key`
- `startup_id uuid not null`
- `domain text not null`
- `requested_at timestamptz not null`
- `evidence_ref text not null unique`
- `balance_before integer not null`
- `balance_after integer not null`
- `previous_result jsonb not null`
- `receipt_hash bytea not null`
- `provider_period uuid`
- `internal_inr numeric not null`
- `recorded_by name not null default current_user`
- `login_role name not null default session_user`
- `recorded_at timestamptz not null default clock_timestamp()`
- `check(balance_after>=0 and balance_before>balance_after and balance_before-balance_after=1)`

Subsequent ALTER statement locations: 7557.
