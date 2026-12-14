import {
  connect,
  waitFor,
  annotate,
  processCpuDelta,
  walkToTransition,
} from "./benchmark-cdp.mjs";
import { installProbe } from "./probe-runtime.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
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
const stillScreenshots = process.env.SCENE_BENCH_STILL === "1";
const testInput = process.env.SCENE_BENCH_INPUT === "1";
const portalMode = process.env.SCENE_BENCH_PORTAL;
const profileCpu = process.env.SCENE_BENCH_NO_CPU_PROFILE !== "1";
const hideDuringLoad = process.env.SCENE_BENCH_HIDE_ON_LOAD === "1";
const allowOcclusion = process.env.SCENE_BENCH_ALLOW_OCCLUSION === "1";
const hideInitial = process.env.SCENE_BENCH_HIDE_INITIAL === "1";
const hiddenMs = Number(process.env.SCENE_BENCH_HIDDEN_MS ?? 60000);
const compileDelayMs = Number(process.env.SCENE_BENCH_COMPILE_DELAY_MS ?? 0);
const recordAll = process.env.SCENE_BENCH_RECORD_ALL === "1";
const tourVisits = Number(process.env.SCENE_BENCH_TOUR_VISITS ?? 2);
assert(Number.isInteger(tourVisits) && tourVisits > 0);
const scenarios = {
  "pho-1": ["city"],
  "vuon-1": ["farm"],
  "pho-2": ["city", "farm", "city"],
  "vuon-2": ["farm", "city", "farm"],
  "sat-hach": ["interior"],
  "cac-canh": [],
  "cac-tuyen": [],
  "bo-nho": Array.from({ length: 10 }, (_, i) =>
    i % 2 === 0 ? "farm" : "city",
  ),
};
if (process.env.SCENE_BENCH_ROOM) {
  const room = `room:${process.env.SCENE_BENCH_ROOM}`;
  scenarios["phong-1"] = [room];
  scenarios["phong-2"] = [room, "farm", room];
  scenarios["bo-nho"] = Array.from({ length: 10 }, (_, index) =>
    index % 2 === 0 ? room : "farm",
  );
}
assert(!only || only in scenarios);
if (testInput)
  assert(
    portalMode && !stillScreenshots && recordAll,
    "Input requires portal mode, RECORD_ALL and live frames",
  );

// Start at the DOM keydown, not when CDP returns. Stop at the first measurable player step.
async function measureInput(page, evaluate) {
  await evaluate(`(() => {
    sceneBench.step = new Promise(resolve => {
      const timeout = setTimeout(() => resolve(null), 3000);
      window.addEventListener("keydown", event => {
        if (event.code !== "KeyW") return;
        const pressed = performance.now();
        const [x, z] = sceneBenchPosition();
        function frame() {
          const [px, pz] = sceneBenchPosition();
          const moved = performance.now();
          if (Math.hypot(px - x, pz - z) > 0.02) {
            clearTimeout(timeout);
            resolve({ pressed, moved });
          } else if (moved - pressed < 3000) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      }, { capture: true, once: true });
    });
  })()`);
  const key = { code: "KeyW", key: "w" };
  try {
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...key });
    const input = await evaluate("sceneBench.step");
    assert(
      input,
      "No movement within 3 seconds of W. Check spawn and obstacles.",
    );
    return input;
  } finally {
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  }
}

