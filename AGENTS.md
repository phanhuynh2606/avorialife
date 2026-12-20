# Avoria Life — Repository Agent Instructions

## 1. Authority and scope

- This file governs the repository. Scoped AGENTS.md files add local guidance. CLAUDE.md is an entry point only.
- Read the relevant Notion spec, task Acceptance Criteria and accepted ADRs before implementation. Stay within the approved phase. Only the Product Owner can approve a proposal.
- On conflict, preserve user work and data, identify the sources and their status, and prefer owner-confirmed decisions and accepted ADRs over drafts. Report the smallest resolution and wait when approval is required. Never silently change scope or persistent data.

## 2. Project baseline

- pnpm workspaces, strict TypeScript, Next.js App Router, Three.js + React Three Fiber (WebGPURenderer/TSL with WebGL2 fallback, ADR-046).
- NestJS modular monolith, separate Socket.IO process, PostgreSQL with Prisma and controlled SQL, PostGIS where required, Redis for ephemeral state and BullMQ for jobs.
- Use Vitest, Playwright and k6 where appropriate. Check stable/LTS compatibility before selecting versions and record versions in the repo.

## 3. Architecture invariants

- Clients send intent. The server validates ownership, state, cooldowns, speed, route and walkability. Never trust client-supplied owner IDs, prices, XP, rewards, durations or inventory changes. Display server or published config values in the UI.
- In MVP each Account has one Player with one Character and one Home. Wallet and inventory belong to Player. Character owns appearance and equipment referencing Player-owned items.
- Currency, inventory, purchases, rewards and harvest require atomic writes and appropriate idempotency. PostgreSQL is the durable source of truth. Never use Redis as a ledger or durable event log.
- Keep gameplay parameters in validated, versioned game-config, including crops, animals, items, prices, XP, levels, rates, durations and unlocks.
- Realtime handles shared zones and live interactions, including movement, presence, chat, multiplayer mini-games, rides and driving exams. Compute private home and farm production from timestamps without simulating offline players continuously.
- A new microservice requires an accepted ADR.

## 4. Repository layout

Read the [project map](docs/engineering/STRUCTURE.md) before adding files. Update it in the same commit when folders, packages or shared helpers change. Only create packages with a real boundary or consumer.

## 5. Dependency boundaries

- Web uses public contracts, game-client, config and client-safe pure domain helpers. Web and Admin must never import server repositories, API internals or database code.
- Admin is a separate internal app. Call only protected Admin endpoints through public contracts. Enforce distinct Admin authentication and RBAC server-side on every action. UI visibility grants no permissions.
- Admin writes go through validated use cases with transactions and idempotency where applicable. Audit sensitive actions with actor, action, target, timestamp, reason and correlation ID. Never log credentials or tokens.
- API and realtime reuse application/domain use cases. Keep domain deterministic where practical and independent of frameworks, rendering, transports, persistence, caches and request objects.
- Contracts contain transport-neutral schemas and types, free of secrets and server logic. Database owns persistence behind explicit exports. Avoid circular dependencies.

## 6. TypeScript and quality

- Use strict TypeScript. Avoid `any`, isolate and explain unavoidable interop. Never suppress errors globally to pass a build.
- Validate environment variables at startup and untrusted input at API, WebSocket, worker and configuration boundaries. Maintain `.env.example` without secrets.

## 6a. Code organization

