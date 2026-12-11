# Founder page contracts

All paths below use the /api prefix and require a Founder bearer token. Pagination uses page and limit, defaults to 25 rows and caps the page at 100 rows. List responses carry data and pagination. An unavailable monthly report returns eligibility and a null summary.

| Page | Requests | Result |
|---|---|---|
| Authentication | POST auth/login or auth/register, GET auth/me?view=founder | Token, user and targeted navigation |
| Dashboard | GET dashboard?view=founder | Counts, up to three priority prospects and four activities |
| Startup setup | GET or PATCH startup?view=founder | Company, contact account and document metadata |
| Settings | GET or PATCH settings | Profile, preferences, booking URL and subscription |
| Booking setup | PATCH startup?view=founder | Validated HTTPS URL |
| Documents | GET or POST documents, GET/PUT/DELETE documents/{id} | Metadata by default, content on individual read |
| ICP | GET icp?view=founder, PUT icp, POST icp/approve | Current profile and approval |
| Prospects | GET prospects?view=founder | Filtered prospect cards and exact total |
| Leads | GET leads | Ranked cards and tenant-wide priority counts |
| Intelligence | GET prospect-reference?ref=..., GET prospects/{uuid}?view=founder | Authorized detail, evidence and contacts |
| Decision makers | GET decision-makers | Searchable contact page and counts |
| Pipeline | GET pipeline | Stage counts and filtered page |
| Next best action | GET next-best-action | Bounded evidence and approval availability |
| Outreach | GET outreach and outreach/{id}, GET outreach/approval-status | Existing operational drafts and explicit Founder approval availability |
| Follow-ups | GET follow-ups with stage or view, GET follow-ups/automation/status | Existing sequences and due records |
| Reports | GET reports?type=pilot or monthly | Eligibility, period, quotas and aggregate |
| Plans and usage | GET plans, GET usage | Catalog, selected plan, subscription and tracked units/cost |

The Founder mock sample-draft and batch APIs have no equivalent verified live campaign workflow. Legacy /workspace remains available. The source OpenAPI specification is backend/src/docs-openapi.js and the application serves /openapi.json.
