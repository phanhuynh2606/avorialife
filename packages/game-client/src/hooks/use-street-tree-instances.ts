import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import * as THREE from "three/webgpu";
import type { StreetTreeInstance } from "../trees";

export function createTreeBatchUpdate(
  mesh: THREE.InstancedMesh,
  trees: readonly StreetTreeInstance[],
  cards: boolean,
) {
  const visible = new Uint8Array(trees.length);
  const slots = new Int32Array(trees.length).fill(-1);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  return (x: number, z: number) => {
    let count = 0;
    let changed = false;
    for (let i = 0; i < trees.length; i++) {
      const tree = trees[i]!;
      if (cards) {
        const limit = visible[i] ? 105 : 90;
        visible[i] = Number((tree.position[0] - x) ** 2 + (tree.position[2] - z) ** 2 < limit ** 2);
        if (!visible[i]) continue;
      }
      const slot = count++;
      if (slots[slot] === i) continue;
      slots[slot] = i;
      dummy.position.set(...tree.position);
      dummy.scale.setScalar(tree.scale);
      dummy.rotation.set(0, tree.rotationY, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(slot, dummy.matrix);
      const shade = 0.96 + Math.sin(i * 2.4) * 0.04;
      mesh.setColorAt(slot, color.setScalar(shade));
      changed = true;
    }
    if (!changed && mesh.count === count) return;
    mesh.count = count;
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
  };
}

export function useStreetTreeInstances(
  trees: readonly StreetTreeInstance[],
  cards: boolean,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  capacity: number,
) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((state) => state.camera);
  const refresh = useRef<() => void>(undefined);
  const elapsed = useRef(0);
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const local = new THREE.Vector3();
    const update = createTreeBatchUpdate(target, trees, cards);
    refresh.current = () => {
      target.worldToLocal(camera.getWorldPosition(local));
      update(local.x, local.z);
    };
    refresh.current();
    return () => {
      refresh.current = undefined;
    };
  }, [trees, cards, geometry, material, capacity, camera]);
  useFrame((_, dt) => {
    if (!cards || (elapsed.current += dt) < 0.4) return;
    elapsed.current = 0;
    refresh.current?.();
  });
  return mesh;
}
