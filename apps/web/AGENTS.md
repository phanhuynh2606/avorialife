<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Avoria Life In-Game UI/UX Rules (`apps/web`)

Before creating or modifying any in-game HUD, panel, popup, sheet, dialog, or CSS in `apps/web/src/components/` or `apps/web/src/app/globals.css`, **load and follow [`.agents/skills/avoria-game-ui/SKILL.md`](../../.agents/skills/avoria-game-ui/SKILL.md)**.

Non-negotiable invariants:
1. **No Tailwind CSS**: `apps/web` uses vanilla CSS (`globals.css` + optional `*.module.css`). Never write Tailwind classes (`space-y-*`, `flex`, `gap-*`, `font-bold`, `w-16`…).
2. **Reuse shared UI primitives** from `src/components/ui.tsx` (`GamePanel`, `Sheet`, `AlertDialog`, `ItemCard`, `DetailBar`, `Segmented`, `Switch`, `Slider`) and `LoadingScreen`. Never use `window.confirm` / `window.alert` / `window.prompt`.
3. **Stick to the 3 game surfaces**: dark warm wood (`#2c2416` / `#5a4528`) for panels & popups, dark slate glass (`rgba(15, 23, 42, 0.72–0.84)`) for HUD, warm parchment (`#fff6e0 → #f5e3bd`) only for world-anchored farm popups (`.gp`, `.bb-menu`). Never add stark white/light-blue boxes or light inputs inside dark wood panels.
4. **Never clip Vietnamese text**: Do not use `white-space: nowrap; overflow: hidden; text-overflow: ellipsis;` on item names, quest titles/hints, mail subjects, POI/street names, recipe ingredients, vehicle names, or popup headers. Allow natural wrapping (`white-space: normal; overflow-wrap: break-word;`) and `flex-wrap: wrap` on tabs, forms, and action rows.
5. **Inline buttons inside `<Sheet>`**: `.lg-sheet > .body .btn-primary` is `width: 100%` for stacked CTAs; use `.gpn-btn.sm` / `.gpn-btn.sm.alt` (or `width: auto; flex: none;`) inside horizontal rows or chip pickers so adjacent text is never crushed.

