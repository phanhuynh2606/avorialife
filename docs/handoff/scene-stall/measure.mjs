import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const [url, output, runs = "3", quality = "Trung", backend = "WebGPU", only] =
  process.argv.slice(2);
assert(
  url && output && Number(runs) > 0,
  "node measure.mjs URL THƯ_MỤC [SỐ_LẦN] [Trung|Cao] [WebGPU|WebGL2] [KỊCH_BẢN]",
);
const chrome =
  process.env.SCENE_BENCH_CHROME ??
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
const width = Number(process.env.SCENE_BENCH_WIDTH ?? 1280);
const height = Number(process.env.SCENE_BENCH_HEIGHT ?? 900);
const captureProgress = process.env.SCENE_BENCH_CAPTURE_PROGRESS === "1";
const portalMode = process.env.SCENE_BENCH_PORTAL;
const profileCpu = process.env.SCENE_BENCH_NO_CPU_PROFILE !== "1";
const hideDuringLoad = process.env.SCENE_BENCH_HIDE_ON_LOAD === "1";
const allowOcclusion = process.env.SCENE_BENCH_ALLOW_OCCLUSION === "1";
const hideInitial = process.env.SCENE_BENCH_HIDE_INITIAL === "1";
const hiddenMs = Number(process.env.SCENE_BENCH_HIDDEN_MS ?? 60000);
const compileDelayMs = Number(process.env.SCENE_BENCH_COMPILE_DELAY_MS ?? 0);
const scenarios = {
  "pho-1": ["city"],
  "vuon-1": ["farm"],
  "pho-2": ["city", "farm", "city"],
  "vuon-2": ["farm", "city", "farm"],
  "sat-hach": ["interior"],
  "bo-nho": Array.from({ length: 10 }, (_, i) =>
    i % 2 === 0 ? "farm" : "city",
  ),
};
assert(!only || only in scenarios);

function processCpuDelta(before, after) {
  const previous = new Map(before.map(process => [process.id, process.cpuTime]));
  return after.reduce((sum, process) => sum + Math.max(0, process.cpuTime - (previous.get(process.id) ?? 0)), 0);
}
assert.equal(processCpuDelta([{ id: 1, cpuTime: 2 }], [{ id: 1, cpuTime: 3 }, { id: 2, cpuTime: 0.5 }]), 1.5);

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const pending = new Map();
  let nextId = 0;
  socket.addEventListener("message", ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    const request = pending.get(id);
    if (!request) return;
    pending.delete(id);
    if (error) request.reject(new Error(error.message));
    else request.resolve(result);
  });
  socket.addEventListener("close", () => {
    for (const request of pending.values())
      request.reject(new Error("CDP đã đóng"));
    pending.clear();
  });
  return {
    close: () => socket.close(),
    send: (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      }),
  };
}

async function waitFor(callback, timeout = 60_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await callback();
    if (value) return value;
    await delay(100);
  }
  throw new Error("Quá thời gian chờ điều kiện đo");
}

