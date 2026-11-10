# Gemini & Antigravity Instructions

Read and follow [`AGENTS.md`](./AGENTS.md) as the canonical repository-wide instruction set before doing any work.

This file intentionally contains no duplicate engineering rules. If a scoped `AGENTS.md` exists in the directory you are editing, follow it in addition to the root `AGENTS.md`, provided it does not conflict with the root rules.

For repeatable workflows, load the relevant Agent Skill from `.agents/skills/`:

- `avoria-repository-foundation`
- `avoria-domain-module`
- `avoria-database-migration`
- `avoria-api-endpoint`
- `avoria-realtime-zone`
- `avoria-game-client`
- `avoria-feature-slice`

If instructions conflict, stop and report the conflicting sources. Do not silently override product decisions, modify production data, push or deploy without explicit approval.
