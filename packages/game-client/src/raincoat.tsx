import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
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
  const { scene } = useGLTF(RAINCOATS_MODEL);
  const suffix = avatar.getObjectByName("Base_Female") ? "Nu" : "";
  const templateName =
    (fit === "walk" ? "RaincoatWalk" : "RaincoatRide") + suffix;
  const parts = useMemo(() => {
    const body = avatar.getObjectByProperty("isSkinnedMesh", true);
    if (!isSkinned(body)) return [];
    const joints = new Map(
      body.skeleton.bones.map((bone) => [bone.name, bone]),
    );
    const meshes: THREE.SkinnedMesh[] = [];
    for (const name of helmet
      ? [templateName]
      : [templateName, "RaincoatHood" + suffix]) {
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
  }, [avatar, scene, templateName, helmet, suffix]);
  useDispose(parts, (meshes) =>
    meshes.forEach((mesh) => mesh.skeleton.dispose()),
  );

  // Đo trong hệ hông để tà trước và sau theo đầu gối kể cả khi người đổi hướng.
  const update = useMemo(() => {
    const coat = parts[0];
    const weights = coat?.morphTargetInfluences;
    if (!coat || !weights) return;
    const hips = coat.skeleton.getBoneByName("mixamorigHips")!;
    const left = coat.skeleton.getBoneByName("mixamorigLeftLeg")!;
    const right = coat.skeleton.getBoneByName("mixamorigRightLeg")!;
    const leftFoot = coat.skeleton.getBoneByName("mixamorigLeftFoot")!;
    const rightFoot = coat.skeleton.getBoneByName("mixamorigRightFoot")!;
    const local = new THREE.Matrix4();
    const knee = new THREE.Vector3();
    const depth = (bone: THREE.Bone) =>
      knee.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(local).z;
    // Khi chạy, gót chân gập lên sau cao hơn gấu áo.
    const heel = (bone: THREE.Bone) => {
      const z = depth(bone);
      return (-z + 0.06) * THREE.MathUtils.smoothstep(knee.y, -0.68, -0.46);
    };
    return () => {
      hips.updateWorldMatrix(true, true);
      local.copy(hips.matrixWorld).invert();
      const a = depth(left);
      const b = depth(right);
      weights[0] = THREE.MathUtils.clamp((Math.max(a, b) + 0.025) * 3.4, 0, 1);
      weights[1] = THREE.MathUtils.clamp(
        Math.max(-Math.min(a, b) + 0.04, heel(leftFoot), heel(rightFoot)) *
          2.15,
        0,
        1,
      );
    };
  }, [parts]);
  useFrame(() => update?.());
  return parts.map((mesh) => (
    <primitive key={mesh.name} object={mesh} dispose={null} />
  ));
}
