# Proposed cleanup

Historical RC1 record. Paths below describe that checkpoint. For the current layout and archive locations, see [the RC2 cleanup report](CLEANUP_RC2.md).

Retain founder-migration and founder-validation until all release checks pass and the owner approves archival. Keep both frontends and the Admin application. Mail observations identify provider events by message and event key, while email events support operational tracking. Usage events drive billing estimates, Hunter requests track provider operations, and audit records support accountability. Preserve all of them pending a consumer and retention review. Before adding tenant-composite foreign keys, run read-only orphan, duplicate and child/parent ownership checks on a representative authorized snapshot. Review results before proposing constraints or remediation.
