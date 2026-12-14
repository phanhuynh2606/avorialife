const { chromium } = require("node:module").createRequire(
  require("node:path").resolve(process.env.NPC_TOOLS, "package.json"),
)("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
async function state(page) {
  return page.evaluate(() => {
    const c = document.querySelector("canvas");
    let f = c[Object.keys(c).find((k) => k.startsWith("__reactFiber"))];
    while (f) {
      for (let h = f.memoizedState; h; h = h.next) {
        if (h.memoizedState?.current?.scene && h.memoizedState.current.gl) {
          const s = h.memoizedState.current.get(),
            g = s.scene.getObjectByName("hanoi-ambient");
          return {
            backend: s.gl.backend.isWebGPUBackend ? "WebGPU" : "WebGL2",
            ambient: g?.children.map((o) => ({ name: o.name, count: o.count })),
            gpu: s.gl.backend.device?.adapterInfo?.description,
            stats: document.querySelector("output").innerText,
          };
        }
      }
      f = f.return;
    }
    throw Error("No R3F state");
  });
}
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-webgpu"],
  });
  const result = {};
  try {
    let p = await browser.newPage({ viewport: { width: 1280, height: 800 } }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/vehicles/npc/**", async (r) => {
      await new Promise((resolve) => setTimeout(resolve, 30000));
      await r.abort().catch(() => {});
    });
    await p.goto("http://localhost:3002/lab/city");
    await p.waitForSelector("canvas");
    await p.waitForFunction(
      () =>
        /[1-9]\d* FPS/.test(document.querySelector("output")?.innerText ?? ""),
      null,
      { timeout: 45000 },
    );
    result.adapter = await p.evaluate(async () => {
      const a = await navigator.gpu.requestAdapter();
      return {
        vendor: a.info.vendor,
        architecture: a.info.architecture,
        description: a.info.description,
        device: a.info.device,
      };
    });
    for (let i = 0; i < 45; i++) {
      result.loading = await state(p);
      if (result.loading.ambient) break;
      await p.waitForTimeout(1000);
    }
    assert.equal(result.loading.ambient.length, 3);
    assert.deepEqual(
      result.loading.ambient.map((x) => x.name),
      ["hanoi-ambient-car", "hanoi-ambient-motorbike", "hanoi-ambient-walker"],
    );
    await p.waitForTimeout(31000);
    result.failedAssets = await state(p);
    assert.equal(result.failedAssets.ambient.length, 3);
    assert.equal(errors.length, 0);
    await p.close();
    p = await browser.newPage({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    let requests = 0;
    p.on("request", (r) => {
      if (r.url().includes("/vehicles/npc/")) requests++;
    });
    await p.goto("http://localhost:3002/lab/city");
    await p.waitForSelector("canvas");
    await p
      .locator("select")
      .first()
      .selectOption(String.fromCharCode(84, 104, 7845, 112));
    await p.waitForTimeout(12000);
    const firstRequests = requests;
    await p.waitForTimeout(3000);
    result.mobileLow = {
      ...(await state(p)),
      initialRequests: firstRequests,
      additionalRequests: requests - firstRequests,
    };
    assert.equal(result.mobileLow.ambient, undefined);
    assert.equal(result.mobileLow.additionalRequests, 0);
    assert.equal(errors.length, 0);
    await p.close();
    p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://localhost:3002/lab/city?gl=1");
    await p.waitForSelector("canvas");
    await p.waitForFunction(
      () =>
        /[1-9]\d* FPS/.test(document.querySelector("output")?.innerText ?? ""),
      null,
      { timeout: 45000 },
    );
    await p.waitForTimeout(10000);
    for (let i = 0; i < 45; i++) {
      result.webgl = await state(p);
      if (result.webgl.ambient?.length === 10) break;
      await p.waitForTimeout(1000);
    }
    assert.equal(result.webgl.backend, "WebGL2");
    assert.equal(result.webgl.ambient.length, 10);
    assert.equal(errors.length, 0);
    await p.close();
    result.passed = true;
    fs.writeFileSync(
      "docs/handoff/city/npc-cars/runtime-checks.json",
      JSON.stringify(result, null, 2),
    );
    console.log(result);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
