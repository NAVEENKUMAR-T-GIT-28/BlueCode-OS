# BlueCode OS - Database Architecture

## Schema 33 local candidate

Hosted schema remains 32. Local schema 33 adds recovery_limits and three auth_challenges columns (purpose, delivery_state, invalidated_at). See [full editable schema 33](schema-33-full.eraser) and [overview](schema-33-overview.eraser). Rendered images below remain historical schema 32; schema 33 exports pending. Operator maintenance: run `backend/supabase/maintenance/recovery_limits_cleanup.sql` periodically in separate transactions (proposed daily, repeat batches until fewer than 1000 deleted). Scheduling is not installed.

## Hosted schema reference

| Property | Value |
|---|---|
| Database | PostgreSQL / Supabase |
| Schema version | 32 |
| Source commit | cc1db25 |
| Checkpoint | checkpoint/email-local-schema-32 |
| Diagram format | Eraser.io Entity Relationship |

The authoritative database definition is
[01_schema.sql](../../../backend/supabase/01_schema.sql).

## Database overview

Simplified representation of the database entities,
primary keys and important relationships.

[Editable Eraser source](schema-32-overview.eraser)

![Database overview](schema-32-overview.png)

## Full database schema

Detailed representation of tables, columns and
foreign-key relationships.

[Editable Eraser source](schema-32-full.eraser)

![Full database schema](schema-32-full.png)

## Module classification

- Blue: Identity and workspace
- Green: Subscription and accounting
- Purple: Prospect discovery and AI
- Orange: Outreach and Gmail
- Yellow: Follow-ups and tracking
- Grey: Admin

## Editing the diagrams

1. Open https://app.eraser.io/.
2. Create or select an Entity Relationship diagram.
3. Open the corresponding .eraser source file.
4. Copy its contents into the Eraser code editor.
5. Export the updated diagram as PNG.

## Maintenance policy

Whenever a database migration changes tables,
columns or relationships:

1. Update the canonical SQL schema.
2. Verify database contracts and migration safety.
3. Update the full and overview Eraser source files.
4. Export the corresponding PNG diagrams.
5. Update the schema version and source reference.
6. Record the change in the master implementation plan.
7. Include the documentation in the Git checkpoint.

Git history preserves previous diagram versions.

## Limitations

These diagrams are architectural references.
Composite foreign keys are represented as individual
column relationships.

RLS policies, grants, triggers, SQL functions,
indexes and check constraints are not fully represented.

The canonical SQL schema remains authoritative.

## WebP alternatives

Lossless WebP versions are also available:

- [Full database diagram](schema-32-full.webp)
- [Database overview](schema-32-overview.webp)

Maintain both PNG and WebP exports alongside the
editable Eraser source whenever the schema changes.
