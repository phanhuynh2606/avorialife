import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

test("cache admission, API bypass, and version cleanup", async () => {
  const origin = "https://avoria.test";
  const handlers = new Map();
  const saved = new Map();
  const deleted = [];
  let opened = 0;
  let currentCache;
  let network = 0;
  let status = 200;
  let type = "basic";
  runInNewContext(readFileSync(new URL("../apps/web/public/sw.js", import.meta.url), "utf8"), {
    URL,
    self: { location: { origin }, addEventListener: (key, fn) => handlers.set(key, fn) },
    caches: {
      keys: async () => ["avoria-static-legacy", currentCache, "user-prefs"],
      delete: async (key) => deleted.push(key),
      open: async (name) => {
        opened++;
        currentCache = name;
        return {
          match: async (req) => saved.get(req.url),
          put: async (req, res) => saved.set(req.url, res),
        };
      },
    },
    fetch: async () => {
      network++;
      const response = { ok: status === 200 || status === 206, status, type };
      return { ...response, clone: () => response };
    },
  });

  function request(path, init = {}) {
    let result, write;
    handlers.get("fetch")({
      request: { url: new URL(path, origin).href, method: "GET", headers: new Headers(), ...init },
      respondWith: (promise) => { result = promise; },
      waitUntil: (promise) => { write = promise; },
    });
    return result?.then(async (response) => { await write; return response; });
  }

  for (const path of ["/api/test", "/v1/test", "/admin/test", "/socket.io/?EIO=4", "https://other.test/models/x"]) {
    assert.equal(request(path), undefined);
  }
  assert.equal(request("/models/index.html", { mode: "navigate" }), undefined);
  assert.equal(request("/models/x", { method: "POST" }), undefined);
  assert.equal(request("/models/x", { headers: new Headers({ range: "bytes=0-50" }) }), undefined);
  assert.equal(opened, 0);

  for (const path of ["/_next/static/chunk.js", "/basis/decoder.js", "/models/city/x.glb", "/icons/x.webp", "/images/x.webp", "/brand/x.webp"]) {
    await request(path);
    assert.equal((await request(path)).status, 200);
  }
  assert.equal(network, 6);
  assert.equal(opened, 1);
  status = 206;
  await request("/models/partial.glb");
  status = 404;
  await request("/models/missing.glb");
  status = 200;
  type = "cors";
  await request("/images/redirect.webp");
  assert.equal(saved.size, 6);

  let cleanup;
  handlers.get("activate")({ waitUntil: (promise) => { cleanup = promise; } });
  await cleanup;
  assert.deepEqual(deleted, ["avoria-static-legacy"]);

  const carModel = "/models/vehicles/sedan_ev.glb";
  const fusedBody = { status: 200, model: "fused" };
  saved.set(new URL(carModel, origin).href, fusedBody);
  status = 200;
  type = "basic";
  const beforeModelLoad = network;
  assert.equal(await request(carModel), fusedBody);
  await request(`${carModel}?v=driver-door`);
  assert.equal(network, beforeModelLoad + 1);
  assert.equal((await request(`${carModel}?v=driver-door`)).status, 200);
  assert.equal(network, beforeModelLoad + 1);
});
