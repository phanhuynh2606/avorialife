import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import assert from "node:assert/strict";

const [output, ...folders] = process.argv.slice(2);
assert(output && folders.length, "node summarize.mjs OUTPUT.json FOLDER...");
const rows = [];
for (const folder of folders) {
  for (const file of (await readdir(folder)).filter(
    (file) => /\.json$/.test(file) && !/cpu-over-limit|error/.test(file),
  )) {
    const data = JSON.parse(await readFile(join(folder, file), "utf8"));
    const {
      total,
      tasks,
      backgroundCpuLoad,
      backgroundCpuDuringRun,
      benchmarkCpuLoad,
      cpuLoad,
      quality,
      renderer,
      profileCpu,
      portalMode,
      memorySamples,
      shaderVariants,
      materialsBuilt,
      longestFrame,
      geometry,
    } = data;
    if (!Array.isArray(tasks)) continue;
    const certificationLoad =
      backgroundCpuLoad < 20 &&
      backgroundCpuDuringRun !== null &&
      backgroundCpuDuringRun !== undefined &&
      backgroundCpuDuringRun < 20 &&
      !profileCpu;
    const visibilityRecorded =
      data.occlusionDisabled === true &&
      data.frameCount > 0 &&
      data.visibility?.every((entry) => entry.state === "visible");
    const gpuStarted = data.events?.find(
      (event) =>
        event.type === "sceneLoading" &&
        event.active &&
        event.progress === 98 &&
        event.at >= data.started,
    )?.at;
    const gpuEnded = data.events?.find(
      (event) =>
        event.type === "sceneLoading" &&
        event.active &&
        event.progress === 100 &&
        event.at >= data.started,
    )?.at;
    const shaderStage = geometry?.findLast(
      (entry) =>
        ["avoria-webgl-prepare", "avoria-city-prepare"].includes(entry.name) &&
        entry.startTime >= data.started &&
        entry.startTime <= data.ended,
    );
    const compileIds = new Set(
      data.compiles
        ?.filter(
          (entry) =>
            shaderStage &&
            entry.start >= shaderStage.startTime &&
            entry.start <= shaderStage.startTime + shaderStage.duration,
        )
        .map((entry) => entry.id),
    );
    const shaderCompiles = data.compiles?.filter(
      (entry) => entry.end !== undefined && compileIds.has(entry.id),
    );
    const sumCompile = (field) =>
      shaderCompiles?.reduce((sum, entry) => sum + (entry[field] ?? 0), 0);
    const approachFrames = data.frames?.filter(
      (frame) => frame.at >= data.approachStarted && frame.at <= data.started,
    );
    const firstFrame = data.frames?.find((frame) => frame.at >= data.started);
    const lastFrame = data.frames?.find((frame) => frame.at >= data.ended);
    rows.push({
      build: basename(folder),
      file,
      scene: data.scene,
      fromScene: data.fromScene,
      entryMethod: data.entryMethod,
      approachMs: data.approachMs,
      approachLongestFrame:
        data.approachStarted === undefined
          ? undefined
          : Math.max(0, ...approachFrames.map((frame) => frame.duration)),
      approachMaxTask:
        data.approachTasks === undefined
          ? undefined
          : Math.max(0, ...data.approachTasks.map((task) => task.duration)),
      visit: data.visit,
      backend: renderer.backend,
      quality,
      profileCpu,
      portalMode,
      backgroundCpuLoad,
      backgroundCpuDuringRun,
      benchmarkCpuLoad,
      cpuLoad,
      total,
      dispatchMs: data.input && data.input.pressed - data.ended,
      keyStepMs: data.input && data.input.moved - data.input.pressed,
      firstStepMs: data.input && data.input.moved - data.started,
      gpuFinishMs:
        gpuStarted === undefined || gpuEnded === undefined
          ? undefined
          : gpuEnded - gpuStarted,
      maxDuring: Math.max(
        0,
        ...tasks.filter((t) => t.phase !== "sau").map((t) => t.duration),
      ),
      maxAfter: Math.max(
        0,
        ...tasks.filter((t) => t.phase === "sau").map((t) => t.duration),
      ),
      longestFrame,
      idleAtStart: backgroundCpuLoad < 20,
      certificationLoad,
      visibilityRecorded,
      certificationEligible: certificationLoad && visibilityRecorded,
      shaderVariants,
      materialsBuilt,
      errors: data.errors ?? null,
      lightKeyWork:
        firstFrame?.lightKeyMs === undefined || !lastFrame
          ? undefined
          : {
              calls: lastFrame.lightKeyCalls - firstFrame.lightKeyCalls,
              durationMs: lastFrame.lightKeyMs - firstFrame.lightKeyMs,
            },
      tasks,
      memorySamples: (file.startsWith("cac-")
        ? memorySamples?.slice(-1)
        : memorySamples
      )?.map(({ place, at, gpu, heap, heapAfterGc }) => ({
        place,
        at,
        gpu,
        heap,
        heapAfterGc,
      })),
      geometry: geometry?.filter((entry) => entry.startTime >= data.started),
      [shaderStage?.name === "avoria-city-prepare"
        ? "webGpuPreparation"
        : "webGlPreparation"]: shaderStage && {
        durationMs: shaderStage.duration,
        ...shaderStage.detail,
        pipelinePendingMs:
          data.pipelineWaits && pendingTime(data.pipelineWaits, shaderStage),
        lightTraversals: sumCompile("lightTraversals"),
        lightTraversalMs: sumCompile("lightTraversalMs"),
        submitMs: sumCompile("submitMs"),
        compileErrors: shaderCompiles?.filter((entry) => entry.error).length,
      },
    });
  }
}
await writeFile(output, JSON.stringify(rows, null, 2) + "\n");

// Multiple passes can wait concurrently. Count each interval once inside the stage.
function pendingTime(waits, stage) {
  const end = stage.startTime + stage.duration;
  let cursor = stage.startTime;
  let total = 0;
  for (const wait of waits.sort((a, b) => a.start - b.start)) {
    const until = Math.min(wait.end, end);
    total += Math.max(0, until - Math.max(cursor, wait.start));
    cursor = Math.max(cursor, until);
  }
  return total;
}

console.table(
  rows.map(
    ({
      build,
      file,
      backgroundCpuLoad,
      backgroundCpuDuringRun,
      certificationLoad,
      total,
      maxDuring,
      maxAfter,
    }) => ({
      build,
      file,
      before: backgroundCpuLoad?.toFixed(1),
      during: backgroundCpuDuringRun?.toFixed(1),
      idle: certificationLoad,
      total: Math.round(total),
      maxDuring,
      maxAfter,
    }),
  ),
);
