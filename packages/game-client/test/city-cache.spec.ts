import { expect, it, vi } from "vitest";
import { retainPipelines } from "../src/retain-pipelines";
import { streetGeometry } from "../src/hanoi/street-cache";

it("keeps the live build when storage is unavailable", async () => {
  const build = vi.fn(() => ({ parts: [], cameraFootprints: [] }));
  await expect(streetGeometry(build)).resolves.toMatchObject({
    cacheHit: false,
  });
  expect(build).toHaveBeenCalledOnce();
});

it("coalesces WebGPU builds but lets Three register each object", async () => {
  const ready = new Set<number>();
  const build = vi.fn(async (key: number) => {
    await Promise.resolve();
    ready.add(key);
  });
  const register = vi.fn((obj: { key: number }) =>
    ready.has(obj.key) ? obj : build(obj.key).then(() => obj),
  );
  const nodes = {
    getForRenderCacheKey: (obj: { key: number }) => obj.key,
    getForRender: (obj: { key: number }, _async: boolean) => register(obj),
  };
  const renderer = {
    backend: { isWebGPUBackend: true },
    _pipelines: {},
    _nodes: nodes,
  };
  retainPipelines(renderer as unknown as Parameters<typeof retainPipelines>[0]);
  const objects = [{ key: 1 }, { key: 1 }, { key: 2 }];
  const result = await Promise.all(
    objects.map((o) => nodes.getForRender(o, true)),
  );
  expect(build).toHaveBeenCalledTimes(2);
  expect(register).toHaveBeenCalledTimes(3);
  result.forEach((obj, i) => expect(obj).toBe(objects[i]));
});

import { fitsStreetCache } from "../src/hanoi/street-cache";
import { canCacheStreet } from "../src/hanoi/geometry-resource";

it("skips weak devices and counts shared buffers once", () => {
  expect(canCacheStreet(false, 4)).toBe(false);
  expect(canCacheStreet(true, 8)).toBe(false);
  expect(canCacheStreet(false, 8)).toBe(true);
  const full = { byteLength: 192 * 1024 ** 2 } as ArrayBuffer;
  expect(fitsStreetCache([full, full])).toBe(true);
  expect(fitsStreetCache([full, new ArrayBuffer(1)])).toBe(false);
});
