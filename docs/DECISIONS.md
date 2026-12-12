# Decisions

Historical RC1 record. Paths below describe that checkpoint. For the current layout and archive locations, see [the RC2 cleanup report](CLEANUP_RC2.md).

Use founder-migration as the source candidate. The 23 official counterparts matched the independently archived baseline. founder-validation holds two PostgreSQL clusters, a loopback test harness, a single-user SQL helper and previous execution logs. The SQL fixtures are in founder-migration/backend/tests.

Preserve the Founder migration bytes because persistent deployment history is unknown. Retain generated priority based on icp_fit_score. Count distinct owned prospects with draft records for pilot progress. Treat stored approval and billing evidence conservatively. Monthly eligibility stays unavailable. Keep the original usage lower bound and unit/cost semantics.
