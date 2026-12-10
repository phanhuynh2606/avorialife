import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

export async function connect(url) {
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

export async function waitFor(callback, timeout = 60_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await callback();
    if (value) return value;
    await delay(100);
  }
  throw new Error("Quá thời gian chờ điều kiện đo");
}

export async function walkToTransition(evaluate, next) {
  const approachStarted = await evaluate("performance.now()");
  const action = await evaluate(
    `sceneBenchTransition(${JSON.stringify(next)})`,
  );
  try {
    assert(action.walking !== false, `Cannot approach transition to ${next}`);
    const started =
      action.started ??
      (await waitFor(() =>
        evaluate(
          `sceneBench.events.find(e => e.type === ${JSON.stringify(action.event)} && e.at >= ${approachStarted})?.at`,
        ),
      ));
    return { started, method: action.method, approachStarted };
  } catch (cause) {
    const diagnostic = await evaluate(
      "({ scene: sceneBenchScene(), player: sceneBenchPlayerState(), visible: !document.hidden, frames: sceneBench.frames.slice(-6), events: sceneBench.events.filter(e => e.type !== 'fps').slice(-12) })",
    );
    throw Object.assign(cause, {
      transitionDiagnostic: { action, next, diagnostic },
    });
  }
}

const transitionCheck = [
  100,
  { method: "poi-portal", event: "openCityPoi", walking: true },
  250,
];
assert.deepEqual(
  await walkToTransition(async () => transitionCheck.shift(), "room:test"),
  {
    started: 250,
    method: "poi-portal",
    approachStarted: 100,
  },
);

export function annotate(profile, navigationStart, task) {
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

export function processCpuDelta(before, after) {
  const previous = new Map(
    before.map((process) => [process.id, process.cpuTime]),
  );
  return after.reduce(
    (sum, process) =>
      sum + Math.max(0, process.cpuTime - (previous.get(process.id) ?? 0)),
    0,
  );
}
assert.equal(
  processCpuDelta(
    [{ id: 1, cpuTime: 2 }],
    [
      { id: 1, cpuTime: 3 },
      { id: 2, cpuTime: 0.5 },
    ],
  ),
  1.5,
);