- Follow the [placement and naming rules](docs/engineering/STRUCTURE.md#6-quy-ước-đặt-mã-nguồn). No speculative folders or wrappers.
- Keep files cohesive, aim for ≤500 lines and split files over 800 lines by responsibility when next touched.
- Import packages via public entries, never private source paths. Use relative imports internally. Keep barrels at package entry points only.
- Define entity codes only in their config. Branch on data such as services or sale locations. Declare enum-like values once as an `as const` object, derive types and reference named members.
- Remove obsolete code, schemas, assets and tests when replacing them. Keep prototypes under `app/lab/` and remove old implementations retained only by labs.

## 7. Database and migrations

- Every schema change needs a new migration, impact analysis and rollback/forward-recovery note.
- Never edit an already-applied migration.
- Never run reset, drop, truncate, destructive migration or production backfill without explicit approval.
- Use constraints/indexes for enforceable invariants and transactions for multi-record mutations.
- Backfills must be source-backed, resumable, idempotent and observable.
- Do not invent shared economy seed data, inventory capacity semantics, XP thresholds or animal cycle values.

## 8. API, realtime and workers

- Version REST routes (initially `/v1`) and validate request/response contracts.
- WebSocket events use colon-delimited names: `zone:join`, `player:move`, `chat:send`, `command:error`.
- Authenticate connections and authorize every command. Validate payload size, rate and state.
- Jobs must be idempotent, retry-safe, observable and bounded; define backoff and terminal failure behavior.
- Use an outbox or durable queue for important events that must not be lost.

## 9. Testing and Definition of Done

### Pre-release test accounts and data

While Avoria Life is pre-release, agents have standing permission to create and sign in to as many disposable test accounts as needed on local, dev, QA and staging environments. When a test requires login or a specific state, set it up and run the flow without asking the user for credentials or seed approval.

Seed or adjust synthetic data for those accounts as needed, including level, XP, currency, inventory, vehicles, farm state and quest progress. Use existing fixtures, APIs or scoped database seeds. Keep synthetic values isolated from shared economy defaults and published config. Preserve other users' records and keep credentials out of Git, reports and logs. Production changes and destructive database operations still require explicit approval.

### Verification

- Unit tests: domain rules, validation and deterministic calculations.
- Integration tests: transactions, repositories, authorization and job idempotency.
- Contract tests: REST/WebSocket compatibility where relevant.
- E2E tests: critical browser flows.
- Security tests: ownership spoofing, replay, duplicate requests, privilege escalation and rate limits where relevant.
- Done means Acceptance Criteria pass, relevant tests, formatting, lint, typecheck and build pass, docs/config updated, and limitations reported.
- Mandatory Gameplay Documentation: Whenever adding or modifying any gameplay mechanic (formulas, energy, farm/animal rules, crops, recipes, timers, pricing, drop rates), you MUST synchronize and update Notion page `27 — Cẩm Nang Thế Giới & Cơ Chế Gameplay (Player Wiki & Web Guide)` before marking the task Done.
- Exception (ADR-026): Numeric-only changes published through Admin do not require manually editing Notion page 27. The public guide tables and wiki Markdown read the Published config. Changes to rules or mechanics still require updating page 27.
- Config Domain Editorial Rule (ADR-026): Whenever adding or modifying a `ConfigDomain` in `packages/game-config/src/config.ts`, you MUST update its Vietnamese labels in `packages/game-config/src/patch-notes.ts`, classify/add its live tables in `packages/game-config/src/guide-tables.ts` (`GUIDE_DOMAIN_STATUS`), and wire Admin config editing where applicable in the same PR.
- Player Changelog Rule: Every change a player can see (new feature, new content, behaviour change, notable bug fix) MUST add a short Vietnamese line, written for players, to the top entry of `apps/web/src/lib/whats-new.ts` in the same commit (create a new dated entry if the top one is older than today). Internal work (admin, CI, refactor, tests) is excluded.
- Never claim a test passed unless it was executed. Include commands and results.

## 10. Git and operational safety

- Preserve unrelated files and uncommitted work. Keep changes focused. Separate staging and production credentials and configuration.
- Do not commit secrets, local DB files, user data or generated build output.
- Do not commit, push, deploy, rotate secrets or modify production without explicit authorization.
- Before each authorized commit, append a Vietnamese entry to `docs/reports/YYYY-MM-DD.md` using Vietnam time (UTC+7). Create the file on the first commit of the day and add its link once to [REPORT.md](REPORT.md), newest date first. Preserve earlier entries from both machines. Stage the report with the work, check `git diff --cached` against the entry, then commit them together.
- Before each authorized push, review the outgoing commits against the daily reports. If work is missing, record it in today's report with the affected commit IDs and commit that correction before pushing. If that commit is not authorized, wait for authorization before proceeding. Do not rewrite history or duplicate entries for an already documented push.
- Keep lockfile consistent with manifests.
- Record material architecture decisions in ADRs.

## 11. Agent workflow

1. Read this file, scoped AGENTS.md and the latest daily report linked from [REPORT.md](REPORT.md). Compare the branch and base with `git status -sb` and `git log -1 --oneline` before editing.
2. Verify before fixing: before implementing any bug-fix task (including bugs listed in Notion tasks or audit docs), re-verify on the latest code/branch (and reproduce when practical) that the issue is a real, still-present bug—not already fixed or intended behavior—and skip with an explicit note if it is not.
3. Check dependencies, load relevant skills and make the smallest complete change. Do not invent requirements, values, schema fields or API behavior. For unresolved product or persistence decisions, stop, describe options and ask one focused question.
4. For uncommitted work leave a [daily draft](docs/README.md#bàn-giao-giữa-hai-máy) marked `Chưa commit`, link its date in the index and finalize it before committing. Keep unfinished work visible. Read-only sessions need no entry.
5. Summarize files, behavior, commands and results, migration/config/manual steps, risks, unmet criteria and the next dependency-ready task. Confirm page 27 sync where applicable. Never silently change task status.

## 12. Documentation

Use the [documentation guide](docs/README.md). For new evidence, reuse or create a kebab-case topic with its first document under `docs/handoff/`. Keep feature folders inside topics. Update the [index](docs/handoff/README.md) and project map. Link across topics instead of duplicating evidence.

## 13. Review guidelines

- Apply [SECURITY.md](SECURITY.md) and the [threat model](docs/threat-model.md). Flag `dangerouslySetInnerHTML` with player content, tokens in `localStorage`, secrets in `NEXT_PUBLIC_*` and client-only authorization or gameplay decisions.
- Review [Web](apps/web/AGENTS.md) and [Admin](apps/admin/AGENTS.md) against their own UI rules.
