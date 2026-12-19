---
name: avoria-game-client
description: Use when creating or modifying 3D scenes (Three.js r186 + React Three Fiber, WebGPURenderer/TSL), camera modes, player movement rendering, input handling, glTF assets, animations, graphics quality tiers, or UI HUD overlays in packages/game-client or apps/web.
---

## When to use

Use when implementing frontend gameplay rendering per ADR-046: R3F scenes, glTF loading, instancing/LOD, camera modes, time-of-day lighting, TSL materials and post-processing, client-side input, movement interpolation, animations, or HUD/UI bridges in `packages/game-client` and `apps/web`.

Do NOT use for authoritative gameplay logic (prices, inventory verification, XP calculations) or direct database access.

## Required inputs

- Task with Acceptance Criteria.
- ADR-046 and Notion page 29 (Art Bible: scale, style, triangle budgets, camera, lighting, quality tiers).
- Validated contracts from `packages/contracts` for state representations.
- Asset references from `packages/assets-manifest`.
- Reference implementation: `apps/web/src/app/lab/style/StyleLab.tsx` (Bước 0 prototype).

## Architecture invariants

1. **Client is never authoritative:** client sends intent (REST or WebSocket); server verifies state, cooldowns, speed and inventory.
2. **One renderer path:** `WebGPURenderer` through the R3F `gl` async factory (`await renderer.init()`), auto-fallback to WebGL2. Effects and custom materials are TSL nodes (`three/tsl`, `three/addons/tsl/display/*`) on a `RenderPipeline`. Never use `@react-three/postprocessing`, `EffectComposer`, `ShaderMaterial`/`onBeforeCompile`, drei `Sky`, `Text` or `ContactShadows` (WebGL-only).
3. **Framework boundaries:** scene components live in `packages/game-client`; `apps/web` owns layout, auth, HUD and mounts the canvas.
4. **Scale & style:** 1 unit = 1 m, Y up, pivot at the base; player 1.6 m. Stylized toy-like look per the Cozy Farm sample: one atlas + one material per asset group.
5. **Draw-call budget:** repeated objects (plots, crops, fences, crowds) use `InstancedMesh`; far objects use LOD1. Quality tiers Thấp/Trung/Cao toggle shadows, AO, grading and dpr from one code path. Target: Trung ≥ 55 FPS on Intel UHD with a 48-plot farm.
6. **Smooth interpolation:** remote entities lerp/dead-reckon; never snap on network ticks except teleports.
7. **Data-driven assets:** model/texture keys come from `@avoria/assets-manifest`. Third-party assets under licenses that forbid redistribution (Fab) stay in git-ignored `apps/web/public/vendor/`.
8. **Clean lifecycle:** dispose pipelines, geometries and textures you create; unmounting R3F elements disposes only what R3F created.

## Workflow

1. Review requirements, Art Bible budgets and needed assets.
2. Build the scene as R3F components; load models with `useGLTF` under `Suspense`; instance repeated meshes.
3. Wire input to intent messages, throttled or on change—never per-frame network spam.
4. Bridge to the React shell with typed callbacks/stores for HUD, inventory and toasts; keep per-frame updates in refs, not React state.
5. Verify on both backends (WebGPU and `forceWebGL`) and on an integrated GPU: draw calls, triangles, FPS per quality tier.

## Safety and boundaries

- Never show speculative rewards or inventory counts without server confirmation.
- Never import server-only packages (`@avoria/database`, NestJS, Prisma) into client packages.
- Always provide loading states while assets download.

## Completion checklist

- [ ] Va chạm xe với NPC, nhà và người đi bộ phải kiểm tra cả phát hiện lẫn tách chồng lấn. Đo hộp theo model sau biến đổi, thử tốc độ tối đa sau nâng cấp, đâm thẳng, chéo, đuôi và hiệu chỉnh vị trí từ server. Khi tách phải kiểm tra đường đẩy và giữ hiệu ứng theo tốc độ trước va chạm.
- [ ] Renders correctly on WebGPU and WebGL2 fallback; no WebGL-only helpers.
- [ ] Repeated objects instanced; budgets per Art Bible respected.
- [ ] Quality tier FPS measured (integrated + discrete GPU) and recorded.
- [ ] Assets referenced via `@avoria/assets-manifest`; licensed vendor assets not committed.
- [ ] No authoritative gameplay decisions in client.
- [ ] Typecheck (`pnpm run typecheck`) and build (`pnpm run build`) pass.
