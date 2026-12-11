# Founder consolidation — 2026-12-10

Historical RC1 record. Paths below describe that checkpoint. For the current layout and archive locations, see [the RC2 cleanup report](CLEANUP_RC2.md).

Merged the page-wise Founder backend, frontend, migration and original SQL fixtures. The file-by-file comparison is validation-evidence/source-comparison.json. Final changed paths and reasons are in validation-evidence/modified-files.json.

- Founder projections and legacy detail reads filter related records by startup. Authorization, bounded list filters and canonical UUID links preserve the existing legacy reference contract.
- Authenticated UI state remounts on token replacement or expiry. Late responses are rejected. The login-attempt limit excludes authenticated navigation bootstrap, which remains subject to the global API limit.
- Profile forms use targeted changes. Booking comparisons use the latest saved state. Notification preferences persist with the Settings save. Live forms no longer use mock persistence shims.
- Dashboard uses distinct prospects with drafts, actual due follow-ups and bounded activity. Null scores retain their own category. Usage preserves the original lower time bound and cost contract.
- Live outreach draft editing and approval send the backend's distinct payloads. Unsupported attachment selection, sample generation and workflow simulation are isolated from live use.
- Added canonical schema, separate plan seed, SQL fixtures, physical catalog, API export, local integration evidence and release instructions.
