# Metric definitions
All event windows use UTC midnight inclusive through the following midnight exclusive. The end date in the UI is inclusive. Current inventory and recorded assignment statuses are snapshots, independent of the selected event window. No historical inventory reconstruction is available.

| Metric | Definition |
|---|---|
| Registered and active | Count startup rows; active and suspended use startups.status. Registered Founders count user rows. Subscription counts are assignment records by status. |
| Prospects and contacts | Count current prospect and contact rows. Qualified is icp_fit_score >= 70. Hot 90–100, High 70–89, Medium 50–69, Low 0–49, NULL unscored. Historical research uses ai_prospect units. |
| AI and workflow use | Sum usage_events.units by recorded kind. Recorded workflow cost sums cost_inr, denominated in INR. Missing invoice and token information is unavailable. |
| Hunter | Count hunter_requests by requested_at. Sum non-null reported_credits and show the count of reporting requests. NULL means no credited observations. Recorded HTTP errors count recorded responses with status >= 400. Allowance items use billing-cycle start, not request time. |
| Email | mail_messages with SUBMITTED and distinct request-key prefixes supply initial and follow-up submission counts by attempt creation timestamp. SEND_FAILED counts failed attempts. Delivery evidence counts email_events with delivered type. Replies count outreach_replies. Bounces count distinct messages with BOUNCED observations. Each measure uses one source. |
| Engagement | Recorded activities per kind; count distinct UTC activity dates, maximum timestamp and most frequent kind. Ties resolve by kind. User last_login_at is separately labeled. No invented sessions, online status or composite engagement score. |
| Trends | Sum units and recorded costs by UTC day containing an event. Days without observations are absent. |
| Money and health | Collected revenue, invoices, SES cost, real-time provider health and worker heartbeats are unavailable. Reporting reads do not contact providers. |

Hunter retention can cascade into message-related history. Retained inventory and retained operational event totals cannot establish all-time business activity.
