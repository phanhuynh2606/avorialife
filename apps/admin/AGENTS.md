<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Avoria Life Admin

Follow the [repository rules](../../AGENTS.md), especially Admin API access, server-side RBAC and auditing.

- Use the dashboard's Tailwind styles and [shared Admin components](src/components/ui/), including the local Modal and dialog controls. Keep Web game components and styles out of this app.
- Check permission-denied and failure states. Hiding an action cannot replace authorization on the Admin endpoint.
