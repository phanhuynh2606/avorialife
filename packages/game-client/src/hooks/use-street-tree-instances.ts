import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import * as THREE from "three/webgpu";
import type { StreetTreeInstance } from "../trees";
import { createInstanceSlots, markInstanceSlot } from "./use-nearby-instances";

export function createTreeBatchUpdate(
  mesh: THREE.InstancedMesh,
  trees: readonly StreetTreeInstance[],
  cards: boolean,
  maxDistance?: number,
) {
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let changed = false;
  const update = createInstanceSlots(trees.length, (slot, source) => {
    const tree = trees[source]!;
    dummy.position.set(...tree.position);
    dummy.scale.setScalar(tree.scale);
    dummy.rotation.set(0, tree.rotationY, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(slot, dummy.matrix);
    markInstanceSlot(mesh.instanceMatrix, slot);
    const shade = 0.96 + Math.sin(source * 2.4) * 0.04;
    mesh.setColorAt(slot, color.setScalar(shade));
    markInstanceSlot(mesh.instanceColor!, slot);
    changed = true;
  });
  return (x: number, z: number, y = 0) => {
    changed = false;
    mesh.count = update((index, visible) => {
      const [tx, ty, tz] = trees[index]!.position;
      const planar = (tx - x) ** 2 + (tz - z) ** 2;
      if (cards && planar >= (visible ? 105 : 90) ** 2) return false;
      return maxDistance === undefined || planar + (ty - y) ** 2 < maxDistance ** 2;
    });
    mesh.visible = mesh.count > 0;
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}

export function useStreetTreeInstances(
  trees: readonly StreetTreeInstance[],
  cards: boolean,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  capacity: number,
  maxDistance?: number,
) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((state) => state.camera);
  const refresh = useRef<() => void>(undefined);
  const elapsed = useRef(0);
  const dynamic = cards || maxDistance !== undefined;
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const local = new THREE.Vector3();
    const update = createTreeBatchUpdate(target, trees, cards, maxDistance);
    target.frustumCulled = !dynamic;
    refresh.current = () => {
      target.worldToLocal(camera.getWorldPosition(local));
      update(local.x, local.z, local.y);
    };
    refresh.current();
    if (!dynamic) target.computeBoundingSphere();
    return () => {
      refresh.current = undefined;
    };
  }, [trees, cards, geometry, material, capacity, camera, maxDistance, dynamic]);
  useFrame((_, dt) => {
    if (!dynamic || (elapsed.current += dt) < 0.4) return;
    elapsed.current = 0;
    refresh.current?.();
  });
  return mesh;
}
