import { useThree } from "@react-three/fiber";
import type CameraControls from "camera-controls";
import { useEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import { cameraFootprintDistance, createCameraFootprintIndex, type FootprintVolume } from "../hanoi/camera-footprints";

interface ColliderBounds {
  bounds: THREE.Box3;
  source: THREE.Mesh;
}

interface BoxCollider extends ColliderBounds {
  localBox: THREE.Box3;
  toLocal: THREE.Matrix4;
  toWorld: THREE.Matrix4;
}

type Collider = BoxCollider | (ColliderBounds & { mesh: THREE.Mesh });

interface CachedColliders {
  geometry: THREE.BufferGeometry;
  poses: unknown;
  colliders: Collider[];
}

const CLEARANCE = 0.05;
const RELEASE_DAMPING = 8;
const CORNERS = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

function collectColliders(source: THREE.Mesh, poses: unknown): Collider[] {
  source.updateWorldMatrix(true, false);
  if (!source.geometry.boundingBox) source.geometry.computeBoundingBox();
  const box = source.geometry.boundingBox;
  if (!box || box.isEmpty()) return [];
  if (!(source instanceof THREE.InstancedMesh)) {
    return [{ source, mesh: source, bounds: box.clone().applyMatrix4(source.matrixWorld) }];
  }
  const matrix = new THREE.Matrix4();
  const colliders: Collider[] = [];
  const staticPoses = Array.isArray(poses) ? poses : undefined;
  const houseBox = staticPoses ? box.clone() : undefined;
  if (houseBox && houseBox.min.z < 0) {
    // Gốc nhà nằm ở mặt tiền; mái hắt và biển hiệu chìa ra không thuộc footprint.
    houseBox.max.z = Math.min(houseBox.max.z, 0);
  }
  // Giữ riêng transform từng căn để dò mesh gần camera mà không quét cả batch.
  for (let i = 0; i < (staticPoses?.length ?? source.count); i++) {
    const pose: unknown = staticPoses?.[i];
    if (pose instanceof THREE.Matrix4) matrix.copy(pose);
    else source.getMatrixAt(i, matrix);
    const toWorld = new THREE.Matrix4().multiplyMatrices(source.matrixWorld, matrix);
    const bounds = (houseBox ?? box).clone().applyMatrix4(toWorld);
    if (houseBox) {
      colliders.push({ source, bounds, localBox: houseBox, toWorld, toLocal: toWorld.clone().invert() });
    } else {
      const mesh = new THREE.Mesh(source.geometry, source.material);
      mesh.matrixWorld.copy(toWorld);
      colliders.push({ source, mesh, bounds });
    }
  }
  return colliders;
}

export function createCameraCollision() {
  const colliders: Collider[] = [];
  const cachedByMesh = new WeakMap<THREE.Mesh, CachedColliders>();
  const cachedFootprints = new WeakMap<object, ReturnType<typeof createCameraFootprintIndex>>();
  const footprintIndexes: ReturnType<typeof createCameraFootprintIndex>[] = [];
  const nearbyFootprints = new Set<FootprintVolume>();
  const segmentBounds = new THREE.Box3();
  const candidates: THREE.Mesh[] = [];
  const boxes: BoxCollider[] = [];
  const hits: THREE.Intersection[] = [];
  const ray = new THREE.Raycaster();
  const localRay = new THREE.Ray();
  const point = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const lastOrigin = new THREE.Vector3();
  const lastEye = new THREE.Vector3();
  const lastRotation = new THREE.Quaternion();
  let lastNearHeight = NaN;
  let lastNearWidth = NaN;
  let hitFraction = 1;
  let shortening = 0;

  return {
    refresh(scene: THREE.Scene) {
      lastNearHeight = NaN;
      colliders.length = 0;
      footprintIndexes.length = 0;
      scene.traverseVisible((object) => {
        const footprints: unknown = object.userData.cameraFootprints;
        if (Array.isArray(footprints) && footprints.length) {
          let index = cachedFootprints.get(footprints);
          if (!index) {
            index = createCameraFootprintIndex(footprints, object.getWorldPosition(point));
            cachedFootprints.set(footprints, index);
          }
          footprintIndexes.push(index);
        }
        if (!object.userData.camBlock || !(object instanceof THREE.Mesh)) return;
        const poses: unknown = object.userData.camBlockPoses ??
          (object instanceof THREE.InstancedMesh ? object.instanceMatrix.version : undefined);
        let cached = cachedByMesh.get(object);
        if (!cached || cached.geometry !== object.geometry || cached.poses !== poses) {
          cached = { geometry: object.geometry, poses, colliders: collectColliders(object, poses) };
          cachedByMesh.set(object, cached);
        }
        colliders.push(...cached.colliders);
      });
    },
    clip(camera: THREE.PerspectiveCamera, origin: THREE.Vector3, target: THREE.Vector3, dt: number) {
      eye.copy(camera.position);
      const distance = eye.distanceTo(origin);
      if (distance < CLEARANCE) {
        shortening = 0;
        return;
      }
      const halfHeight = camera.near * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2);
      const halfWidth = halfHeight * camera.aspect;
      if (
        !lastOrigin.equals(origin) || !lastEye.equals(eye) ||
        !lastRotation.equals(camera.quaternion) || lastNearHeight !== halfHeight || lastNearWidth !== halfWidth
      ) {
        lastOrigin.copy(origin);
        lastEye.copy(eye);
        lastRotation.copy(camera.quaternion);
        lastNearHeight = halfHeight;
        lastNearWidth = halfWidth;
        segmentBounds.set(origin, origin).expandByPoint(eye)
          .expandByScalar(Math.hypot(halfWidth, halfHeight) + CLEARANCE);
        candidates.length = 0;
        boxes.length = 0;
        nearbyFootprints.clear();
        for (const index of footprintIndexes) index(segmentBounds, nearbyFootprints);
        for (const collider of colliders) {
          if (!collider.source.userData.camBlock || !segmentBounds.intersectsBox(collider.bounds)) continue;
          if ("mesh" in collider) candidates.push(collider.mesh);
          else boxes.push(collider);
        }
        // Dò từ nhân vật đến tâm và bốn góc để mép khung hình cũng tránh tường.
        hitFraction = 1;
        if (candidates.length || boxes.length || nearbyFootprints.size) {
          for (const [x, y] of CORNERS) {
            corner.set(x * halfWidth, y * halfHeight, 0).applyQuaternion(camera.quaternion).add(eye);
            direction.subVectors(corner, origin);
            const length = direction.length();
            if (length === 0) continue;
            ray.set(origin, direction.divideScalar(length));
            let nearest = length * hitFraction + CLEARANCE;
            for (const footprint of nearbyFootprints) {
              nearest = cameraFootprintDistance(ray.ray, footprint, nearest, point);
            }
            for (const { localBox, toLocal, toWorld } of boxes) {
              localRay.copy(ray.ray).applyMatrix4(toLocal);
              if (localRay.intersectBox(localBox, point)) {
                nearest = Math.min(nearest, origin.distanceTo(point.applyMatrix4(toWorld)));
              }
            }
            if (candidates.length) {
              ray.far = nearest;
              hits.length = 0;
              ray.intersectObjects(candidates, false, hits);
              if (hits[0]) nearest = hits[0].distance;
            }
            hitFraction = Math.min(hitFraction, Math.max(0, (nearest - CLEARANCE) / length));
          }
        }
      }
      shortening = Math.max(distance * (1 - hitFraction), shortening * Math.exp(-RELEASE_DAMPING * dt));
      if (shortening < 0.001) return;
      camera.position.copy(origin).lerp(eye, Math.max(0, 1 - shortening / distance));
      if (camera.position.distanceToSquared(target) > Number.EPSILON) camera.lookAt(target);
    },
    clear() {
      colliders.length = 0;
      footprintIndexes.length = 0;
      nearbyFootprints.clear();
      candidates.length = 0;
      boxes.length = 0;
      hits.length = 0;
      lastNearHeight = NaN;
      shortening = 0;
    },
    reset() {
      shortening = 0;
    },
  };
}

export function useCameraColliders(
  controls: CameraControls | null,
  houseLevel: number,
  outdoor: boolean,
  disabled: boolean,
) {
  const scene = useThree((state) => state.scene);
  const collision = useMemo(createCameraCollision, []);
  useEffect(() => {
    if (!controls || disabled) return;

    if (outdoor) {
      const refresh = () => collision.refresh(scene);
      refresh();
      const id = setInterval(refresh, 500);
      return () => {
        clearInterval(id);
        collision.clear();
      };
    }

    const colliders: THREE.Mesh[] = [];
    const refresh = () => {
      colliders.length = 0;
      scene.traverse((object) => {
        if (object.userData.camBlock && object instanceof THREE.Mesh)
          colliders.push(object);
      });
    };
    // Tiếp tục cập nhật vì các GLB có thể gắn vật cản sau khi camera đã khởi tạo.
    controls.colliderMeshes = colliders;
    refresh();
    const id = setInterval(refresh, 500);
    return () => {
      clearInterval(id);
      controls.colliderMeshes = [];
    };
  }, [collision, controls, disabled, houseLevel, outdoor, scene]);
  return collision;
}
