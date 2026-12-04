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

## 6a. Code organization

Project map (what lives where, what to reuse first): [`docs/engineering/STRUCTURE.md`](docs/engineering/STRUCTURE.md). Read it before adding files; update it in the same commit when folders, packages or shared helpers change.

Goal: anyone can guess where a symbol lives without searching. Split by reason, not by habit.

**Placement**

| What | Where |
|---|---|
| Gameplay numbers (price, duration, XP, rates, unlocks) | `packages/game-config` only |
| Constant used by 1 file | Top of that file, `SCREAMING_CASE` |
| Constant shared by ≥2 files of a feature | `<feature>/constants.ts` |
| Constant shared across features of an app | `src/constants/<topic>.ts` |
| React hook in its own file (exported, or extracted to shrink a component) | `src/hooks/use-xxx.ts` (sub-folder `src/hooks/<feature>/` once a feature has >5 hooks). Never inside `components/`. |
| Private hook used only by 1 component | Same file, below the component, not exported |
| Pure helper (no React/IO) shared by ≥2 files | `<feature>/utils.ts` or `src/lib/<topic>.ts` |
| Types shared by ≥2 files | `<feature>/types.ts` |
| Generated code | `*.generated.ts`, never hand-edited, header names the generator |

Do not create empty `constants/`, `hooks/`, `utils/` folders or one-line wrapper files "for later".

**Folder layout per workspace**

- `apps/web/src`: `app/` routes only compose; `components/<feature>/` (e.g. `minigame/`, `play/`, `farm/`) holds only components; `hooks/`, `lib/`, `constants/` at `src/` level.
- `apps/admin/src`: same as web (`app/`, `components/<feature>/`, `hooks/`, `lib/`, `constants/`).
- `apps/api/src/modules/<module>/`: `<module>.module|controller|service.ts`, `dto/`, `repositories/`, `guards/` as needed; cross-module helpers in `common/`.
- `apps/realtime/src`: one folder per gateway feature (`zone/`, `chat/`, `minigame/`), `server.ts` only wires them.
- `packages/game-client/src/<area>/` (`city/`, `farm/`, `avatar/`, `vehicles/`, `hanoi/`…): components, `constants.ts`, pure `*.ts` helpers; hooks in `src/hooks/use-*.ts`; package `index.ts` re-exports the public API.
- `packages/domain/src/<module>/` once a module has >1 file; `packages/game-config/src/<domain>.ts` per config domain.

**Files**

- React component files: `PascalCase.tsx`; everything else: `kebab-case.ts` (Next.js route files keep framework names).
- One main responsibility per file; aim ≤ 500 lines. Over 800 lines must be split when the file is next touched (split by responsibility: data/constants, hooks, sub-components).
- Import from a package's public entry (`@avoria/xxx`), never `@avoria/xxx/src/...`. Within a package use relative imports; no barrel files inside feature folders except the package `index.ts`.
- No hard-coded entity codes in UI/logic branches (`if (poi === "cong_vien")`, `code === "tiem_xe_dap"`). Describe the behaviour as data on the entity in `game-config` (e.g. `PoiDef.services`, `VEHICLES[kind].soldAt`) and branch on that data, so adding an entity is a config change. Only the config file that defines the entity may list its code.
- Enum-like values (service kinds, statuses, event types…) are declared once as an `as const` object (`export const POI_SERVICE = { REST_TEA: "rest_tea", … } as const`) with the type derived from it, and always referenced by name (`POI_SERVICE.REST_TEA`), never as a string literal, so a rename touches one line.
- Remove dead code in the same change that replaces it (old components, schemas, assets, tests). Lab/prototype pages live under `app/lab/` and must not be the only consumer keeping old code alive.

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
- Exception (ADR-026): Numeric-only changes published through Admin do not require manually editing Notion page 27. The public guide tables and wiki Markdown read the Published config. Changes to rules or mechanics still require updating page 27.
- Config Domain Editorial Rule (ADR-026): Whenever adding or modifying a `ConfigDomain` in `packages/game-config/src/config.ts`, you MUST update its Vietnamese labels in `packages/game-config/src/patch-notes.ts`, classify/add its live tables in `packages/game-config/src/guide-tables.ts` (`GUIDE_DOMAIN_STATUS`), and wire Admin config editing where applicable in the same PR.
- Player Changelog Rule: Every change a player can see (new feature, new content, behaviour change, notable bug fix) MUST add a short Vietnamese line, written for players, to the top entry of `apps/web/src/lib/whats-new.ts` in the same commit (create a new dated entry if the top one is older than today). Internal work (admin, CI, refactor, tests) is excluded.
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

## 13. Review guidelines

For code review (Codex, agents, humans). Security review rules live in `SECURITY.md` and `docs/threat-model.md`.

UI review for `apps/web` and `apps/admin` (source of truth: `.agents/skills/avoria-game-ui/SKILL.md`):

- Flag Tailwind utility classes in `apps/web`; Tailwind is not installed there, so they render unstyled HTML.
- Flag `window.confirm` / `alert` / `prompt`; use `<AlertDialog>` from `apps/web/src/components/ui.tsx`.
- Flag hand-rolled windows, sheets, item tiles or toggles that duplicate shared primitives (`GamePanel`, `Sheet`, `ItemCard`, `DetailBar`, `Segmented`, `Switch`, `Slider`).
- Flag surfaces outside the three themes (dark wood panels, slate-glass HUD, parchment farm popups), e.g. white/light-blue boxes inside wood panels or app-style bottom sheets.
- Flag emoji or placeholder icons in player-facing UI; icons/images come from generated assets (e.g. `brand/`).
- Flag `nowrap` + `ellipsis` on Vietnamese gameplay text (item, quest, mail, POI, vehicle names, titles); text must wrap with `min-width: 0` on flex/grid children.
- Flag popups without viewport-safe sizing (`min(..., calc(100vw - 24px))`, `max-height` in `dvh`, scrollable body) that would overflow at 375px width.
- Flag UI that computes or trusts gameplay values (price, reward, timer) instead of displaying server/config values, and Admin UI that hides actions as its only permission check.
- Flag `dangerouslySetInnerHTML` with player content, tokens in `localStorage`, and secrets in `NEXT_PUBLIC_*` variables.
- Player-facing text is Vietnamese; flag untranslated English strings.
