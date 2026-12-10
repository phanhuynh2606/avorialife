import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import assert from "node:assert/strict";

const [output, ...folders] = process.argv.slice(2);
assert(output && folders.length, "node summarize.mjs OUTPUT.json FOLDER...");
const rows = [];
for (const folder of folders) {
  for (const file of (await readdir(folder)).filter(file => /^(pho|vuon|bo-nho|sat-hach).*\d\.json$/.test(file))) {
    const data = JSON.parse(await readFile(join(folder, file), "utf8"));
    const { total, tasks, backgroundCpuLoad, cpuLoad, quality, renderer, profileCpu, portalMode, memorySamples, shaderVariants, materialsBuilt, longestFrame, geometry } = data;
    if (!Array.isArray(tasks)) continue;
    rows.push({ build: basename(folder), file, backend: renderer.backend, quality, profileCpu, portalMode, backgroundCpuLoad, cpuLoad, total, maxDuring: Math.max(0, ...tasks.filter(t => t.phase === "trong").map(t => t.duration)), maxAfter: Math.max(0, ...tasks.filter(t => t.phase === "sau").map(t => t.duration)), longestFrame, idleAtStart: backgroundCpuLoad < 20, shaderVariants, materialsBuilt, tasks, memorySamples, geometry });
  }
}
await writeFile(output, JSON.stringify(rows, null, 2) + "\n");
console.table(rows.map(({ build, file, backgroundCpuLoad, total, maxDuring, maxAfter }) => ({ build, file, background: backgroundCpuLoad?.toFixed(1), total: Math.round(total), maxDuring, maxAfter })));
