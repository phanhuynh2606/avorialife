---
name: avoria-game-ui
description: Canonical UI/UX design system and rules for Avoria Life in-game HUD, panels, popups, sheets, dialogs, and controls in apps/web. Use whenever creating or modifying any player-facing UI component or CSS in apps/web/src/components/ or apps/web/src/app/globals.css.
---

# Avoria Life — Game UI/UX System

Follow this system strictly whenever creating or modifying any in-game HUD, panel, popup, sheet, modal, or form in `apps/web`. Every AI agent and contributor MUST produce visually consistent UI that matches the game's warm-wood & slate-glass aesthetic.

## 1. Styling Stack (CRITICAL)

- `apps/web` uses **pure vanilla CSS** (`apps/web/src/app/globals.css` and optional `*.module.css`).
- **Tailwind CSS is NOT installed in `apps/web`.** Never write Tailwind utility classes (`space-y-*`, `flex`, `gap-*`, `font-bold`, `w-16`, `rounded-*`, `px-*`, etc.) — they silently do nothing and leave unstyled browser HTML.
- Reuse existing classes in `apps/web/src/app/globals.css` before adding new CSS rules.

## 2. Three Visual Surfaces (Do NOT Mix or Invent New Themes)

1. **Wood Game Panels & Popups** (`GamePanel`, `Sheet`, `AlertDialog`, HUD dropdown popups like `.hd-weather-popup`):
   - Surface: `#2c2416`, border `2px solid #5a4528`, frame shadow `0 0 0 3px #1a1208, 0 20px 50px rgba(0, 0, 0, 0.55)`.
   - Inner cards/sections: `rgba(20, 15, 9, 0.58–0.62)`, border `1.5px solid #523e24`, radius `12–14px`.
   - Typography: headings `#fff4dc`, primary text `#f3e6cc`, muted `#cbb894`, gold highlight `#ffd45a`.
   - Actions: primary green `.gpn-btn` (`#4caf3a → #2f7f22`), secondary gold-rimmed `.gpn-btn.alt` (`#3a2e1c`, border `#c9a050`), destructive `.gpn-btn.danger` (`#d0503a → #9a2a1a`), compact `.gpn-btn.sm`.
2. **HUD Overlays** (resource bar, clock, chat, story pin, vehicle dock, tutorial/story dialog):
   - Surface: dark slate glass `rgba(15, 23, 42, 0.72–0.84)` + `backdrop-filter: blur(8–12px)`, border `1–1.5px solid rgba(255, 230, 180, 0.18–0.28)`, text `#fff6e5` / `#f5e6c8`.
3. **World-Anchored Farm Popups** (`.gp` PlotPanel/TreePanel, `.bb-menu` BatchBar):
   - Surface: warm parchment `linear-gradient(#fff6e0, #f5e3bd)`, wood border `3–4px solid #9a6434`, ink `#4a2e14`.

**Forbidden:**
- Never place bright white/icy-blue light boxes (`#fff`, `#f5fbfd`, `rgba(255,255,255,0.35)` with light text) inside dark wood panels or over the HUD.
- Never use browser-native `window.confirm()`, `window.alert()`, or `window.prompt()` — always use `<AlertDialog>` from `apps/web/src/components/ui.tsx`.
- Never mix `.gp-big` (parchment farm button) inside dark `.gpn` panels — use `.gpn-btn`.

## 3. Mandatory Shared Primitives (`apps/web/src/components/ui.tsx`)

| Need | Use |
|---|---|
| Feature window (Shop, Bag, Quests, Friends, Guild, Shipper, Mail, Settings…) | `<GamePanel size="sm" \| "lg" \| "wide">` |
| Compact POI / contextual sheet (CityPoiSheet, ExpandPlot, ChatReport) | `<Sheet>` |
| Confirmation dialog | `<AlertDialog>` |
| Selectable item tile + bottom detail/qty/action bar | `<ItemCard>` + `<DetailBar>` |
| Choice pills / toggle / range inside settings | `<Segmented>`, `<Switch>`, `<Slider>` |
| Scene transition / loading | `<LoadingScreen>` (`components/LoadingScreen.tsx`) |

### Standard Reusable Layout Classes (`globals.css`)
- Stack container: `.gpn-qlist`
- Grouped card section (`h3` + `p` + controls): `.gpn-section`
- Flexible row card (optional icon/portrait + text + actions): `.gpn-fcard` with `.gpn-finfo` + `.gpn-factions`
- Inline wrapping controls / chip pickers: `.gpn-row-wrap`
- Search / submit form row: `.gpn-gc-form`
- Clean bulletless list & notification cards: `.gpn-list-clean`, `.gpn-notif-card` (`.unread`, `.ann`)
- Checkbox / radio rows & option grids: `.gpn-check-row`, `.gpn-ring-grid`, `.gpn-ring-opt`
- Feedback states: `.gpn-err` (error alert), `.gpn-empty` (empty/loading), `.gpn-hint` (helper text)

## 4. Vietnamese Text-Fit & Anti-Truncation Rules (MANDATORY)

Vietnamese labels with diacritics are significantly longer than English. Popups must NEVER clip readable gameplay text:

1. **No blind single-line clipping** (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`) on item names, quest names/objectives, mail subjects, POI/street names, recipe ingredients, vehicle names, phone app labels, or modal titles.
2. **Allow clean natural wrapping**: `white-space: normal; overflow-wrap: break-word; line-height: 1.25–1.45;` and always put `min-width: 0` on flex/grid text containers.
3. **Wrap tabs, forms, and action rows**: `.gpn-tabs`, `.gpn-row-wrap`, `.gpn-factions`, `.gpn-gc-form` must wrap gracefully so narrow viewports never clip or overlap controls.
4. **Watch `<Sheet>` full-width `.btn-primary`**: `.lg-sheet > .body .btn-primary` is `width: 100%` for stacked CTAs. Inside horizontal rows or chip pickers (e.g., ticket shop rows, outfit selectors), use `.gpn-btn.sm` / `.gpn-btn.sm.alt` or explicitly set `width: auto; flex: none;` so the button never squashes adjacent text.
5. **Viewport-safe popup sizing**: Use `min(<ideal>px, calc(100vw - 24px))` and `max-height: min(<ideal>px, 86dvh)` with scrollable inner bodies; clamp world-anchored popups (`PlotPanel`) inside viewport bounds.

## 5. Form Controls Inside Panels & Sheets

- Inputs, selects, checkboxes, radios, sliders, progress bars, and fieldsets inside `.gpn` and `.lg-sheet` inherit dark-wood styling from `globals.css`.
- Do NOT override them with light/white backgrounds (`#fff`, `#fff8e9`) inside dark wood panels.
- Wrap raw `<ul><li>` lists with `.gpn-list-clean` + `.gpn-notif-card` or `.gpn-fcard`.

## 6. Completion Checklist (Run Before Marking UI Work Done)

- [ ] Zero Tailwind classes in `apps/web`.
- [ ] Zero `window.confirm` / `window.alert` / `window.prompt`.
- [ ] All Vietnamese headings, cards, tabs, buttons, and hints wrap cleanly without truncation.
- [ ] Colors, borders, buttons, and form controls match the 3 Avoria surfaces above.
- [ ] No layout overflow on both desktop and narrow mobile (`375px`) viewports.
- [ ] `pnpm --filter @avoria/web typecheck` passes and relevant tests pass.
