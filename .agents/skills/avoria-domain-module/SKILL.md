---
name: avoria-domain-module
description: Implement an Avoria Life backend domain module or gameplay use case while preserving modular-monolith and server-authoritative boundaries.
---

## When to use

Use for a bounded backend module or gameplay use case such as Player, Character, Inventory, Economy, Housing, Farming, Animals, City, Presence or Chat. Not for repository bootstrap or database-only migrations.

## Required inputs

- Task with Acceptance Criteria.
- Linked product/gameplay specification and accepted ADRs.
- Relevant domain model, API/WebSocket contracts and database schema.
- Repository access and permission to edit code.

## Workflow

1. Read root/scoped agent rules, task, linked specifications and accepted decisions. Confirm phase/scope and identify open product questions.
2. Inspect existing module boundaries and call paths before designing abstractions.
3. Define the use case: actor, preconditions, invariants, state transition, outputs, domain errors and emitted events.
4. Keep domain logic framework-independent. Put transport mapping in API/Realtime, persistence behind repository adapters and orchestration in application services.
5. Derive player identity/ownership from authenticated server context. Never accept client-supplied owner IDs or authoritative economy/progression/movement values.
6. Validate untrusted inputs at boundaries and validate game configuration/version before use.
7. For valuable mutations, use atomic transactions and idempotency. Define concurrency behavior and prevent duplicate rewards/double spending.
8. Implement failure behavior: invalid state, insufficient resources, stale version, conflict, retry, timeout and unavailable dependency.
9. Add unit tests for invariants, integration tests for persistence/transactions and contract tests for transport boundaries as applicable.
10. Update API/event/config docs and ADRs only when needed. Do not change product behavior to simplify implementation.
11. Run focused tests and relevant package checks. Report exact commands/results.
12. Handoff files changed, behavior, evidence, migration/config impact, risks and next task.

## Required design checklist

For every mutation answer: who may perform it; canonical owner; preconditions/invariants; atomicity; retry safety; concurrency behavior; response/event; observable errors; required logs/metrics without secrets.

## Safety and decision boundaries

Stop and ask when gameplay rules, balance values, ownership, persistence semantics or scope are unresolved. Never invent prices, XP, durations, unlock levels or animal lifecycle rules. Never bypass domain rules in controllers, socket handlers, workers or clients. Do not mark Done without verified Acceptance Criteria.

## Completion checklist

- [ ] Domain behavior is deterministic and framework-independent.
- [ ] Server validates actor, ownership and state.
- [ ] Transaction/idempotency/concurrency behavior is covered where needed.
- [ ] Invalid and failure cases are tested.
- [ ] Contracts and configuration are validated.
- [ ] No private cross-module imports or circular dependency.
- [ ] Relevant tests and quality checks pass.
- [ ] Any gameplay mechanic addition/change is synchronized to Notion Page 27 (Cẩm Nang Thế Giới & Cơ Chế Gameplay).
