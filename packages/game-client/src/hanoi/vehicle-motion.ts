import {
  HANOI_VEHICLE_FOOTPRINTS,
  RIDE_HANDLING,
  drivingGroundWalkable,
  fromHanoiWorld,
  onStationDriveway,
  sweepHanoiVehicle,
  sweepVehicle,
  type VehicleCode,
  type VehiclePose,
} from "@avoria/game-config";
import { citySurfaceHeight } from "../city-surface";
import { vehicleHitsDynamic } from "../dynamic-colliders";
import { vehicleHitsStreetTree } from "./street-tree-trunks";
import { vehicleHitsProp } from "./prop-colliders";

export const VEHICLE_BLOCK = { CURB: "curb", OBSTACLE: "obstacle" } as const;

export function moveDrivingGroundVehicle(from: VehiclePose, to: VehiclePose, code: VehicleCode, interior?: string) {
  return drivingGroundWalkable(to, code, interior)
    ? { pose: to, speedScale: 1, blockedBy: undefined }
    : { pose: from, speedScale: 0, blockedBy: VEHICLE_BLOCK.OBSTACLE };
}

const clampUnit = (v: number) => Math.max(-1, Math.min(1, v));

export function driveInput(
  held: ReadonlySet<string>,
  speed: number,
  steer: number,
  yaw: number,
  max: number,
  car: boolean,
  dt: number,
  /** Cần lái cảm ứng (−1…1, ga tiến +, rẽ trái +); có phím bấm thì phím thắng. */
  pad?: { throttle: number; turn: number },
) {
  const keyThrottle =
    Number(held.has("KeyW") || held.has("ArrowUp")) -
    Number(held.has("KeyS") || held.has("ArrowDown"));
  const keyTurn =
    Number(held.has("KeyA") || held.has("ArrowLeft")) -
    Number(held.has("KeyD") || held.has("ArrowRight"));
  const throttle = keyThrottle || clampUnit(pad?.throttle ?? 0);
  const turn = keyTurn || clampUnit(pad?.turn ?? 0);
  const accel = max / (car ? 2.4 : 1.6);
  const brakingToStop = throttle < 0 && speed > 0.05;
  const want = brakingToStop ? 0 : throttle > 0 ? max * throttle : throttle < 0 ? 0.45 * max * throttle : 0;
  const rate =
    brakingToStop
      ? accel * 2.5
      : want === 0
        ? accel * 0.7
        : Math.sign(want) !== Math.sign(speed) && Math.abs(speed) > 0.05
          ? accel * 2.5
          : accel;
  const t = Math.min(dt, 0.05);
  const velocity =
    speed + Math.max(-rate * t, Math.min(rate * t, want - speed));
  const magnitude = Math.abs(velocity);
  const steering =
    steer + (turn - steer) * Math.min(1, t * (turn === 0 ? 6 : 3.5));
  if (Math.abs(steering) > 0.01 && magnitude > 0.2)
    yaw +=
      (steering *
        Math.sign(velocity) *
        RIDE_HANDLING.turnRate[car ? "car" : "twoWheels"] *
        Math.min(1, magnitude / 3) *
        t) /
      (1 + (magnitude / RIDE_HANDLING.steerFalloffSpeed) ** 2);
  const lean = car
    ? steering * 0.03 * (magnitude / max)
    : -steering * 0.35 * Math.min(1, magnitude / max);
  return {
    velocity,
    brakeDeceleration: t > 0 && throttle * speed < 0 ? (Math.abs(speed) - magnitude) / t : 0,
    yaw,
    steering,
    lean,
    distance: magnitude > 0.05 ? magnitude * t : 0,
  };
}

export function moveCityVehicle(
  from: VehiclePose,
  to: VehiclePose,
  code: VehicleCode,
  curb: boolean,
) {
  const motion = moveOnMap(from, to, code, curb);
  // Đâm gốc cây, ghế đá, đồ phố hay thực thể động (NPC, xe NPC, người chơi khác, thú cưng) thì dừng ngay trước chỗ chạm;
  // đang kẹt sẵn trong đó thì vẫn cho đi ra
  const stuck = (p: VehiclePose) =>
    vehicleHitsStreetTree(p, code) || vehicleHitsProp(p, code) || vehicleHitsDynamic(p, code);
  const sweep = sweepVehicle(
    from,
    motion.pose,
    HANOI_VEHICLE_FOOTPRINTS[code]!,
    (p) => (stuck(p) ? { tangent: null } : null),
  );
  if (sweep.hit && !stuck(from))
    return {
      pose: sweep.pose,
      speedScale: 0,
      blockedBy: VEHICLE_BLOCK.OBSTACLE,
    };
  return motion;
}

function moveOnMap(
  from: VehiclePose,
  to: VehiclePose,
  code: VehicleCode,
  curb: boolean,
) {
  // Curbs still act on the wheelbase. The body can overhang the sidewalk.
  const allowed = (start: VehiclePose, x: number, y: number) => {
    if (!curb) return true;
    const dx = x - start.x,
      dy = y - start.y;
    const steps = Math.ceil(Math.hypot(dx, dy) / 0.25);
    for (let i = 1; i <= steps; i++) {
      const sample = { x: start.x + (dx * i) / steps, y: start.y + (dy * i) / steps };
      if (citySurfaceHeight(sample.x, sample.y) > RIDE_HANDLING.raisedAbove &&
          !onStationDriveway(fromHanoiWorld(sample)))
        return false;
    }
    return true;
  };
  let curbSpeed = 1;
  const curbBlocked = !allowed(from, to.x, to.y);
  if (curbBlocked) {
    const x = allowed(from, to.x, from.y),
      y = allowed(from, from.x, to.y);
    const dx = to.x - from.x,
      dy = to.y - from.y;
    const useX = x && (!y || Math.abs(dx) >= Math.abs(dy));
    const useY = y && !useX;
    curbSpeed = Math.hypot(useX ? dx : 0, useY ? dy : 0) / Math.hypot(dx, dy);
    to = { x: useX ? to.x : from.x, y: useY ? to.y : from.y, yaw: to.yaw };
  }
  const impact = sweepHanoiVehicle(from, to, code);
  if (!impact.hit)
    return {
      pose: impact.pose,
      speedScale: curbSpeed,
      blockedBy: curbBlocked ? VEHICLE_BLOCK.CURB : undefined,
    };
  const stopped = {
    pose: impact.pose,
    speedScale: 0,
    blockedBy: VEHICLE_BLOCK.OBSTACLE,
  };
  const tangent = impact.hit.tangent;
  if (!tangent) return stopped;
  const dx = to.x - impact.pose.x,
    dy = to.y - impact.pose.y;
  const remaining = Math.hypot(dx, dy);
  if (remaining === 0) return stopped;
  const side = dx * tangent.x + dy * tangent.y;
  const x = impact.pose.x + tangent.x * side,
    y = impact.pose.y + tangent.y * side;
  if (!allowed(impact.pose, x, y)) return stopped;
  const slide = sweepHanoiVehicle(
    impact.pose,
    { x, y, yaw: impact.pose.yaw },
    code,
  );
  const slid = Math.hypot(
    slide.pose.x - impact.pose.x,
    slide.pose.y - impact.pose.y,
  );
  return {
    pose: slide.pose,
    speedScale: curbSpeed * Math.min(1, slid / remaining),
    blockedBy: VEHICLE_BLOCK.OBSTACLE,
  };
}
