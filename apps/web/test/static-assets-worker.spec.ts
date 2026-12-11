import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync(
  new URL("../public/sw.js", import.meta.url),
  "utf8",
);

function workerHarness() {
  const listeners = new Map<string, (event: unknown) => void>();
  const caches = {
    keys: vi.fn(async () => ["avoria-static-v2", "unrelated"]),
    delete: vi.fn(async () => true),
  };
  runInNewContext(source, {
    self: {
      location: { origin: "https://xomvuon.online" },
      addEventListener: (name: string, handler: (event: unknown) => void) =>
        listeners.set(name, handler),
    },
    URL,
    caches,
    fetch: vi.fn(async () => ({ ok: false })),
  });
  return { listeners, caches };
}

describe("static asset service worker", () => {
  it.each(["worker", "sharedworker", ""])(
    'bypasses Turbopack bootstrap with destination "%s"',
    (destination) => {
      const { listeners } = workerHarness();
      const respondWith = vi.fn();
      listeners.get("fetch")!({
        request: {
          method: "GET",
          mode: "same-origin",
          destination,
          headers: new Headers(),
          url: "https://xomvuon.online/_next/static/chunks/turbopack-worker-abc.js#params=new-build",
        },
        respondWith,
        waitUntil: vi.fn(),
      });
      expect(respondWith).not.toHaveBeenCalled();
    },
  );

  it("removes the old cache containing bootstrap responses", async () => {
    const { listeners, caches } = workerHarness();
    let pending: Promise<void> | undefined;
    listeners.get("activate")!({
      waitUntil: (work: Promise<void>) => {
        pending = work;
      },
    });
    await pending;
    expect(caches.delete).toHaveBeenCalledWith("avoria-static-v2");
    expect(caches.delete).not.toHaveBeenCalledWith("unrelated");
  });
});
