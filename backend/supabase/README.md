# Fresh Supabase setup

Use a new empty Supabase project only. Run `01_schema.sql` once in SQL Editor, then `02_seed.sql`. PostgreSQL 15+ required. No migration or demo seed. No scheduled provider jobs enabled.

Run `select public.bluecode_schema_version();` (expected 15), then `select code,price_inr,max_icps,max_emails from public.plans order by price_inr;` (four rows). Application backend uses server-only service role; never expose it to browser. Do not start legacy workers or backend until refactored.

Runtime SQL validation pending. This is initialization, not final workflow acceptance. See ../../docs/BLUECODE_IMPLEMENTATION_PLAN.md.
