import { useEffect, useRef, useState } from "react";
import type { Vector3 } from "three/webgpu";
import {
  HANOI_VEHICLE_FOOTPRINTS,
  isPathWalkable,
  sweepHanoiVehicle,
  type VehicleCode,
} from "@avoria/game-config";
import { cityWalkable } from "../player-walk";

// The Blender clips place the standing rider this far left of the bicycle, as vehicle-local [x, z].
const BICYCLE_STAND = [0.36, 0] as const;
const DISMOUNT_CLEARANCE = 0.5;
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

export function pickDismountSpot(
  pose: BicyclePose,
  [sx, sz]: readonly [number, number],
  probeX: number,
  canStand: (stand: GroundPoint, probe: GroundPoint) => boolean,
) {
  const cos = Math.cos(pose.yaw);
  const sin = Math.sin(pose.yaw);
  const pointAt = (x: number) => ({
    x: pose.x + cos * x + sin * sz,
    z: pose.z - sin * x + cos * sz,
  });
  for (const side of [1, -1] as const) {
    const stand = pointAt(sx * side);
    const probe = pointAt(probeX * side);
    if (canStand(stand, probe)) return { ...stand, side };
  }
  return null;
}

export function useBicycleTransition(
  enabled: boolean,
  vehicle: VehicleCode,
  setRiding: (riding: boolean) => void,
  standOffset: readonly [number, number] = BICYCLE_STAND,
) {
  const [active, setActive] = useState<BicycleTransition | null>(null);
  const [parked, setParked] = useState<
    (BicyclePose & { vehicle: VehicleCode }) | null
  >(null);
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

    const [sx, sz] = standOffset;
    if (!mount) {
      const bike = { x: pos.x, z: pos.z, yaw };
      const [halfWidth] =
        HANOI_VEHICLE_FOOTPRINTS[vehicle] ?? HANOI_VEHICLE_FOOTPRINTS.bicycle!;
      const probeX = (halfWidth + DISMOUNT_CLEARANCE) * (sx < 0 ? -1 : 1);
      const stand = pickDismountSpot(
        bike,
        standOffset,
        probeX,
        (stand, probe) =>
          cityWalkable(stand.x, stand.z) &&
          cityWalkable(probe.x, probe.z) &&
          isPathWalkable({ x: bike.x, y: bike.z }, { x: probe.x, y: probe.z }),
      );
      if (!stand)
        return { transition: null, brakeKeys, started: false, blocked: true };

      setParked(null);
      const next = { vehicle, mount, bike, stand, side: stand.side };
      setActive(next);
      return { transition: next, brakeKeys, started: true };
    }

    const dx = Math.cos(yaw) * sx + Math.sin(yaw) * sz;
    const dz = -Math.sin(yaw) * sx + Math.cos(yaw) * sz;
    const bike = { x: pos.x - dx, z: pos.z - dz, yaw };
    const stand = { x: bike.x + dx, z: bike.z + dz };
    const footprint = { x: bike.x, y: bike.z, yaw };
    setParked(null);
    if (
      cityWalkable(stand.x, stand.z) &&
      !sweepHanoiVehicle(footprint, footprint, vehicle).hit
    ) {
      const next: BicycleTransition = { vehicle, mount, bike, stand, side: 1 };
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
    pos.set(end.x, 0, end.z);
    setRiding(mount);
    if (!mount) setParked({ ...bike, vehicle });
  }

  return {
    transition,
    parked: parked?.vehicle === vehicle ? parked : null,
    toggle,
    advance,
    finish,
  };
}
