# Gemini & Antigravity Instructions

Read and follow [`AGENTS.md`](./AGENTS.md) as the canonical repository-wide instruction set before doing any work.

Then read [`docs/engineering/STRUCTURE.md`](./docs/engineering/STRUCTURE.md) — the project map: where each kind of code goes and which shared helpers to reuse before writing new ones.

This file intentionally contains no duplicate engineering rules. If a scoped `AGENTS.md` exists in the directory you are editing, follow it in addition to the root `AGENTS.md`, provided it does not conflict with the root rules.

For repeatable workflows, load the relevant Agent Skill from `.agents/skills/`:

- `avoria-repository-foundation`
- `avoria-domain-module`
- `avoria-database-migration`
- `avoria-api-endpoint`
- `avoria-realtime-zone`
- `avoria-game-client`
- `avoria-game-ui` (in-game HUD, panels, popups, sheets, Vietnamese text-fit & visual consistency in `apps/web`)
- `avoria-feature-slice`
- `avoria-avatar-pipeline` (player characters, recolor masks, shared animations)
- `threejs-*` for 3D techniques — start with `threejs-skill-router` to pick the right one

If instructions conflict, stop and report the conflicting sources. Do not silently override product decisions, modify production data, push or deploy without explicit approval.

## Mandatory Gameplay Documentation Rule

Whenever introducing or modifying any gameplay mechanic (energy, crops, animals, formulas, recipes, timers, currencies, rules), you MUST update and synchronize Notion page `27 — Cẩm Nang Thế Giới & Cơ Chế Gameplay (Player Wiki & Web Guide)` as part of the Definition of Done before completing the task.

Follow the ADR-026 exception in `AGENTS.md`: numeric-only changes published through Admin do not require manually editing Notion page 27.