async function measure(name, places, run) {
  const cpuTime = (cpu) =>
    Object.values(cpu.times).reduce((sum, time) => sum + time, 0);
  const deadline = Date.now() + 120_000;
  let stable = 0;
  let backgroundCpuLoad;
  do {
    const beforeIdle = cpus();
    await delay(1000);
    const afterIdle = cpus();
    const idleTotal = afterIdle.reduce(
      (sum, cpu, i) => sum + cpuTime(cpu) - cpuTime(beforeIdle[i]),
      0,
    );
    const idleTime = afterIdle.reduce(
      (sum, cpu, i) => sum + cpu.times.idle - beforeIdle[i].times.idle,
      0,
    );
    backgroundCpuLoad = 100 * (1 - idleTime / idleTotal);
    stable = backgroundCpuLoad < 20 ? stable + 1 : 0;
  } while (
    process.env.SCENE_BENCH_REQUIRE_IDLE === "1" &&
    stable < 3 &&
    Date.now() < deadline
  );
  if (process.env.SCENE_BENCH_REQUIRE_IDLE === "1")
    assert(
      stable === 3,
      `CPU nền chưa ổn định dưới 20% (${backgroundCpuLoad.toFixed(1)}%)`,
    );
  const folder = await mkdtemp(join(tmpdir(), "avoria-scene-"));
  const child = spawn(
    chrome,
    [
      `--user-data-dir=${folder}`,
      "--remote-debugging-port=0",
      "--no-first-run",
      "--no-default-browser-check",
      ...(allowOcclusion
        ? []
        : [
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
    const restore = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `orca computer get-app-state --app pid:${child.pid} --restore-window --no-screenshot --max-elements 1 --json`,
      ],
      { stdio: "ignore", windowsHide: true },
    );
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
    const { windowId } = await browser.send("Browser.getWindowForTarget", {
      targetId: pageTarget.id,
    });
    await browser.send("Browser.setWindowBounds", {
      windowId,
      bounds: { windowState: "normal" },
    });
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
    await page.send("Emulation.setFocusEmulationEnabled", {
      enabled: !allowOcclusion,
    });
    await page.send("Performance.enable");
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: process.env.SCENE_BENCH_MOBILE === "1",
    });
    if (process.env.SCENE_BENCH_MOBILE === "1")
      await page.send("Emulation.setTouchEmulationEnabled", {
        enabled: true,
        maxTouchPoints: 5,
      });
    await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(${installProbe})(${compileDelayMs}, ${name !== "bo-nho"}, ${process.env.SCENE_BENCH_PIPELINE === "1"})`,
    });
    if (process.env.SCENE_BENCH_SAVE_DATA === "1")
      await page.send("Page.addScriptToEvaluateOnNewDocument", {
        source:
          "Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } })",
      });
    if (process.env.SCENE_BENCH_FIXED_DATE)
      await page.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `(() => { const Original = Date; const fixed = ${JSON.stringify(process.env.SCENE_BENCH_FIXED_DATE)}; globalThis.Date = class extends Original { constructor(...args) { super(...(args.length ? args : [fixed])); } static now() { return Original.now(); } }; })()`,
      });
    const target = new URL(url);
    target.searchParams.set(
      "profile",
      name.startsWith("pho-") ? "farm" : "city",
    );
    if (backend === "WebGL2") target.searchParams.set("gl", "1");
    if (process.env.SCENE_BENCH_GATE)
      target.searchParams.set("gate", process.env.SCENE_BENCH_GATE);
    let initialCover;
    let initialHidden;
    if (hideInitial) {
      assert(
        allowOcclusion,
        "Initial hidden test must use normal Chrome occlusion",
      );
      initialCover = (
        await browser.send("Target.createTarget", { url: "about:blank" })
      ).targetId;
      await browser.send("Target.activateTarget", { targetId: initialCover });
    }
    await page.send("Page.navigate", { url: target.href });
    if (hideInitial) {
      await waitFor(() => evaluate("document.hidden"), 5000);
      await delay(hiddenMs);
      initialHidden = {
        snapshot: await evaluate(
          "({ at: performance.now(), hidden: document.hidden, rendererMounted: !!sceneBench?.gl, events: sceneBench?.events.slice(-6), workers: sceneBench?.workers, frameCount: sceneBench?.frameCount })",
        ),
      };
      await writeFile(
        join(output, `${name}-${run}-initial-hidden.json`),
        JSON.stringify(initialHidden, null, 2),
      );
      initialHidden.shownAt = await evaluate("performance.now()");
      await browser.send("Target.activateTarget", { targetId: pageTarget.id });
      await page.send("Page.bringToFront");
      await browser.send("Target.closeTarget", { targetId: initialCover });
      await restoreTestWindow();
      await waitFor(() => evaluate("!document.hidden"), 5000);
      initialHidden.shownAt = await evaluate(
        "sceneBench.visibility.filter(entry => entry.state === 'visible').at(-1)?.at ?? performance.now()",
      );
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
      await writeFile(
        join(output, `${name}-${run}-initial-hidden.json`),
        JSON.stringify(initialHidden, null, 2),
      );
    }
    const { gpu, modelName, commandLine } =
      await browser.send("SystemInfo.getInfo");
    const protocol = await (
      await fetch(`http://${endpoint}/json/protocol`)
    ).json();
    const cpuClock =
      protocol.domains
        .find((domain) => domain.domain === "SystemInfo")
        ?.types?.find((type) => type.id === "ProcessInfo")
        ?.properties?.find((property) => property.name === "cpuTime")
        ?.description ?? "";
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
    if (process.env.SCENE_BENCH_CAPTURE_INITIAL === "1") {
      const { data } = await page.send("Page.captureScreenshot", {
        format: "png",
      });
      await writeFile(
        join(
          output,
          `${name}-${run}-initial-${target.searchParams.get("profile")}.png`,
        ),
        Buffer.from(data, "base64"),
      );
      await writeFile(
        join(output, `${name}-${run}-initial-view.json`),
        JSON.stringify(
          await evaluate(
            "({ camera: sceneBench.camera?.position.toArray(), quaternion: sceneBench.camera?.quaternion.toArray(), fov: sceneBench.camera?.fov, player: sceneBenchPosition(), dpr: sceneBench.gl.getPixelRatio() })",
          ),
          null,
          2,
        ),
      );
    }
    const memorySamples = [];
    const roomSuite = name === "cac-canh" || name === "cac-tuyen";
    if (roomSuite) {
      let rooms = await evaluate("sceneBenchRooms");
      if (process.env.SCENE_BENCH_SCENES)
        rooms = rooms.filter((room) =>
          process.env.SCENE_BENCH_SCENES.split(",").includes(room.code),
        );
      assert(rooms?.length, "Benchmark room catalog is missing");
      const tour = rooms.map((room) => `room:${room.code}`);
      if (name === "cac-tuyen") {
        places = [];
        let current = "city";
        for (let visit = 0; visit < tourVisits; visit++)
          for (const room of rooms) {
            const from = room.from ?? "city";
            const destination = `room:${room.code}`;
            if (current !== from) places.push(from);
            places.push(destination, from);
            current = from;
          }
      } else
        places = Array.from({ length: tourVisits }, (_, index) => [
          ...tour,
          index === tourVisits - 1 ? "farm" : "city",
        ]).flat();
      await writeFile(
        join(output, "room-catalog.json"),
        JSON.stringify(rooms, null, 2),
      );
    }
    await writeFile(
      join(output, `${name}-${run}-gate-catalog.json`),
      JSON.stringify(await evaluate("sceneBenchGates ?? []"), null, 2),
    );
    let previousScene = name.startsWith("pho-") ? "farm" : "city";
    const sampleMemory = async (place, at) => {
      const sample = {
        place,
        at,
        heap: await page.send("Runtime.getHeapUsage"),
        gpu: await evaluate(
          "({ ...sceneBench.gl.info.memory, renderObjects: sceneBench.gl._objects._renderObjects.size, detachedInstances: [...sceneBench.gl._objects._renderObjects].filter(r => r.object.isInstancedMesh && !r.object.parent).length })",
        ),
      };
      if (name === "bo-nho")
        sample.liveGeometry = await evaluate(
          "[...sceneBench.gl._geometries._geometryDisposeListeners.keys()].map(g => ({ uuid: g.uuid, type: g.type, owner: sceneBench.geometryOwners.get(g), vertices: g.attributes.position?.count }))",
        );
      if (name === "bo-nho")
        sample.liveTextures = await evaluate(
          "[...sceneBench.liveTextures].map(t => ({ uuid: t.uuid, name: t.name, owner: sceneBench.textureOwners.get(t), width: t.image?.width, height: t.image?.height, kind: t.image?.constructor?.name, src: t.image?.src }))",
        );
      if (name === "bo-nho")
        sample.renderObjects = await evaluate(
          "[...sceneBench.gl._objects._renderObjects].map(r => ({ id: r.id, object: r.object.uuid, name: r.object.name, type: r.object.type, parent: r.object.parent?.name || r.object.parent?.type, material: r.material.type, materialId: r.material.uuid, geometry: r.geometry.uuid, context: r.context.id, lights: r.lightsNode.id }))",
        );
      if (name === "bo-nho") {
        await page.send("HeapProfiler.collectGarbage");
        sample.heapAfterGc = await page.send("Runtime.getHeapUsage");
      }
      return sample;
    };
    for (const [index, place] of places.entries()) {
      const room = place.startsWith("room:") ? place.slice(5) : null;
      const tag =
        roomSuite || recordAll
          ? `${name}-${run}-${index}-${room ?? place}`
          : `${name}-${run}`;
      const targetRun = roomSuite || recordAll || index === places.length - 1;
      const cpuBefore = targetRun ? cpus() : null;
      const processCpuBefore = targetRun
        ? (await browser.send("SystemInfo.getProcessInfo")).processInfo
        : null;
      if (targetRun && profileCpu) {
        await page.send("Profiler.enable");
        await page.send("Profiler.setSamplingInterval", { interval: 1000 });
        await page.send("Profiler.start");
      }
      let started;
      let entryMethod;
      let approachStarted;
      if (roomSuite && portalMode) {
        const transition = await walkToTransition(evaluate, place).catch(
          async (cause) => {
            if (cause.transitionDiagnostic)
              await writeFile(
                join(output, `${tag}.error.json`),
                JSON.stringify(cause.transitionDiagnostic, null, 2),
              );
            throw cause;
          },
        );
        started = transition.started;
        entryMethod = transition.method;
        approachStarted = transition.approachStarted;
      } else if (portalMode && !roomSuite && !room && place !== "interior") {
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
              place === "farm" && process.env.SCENE_BENCH_GATE
                ? `sceneBenchWalkGate(sceneBench.gates.farm[${Number(process.env.SCENE_BENCH_GATE)}])`
                : `sceneBench.gates[${JSON.stringify(place)}].some(p => sceneBenchWalkGate(p))`,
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
          `(() => { const at = performance.now(); ${room ? "sceneBenchSetRoom" : "sceneBenchSetPlace"}(${JSON.stringify(room ?? place)}); return at })()`,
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
          assert(
            !(await evaluate(
              `sceneBench.events.some(e => e.type === 'sceneLoading' && !e.active && e.at > ${started})`,
            )),
            "Màn chờ đã tắt khi tab ẩn trước lượt vẽ đầy đủ",
          );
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
      if (roomSuite && portalMode)
        assert.equal(
          await evaluate("sceneBenchScene()"),
          place,
          "Transition arrived at the wrong scene",
        );
      if (!roomSuite && !recordAll && index < places.length - 1) {
        await delay(1500);
        memorySamples.push(await sampleMemory(place, ended));
        previousScene = room ? `room:${room}` : place;
        continue;
      }
      const input = testInput ? await measureInput(page, evaluate) : null;
      const recovery =
        !testInput && portalMode && !roomSuite && !room && !stillScreenshots
          ? await evaluate("sceneBenchWalkAfter()")
          : null;
      if (!testInput && portalMode && !roomSuite && !room && !stillScreenshots)
        assert(recovery, "Không có đường đi phục hồi tránh cổng");
      await delay(
        input
          ? Math.max(0, ended + 3000 - (await evaluate("performance.now()")))
          : 3000,
      );
      if (input) {
        assert(input.pressed >= ended && input.moved >= input.pressed);
        assert.equal(await evaluate("sceneBenchScene()"), place);
      }
      if (recovery) {
        recovery.end = await evaluate("sceneBenchPosition()");
        recovery.distance = Math.hypot(
          recovery.end[0] - recovery.from[0],
          recovery.end[1] - recovery.from[1],
        );
        if (recovery.distance <= 0.5) {
          const diagnostic = await evaluate(
            "({ events: sceneBench.events.slice(-16), tasks: sceneBench.tasks, visible: !document.hidden, frames: sceneBench.frameCount, position: sceneBenchPosition() })",
          );
          await writeFile(
            join(output, `${name}-${run}.error.json`),
            JSON.stringify({ recovery, started, ended, diagnostic }, null, 2),
          );
          if (process.env.SCENE_BENCH_HOLD_FAILURE === "1") await delay(45000);
        }
        assert(
          recovery.distance > 0.5,
          "Nhân vật không đi được trong cửa sổ phục hồi",
        );
      }
      memorySamples.push(await sampleMemory(place, ended));
      const profile = profileCpu
        ? (await page.send("Profiler.stop")).profile
        : null;
      const cpuAfter = cpus();
      const processCpuAfter = (await browser.send("SystemInfo.getProcessInfo"))
        .processInfo;
      const cpuDuration = (times) =>
        Object.values(times).reduce((sum, time) => sum + time, 0);
      const total = cpuAfter.reduce(
        (sum, cpu, i) =>
          sum + cpuDuration(cpu.times) - cpuDuration(cpuBefore[i].times),
        0,
      );
      const idle = cpuAfter.reduce(
        (sum, cpu, i) => sum + cpu.times.idle - cpuBefore[i].times.idle,
        0,
      );
      const benchmarkCpuLoad = /\bseconds?\b/.test(cpuClock)
        ? ((processCpuDelta(processCpuBefore, processCpuAfter) * 1000) /
            total) *
          100
        : null;
      assert(
        benchmarkCpuLoad === null || benchmarkCpuLoad <= 105,
        "CPU clocks use incompatible units",
      );
      const backgroundCpuDuringRun =
        benchmarkCpuLoad === null
          ? null
          : Math.max(0, 100 * (1 - idle / total) - benchmarkCpuLoad);
      const { metrics } = await page.send("Performance.getMetrics");
      const navigationStart = metrics.find(
        (metric) => metric.name === "NavigationStart",
      ).value;
      const result = await evaluate(`(() => {
        const { adapter, events, builds, tasks, compiles, memory, errors, workers, painted, frames, frameCount, visibility } = sceneBench;
        const geometry = [...performance.getEntriesByType("measure"), ...performance.getEntriesByType("mark")]
          .filter((entry) => entry.name.startsWith("hanoi-geometry") || ["avoria-scene-compile-timeout", "avoria-webgl-prepare", "avoria-city-prepare"].includes(entry.name))
          .map(({ name, startTime, duration, detail }) => ({ name, startTime, duration, detail }));
        const resources = performance.getEntriesByType("resource").filter((entry) => entry.startTime >= ${started})
          .map(({ name, startTime, responseEnd, transferSize }) => ({ path: new URL(name).pathname, startTime, responseEnd, transferSize }));
        const view = { camera: sceneBench.camera?.position.toArray(), quaternion: sceneBench.camera?.quaternion.toArray(), fov: sceneBench.camera?.fov, player: sceneBenchPosition(), dpr: sceneBench.gl.getPixelRatio() };
        const pipelineWaits = sceneBench.pipelineWaits?.filter(w => w.start >= ${started} && w.start <= ${ended});
        return { adapter, events, builds, tasks, compiles, pipelineWaits, memory, errors, workers, painted, frames, frameCount, visibility, geometry, resources, view, visible: !document.hidden, refresh: performance.timeOrigin };
      })()`);
      if (portalMode && place !== "interior")
        assert(
          !result.events.some(
            (event) =>
              ["enterCity", "returnFarm"].includes(event.type) &&
              event.at > ended &&
              event.at < ended + 3000,
          ),
          "Đường phục hồi đã đi vào cổng lần nữa",
        );
      assert(result.visible);
      if (entryMethod === "room-door") {
        const exits = result.events.filter(
          (event) => event.type === "leaveInterior" && event.at >= started,
        );
        assert.equal(
          exits.length,
          1,
          `${previousScene} emitted ${exits.length} exits`,
        );
      }
      if (result.errors.length)
        await writeFile(
          join(output, `${tag}.gpu-error.json`),
          JSON.stringify(
            {
              scene: place,
              started,
              ended,
              count: result.errors.length,
              errors: [...new Set(result.errors)],
              events: result.events
                .filter((event) => event.type !== "fps")
                .slice(-16),
            },
            null,
            2,
          ),
        );
      assert.equal(
        result.errors.length,
        0,
        JSON.stringify([...new Set(result.errors)].slice(0, 3)),
      );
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
      const builds = result.builds.filter(
        (build) => build.start >= started && build.start <= ended + 3000,
      );
      const identities = (field) =>
        new Set(
          builds.map((build) => build[field]).filter((id) => id !== undefined),
        ).size;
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
            scene: room ?? place,
            fromScene: previousScene,
            entryMethod,
            visit: roomSuite
              ? Math.floor(index / (places.length / tourVisits)) + 1
              : undefined,
            portalMode,
            profileCpu,
            shaderAudit: name !== "bo-nho",
            occlusionDisabled: !allowOcclusion,
            initialHidden,
            navigationStart,
            started,
            approachStarted,
            approachTasks:
              approachStarted === undefined
                ? undefined
                : result.tasks.filter(
                    (task) =>
                      task.startTime >= approachStarted &&
                      task.startTime < started,
                  ),
            approachMs:
              approachStarted === undefined
                ? undefined
                : started - approachStarted,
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
            input,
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
          scene: room ?? place,
          fromScene: previousScene,
          renderer: ready,
          total: ended - started,
          backgroundCpuLoad,
          backgroundCpuDuringRun,
          tasks,
        }),
      );
      previousScene = room ? `room:${room}` : place;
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
    assert.equal(dirname(resolve(folder)), resolve(tmpdir()));
    assert(basename(folder).startsWith("avoria-scene-"));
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
  if (
    only
      ? name !== only
      : ["bo-nho", "sat-hach", "cac-canh", "cac-tuyen"].includes(name)
  )
    continue;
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
