---
name: avoria-repository-foundation
description: Bootstrap or change the Avoria Life pnpm monorepo, workspace packages, local infrastructure, developer tooling, or CI foundation.
---

## When to use

Use for initial repository setup or a focused change to the monorepo foundation. Not for gameplay feature implementation.

## Required inputs

- Repository/local workspace access.
- Approved technical architecture and task Acceptance Criteria.
- Runtime/package manager versions verified against current stable/LTS compatibility.
- Permission to edit repository files. Do not assume permission to push, deploy or alter production.

## Workflow

1. Inspect repository state, branch, uncommitted changes, package manager and conventions. Preserve user work.
2. Read root/scoped agent rules, architecture specification and accepted ADRs. Report Draft/Proposed conflicts before encoding decisions.
3. Verify compatible stable/LTS versions for Node.js, pnpm, Next.js, NestJS, Three.js, React Three Fiber, PostgreSQL, Redis, Prisma and test tooling. Record selected versions.
4. Establish the smallest useful pnpm workspace, strict TypeScript base config, lint/format scripts, environment validation and package scripts.
5. Scaffold agreed apps: web, api, realtime and worker. Create packages only for real boundaries: contracts, domain, database, game-config, game-client, shared and assets-manifest.
6. Add local Docker Compose for PostgreSQL (and PostGIS if accepted), Redis and health checks. Commit only safe placeholders in `.env.example`.
7. Add CI for frozen-lockfile install, lint, typecheck, unit tests and build. Add integration/E2E only when dependencies exist.
8. Document prerequisites, install, environment setup, local startup, migrations, tests and troubleshooting.
9. Verify boundaries: domain has no framework/ORM/cache imports; client has no server-only imports.
10. Run available checks, fix regressions from this change and report pre-existing failures separately.
11. Update docs and task evidence. Do not mark tasks Done unless Acceptance Criteria are met and verified.

## Output

Repository tree, key configs, reproducible setup commands, CI gates, selected versions, test commands/results, blockers and next dependency-ready task.

## Safety

Never run destructive database commands, overwrite user changes, publish secrets, push, deploy or modify production without explicit approval. Do not introduce microservices, Kubernetes, Kafka or extra infrastructure without an accepted ADR. Do not invent seed economy values or gameplay rules. If repository access is unavailable, provide an apply-ready plan/patch and do not claim files were created.

## Completion checklist

- [ ] Clean install works from lockfile.
- [ ] Workspace scripts run from root.
- [ ] Typecheck, lint and build pass.
- [ ] Local dependencies start with health checks.
- [ ] Environment variables are documented and validated.
- [ ] CI runs baseline checks.
- [ ] Package boundaries are documented and checked.
- [ ] README enables a new contributor to start.
