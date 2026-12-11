# DB-03 usage fields and operation mapping

## usage_events

| Field | Source and meaning |
| --- | --- |
| id | Database identity. Identifies an accounting row. |
| startup_id | Server-derived workspace owner. Part of the operation's unique identity. |
| user_id | Optional same-workspace actor. The composite FK permits retaining usage after actor removal. |
| kind | Existing kinds: ai_prospect, ai_evaluation, dm_search, email_draft, email_sent and follow_up. The last two legacy categories do not replace the Gmail submission ledger. |
| units | Recorded consumed units. Keyed reservations start at zero. Only confirmed rows can have positive units. |
| cost_inr | Nullable numeric(10,2). A known amount may exist on a failed or uncertain operation. Keyed explicit zero is known zero. The read view maps ambiguous legacy unkeyed zeros to NULL without changing stored values. Sums are subtotals of recorded amounts and are NULL if no amount is known. |
| created_at | Database timestamp of the reservation or legacy event. Reports using this field group by reservation time. |
| operation_key | New nullable text. A stable action identifier supplied by the trusted backend. Unique with startup_id. Legacy inserts may omit it. |
| outcome | New text. Keyed records start pending. Pending can settle to confirmed, failed or uncertain. Uncertain can settle to confirmed or failed. Terminal outcome and units are immutable. A missing cost can be supplied later. Repeating an identical settlement is safe. |

## Execution paths

| Operation and frontend trigger | Express, execution and authoritative record | Consumption, failures and retries |
| --- | --- | --- |
| Prospect research, Founder Prospects search | POST /api/discover → discoverCompanies → Hunter discover/domain-search → hunter_save | Each provider attempt has a hunter_requests row. A new eligible Hunter prospect charges an item in hunter_allowances. The tenant/cycle/kind/domain hash deduplicates while quota enforcement and persistence share a transaction. A search with no result can still incur reported credits. Current prospects can be imported or removed independently. |
| Prospect evaluation during discovery | Same request → scoring.evaluate → hunter_save | Local scoring uses ICP rules. No paid AI call occurs. A qualifying domain can consume a lead allowance at score 70 or above. Client-supplied scores and edits cannot establish AI consumption. |
| Decision-maker discovery | POST /api/contacts/find → findContacts → Hunter domain-search, contact selection and hunter_save. The current Decision Makers page reads the directory. | An approved ICP, Hunter prospect, target roles and matching contact are required. The durable contact allowance charges per domain/cycle, rather than per button click or per returned email. The existing SQL can reserve the domain allowance before declining a conflicting primary contact. Report the actual charge. |
| Email draft creation and sample generation | POST /api/outreach stores a draft. The mock-only UI button calls POST /api/outreach/ai/generate/:id for a fixed sample. | Neither path executes a paid model. Previously, a client draft_provider value initiated an unawaited recordUsage insert. Its promise handlers ignored database errors and defaulted cost to zero. The helper and call are removed. Creating a manual or sample draft contributes no paid AI event. |
| Initial email, Founder approves and sends | POST /api/outreach/messages/:id/sync with action send → processMessage → sendDraft → Gmail messages/send | A unique workspace/request_key reservation precedes delivery. Count only SUBMITTED rows with an outreach: key. Rejection, SENDING and DELIVERY_UNKNOWN do not count. A stored receipt repair can update the outreach state without sending again. |
| First follow-up | Founder sequence controls, PATCH /api/follow-ups/:id, then the leased worker → deliverStage → reserve_followup_message → Gmail | Count a SUBMITTED followup key ending in :1. An explicit 429 can release the rejected worker reservation. Ambiguous delivery requires receipt reconciliation. |
| Second follow-up | Same worker and service, subject to the existing sequence approval, timing and stop conditions | Count the distinct SUBMITTED key ending in :2. Later retries can reconcile the stored message. Reply sends have a separate key and do not consume first/second follow-up units. |
| Hunter requests and credits | requestHunter records an attempt before dispatch and records HTTP outcome and numeric credits returned by Hunter | Request count, allowance items and reported credits are three different quantities. Missing credit metadata remains NULL, including on errors. A failed status write requires checking the attempt before another provider request. A manually repeated external search can incur a new charge. |
| Future paid AI execution | No active paid AI generation/evaluation provider path was found. The server-side reservation and settlement functions are available for a future integration. | Only the successful inserter receives dispatch permission. A duplicate, pending or uncertain reservation never authorizes redispatch. Provider acceptance followed by a DB failure requires receipt reconciliation. Only provider-verified INR costs should be supplied. No rate or currency conversion is inferred. |

## Consumers and quota boundaries

Founder Report Section 07 and the Admin aggregates read the same allowance and mail tables. Research, qualified-lead and contact allowance rows have a cycle anchor but no execution timestamp. They are grouped by cycles beginning in the selected interval. Email counts use the reservation time of confirmed submissions. Team size is a current inventory count. The existing Hunter subscription and cycle rules still enforce its quotas. Displayed email allowances are catalog references; this change introduces no new blocking, renewal or reset policy.

Founder /usage returns tenant-scoped unit totals and a public plan projection. Admin usage detail reads usage_accounting, and the Admin dashboard, trends, workspace, report and user RPCs aggregate the same metering data. User projections filter by actor. Dollars, tokens and inferred Hunter credits are never derived from counted units. The historical overview.js service still contains prototype calculations but is not mounted by the authenticated Admin router. [Implementation](DB03_USAGE_IMPLEMENTATION_REPORT.md)
