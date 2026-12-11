# Target architecture and change gate

Phase 2 status and remaining approval gates are recorded in the [correction register](DB_CORRECTION_REGISTER.md).
Retain a single business schema shared through separate authorized APIs. Preserve the current tables except for the proposed retirement of admin_mock_datasets. [Physical diagrams](DB_RELATIONSHIP_MATRIX.md) show current and conditional target. Proposed column-level constraints and policy-dependent extensions below are outside the installed target.

| Disposition | Tables |
|---|---|
| Retain | startups, users, icps, prospects, prospect_signals, decision_makers, outreach_replies, follow_ups, email_events, mailbox_connections, mail_messages, mail_observations, hunter_allowances, hunter_requests, hunter_suppressions, campaign_senders, documents, admin_users, admin_sessions |
| Modify after preflight or policy approval | plans, subscriptions, usage_events, outreach, followup_sequences, campaign_templates, campaign_deliveries, legal_acceptances, activities, audit_events, admin_audit_events |
| Retire after explicit approval | admin_mock_datasets |
| Add only if approved | legal_document_versions |
| Consolidate | No proposed physical table merge. Use projections for leads, pipeline and platform reporting. |

| Change and affected caller | Migration and compatibility | Security, cost, rollback and test |
|---|---|---|
| Restrict retention RPC callers; keep job and function signature | ACL and search_path only. Check scheduler role and effective ACL first. | Least privilege, no query-plan change. Restore recorded prior ACL/config if authorized; compare fresh/upgrade dumps and effective grants. |
| Bind actor and resource relationships in write paths | Detect existing mismatches; resolve individually. Add supporting parent keys, staged constraints and compatible PostgREST embeds. | Reject cross-tenant links. Extra indexes cost writes. Preserve old API shape; revert new constraints only after review; test nulls, deletion actions and wrong-tenant inserts. |
| Resolve subscriptions, entitlements and usage in shared backend services | Obtain rules from product. Shadow-compute across history; preserve current charges and raw events. | Enforce deterministic scope and retry accounting. Compare concurrent events, boundary timestamps and lookup plans. Return to old reads if results diverge. |
| Move Admin metrics to bounded aggregate RPCs and privileged changes to transactional RPCs | Preserve API version and old read path during comparison. Never infer cash or credits. | Restrict RPC to backend. Check totals above row cap, failure rollback and audit actor. |
| Legal version catalog | Store approved content prospectively. Preserve unmatched historical labels; no invented backfill. | Restrict writes and document access; test historic resolution and roll back reads without erasing evidence. |
| Retire mocks and old JSON compatibility | Remove callers first, export source data and compare old/new projections. Separate approval per removal. | Smaller exposure/payload; restore compatibility reads or separately retained export. Validate absence of mock traffic and unchanged user workflows. |
