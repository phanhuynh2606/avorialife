import { useEffect, useRef, useState } from "react";
import type { Vector3 } from "three/webgpu";
import {
  VEHICLES,
  HANOI_VEHICLE_FOOTPRINTS,
  PLAYER_COLLISION_RADIUS,
  isPathWalkable,
  sweepHanoiVehicle,
  type VehicleCode,
} from "@avoria/game-config";
import { cityWalkable } from "../player-walk";
import { hitsBench } from "../hanoi/hanoi-benches";

// The Blender clips place the standing rider this far left of the bicycle, as vehicle-local [x, z].
const BICYCLE_CLIP_X = 0.36;
const BICYCLE_CLIP_SECONDS = 22 / 24;
const DISMOUNT_CLEARANCE = 0.5;

export function bicycleStandX(vehicle: VehicleCode) {
  return HANOI_VEHICLE_FOOTPRINTS[vehicle]![0] + DISMOUNT_CLEARANCE;
}

export function bicycleClipShift(
  vehicle: VehicleCode,
  mount: boolean,
  seconds: number,
) {
  const motorbike = VEHICLES[vehicle]?.kind === "motorbike";
  const t = Math.min(1, seconds / (motorbike ? 1.5 : BICYCLE_CLIP_SECONDS));
  const seated = mount ? t : 1 - t;
  if (seated === 1) return 0;
  return (
    (bicycleStandX(vehicle) - (motorbike ? 0.908 : BICYCLE_CLIP_X)) *
    (1 - seated * seated * (3 - 2 * seated))
  );
}
const BRAKE_FORWARD_KEYS = new Set(["KeyS"]);
const BRAKE_REVERSE_KEYS = new Set(["KeyW"]);

type BicyclePose = { x: number; z: number; yaw: number };
type GroundPoint = Pick<BicyclePose, "x" | "z">;
type DismountSide = 1 | -1;
type BicycleTransition = {
  vehicle: VehicleCode;
  mount: boolean;
  bike: BicyclePose;
  stand: GroundPoint;
  side: DismountSide;
};

export function clearExitPoint(
  x: number,
  z: number,
  walkable: (x: number, z: number) => boolean = cityWalkable,
) {
  return walkable(x, z) && !hitsBench(x, z);
}

export function pickDismountSpot(
  pose: BicyclePose,
  [sx, sz]: readonly [number, number],
  probeX: number,
  walkable: (x: number, z: number) => boolean = cityWalkable,
  pathClear = isPathWalkable,
) {
  const clear = (x: number, z: number) => clearExitPoint(x, z, walkable);
  const cos = Math.cos(pose.yaw);
  const sin = Math.sin(pose.yaw);
  const pointAt = (x: number) => ({
    x: pose.x + cos * x + sin * sz,
    z: pose.z - sin * x + cos * sz,
  });
  const steps = Math.ceil(Math.hypot(sx, sz) / PLAYER_COLLISION_RADIUS);
  sides: for (const side of [1, -1] as const) {
    const stand = pointAt(sx * side);
    const probe = pointAt(probeX * side);
    if (!clear(stand.x, stand.z) || !clear(probe.x, probe.z)) continue;
    const origin = { x: pose.x, y: pose.z };
    if (
      !pathClear(origin, { x: probe.x, y: probe.z }) ||
      !pathClear(origin, { x: stand.x, y: stand.z })
    )
      continue;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (
        !clear(pose.x + (stand.x - pose.x) * t, pose.z + (stand.z - pose.z) * t)
      )
        continue sides;
    }
    return { ...stand, side };
  }
  return null;
}

