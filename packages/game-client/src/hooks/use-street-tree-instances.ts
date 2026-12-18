import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import * as THREE from "three/webgpu";
import type { StreetTreeInstance } from "../trees";
import { createInstanceSlots, markInstanceSlot } from "./use-nearby-instances";

// Chừa phần vai nhân vật và mép near plane khi camera lọt sát vào tán.
const CANOPY_CLEARANCE = 0.28;

export function limitTreeShadows(mesh: THREE.InstancedMesh) {
  const matrix = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  const frustum = new THREE.Frustum();
  const geometry = mesh.geometry;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const before = mesh.onBeforeShadow;
  const after = mesh.onAfterShadow;
  let count = mesh.count;
  mesh.onBeforeShadow = (_, _scene, _camera, lightCamera) => {
    count = mesh.count;
    matrix.multiplyMatrices(lightCamera.projectionMatrix, lightCamera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix, lightCamera.coordinateSystem, lightCamera.reversedDepth);
    // Chỉ cắt đuôi lô để không đổi thứ tự cây hoặc tải lại ma trận lên GPU.
    while (mesh.count > 0) {
      mesh.getMatrixAt(mesh.count - 1, matrix);
      sphere.copy(geometry.boundingSphere!).applyMatrix4(matrix.premultiply(mesh.matrixWorld));
      if (frustum.intersectsSphere(sphere)) break;
      mesh.count--;
    }
  };
  mesh.onAfterShadow = () => { mesh.count = count; };
  return () => {
    mesh.onBeforeShadow = before;
    mesh.onAfterShadow = after;
  };
}

export function createTreeBatchUpdate(
  mesh: THREE.InstancedMesh,
  trees: readonly StreetTreeInstance[],
  cards: boolean,
  maxDistance?: number,
  canopyBounds?: THREE.Box3,
) {
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  // shortcut: AABB gộp có thể ẩn cả tán khi tia đi qua khe lớn, dùng bounds theo cụm lá nếu thấy rõ lúc chơi.
  const canopies = canopyBounds && trees.map(({ position, rotationY, scale }) => {
    dummy.position.set(...position);
    dummy.rotation.set(0, rotationY, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    const bounds = canopyBounds.clone().applyMatrix4(dummy.matrix);
    // Mép thấp thường chỉ có vài lá rủ. Chừa khe dưới tán để máy nhìn ngang vẫn thấy cành lá.
    bounds.min.y += Math.min(0.65, (bounds.max.y - bounds.min.y) * 0.2);
    return bounds.expandByScalar(CANOPY_CLEARANCE);
  });
  const ray = new THREE.Ray();
  const segmentBounds = new THREE.Box3();
  const hit = new THREE.Vector3();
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
  return (x: number, z: number, y = 0, avatar?: THREE.Vector3) => {
    const checkCanopy = !!canopies && !!avatar;
    let sightLengthSq = 0;
    if (checkCanopy) {
      ray.origin.set(x, y, z);
      ray.direction.subVectors(avatar, ray.origin);
      sightLengthSq = ray.direction.lengthSq();
      ray.direction.normalize();
      segmentBounds.set(ray.origin, ray.origin).expandByPoint(avatar);
    }
    changed = false;
    const previousCount = mesh.count;
    mesh.count = update((index, visible) => {
      const [tx, ty, tz] = trees[index]!.position;
      const planar = (tx - x) ** 2 + (tz - z) ** 2;
      if (cards && planar >= (visible ? 105 : 90) ** 2) return false;
      if (maxDistance !== undefined && planar + (ty - y) ** 2 >= maxDistance ** 2) return false;
      const canopy = checkCanopy ? canopies[index] : undefined;
      if (!canopy || !canopy.intersectsBox(segmentBounds)) return true;
      if (canopy.containsPoint(ray.origin)) return false;
      return !ray.intersectBox(canopy, hit) || hit.distanceToSquared(ray.origin) > sightLengthSq;
    });
    mesh.visible = mesh.count > 0;
    // Keep distant tree batches out of the shadow pass when a camera movement reveals them.
    if (!cards && maxDistance !== undefined && mesh.visible && (changed || mesh.count !== previousCount))
      mesh.computeBoundingSphere();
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
  canopyBounds?: THREE.Box3,
) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const refresh = useRef<() => void>(undefined);
  const elapsed = useRef(0);
  const dynamic = cards || maxDistance !== undefined || !!canopyBounds;
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const local = new THREE.Vector3();
    const localAvatar = new THREE.Vector3();
    const lastCamera = new THREE.Vector3(Infinity, Infinity, Infinity);
    const lastAvatar = new THREE.Vector3();
    let hadAvatar = false;
    const update = createTreeBatchUpdate(target, trees, cards, maxDistance, canopyBounds);
    target.frustumCulled = !dynamic || (!cards && maxDistance !== undefined);
    refresh.current = () => {
      target.worldToLocal(camera.getWorldPosition(local));
      const avatar: unknown = canopyBounds && scene.userData.streetCanopyTarget;
      const hasAvatar = avatar instanceof THREE.Vector3;
      if (hasAvatar) target.worldToLocal(localAvatar.copy(avatar));
      if (lastCamera.equals(local) && hadAvatar === hasAvatar &&
          (!hasAvatar || lastAvatar.equals(localAvatar))) return;
      lastCamera.copy(local);
      lastAvatar.copy(localAvatar);
      hadAvatar = hasAvatar;
      update(local.x, local.z, local.y, hasAvatar ? localAvatar : undefined);
    };
    refresh.current();
    if (!dynamic) target.computeBoundingSphere();
    const restore = !cards && maxDistance !== undefined ? limitTreeShadows(target) : undefined;
    return () => {
      restore?.();
      refresh.current = undefined;
    };
  }, [trees, cards, geometry, material, capacity, camera, scene, maxDistance, canopyBounds, dynamic]);
  useFrame((_, dt) => {
    if (!dynamic || (!canopyBounds && (elapsed.current += dt) < 0.4)) return;
    elapsed.current = 0;
    refresh.current?.();
  });
  return mesh;
}
