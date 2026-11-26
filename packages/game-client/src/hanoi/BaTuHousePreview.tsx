import { HANOI_MODELS } from "@avoria/assets-manifest";
import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import { Mesh, type Object3D } from "three/webgpu";

interface BaTuHousePreviewProps {
  position: [number, number, number];
  rotationY: number;
}

export function BaTuHousePreview({
  position,
  rotationY,
}: BaTuHousePreviewProps) {
  const { scene } = useGLTF(HANOI_MODELS.npc_house_ba_tu, false, false);
  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((object: Object3D) => {
      if (object instanceof Mesh) object.userData.camBlock = true;
    });
    return clone;
  }, [scene]);

  return (
    <primitive
      object={model}
      position={position}
      rotation-y={Math.PI + rotationY}
      dispose={null}
    />
  );
}
