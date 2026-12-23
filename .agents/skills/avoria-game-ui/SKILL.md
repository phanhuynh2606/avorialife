---
name: avoria-game-ui
description: Use for player-facing Web UI and CSS changes or review, including the game, phone, mini-games, public pages and guide.
---

# Avoria Life — Game UI/UX System

Use the existing visual context in `apps/web`. For the separate dashboard, follow [Admin instructions](../../../apps/admin/AGENTS.md).

## 1. Styling Stack (CRITICAL)

- `apps/web` uses **pure vanilla CSS** (global and feature stylesheets in `src/app/` plus `*.module.css`).
- **Tailwind CSS is NOT installed in `apps/web`.** Never write Tailwind utility classes (`space-y-*`, `flex`, `gap-*`, `font-bold`, `w-16`, `rounded-*`, `px-*`, etc.) — they silently do nothing and leave unstyled browser HTML.
- Search `apps/web/src/app/styles/` and the existing app stylesheets for reusable classes. Keep `globals.css` as the ordered import list. Use colocated CSS Modules for styles specific to a single component.

## 2. Match the host screen

1. **Wood Game Panels & Popups** (`GamePanel`, `Sheet`, `AlertDialog`, HUD dropdown popups like `.hd-weather-popup`):
   - Surface: `#2c2416`, border `2px solid #5a4528`, frame shadow `0 0 0 3px #1a1208, 0 20px 50px rgba(0, 0, 0, 0.55)`.
   - Inner cards/sections: `rgba(20, 15, 9, 0.58–0.62)`, border `1.5px solid #523e24`, radius `12–14px`.
   - Typography: headings `#fff4dc`, primary text `#f3e6cc`, muted `#cbb894`, gold highlight `#ffd45a`.
   - Actions: primary green `.gpn-btn` (`#4caf3a → #2f7f22`), secondary gold-rimmed `.gpn-btn.alt` (`#3a2e1c`, border `#c9a050`), destructive `.gpn-btn.danger` (`#d0503a → #9a2a1a`), compact `.gpn-btn.sm`.
2. **HUD Overlays** (resource bar, clock, chat, story pin, vehicle dock, tutorial/story dialog):
   - Defer tutorial dialogue while a play panel is open. Check the sale and food actions with the panel still open, then close it and verify the reward remains available.
   - Size HUD images inside action buttons explicitly. Check the last dialogue step at 844×390 with the artwork loaded, including the close button.
   - Surface: dark slate glass `rgba(15, 23, 42, 0.72–0.84)` + `backdrop-filter: blur(8–12px)`, border `1–1.5px solid rgba(255, 230, 180, 0.18–0.28)`, text `#fff6e5` / `#f5e6c8`.
3. **World-Anchored Farm Popups** (`.gp` PlotPanel/TreePanel, `.bb-menu` BatchBar):
   - Surface: warm parchment `linear-gradient(#fff6e0, #f5e3bd)`, wood border `3–4px solid #9a6434`, ink `#4a2e14`.

4. **Phone** — Keep the phone shell, wallpaper and app-specific controls from `PhonePanel.tsx` and `PhonePanel.module.css`. Preserve the `.ph-inline-body` overrides in `game-select.css`. Check shared panels both inside and outside the phone.
   - Check that a newly unlocked job is reachable from Việc làm before the player has a career. Verify navigation from both the garden and the city.
5. **Mini-games** — Reuse the existing game board, lobby and control styles in `components/minigame/`. Shared dialogs still use their own primitives.
6. **Public pages and guide** — Follow the existing site layout and typography in `components/public-site/` and `app/huong-dan/`.
   - On sign-in and registration, check the submit button before scrolling at 1366×768, 844×390 and 390×844. Keep validation messages visible and allow the page to scroll.

Use Vietnamese for all player-facing text. Use project artwork or generated icons instead of emoji or placeholders. Keep new styles scoped to their screen.

**Forbidden:**