export function mountFromStand(
  pos: GroundPoint,
  yaw: number,
  vehicle: VehicleCode,
  [sx, sz]: readonly [number, number],
  parked: BicycleTransition | null,
): BicycleTransition {
  // Bấm lên lại ngay sau khi xuống bên phải phải giữ cả tâm xe và bên cửa.
  if (
    parked?.vehicle === vehicle &&
    Math.hypot(pos.x - parked.stand.x, pos.z - parked.stand.z) <= 0.15
  ) {
    return { ...parked, mount: true };
  }
  const dx = Math.cos(yaw) * sx + Math.sin(yaw) * sz;
  const dz = -Math.sin(yaw) * sx + Math.cos(yaw) * sz;
  return {
    vehicle,
    mount: true,
    bike: { x: pos.x - dx, z: pos.z - dz, yaw },
    stand: { x: pos.x, z: pos.z },
    side: 1,
  };
}

export function useBicycleTransition(
  enabled: boolean,
  vehicle: VehicleCode,
  setRiding: (riding: boolean) => void,
  standOffset: readonly [number, number] = [bicycleStandX(vehicle), 0],
) {
  const [active, setActive] = useState<BicycleTransition | null>(null);
  const [parked, setParked] = useState<BicycleTransition | null>(null);
  const request = useRef<boolean | null>(null);
  const transition = enabled && active?.vehicle === vehicle ? active : null;

  useEffect(() => {
    request.current = null;
    setActive(null);
    setParked(null);
  }, [enabled, vehicle]);

  function toggle(riding: boolean, on?: boolean) {
    if (!enabled) setRiding(on ?? !riding);
    else if (!transition) request.current = on ?? !riding;
  }

  function advance(pos: Vector3, yaw: number, riding: boolean, speed: number) {
    const mount = request.current;
    const braking =
      enabled && mount === false && riding && Math.abs(speed) > 0.35;
    request.current = braking ? false : null;
    const brakeKeys = braking
      ? speed > 0
        ? BRAKE_FORWARD_KEYS
        : BRAKE_REVERSE_KEYS
      : null;
    if (!enabled || transition || braking || mount === null || mount === riding)
      return { transition, brakeKeys, started: false };

    const [sx] = standOffset;
    if (!mount) {
      const bike = { x: pos.x, z: pos.z, yaw };
      const probeX = bicycleStandX(vehicle) * (sx < 0 ? -1 : 1);
      const stand = pickDismountSpot(bike, standOffset, probeX);
      if (!stand)
        return { transition: null, brakeKeys, started: false, blocked: true };

      setParked(null);
      const next = { vehicle, mount, bike, stand, side: stand.side };
      setActive(next);
      return { transition: next, brakeKeys, started: true };
    }

    const next = mountFromStand(pos, yaw, vehicle, standOffset, parked);
    const { bike, stand } = next;
    const footprint = { x: bike.x, y: bike.z, yaw: bike.yaw };
    setParked(null);
    if (
      clearExitPoint(stand.x, stand.z) &&
      !sweepHanoiVehicle(footprint, footprint, vehicle).hit
    ) {
      setActive(next);
      return { transition: next, brakeKeys, started: true };
    }
    // Tight spaces may have room for the old pose without a step to the side.
    setRiding(mount);
    return { transition: null, brakeKeys, started: false };
  }

  function finish(pos: Vector3) {
    if (!transition) return;
    const { bike, stand, mount } = transition;
    const origin = mount ? stand : bike;
    const end = mount ? bike : stand;
    setActive(null);
    // A realtime correction can move the player while the clip is running.
    if (Math.hypot(pos.x - origin.x, pos.z - origin.z) > 0.15) return;
    // Xe khác có thể vừa chiếm chỗ trong lúc cửa mở. Không đổi bên sau khi clip đã chạy.
    if (!mount && !clearExitPoint(stand.x, stand.z)) return "blocked";
    pos.set(end.x, 0, end.z);
    setRiding(mount);
    if (!mount) setParked(transition);
    return;
  }

  return {
    transition,
    parked: parked?.vehicle === vehicle ? parked.bike : null,
    toggle,
    advance,
    finish,
  };
}
