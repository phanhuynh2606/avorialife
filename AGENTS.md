# Avoria Life — Repository Agent Instructions

## 1. Authority and scope

- This is the canonical repository-wide instruction file for all coding agents and contributors.
- `CLAUDE.md` is only a Claude Code entry point and MUST defer to this file. Do not maintain duplicate rule sets.
- More specific nested `AGENTS.md` files may add scoped guidance but must not contradict this file.
- Accepted product decisions and ADRs take precedence over assumptions. Draft/Proposed documents are not approved decisions.
- Never promote a proposal to Accepted without explicit Product Owner approval.
- Read the relevant Notion specification and task Acceptance Criteria before implementation.

## 2. Project baseline

- Monorepo: pnpm workspaces + strict TypeScript.
- Web shell: Next.js App Router.
- Game client: Three.js + React Three Fiber (WebGPURenderer/TSL, WebGL2 fallback) + TypeScript (ADR-046).
- Backend: NestJS modular monolith.
- Realtime: separate Node.js process using Socket.IO for shared city zones.
- Persistence: PostgreSQL (+ PostGIS only where required), Prisma with controlled SQL.
- Ephemeral coordination/cache: Redis.
- Background jobs: BullMQ.
- Tests: Vitest, Playwright, k6 where appropriate.
- Verify current stable/LTS compatibility before selecting versions; record actual versions in the repo.

## 3. Architecture invariants

1. Server-authoritative gameplay: client sends intent; server validates ownership, state, cooldowns, movement, prices, rewards, XP and inventory.
2. Domain logic must not depend on NestJS, Next.js, Three.js, Socket.IO, Prisma, Redis or HTTP request objects.
3. Keep a modular monolith. Do not introduce microservices without an accepted ADR.
4. In MVP, Account:Player is 1:1. Wallet and inventory belong to Player, not Account.
5. MVP has one Character and one Home per Player.
6. Character owns appearance/equipment state; equipped items reference Player-owned inventory.
7. Currency, inventory, purchases, rewards and harvest mutations require atomic writes and appropriate idempotency.
8. Crop, animal, item, level, XP, price, duration and unlock parameters are validated, versioned data/config—not hard-coded UI constants.
9. Realtime is for shared city zones, presence, movement and chat. Private home/farm production is timestamp-based; do not continuously simulate every offline player.
10. PostgreSQL is durable source of truth. Redis is not the ledger or a durable event log.
11. Never trust client-supplied owner IDs, sell prices, reward amounts, XP gains, crop durations or authoritative movement speed.
12. Do not expand scope beyond the task's approved phase.

## 4. Target repository layout

```text
avoria-life/
├── AGENTS.md
├── CLAUDE.md
├── README.md
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.base.json
├── .editorconfig
├── .gitignore
├── .env.example
├── apps/
│   ├── web/                 # Player-facing Next.js shell and 3D canvas mount
│   ├── admin/               # Separate internal Next.js Admin Dashboard
│   ├── api/                 # NestJS REST API, including protected admin endpoints
│   ├── realtime/            # Socket.IO zone gateway
│   └── worker/              # BullMQ consumers and scheduled jobs
├── packages/
│   ├── contracts/
│   ├── domain/
│   ├── database/
│   ├── game-config/
│   ├── game-client/
│   ├── shared/
│   └── assets-manifest/
├── infra/
│   ├── compose/
│   ├── docker/
│   └── reverse-proxy/
├── docs/
│   ├── adr/
│   ├── engineering/
│   └── runbooks/
└── tools/
```

Create only packages with a real boundary or consumer; avoid empty scaffolding.

## 5. Dependency boundaries

- `apps/web` may use public contracts and `game-client`; never import server repositories or database internals.
- `apps/admin` is a separate internal web application. It may call only protected Admin API endpoints through public contracts; it must never import `packages/database`, access PostgreSQL directly, or share player-facing authorization assumptions.
- Admin authentication and RBAC are enforced server-side for every endpoint/action. UI visibility checks are usability only, never authorization.
- Admin writes must go through application/domain use cases with validation, transaction and idempotency where appropriate. Sensitive actions require audit records with actor, action, target, timestamp, reason and correlation ID; never log credentials or tokens.
- Staging and Production use separate configuration/credentials. Production-impacting actions require explicit authorization and appropriate confirmation.
- `apps/api` and `apps/realtime` may call shared application/domain use cases; never duplicate business rules.
- `packages/domain` stays framework-agnostic and deterministic where practical.
- `packages/contracts` contains schemas/types and transport-neutral payloads, not secrets or server logic.
- `packages/database` owns persistence implementation behind explicit exports.
- `packages/game-config` validates and versions content. Client values are never authoritative.
- Avoid circular dependencies and private cross-package imports.

