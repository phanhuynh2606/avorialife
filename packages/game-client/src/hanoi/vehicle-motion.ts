import {
  DRIVING_B_RAMP,
  HANOI_VEHICLE_FOOTPRINTS,
  RIDE_HANDLING,
  drivingRampWalled,
  fromHanoiWorld,
  onStationDriveway,
  sweepHanoiVehicle,
  sweepVehicle,
  type Point,
  type VehicleCode,
  type VehiclePose,
} from "@avoria/game-config";
import { citySurfaceHeight } from "../city-surface";
import { vehicleDynamicHit, type DynamicCollider } from "../dynamic-colliders";
import { vehicleHitsStreetTree } from "./street-tree-trunks";
import { vehicleHitsProp } from "./prop-colliders";

// Chừa khe nhỏ vì SAT coi hai mép bằng nhau là đang chạm.
const SEPARATION_GAP = 0.002;

export const VEHICLE_BLOCK = { CURB: "curb", OBSTACLE: "obstacle" } as const;

// Mặt trong bó vỉa trên dốc, tính từ tim đường.
const RAMP_CURB = 2.19;

/** Trên dốc sân B, thân xe chạm bó vỉa thì bị đẩy dần vào làn thay vì rơi khỏi mép. */
export function keepOnRamp(from: Point, to: VehiclePose, code: VehicleCode): VehiclePose {
  const { y: middle, halfWidth } = DRIVING_B_RAMP;
  const off = to.y - middle;
  if (!drivingRampWalled(to.x) || Math.abs(from.y - middle) >= halfWidth) return to;
  const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[code]!;
  const reach = Math.abs(Math.cos(to.yaw)) * Math.max(rear, front) + Math.abs(Math.sin(to.yaw)) * half;
  const excess = Math.abs(off) - Math.max(0, RAMP_CURB - reach);
  if (excess <= 0) return to;
  const step = Math.hypot(to.x - from.x, to.y - from.y);
  return { ...to, y: to.y - Math.sign(off) * Math.min(excess, step) };
}

export { driveInput } from "./drive-input";

function separateVehicle(
  from: VehiclePose,
  code: VehicleCode,
  collider: DynamicCollider,
  normal: { x: number; y: number; depth: number },
) {
  const distance = normal.depth + SEPARATION_GAP;
  const out = { x: from.x + normal.x * distance, y: from.y + normal.y * distance, yaw: from.yaw };
  if (sweepHanoiVehicle(from, out, code).hit) return from;
  const push = sweepVehicle(from, out, HANOI_VEHICLE_FOOTPRINTS[code]!, (p) =>
    vehicleHitsStreetTree(p, code) || vehicleHitsProp(p, code) || vehicleDynamicHit(p, code, collider)
      ? { tangent: null } : null);
  return push.hit ? from : out;
}

export function moveCityVehicle(
  from: VehiclePose,
  to: VehiclePose,
  code: VehicleCode,
  curb: boolean,
) {
  const initial = vehicleDynamicHit(from, code);
  if (initial?.normal) {
    const pose = separateVehicle(from, code, initial.collider, initial.normal);
    const dx = to.x - from.x, dy = to.y - from.y;
    const outward = dx * initial.normal.x + dy * initial.normal.y;
    if (pose === from || outward <= 0) {
      const along = initial.normal.x * Math.cos(from.yaw) - initial.normal.y * Math.sin(from.yaw);
      const speedScale = pose === from || (dx === 0 && dy === 0) ? 0 : along * along;
      return { pose, speedScale, blockedBy: VEHICLE_BLOCK.OBSTACLE, npcContact: true };
    }
    from = pose;
    to = { x: pose.x + dx, y: pose.y + dy, yaw: to.yaw };
  }
  const motion = moveOnMap(from, to, code, curb);
  // Khi vừa lên xe sát đồ phố, chỉ bỏ qua đúng vật đang kẹt để vẫn chặn xe phía trước.
  const ignore = initial?.normal ? undefined : initial?.collider;
  const sweep = sweepVehicle(
    from,
    motion.pose,
    HANOI_VEHICLE_FOOTPRINTS[code]!,
    (p) => {
      if (vehicleHitsStreetTree(p, code, from) || vehicleHitsProp(p, code, from)) return { tangent: null };
      const hit = vehicleDynamicHit(p, code, ignore);
      if (!hit) return null;
      const n = hit.normal;
      return { tangent: n ? { x: -n.y, y: n.x } : null };
    },
  );
  if (sweep.hit) {
    const t = sweep.hit.tangent;
    // Xe chỉ lưu tốc dọc thân, chiếu phần vận tốc trượt theo tiếp tuyến về trục xe.
    const along = t ? t.x * Math.sin(sweep.pose.yaw) + t.y * Math.cos(sweep.pose.yaw) : 0;
    return {
      pose: sweep.pose,
      speedScale: motion.speedScale * along * along,
      blockedBy: VEHICLE_BLOCK.OBSTACLE,
      npcContact: !!t,
    };
  }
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
