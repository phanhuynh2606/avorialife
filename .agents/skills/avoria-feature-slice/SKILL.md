---
name: avoria-feature-slice
description: Use when implementing an end-to-end fullstack gameplay feature slice across contracts, domain use cases, persistence, backend transport, and frontend client.
---

## When to use

Use when implementing a complete gameplay vertical slice (e.g., Planting a Crop, Buying a Seed from Shop, Upgrading Home Plot, Equipping an Item) that spans multiple monorepo packages and apps.

## Required inputs

- Task with clear Acceptance Criteria.
- Linked Notion specifications (GDD, Architecture, ERD, Progression Balance).
- Defined input parameters and expected state transitions.

## Architecture invariants

1. **Outside-In or Inside-Out consistency:** A feature slice must strictly adhere to the dependency rule: `contracts` -> `domain` -> `database` -> `apps/api` or `apps/realtime` -> `apps/web` or `packages/game-client`.
2. **Server-authoritative:** All mutations (inventory change, balance deduction, cooldown verification, plot state change) are calculated and authorized by server domain use cases.
3. **Atomic mutations:** Any operation altering currency, inventory, or asset ownership must execute inside an atomic database transaction.
4. **Data-driven constants:** Item definitions, crop growth durations, purchase prices, and XP gains must be loaded from `@avoria/game-config`, never hard-coded in client or server logic.

## Workflow

Follow the 5-step vertical slice sequence:

```text
Step 1: Contracts (packages/contracts)
  └─ Define DTOs, request/response schemas, and WebSocket events.

Step 2: Domain (packages/domain)
  └─ Implement pure domain entities, repository interfaces (ports), and use case logic.
  └─ Write unit tests for domain business rules.

Step 3: Database (packages/database)
  └─ Implement repository adapter using Prisma / SQL.
  └─ Add schema migration if new fields or tables are required (via avoria-database-migration).
  └─ Write integration tests for transaction and atomic rollback behavior.

Step 4: Backend Transport (apps/api or apps/realtime)
  └─ Expose REST controller (apps/api) or Socket.IO event handler (apps/realtime).
  └─ Enforce authentication, caller identity extraction, and input validation.

Step 5: Frontend Presentation (apps/web or packages/game-client)
  └─ Send intent through the Web API or Socket.IO client. Connect the React Three Fiber scene to the UI via the game bridge.
  └─ Render updated state, play animations, and display error toasts on rejection.
```

## Safety and boundaries

- Stop and clarify if economy values, XP formulas, or ownership semantics are missing from the spec.
- Never bypass `packages/domain` to write database updates directly from controllers or sockets.
- Ensure all packages compile cleanly in topological order (`pnpm run build`).

## Completion checklist

- [ ] Schema/DTO defined in `@avoria/contracts`.
- [ ] Domain logic implemented in `@avoria/domain` with unit tests.
- [ ] Persistence implemented in `@avoria/database` with transactional safety.
- [ ] Controller/gateway exposed with auth and payload validation.
- [ ] Client UI/scene wired to server responses.
- [ ] Full CI quality gate passes: `pnpm run build && pnpm run typecheck && pnpm run test`.
- [ ] Any gameplay mechanic addition/change is synchronized to Notion Page 27 (Cẩm Nang Thế Giới & Cơ Chế Gameplay).
