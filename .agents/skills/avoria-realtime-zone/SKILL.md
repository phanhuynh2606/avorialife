---
name: avoria-realtime-zone
description: Use when implementing or modifying Socket.IO zone gateways, connection handshakes, player movement synchronization, presence, grid-based area-of-interest broadcasts, or zone chat in apps/realtime.
---

## When to use

Use when building or modifying realtime features in `apps/realtime`: Socket.IO zone gateways, player connection/disconnection lifecycle, presence tracking in Redis, movement validation, zone broadcast optimization (Area of Interest / AOI), or chat event routing.

Do NOT use for private home/farm production (timestamp-based), durable financial transactions, or heavy database writes.

## Required inputs

- Task with Acceptance Criteria.
- Realtime & Multiplayer specifications (Notion docs 01, 11, 13).
- Validated WebSocket schemas and event payloads from `@avoria/contracts`.
- Redis instance configured for ephemeral coordination.

## Architecture invariants

1. **Ephemeral state only:** Redis and in-memory data structures store active sessions, player coordinates, and room rosters. PostgreSQL is NEVER written to on individual movement ticks or frame updates.
2. **Strict event naming convention:** All WebSocket events must use colon-delimited names (e.g. `zone:join`, `zone:leave`, `player:move`, `player:moved`, `chat:send`, `chat:message`, `error:command`).
3. **Server-authoritative movement:** Server validates route, walkability boundaries, and movement speed against game configuration. Reject teleportation or speed hack attempts.
4. **Area of Interest (AOI) / Spatial Partitioning:** Do NOT broadcast every movement packet to the entire server or zone. Partition zones into spatial grids or rooms so players only receive updates from nearby entities (target: 100–200 CCU per zone).
5. **Connection & rate safety:** Authenticate connections during the initial handshake. Enforce rate limits on chat messages and movement packets; disconnect or throttle abusive sockets.

## Workflow

1. **Define/verify event contracts:** Ensure incoming and outgoing events are typed and validated with Zod in `packages/contracts`.
2. **Implement gateway / handler:**
   - Authenticate client handshake token (extract authenticated `playerId`).
   - On `zone:join`: Load initial zone state, register socket to zone room/grid, broadcast spawn event to nearby players.
   - On `player:move`: Validate timestamp, delta distance, speed limit, and collision; update Redis presence/spatial index; emit `player:moved` to neighboring subscribers.
   - On `chat:send`: Sanitize text (trim, length limit, profanity filter); rate limit; broadcast `chat:message` to target scope (zone/nearby/whisper).
   - On disconnect: Clean up room subscriptions, update Redis presence, broadcast despawn event.
3. **Handle edge cases:** Reconnection during zone transit, duplicate connections for the same player, stale Redis presence keys on crash (use TTL).
4. **Test:** Run unit tests for movement math and integration tests with mock sockets for connect/disconnect and message broadcasting.

## Safety and boundaries

- Never trust client-supplied `playerId`, timestamp, or authoritative speed.
- Never block the Node.js event loop with synchronous operations or heavy computations.
- Never write per-tick movement logs or coordinates to PostgreSQL.

## Completion checklist

- [ ] Socket events follow `domain:action` colon-delimited convention.
- [ ] Payload validation uses `@avoria/contracts`.
- [ ] Movement speed and collision boundaries are server-validated.
- [ ] Redis presence keys use appropriate TTL to prevent orphaned sessions.
- [ ] Typecheck (`pnpm run typecheck`) and tests pass.