function installProbe(compileDelayMs) {
  const bench = (globalThis.sceneBench = {
    events: [],
    tasks: [],
    builds: [],
    compiles: [],
    memory: [],
    errors: [],
    workers: [],
    painted: [],
    frames: [],
    frameCount: 0,
    visibility: [{ at: performance.now(), state: document.visibilityState }],
    gates: { city: [], farm: [] },
  });
  document.addEventListener("visibilitychange", () => {
    bench.visibility.push({ at: performance.now(), state: document.visibilityState });
  });
  addEventListener("sceneBenchGate", ({ detail: { to, at } }) =>
    bench.gates[to].push(at),
  );
  let previousFrame = 0;
  function frame(now) {
    bench.frameCount++;
    if (previousFrame)
      bench.frames.push({ at: now, duration: now - previousFrame });
    if (bench.frames.length > 6000) bench.frames.splice(0, 2000);
    previousFrame = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  new MutationObserver(() => {
    const loading = document.querySelector(".ls");
    const previous = bench.painted.at(-1);
    const background =
      loading?.querySelector(".ls-bg.is-ready")?.getAttribute("src") ?? null;
    if (
      previous?.visible === Boolean(loading) &&
      previous.background === background
    )
      return;
    if (!loading && !previous) return;
    const marker = {
      at: performance.now(),
      visible: Boolean(loading),
      background,
    };
    bench.painted.push(marker);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        marker.frame = performance.now();
      }),
    );
  }).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class"],
  });
  const BrowserWorker = globalThis.Worker;
  globalThis.Worker = class extends BrowserWorker {
    constructor(url, options) {
      super(url, options);
      const log = {
        path: String(url).slice(0, 150),
        incoming: [],
        started: performance.now(),
      };
      bench.workers.push(log);
      this.addEventListener("message", ({ data }) => {
        if (log.incoming.length < 12)
          log.incoming.push({
            fields: Object.keys(data ?? {}),
            at: performance.now(),
          });
      });
      this.addEventListener("error", ({ message }) => {
        log.error = message;
      });
    }
  };
  addEventListener("error", ({ message }) => {
    if (message && !bench.errors.includes(message) && bench.errors.length < 12)
      bench.errors.push(message);
  });
  addEventListener("unhandledrejection", event => {
    const message = String(event.reason);
    if (!bench.errors.includes(message) && bench.errors.length < 12) bench.errors.push(message);
  });
  new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) {
      if (duration > 100) bench.tasks.push({ startTime, duration });
    }
  }).observe({ type: "longtask", buffered: true });
  addEventListener("sceneBenchEvent", ({ detail }) => {
    bench.events.push({ ...detail, at: performance.now() });
    if (detail.type === "sceneLoading" && !detail.active && bench.gl) {
      bench.memory.push({ ...bench.gl.info.memory });
    }
  });
  addEventListener("sceneBenchRenderer", ({ detail: gl }) => {
    if (bench.gl === gl) return;
    bench.gl = gl;
    const adapter = gl.backend.adapter?.info;
    if (adapter)
      bench.adapter = {
        vendor: adapter.vendor,
        architecture: adapter.architecture,
        description: adapter.description,
        fallback: adapter.isFallbackAdapter,
      };
    const compile = gl.compileAsync;
    let nextCompile = 0;
    gl.compileAsync = async function (...args) {
      const id = ++nextCompile;
      const start = performance.now();
      bench.compiles.push({
        id,
        start,
        target: gl.getRenderTarget()?.samples ?? null,
      });
      try {
        if (
          compileDelayMs &&
          bench.events.some((event) => event.type === "ready")
        ) {
          await new Promise((resolve) => setTimeout(resolve, compileDelayMs));
        }
        return await compile.apply(this, args);
      } finally {
        bench.compiles.push({ id, end: performance.now() });
      }
    };
    const create = gl.backend.createNodeBuilder;
    const builderMetadata = new WeakMap();
    const previousCreated = gl.debug.onNodeBuilderCreated;
    const fogIds = new WeakMap();
    let nextFog = 0;
    gl.debug.onNodeBuilderCreated = (builder, renderObject) => {
      previousCreated?.(builder, renderObject);
      builderMetadata.set(builder, {
        key: renderObject.initialCacheKey,
        materialKey: renderObject.getMaterialCacheKey?.(),
        dynamicKey: renderObject.getDynamicCacheKey?.(),
        objectName: renderObject.object?.name,
        parents: (() => { const names = []; for (let p = renderObject.object?.parent; p && names.length < 5; p = p.parent) names.push(p.name || p.type); return names; })(),
        objectType: renderObject.object?.type,
        materialName: renderObject.material?.name,
        receiveShadow: renderObject.object?.receiveShadow,
        shadowPass: renderObject.material?.isShadowPassMaterial,
        pass: renderObject.passId,
        scene: renderObject.scene?.uuid,
        camera: renderObject.camera?.uuid,
        target: renderObject.context?.textures?.map(t => t.uuid).join(",") ?? "canvas",
        targetTextures: renderObject.context?.textures?.map(t => [t.name, t.type, t.format]),
        samples: renderObject.context?.sampleCount,
        rendererContext: [gl.contextNode?.id, gl.contextNode?.version],
        lighting: renderObject.lightsNode?.getCacheKey?.(),
        mrt: renderObject.context?.mrt?.id,
        env: renderObject.scene?.environment?.uuid,
        fog: (() => { const fog = renderObject.scene?.fog; if (!fog) return null; if (!fogIds.has(fog)) fogIds.set(fog, ++nextFog); return [fogIds.get(fog), Boolean(fog.isFogExp2), fog.near, fog.far, fog.density, fog.color.getHexString()]; })(),
        sceneName: renderObject.scene?.name,
        color: renderObject.material?.color?.getHexString(),
        map: renderObject.material?.map?.uuid,
        context: renderObject.context?.id,
        materialId: renderObject.material?.uuid,
        meshId: renderObject.object?.uuid,
      });
    };
    gl.backend.createNodeBuilder = function (...args) {
      const builder = create.apply(this, args);
      const build = builder.build;
      builder.build = function () {
        const start = performance.now();
        try {
          return build.call(this);
        } finally {
          bench.builds.push({
            start,
            duration: performance.now() - start,
            material: this.material?.type,
            samples: gl.getRenderTarget()?.samples ?? null,
            rendering: Boolean(gl._currentRenderContext),
            ...builderMetadata.get(this),
          });
        }
      };
      const buildAsync = builder.buildAsync;
      builder.buildAsync = async function () {
        const start = performance.now();
        try {
          return await buildAsync.call(this);
        } finally {
          bench.builds.push({
            start,
            duration: performance.now() - start,
            material: this.material?.type,
            async: true,
            ...builderMetadata.get(this),
          });
        }
      };
      return builder;
    };
  });
}

