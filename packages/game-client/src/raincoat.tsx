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
}

const isSkinned = (o: THREE.Object3D | undefined): o is THREE.SkinnedMesh =>
  o !== undefined && "isSkinnedMesh" in o && o.isSkinnedMesh === true;

export function Raincoat({ avatar, fit }: RaincoatProps) {
  // Service worker cache-first: phân biệt áo mới với GLB cũ ở cùng đường dẫn.
  const { scene } = useGLTF(`${RAINCOATS_MODEL}?v=3`);
  const templateName = fit === "walk" ? "RaincoatWalk" : "RaincoatRide";
  const mesh = useMemo(() => {
    const source = scene.getObjectByName(templateName);
    const body = avatar.getObjectByProperty("isSkinnedMesh", true);
    if (!isSkinned(source) || !isSkinned(body)) return null;

    const bodyBones = new Map(body.skeleton.bones.map((bone, i) => [bone.name, i]));
    const bones: THREE.Bone[] = [];
    const inverses: THREE.Matrix4[] = [];
    for (const joint of source.skeleton.bones) {
      const index = bodyBones.get(joint.name);
      if (index === undefined) return null;
      bones.push(body.skeleton.bones[index]!);
      inverses.push(body.skeleton.boneInverses[index]!);
    }
    // Geometry is in the same metre-scale bind space as the preset. Map its
    // joint indices to the preset's live bones so existing clips and IK drive it.
    const coat = new THREE.SkinnedMesh(source.geometry, source.material);
    // Ghi chiều sâu để các nếp gấp và mép vạt không vẽ đè lên mặt ngoài gần camera.
    for (const material of Array.isArray(source.material) ? source.material : [source.material]) {
      material.depthWrite = true;
    }
    coat.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    coat.frustumCulled = false;
    return coat;
  }, [avatar, scene, templateName]);
  useDispose(mesh, (coat) => coat?.skeleton.dispose());

  if (!mesh) return null;
  if (mesh.morphTargetInfluences) {
    mesh.morphTargetInfluences[0] = fit === "bicycle" ? 0 : 1;
  }
  return <primitive object={mesh} dispose={null} />;
}
