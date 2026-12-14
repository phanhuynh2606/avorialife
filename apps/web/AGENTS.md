<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Avoria Life Web

Follow the [repository rules](../../AGENTS.md). For player UI or CSS changes and reviews, load the [Web UI skill](../../.agents/skills/avoria-game-ui/SKILL.md), including for CSS modules and stylesheets imported by the app.

- Use Vietnamese, the existing components and the styling of the target screen. Check which container renders the UI, especially when a panel also opens inside the phone.
- Web uses plain CSS and CSS modules. Tailwind utilities are unavailable here.
- Keep component-only styles in a colocated `*.module.css`. For shared global selectors, use the matching feature in [app/styles](src/app/styles/). [globals.css](src/app/globals.css) lists imports only. Preserve their order because later styles override earlier ones.
- Check desktop and 375px layouts, long labels, touch and keyboard interaction. Keep server and published config values authoritative.
