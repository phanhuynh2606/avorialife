---
name: avoria-database-migration
description: Design or apply PostgreSQL/Prisma schema changes, migrations, indexes, constraints or data backfills for Avoria Life.
---

## When to use

Use for database schema design, Prisma schema changes, SQL migrations, indexes, constraints and data backfills. Not for general gameplay implementation unless a schema change is part of that task.

## Required inputs

- Task and Acceptance Criteria.
- Current ERD/data dictionary and accepted ADRs.
- Current Prisma schema and migration history.
- Target environment and explicit authorization level (local, test, staging, production).

## Workflow

1. Inspect current schema, migrations, database state and repository status. Never assume the database is empty.
2. Read canonical ERD and domain specifications. Identify ownership, lifecycle, nullability, uniqueness and deletion semantics.
3. Classify the change: additive, compatible alteration, backfill, constraint tightening or breaking/destructive.
4. Propose tables/columns/types, defaults, indexes, constraints, foreign keys and retention behavior. Confirm unresolved domain semantics.
5. Design safe migration sequence. Prefer expand-migrate-contract where old and new code must coexist.
6. Update Prisma schema and generate a new migration. Never edit an already-applied migration.
7. Review generated SQL: lock duration, table rewrites, index build impact, null/default behavior and rollback/forward recovery.
8. Add/update repositories and tests. Test constraints, uniqueness, transaction behavior and migration from a representative prior schema.
9. Backfill only from authoritative existing data. Make backfills resumable/idempotent and observable; never invent values.
10. Run migration against disposable local/test DB first. Verify schema and application compatibility.
11. Document operational steps, backup requirements, expected duration and recovery plan for staging/production.
12. Report exact migration file, tests, risks and which environment was actually changed.

## Safety rules

Never run reset, drop, truncate, destructive migration or production backfill without explicit approval. Never mutate production based only on a task description. Never rewrite applied migration history. In MVP Player owns wallet and inventory; do not duplicate ownership at Account. Do not guess inventory capacity semantics, economy values, XP thresholds or animal cycle parameters. PostgreSQL is durable source of truth; Redis is not a ledger.

## Output

Schema/ERD impact, Prisma and SQL migration changes, tests and verification evidence, recovery plan, rollout ordering and operational warnings.

## Completion checklist

- [ ] Schema matches canonical ERD and approved domain semantics.
- [ ] Constraints/indexes enforce invariants.
- [ ] Migration is new, reviewed and safe for target environment.
- [ ] Migration tested from prior schema.
- [ ] Backfill is idempotent and source-backed if present.
- [ ] Application compatibility and tests verified.
- [ ] Recovery and rollout notes documented.
