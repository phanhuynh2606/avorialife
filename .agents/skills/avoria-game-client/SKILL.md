---
name: avoria-game-client
description: Use when creating or modifying Phaser 4 scenes, camera controls, player movement rendering, input handling, tilemaps, animations, or UI HUD overlays in packages/game-client or apps/web.
---

## When to use

Use when implementing frontend gameplay rendering, Phaser scenes, tilemap loading, client-side input handling, movement interpolation (lerp), animations, sprite management, or HUD/UI bridges in `packages/game-client` and `apps/web`.

Do NOT use for authoritative gameplay logic (prices, inventory verification, XP calculations) or direct database access.

## Required inputs

- Task with Acceptance Criteria.
- Linked UI/UX and Gameplay specifications (e.g., Notion docs 08, 10, 12).
- Validated contracts from `packages/contracts` for state representations.
- Asset references from `packages/assets-manifest`.

## Architecture invariants

1. **Client is never authoritative:** Client captures player input and sends intent to server (REST or WebSocket). State changes, cooldowns, speed limits, and inventory are verified by the server.
2. **Framework independence:** Phaser rendering logic stays in `packages/game-client`. React components in `apps/web` act as container/shell, handling page layout, account auth, and mounting the Phaser canvas.
3. **Smooth interpolation:** Remote players and entity movements must use linear interpolation (lerp/dead reckoning) to avoid jitter; never snap positions directly on network tick unless teleporting.
4. **Data-driven assets:** Tile keys, sprite sheet frames, and sound keys must come from `@avoria/assets-manifest`, never hard-coded strings scattered across scenes.
5. **Clean scene lifecycle:** Always clean up event listeners, timers, and input bindings in `shutdown` or `destroy` to prevent memory leaks during scene transitions.

## Workflow

1. **Review requirements & assets:** Check the scene purpose, required assets (tilesets, sprites), and HUD elements.
2. **Define scene structure:**
   - `preload()`: Load scene-specific assets via `@avoria/assets-manifest`.
   - `create()`: Initialize tilemap, collision layers, camera boundaries, player sprite, and UI overlays.
   - `update(time, delta)`: Handle local input polling and remote entity position interpolation.
3. **Wire input handling:** Map keyboard/touch input to intent messages. Emit movement intents throttled or on direction change—never spam raw per-frame network messages.
4. **Bridge with Web Shell / HUD:** Expose typed events or callbacks between Phaser scene and React shell for HUD dialogs, inventory modals, and toast notifications.
5. **Verify performance:** Check draw calls, texture memory, and smooth 60fps rendering in browser.

## Safety and boundaries

- Never calculate or display speculative rewards or inventory counts without server confirmation.
- Never import server-only packages (`@avoria/database`, NestJS decorators, Prisma) into client packages.
- Always provide fallback loading states when game assets are downloading.

## Completion checklist

- [ ] Scene correctly extends base Phaser Scene and implements lifecycle cleanup.
- [ ] Movement interpolation is smooth with no visual snapping.
- [ ] Assets are referenced via `@avoria/assets-manifest`.
- [ ] No server-side code or authoritative gameplay decisions in client.
- [ ] Typecheck (`pnpm run typecheck`) and build (`pnpm run build`) pass cleanly.
