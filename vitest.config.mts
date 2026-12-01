import { defineConfig } from "vitest/config";

export default defineConfig({
  // Next preserves JSX for its own compiler. Vitest renders the real web components in Node.
  oxc: { jsx: { runtime: "automatic" } },
});
