import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const [input, output] = process.argv.slice(2);
assert(input && output, "node audit-builds.mjs MEASUREMENT.json AUDIT.json");
const data = JSON.parse(await readFile(input, "utf8"));
const warm = data.events.find(e => e.type === "sceneLoading" && e.at >= data.started && e.description?.includes("chuẩn bị cảnh"))?.at ?? data.events.find(e => e.type === "sceneLoading" && e.at >= data.started && e.progress >= 93)?.at ?? data.ended;
const fields = ["materialKey", "dynamicKey", "context", "rendererContext", "lighting", "target", "samples", "targetTextures", "mrt", "env", "fog", "receiveShadow", "pass", "camera", "scene"];
const builds = data.builds.filter(b => !b.async && b.start >= warm && b.start <= data.ended + 3000).map(build => {
  const candidates = data.builds.filter(b => b.async && b.start < build.start);
  const prior = candidates.filter(b => b.key === build.key && b.start + b.duration <= build.start).at(-1) ?? candidates.filter(b => b.meshId === build.meshId && b.materialId === build.materialId).at(-1);
  const changed = prior ? fields.filter(f => JSON.stringify(build[f]) !== JSON.stringify(prior[f])) : [];
  return { ...build, prior, changed, reason: !prior ? "First draw not covered by earlier model compilation" : prior.start + prior.duration > build.start ? "Earlier async builder is still running" : changed.length ? `Changed: ${changed.join(", ")}` : "Same captured keys; inspect disposal or renderer cache invalidation" };
});
const summary = {};
for (const b of builds) {
  const s = summary[b.reason] ??= { count: 0, ms: 0 };
  s.count++;
  s.ms += b.duration;
}
await writeFile(output, JSON.stringify({ input, started: data.started, warm, ended: data.ended, cpuLoad: data.cpuLoad, total: data.total, summary, builds }, null, 2));
console.log(JSON.stringify({ warm, ended: data.ended, cpuLoad: data.cpuLoad, total: data.total, summary }, null, 2));
