# Founder page contracts

Public Founder registration at `POST /api/auth/register` requires four distinct accepted documents. Platform Terms uses ID `terms` and version `1.0`. Privacy Policy (`privacy`), Email Outreach Authorisation (`email`) and Subscription Policy (`billing`) use version `2026-12-02`. The request carries the full manifest title for each ID. The authenticated Super Admin directory at `GET /api/admin/document-acceptance-logs` reads the title and version recorded at acceptance, including historical values.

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

## APP-02 onboarding field contract

Every write derives the Founder and workspace from the authenticated session. Startup Setup uses one explicit `PATCH /api/startup?view=founder` with `account` and `startup`. Startup and Settings reads restore the corresponding camelCase keys. Settings retains its separate document and preferences contract.

| Form field | Request key | Stored field |
|---|---|---|
| Full name | account.name | users.name |
| Designation | account.designation | users.designation |
| Contact email | account.contactEmail | users.contact_email (login stays in users.email) |
| Mobile country code and national number | account.mobileNumber | users.mobile_number, e.g. `+44 7012345678` |
| Company name | startup.companyName | startups.company_name |
| Website | startup.website | startups.website |
| Industry and custom industry | startup.industry, startup.customIndustry | startups.industry, startups.custom_industry |
| Company size | startup.companySize | startups.company_size |
| Country and address | startup.country, startup.businessAddress | startups.country, startups.business_address |
| Product/service and problem solved | startup.product, startup.problemSolved | startups.product, startups.problem_solved |
| Profile stage saved | startup.setupComplete | startups.setup_complete |
| ICP profile name | name | icps.name |
| Preset and custom industries | industries | icps.industries (text array) |
| Target geography and size | geography, company_size | icps.geography, icps.company_size |
| Preset and custom decision-maker roles | roles | icps.roles (text array) |
| Target company types | target_company_types | icps.target_company_types |
| Target customer problem | pain_points | icps.pain_points |
| Fixed sales objective | objective | icps.objective |
| Review approval | updated_at on POST /api/icp/approve | icps.is_approved, icps.approved_at |
| HTTPS meeting link | startup.bookingUrl | startups.booking_url |

Startup completion requires a name, company, product and problem. Choosing Other requires custom industry text. Contact and company details are otherwise optional. ICP draft saves require name, industries, roles, geography, size and customer problem. Company types are optional. The existing fixed sales objective is normalized to its database value. The server rejects empty required values and the database checks the stored criteria again on approval. Edits clear approval. Review submits the displayed version and receives 409 if it has changed.

The live Builder saves through `PUT /api/icp`. Builder and Review restore the same draft using `GET /api/icp?view=founder`. Review joins the startup context at the API layer. Booking uses a separate HTTPS patch after approval. Navigation at `GET /api/auth/me?view=founder` derives `onboardingComplete` from the persisted profile, current approved ICP and booking link. This keeps interrupted or reopened drafts resumable without a second completion flag. Sender verification, files and portfolio links are excluded from the onboarding request.
