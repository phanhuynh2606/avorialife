import { afterEach, expect, it, vi } from "vitest";
import { HANOI_MAP } from "@avoria/game-config";
import type { HanoiGeometryResponse } from "../src/hanoi/hanoi-geometry-data";
import { canPreloadCity } from "../src/hooks/use-city-preload";

it("requires both farm frame budgets before scheduling a city preload", () => {
  expect(canPreloadCity(24, 60)).toBe(true);
  expect(canPreloadCity(23, 20)).toBe(false);
  expect(canPreloadCity(60, 61)).toBe(false);
});

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage?: (event: MessageEvent<HanoiGeometryResponse>) => void;
  onerror?: (event: Event) => void;
  onmessageerror?: () => void;
  terminate = vi.fn();
  postMessage = vi.fn();
  constructor() {
    FakeWorker.instances.push(this);
  }
  send(data: HanoiGeometryResponse) {
    this.onmessage?.({ data } as MessageEvent<HanoiGeometryResponse>);
  }
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeWorker.instances = [];
});

it("expires an unused yard worker and cancels expiry when the city takes ownership", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", FakeWorker);
  const { keepYardWorkerForCity, loadHanoiGeometry } = await import("../src/hanoi/geometry-resource");
  const expired = new Worker("yard");
  keepYardWorkerForCity(expired);
  vi.advanceTimersByTime(30_000);
  expect(expired.terminate).toHaveBeenCalledOnce();

  const yard = new Worker("yard");
  keepYardWorkerForCity(yard);
  const city = loadHanoiGeometry({ ...HANOI_MAP }, undefined, false, false);
  vi.advanceTimersByTime(30_000);
  expect(yard.terminate).not.toHaveBeenCalled();
  expect(yard.postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "city" }));
  FakeWorker.instances[1]!.send({ parts: [], cameraFootprints: [], buildMs: 1 });
  await city.promise;
  expect(yard.terminate).toHaveBeenCalledOnce();
});

it("reuses transferred city arrays on a second visit and a demanded preload survives cancellation", async () => {
  vi.stubGlobal("Worker", FakeWorker);
  const { loadHanoiGeometry } = await import("../src/hanoi/geometry-resource");
  const first = loadHanoiGeometry(HANOI_MAP, undefined, false, false, true);
  const worker = FakeWorker.instances[0]!;
  const demanded = loadHanoiGeometry(HANOI_MAP, undefined, false, false);
  first.cancel();
  expect(worker.terminate).not.toHaveBeenCalled();
  worker.send({ parts: [], cameraFootprints: [], buildMs: 12 });
  expect(await demanded.promise).toEqual({
    parts: [],
    cameraFootprints: [],
    buildMs: 12,
    ambient: undefined,
    bytes: 0,
  });
  expect(loadHanoiGeometry(HANOI_MAP, undefined, false, false)).toBe(first);
  expect(FakeWorker.instances).toHaveLength(1);
});

it("drops oversized low-memory data after delivering it to the current scene", async () => {
  vi.resetModules();
  vi.stubGlobal("Worker", FakeWorker);
  const { loadHanoiGeometry } = await import("../src/hanoi/geometry-resource");
  const { HANOI_MAP: map } = await import("@avoria/game-config");
  const first = loadHanoiGeometry(map, undefined, false, true);
  FakeWorker.instances[0]!.send({
    parts: [
      {
        layer: "ground",
        attributes: {
          position: {
            array: new Float32Array(7 * 1024 ** 2),
            itemSize: 3,
            normalized: false,
          },
        },
        sphere: [0, 0, 0, 1],
        groups: [],
      },
    ],
    cameraFootprints: [],
    buildMs: 1,
  });
  expect((await first.promise).bytes).toBe(28 * 1024 ** 2);
  expect(loadHanoiGeometry(map, undefined, false, true)).not.toBe(first);
});

it.each(["timeout", "hidden"])("evicts an unused preload on %s", async (reason) => {
  vi.resetModules();
  vi.stubGlobal("Worker", FakeWorker);
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", page);
  const { loadHanoiGeometry } = await import("../src/hanoi/geometry-resource");
  const { HANOI_MAP: map } = await import("@avoria/game-config");
  vi.useFakeTimers();
  const first = loadHanoiGeometry(map, undefined, false, false, true);
  FakeWorker.instances[0]!.send({ parts: [], cameraFootprints: [], buildMs: 1 });
  await first.promise;
  page.dispatchEvent(new Event("visibilitychange"));
  expect(loadHanoiGeometry(map, undefined, false, false, true)).toBe(first);
  if (reason === "hidden") {
    page.hidden = true;
    page.dispatchEvent(new Event("visibilitychange"));
  } else vi.advanceTimersByTime(600_000);
  expect(vi.getTimerCount()).toBe(0);
  expect(loadHanoiGeometry(map, undefined, false, false)).not.toBe(first);
});
