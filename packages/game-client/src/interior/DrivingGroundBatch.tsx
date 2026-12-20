import { useLayoutEffect, useRef } from "react";
import { Color, Object3D, type InstancedMesh } from "three/webgpu";

export interface DrivingGroundPart {
  at: [number, number, number];
  size: [number, number, number];
  color: string;
  yaw?: number;
  pitch?: number;
}

interface DrivingGroundBatchProps {
  parts: readonly DrivingGroundPart[];
  shape?: "box" | "cone" | "stripe";
  paint?: boolean;
}

export function DrivingGroundBatch({
  parts,
  shape = "box",
  paint = false,
}: DrivingGroundBatchProps) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const transform = new Object3D();
    const color = new Color();
    parts.forEach((part, index) => {
      transform.position.set(...part.at);
      transform.rotation.set(part.pitch ?? 0, part.yaw ?? 0, 0, "YXZ");
      transform.scale.set(...part.size);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
      mesh.setColorAt(index, color.set(part.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts]);

  if (parts.length === 0) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, parts.length]}>
      {shape === "box" && <boxGeometry args={[1, 1, 1]} />}
      {shape === "cone" && <cylinderGeometry args={[0.09, 0.5, 1, 8]} />}
      {shape === "stripe" && <cylinderGeometry args={[0.27, 0.36, 1, 8]} />}
      {paint ? (
        <meshBasicMaterial />
      ) : (
        <meshStandardMaterial roughness={0.88} />
      )}
    </instancedMesh>
  );
}
