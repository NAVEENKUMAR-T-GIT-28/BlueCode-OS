# BlueCode OS | Engineering continuity dossier
**15 December 2026 · Phase 10 internal RC1 · Schema 46**

This documentation-only archive is designed to survive loss of the original account, chat history and development machine. It covers the existing Founder React application, Express backend, PostgreSQL database and retained Admin application. It excludes the separate Next.js frontend and its integration work. No executable application source, database dump, credentials or Git history is bundled. Keep the source and recovery bundle separately.

## Executive decision
Internal Founder RC1: GO with restrictions. Production: HOLD. Genuine discovery → qualification → contact retrieval is not proven end to end. Real Gmail delivery and reply were verified using a synthetic downstream prospect. Never represent that as a genuine qualified lead.

## Reading order
1. [System and implementation guide](01-System-and-Implementation.md): product, architecture, module ownership and business rules.
2. [Operations and recovery](02-Operations-and-Recovery.md): safe startup, environment, backup and restore.
3. [Acceptance and roadmap](03-Acceptance-and-Roadmap.md): current evidence, defects and release gates.
4. [Development protocol](04-Development-Protocol.md): how to safely continue work.
5. [Source navigation](indexes/README.md): generated endpoint, schema, test and file inventories.
6. [Original HLD](reference/architecture/HLD.md) and [LLDs](reference/architecture/lld/): full design rationale and detailed acceptance contracts.
7. [Development history](reference/BLUECODE_DEVELOPMENT_HISTORY.md), [implementation plan](reference/BLUECODE_IMPLEMENTATION_PLAN.md), [known issues](reference/KNOWN_ISSUES.md), [API contract](reference/contracts/API.md) and OpenAPI JSON.

## Identity and authority
- Accepted main HEAD: `8bb5bc3fc438e4c9b4ef6955270ada739537cc04`.
- Tag: `checkpoint/rc1-phase10-internal-verified`.
- Previous HEAD: `25354a27b0be6b5855178e29b30f995690d106b5`, tag `checkpoint/rc1-gmail-reply-verified`.
- Prior Hunter checkpoint: `88c212ffecd72750b82539bbe04ffd7070ed5767`.
- Source evidence: uploaded `BlueCode-RC1-Phase10-Review.zip`, checked against the accepted Phase 10 patch. After normalizing CRLF in a temporary extraction, Git reverse-apply check passed. This verifies patch compatibility, not the full Git tree identity. Commit/tag and runtime evidence come from the owner-provided terminal and acceptance report.
- Source review and documentation generation did not rerun the Windows runtime suite or contact any provider.

## Resolve conflicts correctly
The HLD and LLDs describe both target and implemented behavior. Historical README files and early plan sections contain stale schema numbers, Bearer authentication, legacy routes and unfinished migration instructions. Do not treat these as current. Use the latest accepted owner decision, actual mounted routes, schema 46 SQL and regression tests; reconcile discrepancies explicitly. This dossier provides the current interpretation. The preserved reference documents are historical evidence, not new authorization.

## First day for a new maintainer
Recover the Git bundle, verify HEAD and clean tree, read this guide and relevant LLDs, install dependencies, start isolated local mode, verify readiness and run the regression suite. Do not enable live providers, apply migrations to existing databases, seed a shared workspace or commit changes merely to get the application running.


## V1.1 extended handbook
Read `extended/05-Database-Atlas.md`, `06-API-Contract-Handbook.md`, `07-Architecture-Decisions.md`, `08-Workflow-Sequence-and-State-Atlas.md`, `09-Security-Threat-Model.md`, `10-Release-and-Recovery-Drills.md`, `11-Traceability-and-Quality-Gates.md` and `12-Database-Live-Verification.md` in order. The SVG and DOT relationship map is static declaration evidence, not a verified live ERD. CSV catalogs are searchable reference aids. Existing HLD/LLDs and history are retained; proposed operational procedures are not accepted production policy.
