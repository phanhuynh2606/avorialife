import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three/webgpu";

export function createNearbyInstanceCuller(mesh: THREE.InstancedMesh) {
  const count = mesh.count;
  const matrices = mesh.instanceMatrix.array.slice();
  const colors = mesh.instanceColor?.array.slice();
  const slots = Int32Array.from({ length: count }, (_, index) => index);

  return (
    local: THREE.Vector3,
    distanceSquared: number,
    matrix: THREE.Matrix4,
    color: THREE.Color,
  ) => {
    let shown = 0;
    let changed = false;
    for (let i = 0; i < count; i++) {
      const offset = i * 16;
      if (
        (matrices[offset + 12]! - local.x) ** 2 +
          (matrices[offset + 13]! - local.y) ** 2 +
          (matrices[offset + 14]! - local.z) ** 2 >=
        distanceSquared
      )
        continue;
      if (slots[shown] !== i) {
        slots[shown] = i;
        mesh.setMatrixAt(shown, matrix.fromArray(matrices, offset));
        if (colors) mesh.setColorAt(shown, color.fromArray(colors, i * 3));
        changed = true;
      }
      shown++;
    }
    const visible = shown > 0;
    if (!changed && mesh.count === shown && mesh.visible === visible) return;
    mesh.count = shown;
    mesh.visible = visible;
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (visible) mesh.computeBoundingSphere();
  };
}

/** Gom các instance trong tầm vào chính batch, giữ số draw call tối đa của batch cũ. */
export function useNearbyInstances(
  meshes: readonly THREE.InstancedMesh[],
  maxDistance: number,
) {
  const batches = useMemo(
    () =>
      meshes.map((mesh) => ({
        mesh,
        update: createNearbyInstanceCuller(mesh),
      })),
    [meshes],
  );
  const scratch = useMemo(
    () => ({
      elapsed: 0,
      camera: new THREE.Vector3(),
      position: new THREE.Vector3(),
      matrix: new THREE.Matrix4(),
      color: new THREE.Color(),
    }),
    [],
  );
  const refresh = (camera: THREE.Camera) => {
    camera.getWorldPosition(scratch.camera);
    for (const { mesh, update } of batches) {
      mesh.updateWorldMatrix(true, false);
      const local = mesh.worldToLocal(scratch.position.copy(scratch.camera));
      update(local, maxDistance ** 2, scratch.matrix, scratch.color);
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