- Never place bright white/icy-blue light boxes (`#fff`, `#f5fbfd`, `rgba(255,255,255,0.35)` with light text) inside dark wood panels or over the HUD.
- Never use browser-native `window.confirm()`, `window.alert()`, or `window.prompt()` — always use `<AlertDialog>` from `apps/web/src/components/ui.tsx`.
- Never mix `.gp-big` (parchment farm button) inside dark `.gpn` panels — use `.gpn-btn`.

## 3. Shared primitives

Reuse exports from `apps/web/src/components/ui.tsx` unless a separate component file is listed.

| Need                                                                         | Use                                                                                      |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Feature window (Shop, Bag, Quests, Friends, Guild, Shipper, Mail, Settings…) | `<GamePanel size="sm" \| "lg" \| "wide">`                                                |
| Compact POI / contextual sheet (CityPoiSheet, ExpandPlot, ChatReport)        | `<Sheet>`                                                                                |
| Confirmation dialog                                                          | `<AlertDialog>`                                                                          |
| Selectable item tile + bottom detail/qty/action bar                          | `<ItemCard>` + `<DetailBar>`                                                             |
| Choice pills / toggle / range inside settings                                | `<Segmented>`, `<Switch>`, `<Slider>`                                                    |
| Tabs, panel loading, numeric entry                                           | `<TabBar>`, `<PanelLoading>`, `<NumpadPopover>`                                          |
| Dropdown in game or phone                                                    | `<GameSelect>` from `components/GameSelect.tsx`                                          |
| Context action, walking, driving                                             | `MobileContextAction`, `MobileWalkControls`, `MobileDriveControls` in `components/play/` |
| Scene transition / loading                                                   | `<LoadingScreen>` (`components/LoadingScreen.tsx`)                                       |

### Standard Reusable Layout Classes (`app/styles/ui/` and `app/styles/play/`)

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

- Inputs, selects, checkboxes, radios, sliders, progress bars, and fieldsets inside `.gpn` and `.lg-sheet` use the existing panel styles. Check `game-dialogs.css` for sheets and `game-select.css` for dropdowns.
- Do NOT override them with light/white backgrounds (`#fff`, `#fff8e9`) inside dark wood panels.
- Wrap raw `<ul><li>` lists with `.gpn-list-clean` + `.gpn-notif-card` or `.gpn-fcard`.

## 6. Rules From PO UX Reports

Each rule stops a bug class the PO has already reported. Check every screen of the same kind, not only the one you touch.

- **Guide each step.** Mark the current destination in the scene and on the minimap. Show why a button is disabled beside it and how to enable it (19/12/2026).
- **Keep the chosen display mode.** A mode the player picks or the device sets (landscape phone, expanded panel, tab) must survive navigation inside the same panel. Opening an app from a landscape phone must not switch it to portrait (18/12/2026).
- **Label every number.** A bare value such as "69 phút" or "2/5" needs words that say what it counts: "Còn 69 phút", "Thu hoạch 2/5" (18/12/2026).
- **Show gameplay values from the gameplay source.** Speed, range, price and limits must come from the same function the game uses, such as `upgradedVehicle` or `vehicleSpeed`. Do not recompute them from base config: the HUD once showed "73 km/h · max 70" for an upgraded car (18/12/2026).
- **No `<select>` for visual choices.** Colors, styles and materials use swatches or thumbnails with a live preview. Plain dropdowns read as a form, not a game (18/12/2026).
- **No web-link styling on in-game tiles.** No underline or blue link color on `<a>` inside the HUD or phone (18/12/2026).

## 7. Completion Checklist (Run Before Marking UI Work Done)

- [ ] Zero Tailwind classes in `apps/web`.
- [ ] Zero `window.confirm` / `window.alert` / `window.prompt`.
- [ ] All Vietnamese headings, cards, tabs, buttons, and hints wrap cleanly without truncation.
- [ ] Colors, icons, buttons and form controls match the host screen. Verify keyboard navigation, focus and touch interaction.
- [ ] No layout overflow on both desktop and narrow mobile (`375px`) viewports.
- [ ] The rules in §6 hold for this screen and for screens of the same kind.
- [ ] Phone and HUD changes: screenshots in portrait 375px and landscape 1366px, both on the home screen and inside an app.
- [ ] `pnpm --filter @avoria/web typecheck` passes and relevant tests pass.
