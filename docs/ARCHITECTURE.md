# Application boundaries

The standalone Admin and updated Founder React apps call the same Express modular monolith. Bootstrap mounts Founder projections before legacy startup, prospect and dashboard handlers. Shared paths opt into the new contract with view=founder. Follow-up sequence routes delegate unqualified requests to the original record handler. Tracking routes remain ahead of authenticated outreach routes.

Founder authentication returns a token. Protected navigation reads identity and onboarding flags from auth/me. Page components fetch projections independently. Legacy workspace reads and snapshot saves remain available to the legacy client. Report generation and PDF export use the existing frontend.

The backend connects to Supabase with server credentials. Tenant-specific operations filter by the authenticated startup. PostgreSQL invoker views and aggregate functions provide summaries. The Founder save RPC updates account fields, startup fields and document operations in one transaction. Gmail delivery, tracking, Hunter discovery and follow-up workers remain in the operational modules.