function annotate(profile, navigationStart, task) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node.callFrame]));
  const costs = new Map();
  let at = (profile.startTime / 1e6 - navigationStart) * 1000;
  for (const [index, us] of profile.timeDeltas.entries()) {
    const start = at;
    at += us / 1000;
    const overlap =
      Math.min(at, task.startTime + task.duration) -
      Math.max(start, task.startTime);
    if (overlap <= 0) continue;
    const frame = nodes.get(profile.samples[index]);
    const name = frame.functionName || "(ẩn danh)";
    const key = `${name} ${frame.url.split("/").at(-1)}:${frame.lineNumber + 1}:${frame.columnNumber + 1}`;
    costs.set(key, (costs.get(key) ?? 0) + overlap);
  }
  return [...costs].sort((a, b) => b[1] - a[1]).slice(0, 5);
}

async function measure(name, places, run) {
  const beforeIdle = cpus();
  await delay(1000);
  const afterIdle = cpus();
  const cpuTime = cpu => Object.values(cpu.times).reduce((sum, time) => sum + time, 0);
  const idleTotal = afterIdle.reduce((sum, cpu, i) => sum + cpuTime(cpu) - cpuTime(beforeIdle[i]), 0);
  const idleTime = afterIdle.reduce((sum, cpu, i) => sum + cpu.times.idle - beforeIdle[i].times.idle, 0);
  const backgroundCpuLoad = 100 * (1 - idleTime / idleTotal);
  if (process.env.SCENE_BENCH_REQUIRE_IDLE === "1") assert(backgroundCpuLoad < 20, `CPU nền ${backgroundCpuLoad.toFixed(1)}% vượt 20%`);
  const folder = await mkdtemp(join(tmpdir(), "avoria-scene-"));
  const child = spawn(
    chrome,
    [
      `--user-data-dir=${folder}`,
      "--remote-debugging-port=0",
      "--no-first-run",
      "--no-default-browser-check",
      ...(allowOcclusion ? [] : [
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
        "--disable-features=CalculateNativeWinOcclusion",
      ]),
      `--window-size=${width},${height}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  const exited = once(child, "exit").catch(() => {});
  async function restoreTestWindow() {
    if (process.env.SCENE_BENCH_RESTORE_WINDOW !== "1") return;
    assert(Number.isInteger(child.pid));
    const restore = spawn("powershell.exe", ["-NoProfile", "-Command", `orca computer get-app-state --app pid:${child.pid} --restore-window --no-screenshot --max-elements 1 --json`], { stdio: "ignore", windowsHide: true });
    const [code] = await once(restore, "exit");
    assert.equal(code, 0, "Could not restore the benchmark's Chrome window");
  }
  let launchError;
  child.on("error", (error) => {
    launchError = error;
  });
  let browser;
  let page;
  try {
    const portFile = await waitFor(async () => {
      if (launchError) throw launchError;
      return readFile(join(folder, "DevToolsActivePort"), "utf8").catch(
        () => null,
      );
    }, 15_000);
    const [port, browserPath] = portFile.trim().split(/\r?\n/);
    const endpoint = `127.0.0.1:${port}`;
    browser = await connect(`ws://${endpoint}${browserPath}`);
    const targets = await (await fetch(`http://${endpoint}/json/list`)).json();
    const pageTarget = targets.find((target) => target.type === "page");
    page = await connect(pageTarget.webSocketDebuggerUrl);
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (exceptionDetails)
        throw new Error(
          exceptionDetails.exception?.description ?? exceptionDetails.text,
        );
      return result.value;
    };
    await page.send("Page.enable");
    await page.send("Page.bringToFront");
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: !allowOcclusion });
    await page.send("Performance.enable");
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: process.env.SCENE_BENCH_MOBILE === "1",
    });
    if (process.env.SCENE_BENCH_MOBILE === "1") await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(${installProbe})(${compileDelayMs})`,
    });
    if (process.env.SCENE_BENCH_SAVE_DATA === "1") await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } })" });
    if (process.env.SCENE_BENCH_FIXED_DATE) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const Original = Date; const fixed = ${JSON.stringify(process.env.SCENE_BENCH_FIXED_DATE)}; globalThis.Date = class extends Original { constructor(...args) { super(...(args.length ? args : [fixed])); } static now() { return Original.now(); } }; })()` });
    const target = new URL(url);
    target.searchParams.set(
      "profile",
      name.startsWith("pho-") ? "farm" : "city",
    );
    if (backend === "WebGL2") target.searchParams.set("gl", "1");
    let initialCover;
    let initialHidden;
    if (hideInitial) {
      assert(allowOcclusion, "Initial hidden test must use normal Chrome occlusion");
      initialCover = (await browser.send("Target.createTarget", { url: "about:blank" })).targetId;
      await browser.send("Target.activateTarget", { targetId: initialCover });
    }
    await page.send("Page.navigate", { url: target.href });
    if (hideInitial) {
      await waitFor(() => evaluate("document.hidden"), 5000);
      await delay(hiddenMs);
      initialHidden = { snapshot: await evaluate("({ at: performance.now(), hidden: document.hidden, rendererMounted: !!sceneBench?.gl, events: sceneBench?.events.slice(-6), workers: sceneBench?.workers, frameCount: sceneBench?.frameCount })") };
      await writeFile(join(output, `${name}-${run}-initial-hidden.json`), JSON.stringify(initialHidden, null, 2));
      initialHidden.shownAt = await evaluate("performance.now()");
      await browser.send("Target.activateTarget", { targetId: pageTarget.id });
      await page.send("Page.bringToFront");
      await browser.send("Target.closeTarget", { targetId: initialCover });
      await restoreTestWindow();
      await waitFor(() => evaluate("!document.hidden"), 5000);
      initialHidden.shownAt = await evaluate("sceneBench.visibility.filter(entry => entry.state === 'visible').at(-1)?.at ?? performance.now()");
    }
    const ready = await waitFor(
      () =>
        evaluate("globalThis.sceneBench?.events.find(e => e.type === 'ready')"),
      240_000,
    ).catch(async (cause) => {
      const diagnostic = await evaluate(
        "({ visible: !document.hidden, rendererMounted: !!sceneBench?.gl, events: sceneBench?.events.slice(-4), errors: sceneBench?.errors, workers: sceneBench?.workers, text: document.body.innerText.slice(0, 220) })",
      );
      throw new Error(JSON.stringify(diagnostic), { cause });
    });
    if (initialHidden) {
      initialHidden.resumedMs = ready.at - initialHidden.shownAt;
      initialHidden.withinThreeSeconds = initialHidden.resumedMs <= 3000;
      await writeFile(join(output, `${name}-${run}-initial-hidden.json`), JSON.stringify(initialHidden, null, 2));
    }
    const { gpu, modelName, commandLine } =
      await browser.send("SystemInfo.getInfo");
    const protocol = await (await fetch(`http://${endpoint}/json/protocol`)).json();
    const cpuClock = protocol.domains.find(domain => domain.domain === "SystemInfo")?.types?.find(type => type.id === "ProcessInfo")?.properties?.find(property => property.name === "cpuTime")?.description ?? "";
    assert.equal(ready.backend, backend, JSON.stringify(ready));
    assert(
      !/swiftshader|software adapter/i.test(
        ready.gpu + JSON.stringify(gpu.auxAttributes),
      ),
      "Chrome đang dùng GPU phần mềm",
    );
    assert(
      !(await evaluate("sceneBench.adapter?.fallback")),
      "WebGPU đang dùng bộ điều hợp dự phòng",
    );
    assert(!/--headless|--use-angle=swiftshader/i.test(commandLine));
    if (quality !== "Trung") {
      const until = await evaluate(
        `(() => { const at = performance.now(); sceneBenchSetQuality(${JSON.stringify(quality)}); return at })()`,
      );
      await waitFor(() =>
        evaluate(
          `sceneBench.events.some(e => e.type === 'sceneLoading' && !e.active && e.at > ${until})`,
        ),
      );
    }
    await delay(Number(process.env.SCENE_BENCH_IDLE_BEFORE_GATE_MS ?? 1500));
    const memorySamples = [];
    for (const [index, place] of places.entries()) {
      const tag = `${name}-${run}`;
      const targetRun = index === places.length - 1;
      const cpuBefore = targetRun ? cpus() : null;
      const processCpuBefore = targetRun ? (await browser.send("SystemInfo.getProcessInfo")).processInfo : null;
      if (targetRun && profileCpu) {
        await page.send("Profiler.enable");
        await page.send("Profiler.setSamplingInterval", { interval: 1000 });
        await page.send("Profiler.start");
      }
      let started;
      if (portalMode && place !== "interior") {
        const beforeWalk = await evaluate("performance.now()");
        const event = place === "city" ? "enterCity" : "returnFarm";
        if (portalMode === "run" && place === "city") {
          await page.send("Input.dispatchKeyEvent", {
            type: "rawKeyDown",
            key: "Shift",
            code: "ShiftLeft",
            modifiers: 8,
          });
        }
        try {
          assert(
            await evaluate(
              `sceneBench.gates[${JSON.stringify(place)}].some(p => sceneBenchWalkGate(p))`,
            ),
            "Không tìm thấy điểm tiếp cận vòng trên mặt đường",
          );
          started = await waitFor(() =>
            evaluate(
              `sceneBench.events.find(e => e.type === "${event}" && e.at >= ${beforeWalk})?.at`,
            ),
          );
        } finally {
          if (portalMode === "run" && place === "city") {
            await page.send("Input.dispatchKeyEvent", {
              type: "keyUp",
              key: "Shift",
              code: "ShiftLeft",
            });
          }
        }
      } else {
        started = await evaluate(
          `(() => { const at = performance.now(); sceneBenchSetPlace(${JSON.stringify(place)}); return at })()`,
        );
      }
      if (hideDuringLoad && targetRun) {
        await waitFor(() =>
          evaluate(
            `sceneBench.events.some(e => e.type === 'sceneLoading' && e.active && e.at >= ${started} && (e.progress ?? 12) >= ${Number(process.env.SCENE_BENCH_HIDE_AFTER_PROGRESS ?? 12)})`,
          ),
        );
        await page.send("Emulation.setFocusEmulationEnabled", {
          enabled: false,
        });
        const { targetId } = await browser.send("Target.createTarget", {
          url: "about:blank",
        });
        try {
          await browser.send("Target.activateTarget", { targetId });
          await waitFor(() => evaluate("document.hidden"), 5000);
          await delay(hiddenMs);
          assert(!(await evaluate(`sceneBench.events.some(e => e.type === 'sceneLoading' && !e.active && e.at > ${started})`)), "Màn chờ đã tắt khi tab ẩn trước lượt vẽ đầy đủ");
          await browser.send("Target.activateTarget", {
            targetId: pageTarget.id,
          });
          await page.send("Page.bringToFront");
          await restoreTestWindow();
          await waitFor(() => evaluate("!document.hidden"), 5000);
        } finally {
          await browser.send("Target.closeTarget", { targetId });
        }
      }
      const screenshots = [
        [10, 19],
        [45, 55],
        [85, 96],
      ];
      const ended = await waitFor(async () => {
        if (captureProgress && targetRun) {
          const pct = await evaluate(
            "Number(document.querySelector('.ls-bar')?.getAttribute('aria-valuenow') ?? -1)",
          );
          const shot = screenshots.findIndex(
            ([min, max]) => pct >= min && pct <= max,
          );
          if (shot >= 0) {
            const [range] = screenshots.splice(shot, 1);
            const { data } = await page.send("Page.captureScreenshot", {
              format: "png",
            });
            await writeFile(
              join(output, `${tag}-loading-${range[0]}-${pct}.png`),
              Buffer.from(data, "base64"),
            );
          }
        }
        return evaluate(
          `sceneBench.events.find(e => e.type === 'sceneLoading' && !e.active && e.at > ${started})?.at`,
        );
      }, 240_000).catch(async (cause) => {
        const diagnostics = await evaluate(
          "({ events: sceneBench.events.slice(-12), errors: sceneBench.errors, workers: sceneBench.workers })",
        );
        await writeFile(
          join(output, `${name}-${run}.error.json`),
          JSON.stringify(diagnostics, null, 2),
        );
        throw new Error(JSON.stringify(diagnostics), { cause });
      });
      if (index < places.length - 1) {
        await delay(1500);
        memorySamples.push({ place, at: ended, heap: await page.send("Runtime.getHeapUsage"), gpu: await evaluate("({ ...sceneBench.gl.info.memory })") });
        continue;
      }
      const recovery = portalMode ? await evaluate("sceneBenchWalkAfter()") : null;
      if (portalMode) assert(recovery, "Không có đường đi phục hồi tránh cổng");
      await delay(3000);
      if (recovery) {
        recovery.end = await evaluate("sceneBenchPosition()");
        recovery.distance = Math.hypot(recovery.end[0] - recovery.from[0], recovery.end[1] - recovery.from[1]);
        assert(recovery.distance > 0.5, "Nhân vật không đi được trong cửa sổ phục hồi");
      }
      memorySamples.push({ place, at: ended, heap: await page.send("Runtime.getHeapUsage"), gpu: await evaluate("({ ...sceneBench.gl.info.memory })") });
      const profile = profileCpu
        ? (await page.send("Profiler.stop")).profile
        : null;
      const cpuAfter = cpus();
      const processCpuAfter = (await browser.send("SystemInfo.getProcessInfo")).processInfo;
      const cpuDuration = (times) => Object.values(times).reduce((sum, time) => sum + time, 0);
      const total = cpuAfter.reduce((sum, cpu, i) => sum + cpuDuration(cpu.times) - cpuDuration(cpuBefore[i].times), 0);
      const idle = cpuAfter.reduce((sum, cpu, i) => sum + cpu.times.idle - cpuBefore[i].times.idle, 0);
      const benchmarkCpuLoad = /\bseconds?\b/.test(cpuClock) ? processCpuDelta(processCpuBefore, processCpuAfter) * 1000 / total * 100 : null;
      assert(benchmarkCpuLoad === null || benchmarkCpuLoad <= 105, "CPU clocks use incompatible units");
      const backgroundCpuDuringRun = benchmarkCpuLoad === null ? null : Math.max(0, 100 * (1 - idle / total) - benchmarkCpuLoad);
      const { metrics } = await page.send("Performance.getMetrics");
      const navigationStart = metrics.find(
        (metric) => metric.name === "NavigationStart",
      ).value;
      const result = await evaluate(`(() => {
        const { adapter, events, builds, tasks, compiles, memory, errors, workers, painted, frames, frameCount, visibility } = sceneBench;
        const geometry = [...performance.getEntriesByType("measure"), ...performance.getEntriesByType("mark")]
          .filter((entry) => entry.name.startsWith("hanoi-geometry") || entry.name === "avoria-scene-compile-timeout")
          .map(({ name, startTime, duration, detail }) => ({ name, startTime, duration, detail }));
        const resources = performance.getEntriesByType("resource").filter((entry) => entry.startTime >= ${started})
          .map(({ name, startTime, responseEnd, transferSize }) => ({ path: new URL(name).pathname, startTime, responseEnd, transferSize }));
        return { adapter, events, builds, tasks, compiles, memory, errors, workers, painted, frames, frameCount, visibility, geometry, resources, visible: !document.hidden, refresh: performance.timeOrigin };
      })()`);
      if (portalMode && place !== "interior") assert(!result.events.some(event => ["enterCity", "returnFarm"].includes(event.type) && event.at > ended && event.at < ended + 3000), "Đường phục hồi đã đi vào cổng lần nữa");
      assert(result.visible);
      assert.equal(result.errors.length, 0, JSON.stringify(result.errors));
      const shown = result.events.find(
        (event) =>
          event.type === "sceneLoading" && event.active && event.at >= started,
      ).at;
      const tasks = result.tasks
        .filter((task) => task.startTime + task.duration > started)
        .map((task) => ({
          ...task,
          phase:
            task.startTime >= ended
              ? "sau"
              : task.startTime + task.duration > ended
                ? "giao mốc"
                : "trong",
          top: profile ? annotate(profile, navigationStart, task) : [],
        }));
      const overlay = result.painted.find(
        (mark) => mark.visible && mark.at >= started,
      );
      const longestFrame = Math.max(
        0,
        ...result.frames
          .filter(
            (frame) =>
              frame.at - frame.duration >= ended && frame.at <= ended + 3000,
          )
          .map((frame) => frame.duration),
      );
      const builds = result.builds.filter((build) => build.start >= started && build.start <= ended + 3000);
      const identities = (field) => new Set(builds.map((build) => build[field]).filter((id) => id !== undefined)).size;
      if (profile)
        await writeFile(
          join(output, `${tag}.cpuprofile`),
          JSON.stringify(profile),
        );
      await writeFile(
        join(output, `${tag}.json`),
        JSON.stringify(
          {
            renderer: ready,
            gpu,
            modelName,
            quality,
            portalMode,
            profileCpu,
            occlusionDisabled: !allowOcclusion,
            initialHidden,
            navigationStart,
            started,
            shown,
            ended,
            total: ended - started,
            overlayFrameDelay:
              overlay?.frame === undefined ? null : overlay.frame - started,
            longestFrame,
            cpuLoad: total > 0 ? 100 * (1 - idle / total) : null,
            backgroundCpuLoad,
            benchmarkCpuLoad,
            backgroundCpuDuringRun,
            cpuClock,
            memorySamples,
            recovery,
            shaderVariants: identities("key"),
            materialsBuilt: identities("materialId"),
            ...result,
            tasks,
          },
          null,
          2,
        ),
      );
      const { data } = await page.send("Page.captureScreenshot", {
        format: "png",
      });
      await writeFile(join(output, `${tag}.png`), Buffer.from(data, "base64"));
      console.log(
        JSON.stringify({
          name,
          run,
          renderer: ready,
          total: ended - started,
          backgroundCpuLoad,
          backgroundCpuDuringRun,
          tasks,
        }),
      );
    }
  } finally {
    if (browser)
      await Promise.race([
        browser.send("Browser.close").catch(() => {}),
        delay(3000),
      ]);
    page?.close();
    browser?.close();
    if (child.pid && child.exitCode === null) {
      await Promise.race([exited, delay(3000)]);
      if (child.exitCode === null) child.kill();
    }
    await rm(folder, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    }).catch((error) => console.error(error.message));
  }
}

await mkdir(output, { recursive: true });
for (const [name, places] of Object.entries(scenarios)) {
  if (only ? name !== only : name === "bo-nho" || name === "sat-hach") continue;
  for (let run = 1; run <= Number(runs); run++) {
    try {
      await readFile(join(output, `${name}-${run}.json`));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      try {
        await measure(name, places, run);
      } catch (failure) {
        process.exitCode = 1;
        console.error(name, run, failure);
      }
    }
  }
}
