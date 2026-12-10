import type * as THREE from "three/webgpu";

/** Submitted WebGPU draws may still be compiling/executing after render() returns. */
export function waitForWarmGpu(
  renderer: { backend: unknown },
  stopRendering: () => void,
): Promise<void> {
  stopRendering();
  const backend = renderer.backend as {
    device?: { queue: { onSubmittedWorkDone(): Promise<void> } };
  };
  return backend.device?.queue.onSubmittedWorkDone() ?? Promise.resolve();
}

/** Chặn riêng lượt vẽ đầu theo object/material/pass; bóng và phản chiếu đi qua cùng hàm. */
export function budgetWarmRenders(
  renderer: Pick<THREE.WebGPURenderer, "renderObject" | "getRenderTarget"> & {
    debug?: Pick<THREE.WebGPURenderer["debug"], "onNodeBuilderCreated">;
  },
  budgetMs = 16,
) {
  const original = renderer.renderObject;
  const seen = new Set<string>();
  const encountered = new Set<string>();
  const layouts = new WeakMap<THREE.BufferGeometry, string>();
  let spentMs = 0;
  let active = false;
  let added = 0;
  let skipped = 0;
  let current: { key: string; known: boolean } | undefined;
  const previousBuilder = renderer.debug?.onNodeBuilderCreated;
  if (renderer.debug)
    renderer.debug.onNodeBuilderCreated = (builder, object) => {
      previousBuilder?.(builder, object);
      // Cache đèn có thể đổi sau lượt đã vẽ: chặn các nhóm kế ngay khi phát hiện cache miss thật.
      if (active && current?.known) {
        seen.clear();
        seen.add(current.key);
        current.known = false;
        spentMs = budgetMs;
        added++;
      }
    };
  renderer.renderObject = function (...args) {
    if (!active) return original.apply(this, args);
    const [object, , camera, geometry, material, , lights, , pass] = args;
    const target = renderer.getRenderTarget();
    let layout = layouts.get(geometry);
    if (!layout) {
      layout = Object.entries(geometry.attributes)
        .map(
          ([name, attr]) =>
            `${name}:${attr.itemSize}:${attr.normalized}:${attr.array.constructor.name}`,
        )
        .sort()
        .join("|");
      layouts.set(geometry, layout);
    }
    const mesh = object as THREE.SkinnedMesh & THREE.InstancedMesh;
    const count: unknown = Reflect.get(object, "count");
    const perObject =
      mesh.isInstancedMesh ||
      (object as THREE.BatchedMesh).isBatchedMesh ||
      (typeof count === "number" && count > 1);
    const key = `${layout}:${material.uuid}:${material.version}:${camera.id}:${pass}:${target?.texture.id}:${target?.samples}:${lights?.getCacheKey(true)}:${object.receiveShadow}:${perObject ? object.uuid : ""}:${mesh.skeleton?.bones.length}:${mesh.morphTargetInfluences?.length}`;
    const known = seen.has(key);
    encountered.add(key);
    if (!known) {
      if (added && spentMs >= budgetMs) {
        skipped++;
        return;
      }
      added++;
      seen.add(key);
    }
    const previous = current;
    current = { key, known };
    const start = performance.now();
    try {
      original.apply(this, args);
    } finally {
      if (!current.known) spentMs += performance.now() - start;
      current = previous;
    }
  };
  return {
    begin() {
      active = true;
      added = 0;
      skipped = 0;
      spentMs = 0;
    },
    end() {
      active = false;
      return skipped === 0;
    },
    progress() {
      return encountered.size ? seen.size / encountered.size : 0;
    },
    dispose() {
      active = false;
      renderer.renderObject = original;
      if (renderer.debug)
        renderer.debug.onNodeBuilderCreated = previousBuilder ?? null;
    },
  };
}
