import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const [path, output] = process.argv.slice(2);
const report = JSON.parse(await readFile(path, "utf8"));
const profile = JSON.parse(await readFile(path.replace(/\.json$/, ".cpuprofile"), "utf8"));
assert(Number.isFinite(report.navigationStart), "Report must include CDP navigationStart");
const nodes = new Map(profile.nodes.map(node => [node.id, node]));
const parents = new Map();
for (const node of profile.nodes)
  for (const child of node.children ?? []) parents.set(child, node.id);
const label = id => {
  const frame = nodes.get(id).callFrame;
  return `${frame.functionName || "(anonymous)"} ${frame.url.split("/").at(-1)}:${frame.lineNumber + 1}:${frame.columnNumber + 1}`;
};
const results = [];
for (const task of report.tasks.filter(task => task.duration > 300)) {
  const totals = new Map();
  let at = profile.startTime / 1000 - report.navigationStart * 1000;
  for (let index = 0; index < profile.samples.length; index++) {
    const start = at;
    at += profile.timeDeltas[index] / 1000;
    const elapsed = Math.min(at, task.startTime + task.duration) - Math.max(start, task.startTime);
    if (elapsed <= 0) continue;
    const seen = new Set();
    for (let id = profile.samples[index]; id; id = parents.get(id)) {
      const key = label(id);
      if (seen.has(key)) continue;
      seen.add(key);
      totals.set(key, (totals.get(key) ?? 0) + elapsed);
    }
  }
  results.push({ task, inclusive: [...totals].sort((a, b) => b[1] - a[1]).slice(0, 30) });
}
const encoded = JSON.stringify({ profileCpu: report.profileCpu, backgroundCpuLoad: report.backgroundCpuLoad, backgroundCpuDuringRun: report.backgroundCpuDuringRun, results }, null, 2);
if (output) await writeFile(output, encoded + "\n");
else console.log(encoded);
