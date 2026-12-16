import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three/webgpu";
import { RAINCOATS_MODEL } from "@avoria/assets-manifest";
import type { VehicleKind } from "@avoria/game-config";
import { useDispose } from "./hooks/use-dispose";

export type RaincoatFit = "walk" | Exclude<VehicleKind, "car">;

interface RaincoatProps {
  avatar: THREE.Object3D;
  fit: RaincoatFit;
  helmet?: boolean;
}

const isSkinned = (o: THREE.Object3D | undefined): o is THREE.SkinnedMesh =>
  o !== undefined && "isSkinnedMesh" in o && o.isSkinnedMesh === true;

export function Raincoat({ avatar, fit, helmet = false }: RaincoatProps) {
  const { scene } = useGLTF(`${RAINCOATS_MODEL}?v=5`);
  const templateName = fit === "walk" ? "RaincoatWalk" : "RaincoatRide";
  const parts = useMemo(() => {
    const body = avatar.getObjectByProperty("isSkinnedMesh", true);
    if (!isSkinned(body)) return [];
    const joints = new Map(
      body.skeleton.bones.map((bone) => [bone.name, bone]),
    );
    const meshes: THREE.SkinnedMesh[] = [];
    for (const name of helmet
      ? [templateName]
      : [templateName, "RaincoatHood"]) {
      const source = scene.getObjectByName(name);
      if (!isSkinned(source)) continue;
      const bones = source.skeleton.bones.map((bone) => joints.get(bone.name));
      if (!bones.every((bone) => bone !== undefined)) continue;
      // Preset và áo dùng chung tên xương nhưng có bind pose khác nhau.
      const mesh = new THREE.SkinnedMesh(source.geometry, source.material);
      mesh.name = name;
      mesh.bind(
        new THREE.Skeleton(bones, source.skeleton.boneInverses),
        source.bindMatrix,
      );
      mesh.frustumCulled = false;
      meshes.push(mesh);
    }
    return meshes;
  }, [avatar, scene, templateName, helmet]);
  useDispose(parts, (meshes) =>
    meshes.forEach((mesh) => mesh.skeleton.dispose()),
  );

  return parts.map((mesh) => {
    if (mesh.morphTargetInfluences) {
      mesh.morphTargetInfluences[0] = fit === "bicycle" ? 0 : 1;
    }
    return <primitive key={mesh.name} object={mesh} dispose={null} />;
  });
}
