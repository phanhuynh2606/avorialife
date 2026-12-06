import { onHanoiBridge } from "./hanoi-bridge";
import type { HanoiPlot } from "./hanoi-map";
import { sweepVehicle, vehicleBox, type VehicleContact, type VehicleFootprint, type VehiclePose } from "./hanoi-vehicle-collision";
import { findVault, PLAYER_COLLISION_RADIUS, PLOT_FENCE_HEIGHT, PLOT_FENCE_SIGN } from "./player-vault";

export type Point = { x: number; y: number };
export type Polygon = {
  id: number;
  outline: Point[];
  holes?: Point[][];
  height?: number;
  minHeight?: number;
  hidden3d?: boolean;
  vehicleOnly?: boolean;
};

export const HANOI_START: Point = { x: -125, y: 0 };
export const HANOI_LAKE: Point = { x: 44.3, y: 5.5 };
// Khung đi được trong bản đồ v2 (~700 × 940 m quanh Hồ Gươm), chừa 3 m sát mép dữ liệu
export const HANOI_WALK_BOUNDS = {
  west: -205,
  north: -526,
  east: 496,
  south: 414,
};
const CLEARANCE = 0.36;

export function insideRing(point: Point, ring: Point[]) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!;
    const b = ring[i]!;
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < a.x + ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y)
    )
      inside = !inside;
  }
  return inside;
}

function nearRing(point: Point, ring: Point[]) {
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!;
    const b = ring[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (!d2) continue;
    const t = Math.max(
      0,
      Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / d2),
    );
    if (
      (point.x - a.x - t * dx) ** 2 + (point.y - a.y - t * dy) ** 2 <
      CLEARANCE ** 2
    )
      return true;
  }
  return false;
}

