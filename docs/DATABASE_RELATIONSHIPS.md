# Physical foreign keys

## activities

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL

## admin_audit_events

- FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE SET NULL

## admin_mock_datasets

No outbound physical foreign keys.

## admin_sessions

- FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE CASCADE

## admin_users

No outbound physical foreign keys.

## audit_events

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE SET NULL
- FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL

## campaign_deliveries

- FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE CASCADE
- FOREIGN KEY (template_id) REFERENCES campaign_templates(id) ON DELETE CASCADE

## campaign_senders

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## campaign_templates

- FOREIGN KEY (founder_id) REFERENCES users(id)
- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## decision_makers

- FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE

## documents

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## email_events

- FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE

## follow_ups

- FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE

## followup_sequences

- FOREIGN KEY (original_id) REFERENCES mail_messages(id) ON DELETE CASCADE
- FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE

## hunter_allowances

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## hunter_requests

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## hunter_suppressions

No outbound physical foreign keys.

## icps

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## legal_acceptances

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE

## mail_messages

- FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE SET NULL (outreach_id)
- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## mail_observations

- FOREIGN KEY (message_id) REFERENCES mail_messages(id) ON DELETE CASCADE

## mailbox_connections

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## outreach

- FOREIGN KEY (decision_maker_id, startup_id) REFERENCES decision_makers(id, startup_id) ON DELETE SET NULL (decision_maker_id)
- FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE

## outreach_replies

- FOREIGN KEY (outreach_id, startup_id) REFERENCES outreach(id, startup_id) ON DELETE CASCADE

## plans

No outbound physical foreign keys.

## prospect_signals

- FOREIGN KEY (prospect_id, startup_id) REFERENCES prospects(id, startup_id) ON DELETE CASCADE

## prospects

- FOREIGN KEY (icp_id, startup_id) REFERENCES icps(id, startup_id) ON DELETE SET NULL (icp_id)
- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## startups

No outbound physical foreign keys.

## subscriptions

- FOREIGN KEY (plan_code) REFERENCES plans(code)
- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE

## usage_events

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
- FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL

## users

- FOREIGN KEY (startup_id) REFERENCES startups(id) ON DELETE CASCADE
