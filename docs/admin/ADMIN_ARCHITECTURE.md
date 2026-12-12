# Admin architecture
The standalone console loads a single directory, detail or metric projection per request. Express authenticates the operator before selecting an allowlisted projection. PostgREST applies pagination and exact counts in PostgreSQL. Dashboard, date-window reports and transactional updates use service-role-only SQL functions.

Route groups cover auth and sessions, dashboard, users, startups and workspace aliases, subscriptions and plans, activity, prospect inventory, AI and Hunter accounting, email and follow-ups, campaign records, reports, audit and readiness. The overview compatibility route is excluded from page bootstrap. No provider client is invoked by a monitoring read.
