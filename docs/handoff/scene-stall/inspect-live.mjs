import { readdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const folders = await Promise.all(
  (await readdir(tmpdir()))
    .filter((name) => name.startsWith("avoria-scene-"))
    .map(async (name) => {
      const path = join(tmpdir(), name, "DevToolsActivePort");
      try {
        return { path, at: (await stat(path)).mtimeMs };
      } catch {
        return undefined;
      }
    }),
);
let target;
for (const folder of folders.filter(Boolean).sort((a, b) => b.at - a.at)) {
  try {
    const [port] = (await readFile(folder.path, "utf8")).trim().split(/\r?\n/);
    const pages = await (
      await fetch(`http://127.0.0.1:${port}/json/list`)
    ).json();
    target = pages.find(
      (page) => page.type === "page" && page.url.includes("/lab/city"),
    );
    if (target) break;
  } catch {
    /* Old benchmark profiles can outlive their browser. */
  }
}
assert(target, "No active scene benchmark browser");
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});
if (process.argv.includes("--close")) {
  socket.send(JSON.stringify({ id: 3, method: "Browser.close" }));
  await new Promise((resolve) =>
    socket.addEventListener("close", resolve, { once: true }),
  );
  process.exit(0);
}
if (process.argv.includes("--show"))
  socket.send(JSON.stringify({ id: 2, method: "Page.bringToFront" }));
const reply = new Promise((resolve, reject) => {
  const timer = setTimeout(
    () => reject(new Error("CDP read timed out")),
    10000,
  );
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id !== 1) return;
    clearTimeout(timer);
    resolve(message);
  });
});
socket.send(
  JSON.stringify({
    id: 1,
    method: "Runtime.evaluate",
    params: {
      returnByValue: true,
      expression: `(() => { const b = globalThis.sceneBench; return { now: performance.now(), visible: !document.hidden, text: document.querySelector('.ls')?.textContent?.slice(0, 220), events: b?.events.filter(e => e.type !== 'fps').slice(-8), fps: b?.events.filter(e => e.type === 'fps').slice(-2), pendingCompiles: b?.compiles.filter(c => c.start && !b.compiles.some(e => e.id === c.id && e.end)), builds: b?.builds.length, tasks: b?.tasks.slice(-4), workers: b?.workers.slice(-2), errors: b?.errors } })()`,
    },
  }),
);
try {
  const response = await reply;
  console.log(
    JSON.stringify(response.result?.result?.value ?? response, null, 2),
  );
} finally {
  socket.close();
}
