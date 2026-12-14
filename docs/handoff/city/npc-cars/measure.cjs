const { chromium } = require("node:module").createRequire(
  require("node:path").resolve(process.env.NPC_TOOLS, "package.json"),
)("playwright");
const fs = require("node:fs");
const path = require("node:path");
async function measure(browser, args) {
  const [
    label = "after",
    port = "3002",
    time = "day",
    quality = "Trung",
    backend = "gpu",
    run = "",
  ] = args;
  const suffix = run ? `-${run}` : "";
  const out = path.resolve("docs/handoff/city/npc-cars");
  fs.mkdirSync(out, { recursive: true });
  let page;
  try {
    page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
    });
    const errors = [],
      warnings = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "warning") warnings.push(m.text());
    });
    page.on("request", (r) => {
      if (r.url().includes("/vehicles/npc/")) requests.push(r.url());
    });
    await page.addInitScript(
      ({ night }) => {
        Date.prototype.getUTCHours = () => (night ? 14 : 5);
        Date.prototype.getUTCMinutes = () => 0;
        let seed = 1209;
        Math.random = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
          return (seed >>> 0) / 4294967296;
        };
      },
      { night: time === "night" },
    );
    await page.goto(
      `http://localhost:${port}/lab/city?at=-30,-45${backend === "gl" ? "&gl=1" : ""}`,
    );
    await page.waitForSelector("canvas");
    await page.locator("select").first().selectOption(quality);
    await page.waitForTimeout(25000);
    await page.evaluate(
      (fixedPixelRatio) => {
        const c = document.querySelector("canvas");
        let f = c[Object.keys(c).find((k) => k.startsWith("__reactFiber"))];
        let state;
        while (f && !state) {
          for (let h = f.memoizedState; h; h = h.next) {
            if (h.memoizedState?.current?.scene && h.memoizedState.current.gl)
              state = h.memoizedState.current;
          }
          f = f.return;
        }
        if (!state) throw Error("R3F state not found");
        state = state.get();
        if (fixedPixelRatio !== null) {
          const setPixelRatio = state.gl.setPixelRatio.bind(state.gl);
          setPixelRatio(fixedPixelRatio);
          state.gl.setPixelRatio = () => {
            if (state.gl.getPixelRatio() !== fixedPixelRatio)
              setPixelRatio(fixedPixelRatio);
          };
        }
        window.__npcReviewState = state;
        state.internal.subscribers.push({
          ref: {
            current: () => {
              window.__npcCpuStart = performance.now();
            },
          },
          priority: -2,
          store: { getState: () => state },
        });
        state.internal.subscribers.push({
          ref: {
            current: () => {
              state.camera.position.set(178.44, 5.5, 457.44);
              state.camera.lookAt(203.52, 0.5, 511.92);
              state.camera.updateMatrixWorld();
            },
          },
          priority: 0.5,
          store: { getState: () => state },
        });
        state.internal.subscribers.sort((a, b) => a.priority - b.priority);
        window.__npcSamples = [];
        state.internal.subscribers.push({
          ref: {
            current: (s, dt) => {
              const group = s.scene.getObjectByName("hanoi-ambient");
              const ambient = [];
              group?.traverse((o) => {
                if (o.isInstancedMesh)
                  ambient.push({
                    name: o.name,
                    count: o.count,
                    triangles:
                      (o.geometry.index?.count ??
                        o.geometry.attributes.position.count) / 3,
                  });
              });
              window.__npcSamples.push({
                at: performance.now(),
                cpuMs: performance.now() - window.__npcCpuStart,
                pixelRatio: s.gl.getPixelRatio(),
                dt,
                drawCalls: s.gl.info.render.drawCalls,
                triangles: s.gl.info.render.triangles,
                ambient,
              });
            },
          },
          priority: 2,
          store: { getState: () => state },
        });
      },
      run ? 1.0364452469860626 : null,
    );
    await page.waitForTimeout(3000);
    await page.evaluate(() => {
      window.__npcSamples = [];
    });
    await page.waitForTimeout(12000);
    const result = await page.evaluate(() => {
      const s = window.__npcReviewState,
        samples = window.__npcSamples;
      const info = s.gl.info;
      const adapter = s.gl.backend.adapter?.info;
      const n = samples.length;
      const mean = (k) => samples.reduce((sum, v) => sum + (v[k] ?? 0), 0) / n;
      return {
        userAgent: navigator.userAgent,
        pixelRatio: s.gl.getPixelRatio(),
        hud: document.querySelector("output").innerText,
        gpu: adapter
          ? { vendor: adapter.vendor, description: adapter.description }
          : null,
        backend: s.gl.backend.isWebGPUBackend ? "WebGPU" : "WebGL2",
        camera: s.camera.position.toArray(),
        fps: ((n - 1) * 1000) / (samples.at(-1).at - samples[0].at),
        cpuMeanMs: mean("cpuMs"),
        drawCalls: mean("drawCalls"),
        triangles: mean("triangles"),
        ambient: samples.at(-1).ambient,
        renderInfo: info.render,
        frames: n,
        samples: samples.filter((_, i) => i % 60 === 0 || i === n - 1),
      };
    });
    result.gpu = await page.evaluate(async () => {
      const a = await navigator.gpu.requestAdapter();
      return {
        vendor: a.info.vendor,
        architecture: a.info.architecture,
        description: a.info.description,
        device: a.info.device,
      };
    });
    result.errors = errors;
    result.warnings = [...new Set(warnings)];
    result.vehicleRequests = [...new Set(requests)];
    result.label = label;
    result.time = time;
    result.quality = quality;
    await page.addStyleTag({
      content:
        'main > div[class*="controls"],main > details{display:none!important} nextjs-portal{display:none!important}',
    });
    await page.evaluate(() => {
      const s = window.__npcReviewState.get();
      const group = s.scene.getObjectByName("hanoi-ambient");
      const car = group?.children.find(
        (o) =>
          o.isInstancedMesh && o.count > 0 && /npc_lp|ambient-car/.test(o.name),
      );
      if (!car) return;
      const matrix = car.matrix.clone(),
        target = s.camera.position.clone();
      const follow = {
        ref: {
          current: () => {
            car.getMatrixAt(0, matrix);
            target.setFromMatrixPosition(matrix);
            car.localToWorld(target);
            s.camera.position
              .copy(target)
              .add(s.camera.up.clone().set(9, 5, 9));
            s.camera.lookAt(target.x, target.y + 0.6, target.z);
            s.camera.updateMatrixWorld();
          },
        },
        priority: 0.5,
        store: { getState: () => s },
      };
      s.internal.subscribers.push(follow);
      s.internal.subscribers.sort((a, b) => a.priority - b.priority);
    });
    await page.waitForTimeout(1500);
    await page.screenshot({
      path: path.join(
        out,
        `${label}-${time}-${quality}-${backend}${suffix}.png`,
      ),
    });
    fs.writeFileSync(
      path.join(out, `${label}-${time}-${quality}-${backend}${suffix}.json`),
      JSON.stringify(result, null, 2),
    );
    console.log(
      JSON.stringify({ ...result, samples: result.samples.length }, null, 2),
    );
    if (label === "after" && time === "day" && quality === "Trung") {
      await page.evaluate(() => {
        const s = window.__npcReviewState.get(),
          traffic = s.scene.getObjectByName("hanoi-ambient");
        const models = traffic.children.filter(
          (o) => o.isInstancedMesh && !o.name.includes("walker"),
        );
        for (const child of s.scene.children)
          if (!child.isLight) child.visible = false;
        const targets = [];
        models.forEach((source, i) => {
          const clone = source.clone();
          clone.count = 1;
          clone.position.set(((i % 3) - 1) * 6, 0, (Math.floor(i / 3) - 1) * 7);
          const matrix = source.matrix.clone().identity();
          clone.setMatrixAt(0, matrix);
          clone.instanceMatrix.needsUpdate = true;
          s.scene.add(clone);
          targets.push(clone.name);
        });
        const ground = models[0].clone();
        ground.count = 1;
        ground.geometry = ground.geometry.clone();
        for (const key of Object.keys(ground.geometry.attributes))
          ground.geometry.deleteAttribute(key);
        const Attribute = models[0].geometry.attributes.position.constructor;
        ground.geometry.setAttribute(
          "position",
          new Attribute(
            new Float32Array([-20, 0, -20, 20, 0, -20, 20, 0, 20, -20, 0, 20]),
            3,
          ),
        );
        ground.geometry.setIndex([0, 2, 1, 0, 3, 2]);
        ground.geometry.computeVertexNormals();
        ground.material = ground.material.clone();
        for (const key of [
          "map",
          "colorNode",
          "positionNode",
          "roughnessNode",
          "emissiveNode",
        ])
          ground.material[key] = null;
        ground.material.color.set("#d9d3c2");
        ground.material.roughness = 0.95;
        ground.setMatrixAt(0, ground.matrix.clone().identity());
        ground.instanceMatrix.needsUpdate = true;
        s.scene.add(ground);
        s.internal.subscribers.push({
          ref: {
            current: () => {
              const view = window.__npcGalleryView ?? {
                position: [18, 19, 25],
                target: [0, 0.5, 0],
              };
              s.camera.position.set(...view.position);
              s.camera.lookAt(...view.target);
              s.camera.updateMatrixWorld();
            },
          },
          priority: 0.75,
          store: { getState: () => s },
        });
        s.internal.subscribers.sort((a, b) => a.priority - b.priority);
        window.__npcGallery = targets;
      });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(out, "models-day.png") });
      console.log("Gallery", await page.evaluate(() => window.__npcGallery));
      for (const name of ["bicycle", "ebike"]) {
        await page.evaluate((name) => {
          const s = window.__npcReviewState.get();
          const bike = s.scene.children.find(
            (o) => o.isInstancedMesh && o.name.includes(name),
          );
          const p = bike.position;
          window.__npcGalleryView = {
            position: [p.x + 2.3, 1.7, p.z + 2.5],
            target: [p.x, 0.85, p.z],
          };
        }, name);
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(out, `${name}-rider.png`) });
      }
    }
    return result;
  } finally {
    await page?.context().close();
  }
}
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-webgpu"],
  });
  const args = process.argv.slice(2);
  const ambientModule = path.resolve(
    "packages/game-client/dist/hanoi/HanoiAmbient.js",
  );
  let currentAmbient;
  try {
    if (args[0] === "night-review") {
      currentAmbient = fs.readFileSync(ambientModule, "utf8");
      const originalSource = require("node:child_process").execFileSync(
        "git",
        ["show", "adac9b83^:packages/game-client/src/hanoi/HanoiAmbient.tsx"],
        { encoding: "utf8" },
      );
      const ts = require("typescript");
      const originalAmbient = ts.transpileModule(originalSource, {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText;
      const pairs = [];
      for (let pair = 0; pair < 3; pair++) {
        const order =
          pair % 2 === 0 ? ["before", "after"] : ["after", "before"];
        const results = {};
        for (const label of order) {
          fs.writeFileSync(
            ambientModule,
            label === "before" ? originalAmbient : currentAmbient,
          );
          results[label] = await measure(browser, [
            label,
            "3002",
            "night",
            "Trung",
            "gpu",
            `pair-${pair + 1}`,
          ]);
        }
        if (results.before.pixelRatio !== results.after.pixelRatio)
          throw Error("Mismatched DPR");
        if (
          results.before.ambient.length !== 3 ||
          results.after.ambient.length !== 10
        )
          throw Error("Wrong ambient implementation in measurement");
        pairs.push({
          order,
          before: results.before.fps,
          after: results.after.fps,
          cpuBeforeMs: results.before.cpuMeanMs,
          cpuAfterMs: results.after.cpuMeanMs,
          deltaPercent: (results.after.fps / results.before.fps - 1) * 100,
        });
      }
      const stats = (values) => {
        const mean =
          values.reduce((sum, value) => sum + value, 0) / values.length;
        return {
          mean,
          sampleStdDev: Math.sqrt(
            values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
              (values.length - 1),
          ),
        };
      };
      const before = stats(pairs.map((pair) => pair.before));
      const after = stats(pairs.map((pair) => pair.after));
      const summary = {
        baseline: "24cf5ea848a9e580e1541a5fb8fda13f9a5f4c70:HanoiAmbient.tsx",
        method:
          "Same worktree and renderer; swap only compiled HanoiAmbient module before each fresh context; restore in finally",
        pairs,
        before,
        after,
        pairedDeltaPercent: stats(pairs.map((pair) => pair.deltaPercent)),
        meanDeltaPercent: (after.mean / before.mean - 1) * 100,
      };
      fs.writeFileSync(
        "docs/handoff/city/npc-cars/night-review-summary.json",
        JSON.stringify(summary, null, 2),
      );
      console.log("NIGHT_REVIEW", JSON.stringify(summary));
      return;
    }
    const jobs =
      args[0] === "pair"
        ? [
            ["before", "3000", args[1] ?? "day", args[2] ?? "Trung", "gpu"],
            ["after", "3002", args[1] ?? "day", args[2] ?? "Trung", "gpu"],
          ]
        : [args];
    for (const job of jobs) await measure(browser, job);
  } finally {
    if (currentAmbient !== undefined)
      fs.writeFileSync(ambientModule, currentAmbient);
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
