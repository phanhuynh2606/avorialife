---
name: avoria-api-endpoint
description: Use when adding or modifying NestJS REST endpoints, controllers, request DTO validation, authentication guards, role-based access control (RBAC), or audit logging in apps/api.
---

## When to use

Use when creating or updating REST API routes in `apps/api`: NestJS controllers, route handlers, parameter validation, request/response DTOs, authentication/authorization guards, rate-limiting, and error mapping.

Do NOT use for pure gameplay domain calculations (use `avoria-domain-module` in `packages/domain`) or direct database table queries inside controllers (use repository ports).

## Required inputs

- Task with Acceptance Criteria.
- API specifications (Notion docs 01, 13, 23).
- REST route contracts and Zod/DTO schemas from `packages/contracts`.
- Relevant domain use case from `packages/domain`.

## Architecture invariants

1. **Versioned REST API:** All endpoints must be explicitly versioned, starting with `/v1` (e.g. `/v1/auth`, `/v1/characters`, `/v1/inventory`).
2. **Thin controllers:** Controllers only validate transport input, resolve authenticated caller context, invoke a domain use case, and map domain errors to HTTP response codes. No raw gameplay math or Prisma queries inside controllers.
3. **Strict authentication & RBAC:**
   - Player endpoints: Authenticate session/JWT and extract `playerId`. Never trust client-supplied owner IDs in the URL or payload.
   - Admin endpoints: Require explicit Admin RBAC guard (`@Roles('ADMIN')` or similar). Never expose admin operations to public routes.
4. **Audit logging for mutations:** Sensitive administrative or financial mutations (e.g., banning a player, adjusting currency, granting items) must write an immutable audit log record containing actor, action, target, timestamp, reason, and correlation ID.
5. **No secret leakage:** Never log or return passwords, session tokens, or sensitive user identity details in API responses or logs.

## Workflow

1. **Check contracts:** Confirm request/response DTOs are declared in `packages/contracts` with strict validation.
2. **Implement NestJS Controller:**
   - Define route with `@Controller('v1/<resource>')`.
   - Apply `@UseGuards(AuthGuard)` or appropriate permission guard.
   - Extract authenticated user context via custom parameter decorator (e.g., `@CurrentUser()`).
   - Call application service / domain use case.
   - Catch and translate domain exceptions (e.g., `NotFoundError` → `404`, `InsufficientBalanceError` → `400/409`).
3. **Idempotency:** For mutations that transfer currency or purchase items, accept an `Idempotency-Key` header and enforce deduplication.
4. **Integration test:** Write controller/e2e test using Supertest or Vitest verifying success, 401 unauthenticated, 403 unauthorized, and 400 validation error scenarios.

## Safety and boundaries

- Never inject `@avoria/database` PrismaService directly into controllers when a domain use case exists.
- Validate request payloads with `ValidationPipe` or Zod pipe at the application boundary.
- Do not invent custom HTTP error structures; use standard NestJS error response conventions.

## Completion checklist

- [ ] Route is versioned under `/v1/`.
- [ ] Authentication and authorization guards are applied and tested.
- [ ] Request parameters and bodies are validated.
- [ ] Controller delegates business logic to `packages/domain`.
- [ ] Tests verify positive flow and negative authorization/validation flows.
