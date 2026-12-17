import type { Point } from "./hanoi-walk";
import type { VehicleCode } from "./world";

export type VehicleFootprint = readonly [
  halfWidth: number,
  rear: number,
  front: number,
];
export interface VehiclePose extends Point {
  yaw: number;
}

// GLB bounds in meters after node transforms, relative to the wheelbase pivot (+Z forward).
export const HANOI_VEHICLE_FOOTPRINTS: Record<VehicleCode, VehicleFootprint> = {
  bicycle: [0.233, 0.719, 0.722],
  ebike: [0.327, 0.906, 0.844],
  motorbike: [0.408, 0.951, 0.952],
  scooter_ev: [0.353, 0.99, 0.978],
  supercar_ev: [1.121, 2.364, 2.317],
  adventure: [0.491, 1.1, 1.1],
  car: [0.999, 2.008, 2.008],
  jeep: [1.093, 1.94, 2.324],
  muscle: [1.066, 2.227, 2.233],
  sedan_ev: [1.101, 2.5, 2.5],
  fullsize_suv: [1.034, 2.306, 2.306],
  suv: [1.034, 2.35, 2.35],
  sport: [0.999, 2.046, 2.356],
  supercar: [0.998, 2.25, 2.25],
  coupe: [0.954, 2.3, 2.3],
  classic: [0.727, 1.95, 1.925],
};

export function vehicleYawDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function vehicleBox(
  pose: VehiclePose,
  [width, rear, front]: VehicleFootprint,
) {
  const cos = Math.cos(pose.yaw),
    sin = Math.sin(pose.yaw);
  const toLocal = ({ x, y }: Point) => ({
    x: (x - pose.x) * cos - (y - pose.y) * sin,
    y: (x - pose.x) * sin + (y - pose.y) * cos,
  });
  const x1 = pose.x - sin * rear,
    x2 = pose.x + sin * front;
  const y1 = pose.y - cos * rear,
    y2 = pose.y + cos * front;
  return {
    west: Math.min(x1, x2) - Math.abs(cos) * width,
    east: Math.max(x1, x2) + Math.abs(cos) * width,
    north: Math.min(y1, y2) - Math.abs(sin) * width,
    south: Math.max(y1, y2) + Math.abs(sin) * width,
    edgeTangent(a: Point, b: Point): Point | null {
      const p = toLocal(a),
        q = toLocal(b);
      const dx = q.x - p.x,
        dy = q.y - p.y;
      // The SAT axis with the smallest overlap distinguishes a bumper hitting
      // a post tip from a vehicle corner hitting the face of a wall.
      const side = Math.min(
        width - Math.min(p.x, q.x),
        Math.max(p.x, q.x) + width,
      );
      const end = Math.min(
        front - Math.min(p.y, q.y),
        Math.max(p.y, q.y) + rear,
      );
      if (side < 0 || end < 0) return null;
      const length = Math.hypot(dx, dy);
      const edge =
        ((Math.abs(dx) * (front + rear)) / 2 +
          Math.abs(dy) * width -
          Math.abs(dx * ((front - rear) / 2 - p.y) + dy * p.x)) /
        length;
      if (edge < 0) return null;
      if (edge < Math.min(side, end))
        return {
          x: (dx * cos + dy * sin) / length,
          y: (dy * cos - dx * sin) / length,
        };
      return side < end ? { x: sin, y: cos } : { x: cos, y: -sin };
    },
  };
}

export interface VehicleContact {
  tangent: Point | null;
}

export function sweepVehicle(
  from: VehiclePose,
  to: VehiclePose,
  [width, rear, front]: VehicleFootprint,
  contactAt: (pose: VehiclePose) => VehicleContact | null,
) {
  const initialHit = contactAt(from);
  if (initialHit) return { pose: from, hit: initialHit };
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const turn = vehicleYawDelta(from.yaw, to.yaw);
  const travel =
    Math.hypot(dx, dy) +
    Math.abs(turn) * Math.hypot(width, Math.max(rear, front));
  if (travel === 0) return { pose: from, hit: null };
  // shortcut: sample at most 5 cm of corner travel, use continuous collision if thinner obstacles need exact grazing contact.
  const steps = Math.ceil(travel / 0.05);
  const at = (t: number) => ({
    x: from.x + t * dx,
    y: from.y + t * dy,
    yaw: from.yaw + t * turn,
  });
  for (let i = 1; i <= steps; i++) {
    let upper = i / steps;
    const hit = contactAt(at(upper));
    if (!hit) continue;
    let lower = (i - 1) / steps;
    for (let j = 0; j < 6; j++) {
      const mid = (lower + upper) / 2;
      if (contactAt(at(mid))) upper = mid;
      else lower = mid;
    }
    return { pose: at(lower), hit: contactAt(at(upper)) ?? hit };
  }
  return { pose: to, hit: null };
}
