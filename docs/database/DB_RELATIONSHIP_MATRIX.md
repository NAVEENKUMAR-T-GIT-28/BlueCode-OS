# Physical relationship inventory

Phase 2 keeps the same parent/child edges and FK names. The pre-Phase 2 physical definitions below are superseded for widened relationships by the [tenant integrity plan](DB_TENANT_INTEGRITY_PLAN.md) and [current catalog](evidence/phase2/database-catalog.json).

The diagrams show FK direction. The matrix and unique indexes in the dictionary specify exact cardinality, nullability and deletion behavior. Entity labels are identifiers, not additional columns.

| Child | Constraint | Definition |
|---|---|---|
| activities | activities_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| activities | activities_user_id_fkey | FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL |
| admin_audit_events | admin_audit_events_admin_user_id_fkey | FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE SET NULL |
| admin_sessions | admin_sessions_admin_user_id_fkey | FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE CASCADE |
| audit_events | audit_events_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE SET NULL |
| audit_events | audit_events_user_id_fkey | FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL |
| campaign_deliveries | campaign_deliveries_prospect_id_fkey | FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE CASCADE |
| campaign_deliveries | campaign_deliveries_template_id_fkey | FOREIGN KEY (template_id) REFERENCES campaign_templates(id) ON DELETE CASCADE |
| campaign_senders | campaign_senders_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| campaign_templates | campaign_templates_founder_id_fkey | FOREIGN KEY (founder_id) REFERENCES users(id) |
| campaign_templates | campaign_templates_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| decision_makers | decision_makers_prospect_id_startup_id_fkey | FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE |
| documents | documents_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| email_events | email_events_outreach_id_startup_id_fkey | FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE |
| follow_ups | follow_ups_outreach_id_startup_id_fkey | FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE |
| followup_sequences | followup_sequences_original_id_fkey | FOREIGN KEY (original_id) REFERENCES mail_messages(id) ON DELETE CASCADE |
| followup_sequences | followup_sequences_outreach_id_startup_id_fkey | FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE |
| hunter_allowances | hunter_allowances_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| hunter_requests | hunter_requests_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| icps | icps_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| legal_acceptances | legal_acceptances_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| legal_acceptances | legal_acceptances_user_id_fkey | FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE |
| mail_messages | mail_messages_outreach_id_startup_id_fkey | FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE SET NULL (outreach_id) |
| mail_messages | mail_messages_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| mail_observations | mail_observations_message_id_fkey | FOREIGN KEY (message_id) REFERENCES mail_messages(id) ON DELETE CASCADE |
| mailbox_connections | mailbox_connections_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| outreach | outreach_decision_maker_id_startup_id_fkey | FOREIGN KEY (decision_maker_id, startup_id) REFERENCES decision_makers(id, startup_id) ON DELETE SET NULL (decision_maker_id) |
| outreach | outreach_prospect_id_startup_id_fkey | FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE |
| outreach_replies | outreach_replies_outreach_id_startup_id_fkey | FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE |
| prospect_signals | prospect_signals_prospect_id_startup_id_fkey | FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE |
| prospects | prospects_icp_id_startup_id_fkey | FOREIGN KEY (icp_id, startup_id) REFERENCES icps(id, startup_id) ON DELETE SET NULL (icp_id) |
| prospects | prospects_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| subscriptions | subscriptions_plan_code_fkey | FOREIGN KEY (plan_code) REFERENCES plans(code) |
| subscriptions | subscriptions_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| usage_events | usage_events_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |
| usage_events | usage_events_user_id_fkey | FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL |
| users | users_startup_id_fkey | FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE |

## Current schema

```mermaid
erDiagram
    activities
    admin_audit_events
    admin_mock_datasets
    admin_sessions
    admin_users
    audit_events
    campaign_deliveries
    campaign_senders
    campaign_templates
    decision_makers
    documents
    email_events
    follow_ups
    followup_sequences
    hunter_allowances
    hunter_requests
    hunter_suppressions
    icps
    legal_acceptances
    mail_messages
    mail_observations
    mailbox_connections
    outreach
    outreach_replies
    plans
    prospect_signals
    prospects
    startups
    subscriptions
    usage_events
    users
    startups ||--o{ activities : "activities_startup_id_fkey"
    users o|--o{ activities : "activities_user_id_fkey"
    admin_users o|--o{ admin_audit_events : "admin_audit_events_admin_user_id_fkey"
    admin_users ||--o{ admin_sessions : "admin_sessions_admin_user_id_fkey"
    startups o|--o{ audit_events : "audit_events_startup_id_fkey"
    users o|--o{ audit_events : "audit_events_user_id_fkey"
    prospects ||--o{ campaign_deliveries : "campaign_deliveries_prospect_id_fkey"
    campaign_templates ||--o{ campaign_deliveries : "campaign_deliveries_template_id_fkey"
    startups ||--o| campaign_senders : "campaign_senders_startup_id_fkey"
    users ||--o{ campaign_templates : "campaign_templates_founder_id_fkey"
    startups ||--o{ campaign_templates : "campaign_templates_startup_id_fkey"
    prospects ||--o{ decision_makers : "decision_makers_prospect_id_startup_id_fkey"
    startups ||--o{ documents : "documents_startup_id_fkey"
    outreach ||--o{ email_events : "email_events_outreach_id_startup_id_fkey"
    outreach ||--o{ follow_ups : "follow_ups_outreach_id_startup_id_fkey"
    mail_messages ||--o{ followup_sequences : "followup_sequences_original_id_fkey"
    outreach ||--o| followup_sequences : "followup_sequences_outreach_id_startup_id_fkey"
    startups ||--o{ hunter_allowances : "hunter_allowances_startup_id_fkey"
    startups ||--o{ hunter_requests : "hunter_requests_startup_id_fkey"
    startups ||--o{ icps : "icps_startup_id_fkey"
    startups ||--o{ legal_acceptances : "legal_acceptances_startup_id_fkey"
    users ||--o{ legal_acceptances : "legal_acceptances_user_id_fkey"
    outreach o|--o{ mail_messages : "mail_messages_outreach_id_startup_id_fkey"
    startups ||--o{ mail_messages : "mail_messages_startup_id_fkey"
    mail_messages ||--o{ mail_observations : "mail_observations_message_id_fkey"
    startups ||--o{ mailbox_connections : "mailbox_connections_startup_id_fkey"
    decision_makers o|--o{ outreach : "outreach_decision_maker_id_startup_id_fkey"
    prospects ||--o{ outreach : "outreach_prospect_id_startup_id_fkey"
    outreach ||--o{ outreach_replies : "outreach_replies_outreach_id_startup_id_fkey"
    prospects ||--o{ prospect_signals : "prospect_signals_prospect_id_startup_id_fkey"
    icps o|--o{ prospects : "prospects_icp_id_startup_id_fkey"
    startups ||--o{ prospects : "prospects_startup_id_fkey"
    plans ||--o{ subscriptions : "subscriptions_plan_code_fkey"
    startups ||--o{ subscriptions : "subscriptions_startup_id_fkey"
    startups ||--o{ usage_events : "usage_events_startup_id_fkey"
    users o|--o{ usage_events : "usage_events_user_id_fkey"
    startups ||--o| users : "users_startup_id_fkey"
```