## 6. TypeScript and quality

- Use strict TypeScript. Avoid `any`; isolate and explain unavoidable interop.
- Validate untrusted input at API, WebSocket, worker and configuration boundaries.
- Validate environment variables at startup. Commit `.env.example`, never secrets.
- Run lint, formatting, typecheck, tests and build relevant to the change.
- Do not suppress errors globally to make a build pass.
- Keep modules cohesive and comments focused on non-obvious invariants/security.

## 7. Database and migrations

- PostgreSQL is the durable source of truth.
- Every schema change needs a new migration, impact analysis and rollback/forward-recovery note.
- Never edit an already-applied migration.
- Never run reset, drop, truncate, destructive migration or production backfill without explicit approval.
- Use constraints/indexes for enforceable invariants and transactions for multi-record mutations.
- Backfills must be source-backed, resumable, idempotent and observable.
- Do not invent economy seed data, inventory capacity semantics, XP thresholds or animal cycle values.

## 8. API, realtime and workers

- Version REST routes (initially `/v1`) and validate request/response contracts.
- WebSocket events use colon-delimited names: `zone:join`, `player:move`, `chat:send`, `command:error`.
- Authenticate connections and authorize every command. Validate payload size, rate and state.
- Movement is server-authoritative; validate speed, route and walkability.
- Jobs must be idempotent, retry-safe, observable and bounded; define backoff and terminal failure behavior.
- Use an outbox or durable queue for important events that must not be lost.

## 9. Testing and Definition of Done

- Unit tests: domain rules, validation and deterministic calculations.
- Integration tests: transactions, repositories, authorization and job idempotency.
- Contract tests: REST/WebSocket compatibility where relevant.
- E2E tests: critical browser flows.
- Security tests: ownership spoofing, replay, duplicate requests, privilege escalation and rate limits where relevant.
- Done means Acceptance Criteria pass, relevant tests run, lint/typecheck/build pass, docs/config updated, and limitations reported.
- Mandatory Gameplay Documentation: Whenever adding or modifying any gameplay mechanic (formulas, energy, farm/animal rules, crops, recipes, timers, pricing, drop rates), you MUST synchronize and update Notion page `27 — Cẩm Nang Thế Giới & Cơ Chế Gameplay (Player Wiki & Web Guide)` before marking the task Done.
- Never claim a test passed unless it was executed. Include commands and results.

## 10. Git and operational safety

- Make focused changes; preserve unrelated files and uncommitted user work.
- Do not commit secrets, local DB files, user data or generated build output.
- Do not commit, push, deploy, rotate secrets or modify production without explicit authorization.
- Keep lockfile consistent with manifests.
- Record material architecture decisions in ADRs.

## 11. Agent workflow

At task start:

1. Read this file and the nearest scoped `AGENTS.md`.
2. Read task, Acceptance Criteria, linked specs and accepted ADRs.
3. Inspect repository status before editing.
4. Identify dependencies and unresolved decisions; ask one focused question if blocked.

During work:

- Make the smallest complete change.
- Load relevant Skills for repeatable workflows.
- Do not invent requirements, configuration values, schema fields or API behavior.
- If implementation reveals a product/persistence ambiguity, stop and report options.

At handoff:

- Summarize files changed and behavior delivered.
- List commands/tests actually run and results.
- State migrations/config/manual steps.
- Confirm synchronization with Notion `27 — Cẩm Nang Thế Giới & Cơ Chế Gameplay (Player Wiki & Web Guide)` if any gameplay mechanic was introduced or modified.
- Report risks, open questions and incomplete criteria.
- Suggest the next dependency-ready task; do not silently change task status.

## 12. Conflict resolution

When code, Notion docs, tasks or agent instructions conflict:

1. Preserve current repository/user data.
2. Identify exact conflicting sources and their statuses.
3. Prefer owner-confirmed decisions and accepted ADRs over drafts.
4. Do not silently change product scope or persistent data.
5. Propose the smallest resolution and wait for approval when required.
