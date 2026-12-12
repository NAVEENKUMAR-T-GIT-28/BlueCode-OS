# Admin database dependencies
| Projection | Authoritative objects |
|---|---|
| Workspace and user directories | admin_workspace_directory and admin_user_directory, invoker views over startups, users, subscriptions. The latest recorded subscription is selected by created_at and id for display only. |
| Plans and assignments | plans, subscriptions. Assignment updates retain existing catalog validation and status semantics. |
| Dashboard and reports | admin_metrics aggregates startups, users, subscriptions, icps, prospects, decision_makers, prospect_signals, activities, usage_events, hunter_requests, hunter_allowances, mail_messages, mail_observations, outreach, outreach_replies, email_events and followup_sequences. |
| Campaigns | campaign_templates and campaign_deliveries expose IDs, tenant, dates and state only. Database claims are not delivery confirmations. |
| Operators | admin_users, admin_sessions, admin_audit_events. Session and privileged resource RPCs use invoker rights with explicit search paths and service-role grants. |
| Historical considerations | Current inventory can shrink after Hunter retention. Existing mailbox connections, senders, follow_ups and legal_acceptances remain operational; counting these rows as deliveries, active sessions or evidence of published policies would be incorrect. |

No new persistent business tables. See the SQL upgrade for exact view projections, locking and grants.
