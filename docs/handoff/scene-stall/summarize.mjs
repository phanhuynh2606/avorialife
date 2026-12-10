import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import assert from "node:assert/strict";

const [output, ...folders] = process.argv.slice(2);
assert(output && folders.length, "node summarize.mjs OUTPUT.json FOLDER...");
const rows = [];
for (const folder of folders) {
  for (const file of (await readdir(folder)).filter(file => /^(pho|vuon|bo-nho|sat-hach).*\d\.json$/.test(file))) {
    const data = JSON.parse(await readFile(join(folder, file), "utf8"));
    const { total, tasks, backgroundCpuLoad, backgroundCpuDuringRun, benchmarkCpuLoad, cpuLoad, quality, renderer, profileCpu, portalMode, memorySamples, shaderVariants, materialsBuilt, longestFrame, geometry } = data;
    if (!Array.isArray(tasks)) continue;
    const certificationLoad = backgroundCpuLoad < 20 && backgroundCpuDuringRun !== null && backgroundCpuDuringRun !== undefined && backgroundCpuDuringRun < 20 && !profileCpu;
    const visibilityRecorded = data.occlusionDisabled === true && data.frameCount > 0 && data.visibility?.every(entry => entry.state === "visible");
    rows.push({ build: basename(folder), file, backend: renderer.backend, quality, profileCpu, portalMode, backgroundCpuLoad, backgroundCpuDuringRun, benchmarkCpuLoad, cpuLoad, total, maxDuring: Math.max(0, ...tasks.filter(t => t.phase === "trong").map(t => t.duration)), maxAfter: Math.max(0, ...tasks.filter(t => t.phase === "sau").map(t => t.duration)), longestFrame, idleAtStart: backgroundCpuLoad < 20, certificationLoad, visibilityRecorded, certificationEligible: certificationLoad && visibilityRecorded, shaderVariants, materialsBuilt, tasks, memorySamples, geometry });
  }
}
await writeFile(output, JSON.stringify(rows, null, 2) + "\n");
console.table(rows.map(({ build, file, backgroundCpuLoad, backgroundCpuDuringRun, certificationLoad, total, maxDuring, maxAfter }) => ({ build, file, before: backgroundCpuLoad?.toFixed(1), during: backgroundCpuDuringRun?.toFixed(1), idle: certificationLoad, total: Math.round(total), maxDuring, maxAfter })));
