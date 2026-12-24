import type * as THREE from "three/webgpu";

export const WARM_GPU_TIMEOUT_MS = 4000;

/** Submitted WebGPU draws may still be compiling/executing after render() returns. */
export function waitForWarmGpu(
  renderer: { backend: unknown },
  stopRendering: () => void,
  timeoutMs = WARM_GPU_TIMEOUT_MS,
): Promise<void> {
  stopRendering();
  const backend = renderer.backend as {
    device?: { queue: { onSubmittedWorkDone(): Promise<void> } };
  };
  const work = backend.device?.queue.onSubmittedWorkDone();
  if (!work) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve();
    }, timeoutMs);
    work.then(
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Chặn riêng lượt vẽ đầu theo object/material/pass; bóng và phản chiếu đi qua cùng hàm. */
export function budgetWarmRenders(
  renderer: Pick<THREE.WebGPURenderer, "renderObject" | "getRenderTarget"> & {
    debug?: Pick<THREE.WebGPURenderer["debug"], "onNodeBuilderCreated">;
  },
  budgetMs = 16,
  shadowScene?: THREE.Scene,
) {
  const original = renderer.renderObject;
  const seen = new Set<string>();
  const encountered = new Set<string>();
  const layouts = new WeakMap<THREE.BufferGeometry, string>();
  let spentMs = 0;
  let active = false;
  // Three r186 restores the override before async compilation. Warm instance-specific
  // pipelines with their actual source material in the nested shadow pass.
  const saved: [THREE.Object3D, boolean, boolean][] = [];
  function restoreCasters() {
    for (const [mesh, visible, culled] of saved) {
      mesh.visible = visible;
      mesh.frustumCulled = culled;
    }
    saved.length = 0;
  }
  const before = shadowScene?.onBeforeRender;
  const after = shadowScene?.onAfterRender;
  function finishShadows() {
    if (shadowScene && before && after) {
      shadowScene.onBeforeRender = before;
      shadowScene.onAfterRender = after;
      shadowScene = undefined;
    }
  }
  if (shadowScene && before && after) {
    shadowScene.onBeforeRender = function (...args) {
      before.apply(this, args);
      const material = shadowScene?.overrideMaterial;
      if (
        !active ||
        !shadowScene ||
        !material ||
        !("isShadowPassMaterial" in material) ||
        !material.isShadowPassMaterial
      )
        return;
      shadowScene.traverse((mesh) => {
        if (!mesh.castShadow || !(mesh as THREE.InstancedMesh).isInstancedMesh)
          return;
        saved.push([mesh, mesh.visible, mesh.frustumCulled]);
        mesh.visible = true;
        mesh.frustumCulled = false;
      });
    };
    shadowScene.onAfterRender = function (...args) {
      restoreCasters();
      after.apply(this, args);
    };
  }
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
      restoreCasters();
      active = false;
      // Leave the final verification frames with normal culling and a clean shadow map.
      if (!skipped) finishShadows();
      return skipped === 0;
    },
    progress() {
      return encountered.size ? seen.size / encountered.size : 0;
    },
    dispose() {
      restoreCasters();
      finishShadows();
      active = false;
      renderer.renderObject = original;
      if (renderer.debug)
        renderer.debug.onNodeBuilderCreated = previousBuilder ?? null;
    },
  };
}
