import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three/webgpu";

/** Gom các instance trong tầm vào chính batch, giữ số draw call tối đa của batch cũ. */
export function useNearbyInstances(
  meshes: readonly THREE.InstancedMesh[],
  maxDistance: number,
) {
  const batches = useMemo(
    () =>
      meshes.map((mesh) => ({
        mesh,
        count: mesh.count,
        matrices: mesh.instanceMatrix.array.slice(),
        colors: mesh.instanceColor?.array.slice(),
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
    for (const { mesh, count, matrices, colors } of batches) {
      mesh.updateWorldMatrix(true, false);
      const local = mesh.worldToLocal(scratch.position.copy(scratch.camera));
      let shown = 0;
      for (let i = 0; i < count; i++) {
        const offset = i * 16;
        if (
          (matrices[offset + 12]! - local.x) ** 2 +
            (matrices[offset + 13]! - local.y) ** 2 +
            (matrices[offset + 14]! - local.z) ** 2 >=
          maxDistance ** 2
        )
          continue;
        mesh.setMatrixAt(shown, scratch.matrix.fromArray(matrices, offset));
        if (colors)
          mesh.setColorAt(shown, scratch.color.fromArray(colors, i * 3));
        shown++;
      }
      mesh.count = shown;
      mesh.visible = shown > 0;
      if (shown === 0) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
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
