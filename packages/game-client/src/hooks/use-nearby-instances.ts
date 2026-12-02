import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three/webgpu";

export function markInstanceSlot(attribute: THREE.InstancedBufferAttribute, slot: number) {
  // A hidden batch or a small uniform-backed batch may leave ranges unconsumed.
  if (attribute.updateRanges[0]?.count === attribute.array.length) return;
  if (attribute.updateRanges.length >= attribute.count) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, attribute.array.length);
  } else {
    attribute.addUpdateRange(slot * attribute.itemSize, attribute.itemSize);
  }
}

// Swap the last visible instance into a vacated slot so unrelated slots stay untouched.
export function createInstanceSlots(capacity: number, write: (slot: number, source: number) => void, full = false) {
  const sources = Int32Array.from({ length: capacity }, (_, index) => full ? index : -1);
  const slots = full ? sources.slice() : new Int32Array(capacity).fill(-1);
  let count = full ? capacity : 0;
  return (isNear: (source: number, visible: boolean) => boolean) => {
    for (let slot = count - 1; slot >= 0; slot--) {
      const source = sources[slot]!;
      if (isNear(source, true)) continue;
      slots[source] = -1;
      if (slot === --count) continue;
      const last = sources[count]!;
      sources[slot] = last;
      slots[last] = slot;
      write(slot, last);
    }
    for (let source = 0; source < capacity; source++) {
      if (slots[source] !== -1 || !isNear(source, false)) continue;
      slots[source] = count;
      if (sources[count] !== source) {
        sources[count] = source;
        write(count, source);
      }
      count++;
    }
    return count;
  };
}

export function createNearbyInstanceCuller(mesh: THREE.InstancedMesh) {
  const count = mesh.count;
  const matrices = mesh.instanceMatrix.array.slice();
  const colors = mesh.instanceColor?.array.slice();
  mesh.computeBoundingSphere();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  let changed = false;
  const update = createInstanceSlots(count, (slot, source) => {
    mesh.setMatrixAt(slot, matrix.fromArray(matrices, source * 16));
    markInstanceSlot(mesh.instanceMatrix, slot);
    if (colors && mesh.instanceColor) {
      mesh.setColorAt(slot, color.fromArray(colors, source * 3));
      markInstanceSlot(mesh.instanceColor, slot);
    }
    changed = true;
  }, true);
  return (local: THREE.Vector3, distanceSquared: number) => {
    changed = false;
    mesh.count = update((i) => {
      const offset = i * 16;
      return (matrices[offset + 12]! - local.x) ** 2 +
        (matrices[offset + 13]! - local.y) ** 2 +
        (matrices[offset + 14]! - local.z) ** 2 < distanceSquared;
    });
    mesh.visible = mesh.count > 0;
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}

/** Gom các instance trong tầm vào chính batch, giữ số draw call tối đa của batch cũ. */
export function useNearbyInstances(
  meshes: readonly THREE.InstancedMesh[],
  maxDistance: number,
) {
  const batches = useMemo(
    () =>
      meshes.map((mesh) => ({ mesh, update: createNearbyInstanceCuller(mesh) })),
    [meshes],
  );
  const scratch = useMemo(
    () => ({
      elapsed: 0,
      camera: new THREE.Vector3(),
      position: new THREE.Vector3(),
    }),
    [],
  );
  const refresh = (camera: THREE.Camera) => {
    camera.getWorldPosition(scratch.camera);
    for (const { mesh, update } of batches) {
      const local = mesh.worldToLocal(scratch.position.copy(scratch.camera));
      update(local, maxDistance ** 2);
    }
  };
  useLayoutEffect(() => {
    // Camera có thể chưa di chuyển khi mount. Đợi frame đầu để lấy matrix cha đúng.
    scratch.elapsed = 1;
  }, [batches, scratch]);
  useFrame(({ camera }, delta) => {
    if ((scratch.elapsed += delta) < 0.3) return;
    scratch.elapsed = 0;
    refresh(camera);
  });
}
