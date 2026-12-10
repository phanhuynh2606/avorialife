import type * as THREE from "three/webgpu";

/** Chặn riêng lượt vẽ đầu theo object/material/pass; bóng và phản chiếu đi qua cùng hàm. */
export function budgetWarmRenders(
  renderer: Pick<THREE.WebGPURenderer, "renderObject" | "getRenderTarget">,
  budgetMs = 8,
) {
  const original = renderer.renderObject;
  const seen = new Set<string>();
  const layouts = new WeakMap<THREE.BufferGeometry, string>();
  let spentMs = 0;
  let active = false;
  let added = 0;
  let skipped = 0;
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
    const key = `${layout}:${material.uuid}:${material.version}:${camera.id}:${pass}:${target?.texture.id}:${target?.samples}:${lights?.getCacheKey(true)}:${object.receiveShadow}:${mesh.isInstancedMesh ? object.uuid : ""}:${mesh.skeleton?.bones.length}:${mesh.morphTargetInfluences?.length}`;
    if (!seen.has(key)) {
      if (added && spentMs >= budgetMs) {
        skipped++;
        return;
      }
      added++;
      seen.add(key);
      const start = performance.now();
      original.apply(this, args);
      spentMs += performance.now() - start;
      return;
    }
    original.apply(this, args);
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
    dispose() {
      active = false;
      renderer.renderObject = original;
    },
  };
}