export function createHanoiWalk(
  polygons: readonly Polygon[],
  water: readonly Polygon[] = [],
  plots: readonly HanoiPlot[] = [],
  bounds = HANOI_WALK_BOUNDS,
  pedestrianDeck?: (point: Point) => boolean,
) {
  const fences: Polygon[] = [];
  for (const plot of plots) {
    for (let i = 0; i + 1 < plot.outline.length; i++) {
      const a = plot.outline[i]!, b = plot.outline[i + 1]!;
      const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
      if (!length) continue;
      const ux = dx / length, uy = dy / length, nx = -uy * 0.08, ny = ux * 0.08;
      const spans = i === plot.front ? [[0, (length - 2.4) / 2], [(length + 2.4) / 2, length]] : [[0, length]];
      for (const [start = 0, end = 0] of spans) {
        const signStart = length / 2 + PLOT_FENCE_SIGN.offset - PLOT_FENCE_SIGN.width / 2;
        const signEnd = signStart + PLOT_FENCE_SIGN.width;
        const cuts = i === plot.front
          ? [start, Math.min(end, Math.max(start, signStart)), Math.min(end, Math.max(start, signEnd)), end]
          : [start, end];
        const p = (t: number, side: number) => ({ x: a.x + ux * t + nx * side, y: a.y + uy * t + ny * side });
        for (let cut = 1; cut < cuts.length; cut++) {
          const lo = cuts[cut - 1]!, hi = cuts[cut]!;
          if (hi <= lo) continue;
          const height = cut === 2 ? PLOT_FENCE_SIGN.centerY + PLOT_FENCE_SIGN.height / 2 : PLOT_FENCE_HEIGHT;
          fences.push({ id: -10000 - fences.length, height, outline: [p(lo, -1), p(hi, -1), p(hi, 1), p(lo, 1), p(lo, -1)] });
        }
      }
    }
  }
  const obstacles = [
    ...[...polygons, ...fences]
      .filter(
        ({ hidden3d, minHeight }) =>
          !hidden3d &&
          !(minHeight && minHeight >= 2.5),
      )
      .map((polygon) => ({ ...polygon, water: false })),
    ...water.map((polygon) => ({ ...polygon, water: true, vehicleOnly: false })),
  ]
    .map(({ outline, holes = [], water, height, vehicleOnly }) => ({
      water,
      vehicleOnly,
      height: water ? Infinity : height ?? Infinity,
      outline,
      holes,
      west: Math.min(...outline.map(({ x }) => x)) - CLEARANCE,
      east: Math.max(...outline.map(({ x }) => x)) + CLEARANCE,
      north: Math.min(...outline.map(({ y }) => y)) - CLEARANCE,
      south: Math.max(...outline.map(({ y }) => y)) + CLEARANCE,
    }))
    .filter(
      (b) =>
        b.east >= bounds.west &&
        b.west <= bounds.east &&
        b.south >= bounds.north &&
        b.north <= bounds.south,
    );

  // Bucket static obstacles once; movement and route searches only visit nearby polygons.
  const bucketSize = 16;
  const buckets = new Map<string, typeof obstacles>();
  for (const obstacle of obstacles) {
    for (
      let x = Math.floor(obstacle.west / bucketSize);
      x <= Math.floor(obstacle.east / bucketSize);
      x++
    )
      for (
        let y = Math.floor(obstacle.north / bucketSize);
        y <= Math.floor(obstacle.south / bucketSize);
        y++
      ) {
        const key = `${x}:${y}`;
        const bucket = buckets.get(key) ?? [];
        bucket.push(obstacle);
        buckets.set(key, bucket);
      }
  }
  const edgeCache = new Map<number, boolean>();
  function blockingAt(point: Point, ignore?: (typeof obstacles)[number]) {
    if (!(point.x >= bounds.west && point.x <= bounds.east && point.y >= bounds.north && point.y <= bounds.south))
      return false;
    return (
      buckets.get(`${Math.floor(point.x / bucketSize)}:${Math.floor(point.y / bucketSize)}`) ?? []
    ).find(
        (obstacle) => {
          const { outline, holes, west, east, north, south, water } = obstacle;
          return !obstacle.vehicleOnly && obstacle !== ignore &&
          !(water && (onHanoiBridge(point) || pedestrianDeck?.(point))) &&
          point.x >= west &&
          point.x <= east &&
          point.y >= north &&
          point.y <= south &&
          (nearRing(point, outline) ||
            holes.some((ring) => nearRing(point, ring)) ||
            (insideRing(point, outline) &&
              !holes.some((ring) => insideRing(point, ring))));
        },
    );
  }

  function walkable(point: Point) {
    return blockingAt(point) === undefined;
  }

  function vault(from: Point, forward: Point) {
    return findVault(from, forward, (point) => {
      let hit: (typeof obstacles)[number] | undefined;
      for (const x of [-PLAYER_COLLISION_RADIUS, PLAYER_COLLISION_RADIUS]) {
        for (const y of [-PLAYER_COLLISION_RADIUS, PLAYER_COLLISION_RADIUS]) {
          const probe = { x: point.x + x, y: point.y + y };
          const found = blockingAt(probe);
          if (found === false || (found && hit && hit !== found)) return false;
          if (found && blockingAt(probe, found)) return false;
          hit ??= found;
        }
      }
      return hit;
    });
  }

  function clear(from: Point, to: Point) {
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / CLEARANCE),
    );
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (
        !walkable({
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
        })
      )
        return false;
    }
    return true;
  }

  function vehicleContact(pose: VehiclePose, footprint: VehicleFootprint): VehicleContact | null {
    const box = vehicleBox(pose, footprint);
    if (box.west < bounds.west || box.east > bounds.east || box.north < bounds.north || box.south > bounds.south)
      return { tangent: null };
    let tangent: Point | null = null;
    let best = Infinity;
    for (let x = Math.floor(box.west / bucketSize); x <= Math.floor(box.east / bucketSize); x++) {
      for (let y = Math.floor(box.north / bucketSize); y <= Math.floor(box.south / bucketSize); y++) {
        for (const obstacle of buckets.get(`${x}:${y}`) ?? []) {
          const { west, east, north, south, outline, holes, water } = obstacle;
          if (box.east < west || east < box.west || box.south < north || south < box.north) continue;
          // Keep the existing water/bridge rule so the shore cannot close a bridge approach.
          if (water && onHanoiBridge(pose)) continue;
          if (insideRing(pose, outline) && !holes.some((ring) => insideRing(pose, ring))) return { tangent: null };
          if (water) {
            if (nearRing(pose, outline) || holes.some((ring) => nearRing(pose, ring))) return { tangent: null };
            continue;
          }
          for (const ring of [outline, ...holes]) {
            for (let i = 1; i < ring.length; i++) {
              const a = ring[i - 1]!, b = ring[i]!;
              const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
              if (!length) continue;
              const ux = dx / length, uy = dy / length;
              const along = Math.max(0, Math.min(length, (pose.x - a.x) * ux + (pose.y - a.y) * uy));
              const nx = pose.x - a.x - along * ux, ny = pose.y - a.y - along * uy;
              const distance = nx * nx + ny * ny;
              // Keep enough clearance at the rider's position to dismount and walk away.
              if (distance >= best) continue;
              const edgeTangent = box.edgeTangent(a, b);
              if (edgeTangent) {
                tangent = edgeTangent;
              } else if (distance < CLEARANCE ** 2) {
                const lengthToEdge = Math.sqrt(distance);
                tangent = lengthToEdge > 0 ? { x: -ny / lengthToEdge, y: nx / lengthToEdge } : { x: ux, y: uy };
              } else continue;
              best = distance;
            }
          }
        }
      }
    }
    return tangent ? { tangent } : null;
  }

  /** `margin`: chỉ dò trong vòng tròn quanh đoạn from→to (bán kính nửa đoạn + margin), để điểm không tới được bỏ cuộc sớm thay vì quét cả bản đồ. */
  function route(from: Point, to: Point, allowed?: (a: Point, b: Point) => boolean, margin = Infinity): Point[] {
    const canCross = (a: Point, b: Point) => (!allowed || allowed(a, b)) && clear(a, b);
    if (canCross(from, to)) return [from, to];
    const step = 2;
    const cols = Math.floor((bounds.east - bounds.west) / step) + 1;
    const rows = Math.floor((bounds.south - bounds.north) / step) + 1;
    const point = (id: number) => ({
      x: bounds.west + (id % cols) * step,
      y: bounds.north + Math.floor(id / cols) * step,
    });
    function attach(target: Point) {
      const x = Math.round((target.x - bounds.west) / step);
      const y = Math.round((target.y - bounds.north) / step);
      let best = -1;
      let distance = Infinity;
      for (let j = Math.max(0, y - 2); j <= Math.min(rows - 1, y + 2); j++) {
        for (let i = Math.max(0, x - 2); i <= Math.min(cols - 1, x + 2); i++) {
          const id = j * cols + i;
          const p = point(id);
          const d = Math.hypot(target.x - p.x, target.y - p.y);
          if (d < distance && canCross(target, p)) {
            best = id;
            distance = d;
          }
        }
      }
      return best;
    }
    const start = attach(from);
    const end = attach(to);
    if (start < 0 || end < 0) return [];
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const reach = Math.hypot(to.x - from.x, to.y - from.y) / 2 + margin;
    const parent = new Int32Array(cols * rows).fill(-1);
    const queue = [start];
    parent[start] = start;
    for (let i = 0; i < queue.length && parent[end] === -1; i++) {
      const id = queue[i]!;
      const current = point(id);
      for (const next of [
        id - cols,
        id + cols,
        id % cols ? id - 1 : -1,
        id % cols < cols - 1 ? id + 1 : -1,
      ]) {
        if (next < 0 || next >= parent.length || parent[next] !== -1) continue;
        const np = point(next);
        if (Math.hypot(np.x - mid.x, np.y - mid.y) > reach) continue;
        const edge =
          Math.min(id, next) * 2 + (Math.abs(next - id) === 1 ? 0 : 1);
        let open = edgeCache.get(edge);
        if (open === undefined) {
          open = clear(current, point(next));
          edgeCache.set(edge, open);
        }
        if (!open || (allowed && !allowed(current, point(next)))) continue;
        parent[next] = id;
        queue.push(next);
      }
    }
    if (parent[end] === -1) return [];
    const points = [to];
    for (let id = end; id !== start; id = parent[id]!) points.push(point(id));
    points.push(point(start), from);
    points.reverse();
    const result = [from];
    for (let i = 1; i < points.length; i++) {
      const next = points[i + 1];
      if (!next || !canCross(result.at(-1)!, next)) result.push(points[i]!);
    }
    return result;
  }

  return {
    walkable,
    vault,
    clear,
    route,
    sweepVehicle: (from: VehiclePose, to: VehiclePose, footprint: VehicleFootprint) =>
      sweepVehicle(from, to, footprint, (pose) => vehicleContact(pose, footprint)),
  };
}