## Proposed target after approved mock retirement

```mermaid
erDiagram
    activities
    admin_audit_events
    admin_sessions
    admin_users
    audit_events
    campaign_deliveries
    campaign_senders
    campaign_templates
    decision_makers
    documents
    email_events
    follow_ups
    followup_sequences
    hunter_allowances
    hunter_requests
    hunter_suppressions
    icps
    legal_acceptances
    mail_messages
    mail_observations
    mailbox_connections
    outreach
    outreach_replies
    plans
    prospect_signals
    prospects
    startups
    subscriptions
    usage_events
    users
    startups ||--o{ activities : "activities_startup_id_fkey"
    users o|--o{ activities : "activities_user_id_fkey"
    admin_users o|--o{ admin_audit_events : "admin_audit_events_admin_user_id_fkey"
    admin_users ||--o{ admin_sessions : "admin_sessions_admin_user_id_fkey"
    startups o|--o{ audit_events : "audit_events_startup_id_fkey"
    users o|--o{ audit_events : "audit_events_user_id_fkey"
    prospects ||--o{ campaign_deliveries : "campaign_deliveries_prospect_id_fkey"
    campaign_templates ||--o{ campaign_deliveries : "campaign_deliveries_template_id_fkey"
    startups ||--o| campaign_senders : "campaign_senders_startup_id_fkey"
    users ||--o{ campaign_templates : "campaign_templates_founder_id_fkey"
    startups ||--o{ campaign_templates : "campaign_templates_startup_id_fkey"
    prospects ||--o{ decision_makers : "decision_makers_prospect_id_startup_id_fkey"
    startups ||--o{ documents : "documents_startup_id_fkey"
    outreach ||--o{ email_events : "email_events_outreach_id_startup_id_fkey"
    outreach ||--o{ follow_ups : "follow_ups_outreach_id_startup_id_fkey"
    mail_messages ||--o{ followup_sequences : "followup_sequences_original_id_fkey"
    outreach ||--o| followup_sequences : "followup_sequences_outreach_id_startup_id_fkey"
    startups ||--o{ hunter_allowances : "hunter_allowances_startup_id_fkey"
    startups ||--o{ hunter_requests : "hunter_requests_startup_id_fkey"
    startups ||--o{ icps : "icps_startup_id_fkey"
    startups ||--o{ legal_acceptances : "legal_acceptances_startup_id_fkey"
    users ||--o{ legal_acceptances : "legal_acceptances_user_id_fkey"
    outreach o|--o{ mail_messages : "mail_messages_outreach_id_startup_id_fkey"
    startups ||--o{ mail_messages : "mail_messages_startup_id_fkey"
    mail_messages ||--o{ mail_observations : "mail_observations_message_id_fkey"
    startups ||--o{ mailbox_connections : "mailbox_connections_startup_id_fkey"
    decision_makers o|--o{ outreach : "outreach_decision_maker_id_startup_id_fkey"
    prospects ||--o{ outreach : "outreach_prospect_id_startup_id_fkey"
    outreach ||--o{ outreach_replies : "outreach_replies_outreach_id_startup_id_fkey"
    prospects ||--o{ prospect_signals : "prospect_signals_prospect_id_startup_id_fkey"
    icps o|--o{ prospects : "prospects_icp_id_startup_id_fkey"
    startups ||--o{ prospects : "prospects_startup_id_fkey"
    plans ||--o{ subscriptions : "subscriptions_plan_code_fkey"
    startups ||--o{ subscriptions : "subscriptions_startup_id_fkey"
    startups ||--o{ usage_events : "usage_events_startup_id_fkey"
    users o|--o{ usage_events : "usage_events_user_id_fkey"
    startups ||--o| users : "users_startup_id_fkey"
```

Proposed tenant consistency constraints are described separately in DB_TARGET_ARCHITECTURE.md. They strengthen existing relationships.