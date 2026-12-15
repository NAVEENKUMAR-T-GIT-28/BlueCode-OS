# Source navigation indexes
Generated from the normalized Phase 10 review archive, not from a live database. 455 source/reference paths, 65 OpenAPI operations, 357 SQL declaration occurrences and 98 route source matches. Counts include historical declarations, legacy source and repeated SQL definitions; they are not counts of active endpoints or current database objects.

- openapi-endpoints.csv: documented operations; consult bootstrap/modules.js for mounted routes.
- route-source-locations.csv: static source matches, including unmounted legacy routes; not a complete parser.
- schema-declarations.csv: table/function/view/trigger/index declaration locations; final replacement wins.
- schema-alter-and-security.csv: ALTER, grant, revoke and policy statement starts; inspect full SQL for effective privileges.
- migration-inventory.csv: normalized-text hashes (not original byte hashes); use actual source for deployment checksums.
- source-file-inventory.csv: path locator, not a source backup.
- test-inventory.csv: available test files, not test execution evidence.

Historical database diagrams are schema 40; do not treat them as current physical schema. Canonical schema 46 is in the separate source archive. Exact runtime schema and effective grants require a disposable install or authorized read-only catalog inspection.
