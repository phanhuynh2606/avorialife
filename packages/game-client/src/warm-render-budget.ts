import type * as THREE from "three/webgpu";

/** Chặn riêng lượt vẽ đầu theo object/material/pass; bóng và phản chiếu đi qua cùng hàm. */
export function budgetWarmRenders(renderer: Pick<THREE.WebGPURenderer, "renderObject" | "getRenderTarget">, budgetMs = 8) {
  const original = renderer.renderObject;
  const seen = new WeakMap<THREE.Object3D, Set<string>>();
  let started = 0;
  let active = false;
  let added = 0;
  let skipped = 0;
  renderer.renderObject = function (...args) {
    if (!active) return original.apply(this, args);
    const [object, , camera, geometry, material, , , , pass] = args;
    const target = renderer.getRenderTarget();
    const key = `${geometry.id}:${material.uuid}:${camera.id}:${pass}:${target?.texture.id}:${target?.samples}`;
    const variants = seen.get(object) ?? new Set<string>();
    if (!variants.has(key)) {
      if (added && performance.now() - started >= budgetMs) { skipped++; return; }
      added++;
      variants.add(key);
      seen.set(object, variants);
    }
    original.apply(this, args);
  };
  return {
    begin() { active = true; added = 0; skipped = 0; started = performance.now(); },
    end() { active = false; return skipped === 0; },
    dispose() { active = false; renderer.renderObject = original; },
  };
}
