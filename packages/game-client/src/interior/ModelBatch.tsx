import { useGLTF } from "@react-three/drei";
import { useLayoutEffect, useRef } from "react";
import * as THREE from "three/webgpu";

// Each room GLB has one material and one quantized mesh. Preserve its decode matrix.
export function ModelBatch({
  url,
  poses,
}: {
  url: string;
  poses: THREE.Matrix4[];
}) {
  const { scene } = useGLTF(url, false, true);
  const source = scene.children[0] as THREE.Mesh;
  const batch = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = batch.current!;
    const matrix = new THREE.Matrix4();
    poses.forEach((pose, i) =>
      mesh.setMatrixAt(i, matrix.multiplyMatrices(pose, source.matrix)),
    );
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [poses, source]);
  return (
    <instancedMesh
      ref={batch}
      args={[source.geometry, source.material, poses.length]}
      dispose={null}
    />
  );
}
