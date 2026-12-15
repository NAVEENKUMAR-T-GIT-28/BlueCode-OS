# Successor development and recovery protocol

Read current START-HERE, relevant HLD/LLD, Phase 11 report, actual source and tests. Verify Git HEAD and clean status. Historical Phase 10 docs remain valuable for backend invariants but do not define the current branch or Next.js execution modes.

Work incrementally on main; preserve stable-version as accepted recovery baseline. Owner alone performs GitHub fetch, pull and push. No stage, commit, tag or merge without explicit approval. No real credentials, hosted DB writes, migrations, live Hunter/Gmail/AI/payment operations or deployment without separate authorization. Preserve original Founder, Admin, schema/catalog, AI policy and existing API consumers. Backend changes only when necessary and justified. Preserve JS/JSX and existing visual design.

Deliver actual patch or ZIP with changed files, SHA256, preflight checks, timestamped backups where applicable, exact consolidated PowerShell commands and actual test evidence. Never claim tests not executed. Review staged contents for secrets; filename checks alone are insufficient. Keep source and encrypted DB/secret backups separate from handbook. Restore tests must be isolated.

## Local recovery inspection
```powershell
git status --short
git branch -vv
git show --no-patch 66f340fc876632ecb2144ffa84a3dc56d851bb71
git tag --points-at 66f340fc876632ecb2144ffa84a3dc56d851bb71
```
No network or destructive reset required. To inspect the accepted snapshot without changing active branch, use a separate local worktree after owner approval. Do not treat historical Phase 10 runbooks as current release gates.

## Provenance
Original V1.1 manifest verified before extension. Original Phase 10 entry renamed; remaining original payload retained byte-for-byte. Phase 11 report and source inventory extracted from BlueCode-Phase12A-Source-20261215-153258.zip; mode hardening described from actual patch; Phase 12A test counts and checkpoint from owner terminal logs. This is a documentation update only, not a fresh security audit or full final-tree reconstruction. Regenerate indexes and reconcile architecture references when the next full accepted source is available.
