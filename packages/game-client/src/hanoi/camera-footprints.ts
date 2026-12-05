import type { HanoiPoint } from "@avoria/game-config";
import * as THREE from "three/webgpu";

export interface CameraFootprint {
  outline: readonly HanoiPoint[];
  holes?: readonly (readonly HanoiPoint[])[];
  bottom: number;
  top: number;
}

export interface FootprintVolume {
  rings: HanoiPoint[][];
  bounds: THREE.Box3;
  bottom: number;
  top: number;
}

const CELL_SIZE = 24;
const EMPTY_CELL: readonly FootprintVolume[] = [];

export function createCameraFootprintIndex(footprints: readonly CameraFootprint[], offset: THREE.Vector3) {
  const cells = new Map<string, FootprintVolume[]>();
  const point = new THREE.Vector3();
  for (const footprint of footprints) {
    const rings = [footprint.outline, ...(footprint.holes ?? [])].map((ring) =>
      ring.map(({ x, y }) => ({ x: x + offset.x, y: y + offset.z })),
    );
    const bottom = footprint.bottom + offset.y;
    const top = footprint.top + offset.y;
    const bounds = new THREE.Box3();
    for (const p of rings[0]!) bounds.expandByPoint(point.set(p.x, bottom, p.y));
    if (bounds.isEmpty()) continue;
    bounds.max.y = top;
    const volume = { rings, bottom, top, bounds };
    for (let x = Math.floor(bounds.min.x / CELL_SIZE); x <= Math.floor(bounds.max.x / CELL_SIZE); x++) {
      for (let z = Math.floor(bounds.min.z / CELL_SIZE); z <= Math.floor(bounds.max.z / CELL_SIZE); z++) {
        const key = `${x}:${z}`;
        const cell = cells.get(key);
        if (cell) cell.push(volume);
        else cells.set(key, [volume]);
      }
    }
  }
  return (bounds: THREE.Box3, nearby: Set<FootprintVolume>) => {
    for (let x = Math.floor(bounds.min.x / CELL_SIZE); x <= Math.floor(bounds.max.x / CELL_SIZE); x++) {
      for (let z = Math.floor(bounds.min.z / CELL_SIZE); z <= Math.floor(bounds.max.z / CELL_SIZE); z++) {
        for (const volume of cells.get(`${x}:${z}`) ?? EMPTY_CELL) {
          if (bounds.intersectsBox(volume.bounds)) nearby.add(volume);
        }
      }
    }
  };
}

export function cameraFootprintDistance(
  ray: THREE.Ray,
  volume: FootprintVolume,
  limit: number,
  point: THREE.Vector3,
) {
  const { origin, direction } = ray;
  const { bounds, rings, bottom, top } = volume;
  if (!ray.intersectBox(bounds, point)) return limit;
  if (!bounds.containsPoint(origin) && origin.distanceToSquared(point) > limit * limit) return limit;

  // Dò cạnh footprint thay vì dùng cả hộp bao, để camera vẫn đi qua được góc lõm và ngõ hẹp.
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1]!;
      const b = ring[i]!;
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      const determinant = direction.x * dz - direction.z * dx;
      if (Math.abs(determinant) < Number.EPSILON) continue;
      const x = a.x - origin.x;
      const z = a.y - origin.z;
      const t = (x * dz - z * dx) / determinant;
      const edge = (x * direction.z - z * direction.x) / determinant;
      const height = origin.y + direction.y * t;
      if (t >= 0 && t < limit && edge >= 0 && edge <= 1 && height >= bottom && height <= top) limit = t;
    }
  }
  if (direction.y === 0) return limit;
  for (const height of [bottom, top]) {
    const t = (height - origin.y) / direction.y;
    if (t < 0 || t >= limit) continue;
    ray.at(t, point);
    let inside = false;
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1]!;
        const b = ring[i]!;
        if ((a.y > point.z) !== (b.y > point.z) &&
          point.x < a.x + (b.x - a.x) * (point.z - a.y) / (b.y - a.y)) inside = !inside;
      }
    }
    if (inside) limit = t;
  }
  return limit;
}
