import { useEffect, useMemo, useRef, type RefObject } from "react";
import { Vector3 } from "three/webgpu";
import { vehicleYawDelta } from "@avoria/game-config";
import {
  MOVEMENT_CORRECTION_REASON,
  type MovementCorrectionReason,
} from "@avoria/contracts";
import type { GameBridge } from "../bridge";

const CITY_SEND_MS = 150;
const CITY_SNAP = 1.5;

export function setCityCorrectionOffset(
  offset: Vector3,
  position: Vector3,
  x: number,
  z: number,
  riding: boolean,
) {
  const dx = position.x - x;
  const dz = position.z - z;
  if (riding && Math.hypot(dx, dz) <= CITY_SNAP) {
    offset.x += dx;
    offset.z += dz;
    if (offset.lengthSq() <= CITY_SNAP ** 2) return true;
  }
  offset.set(0, 0, 0);
  return false;
}

export function correctedRideSpeed(
  speed: number,
  riding: boolean,
  reason: MovementCorrectionReason | undefined,
  shortCorrection: boolean,
) {
  return riding &&
    shortCorrection &&
    reason === MOVEMENT_CORRECTION_REASON.SPEED
    ? speed
    : 0;
}

export function markVehicleMovement(
  source: "server" | "client",
  detail: object,
) {
  const name = `avoria:vehicle:${source}`;
  // Retain only the latest mark per source. DevTools records the series during a trace.
  performance.clearMarks(name);
  performance.mark(name, { detail });
}

export function useCityPlayerSync(
  bridge: GameBridge | undefined,
  city: boolean,
  pos: Vector3,
  yaw: RefObject<number>,
  rideV: RefObject<number>,
  target: RefObject<Vector3 | null>,
  setRiding: (riding: boolean) => void,
) {
  const sent = useRef<{
    at: number;
    x: number;
    z: number;
    heading: number;
    riding: boolean;
    speed: number;
    vehicleYaw?: number;
  }>({
    at: 0,
    x: NaN,
    z: NaN,
    heading: 0,
    riding: false,
    speed: 0,
  });
  const syncCam = useRef(false);
  const correctionOffset = useMemo(() => new Vector3(), []);
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        if (!city || (c.type !== "citySync" && c.type !== "cityCorrection"))
          return;
        if (
          c.riding === undefined &&
          Math.hypot(c.x - pos.x, c.y - pos.z) <= CITY_SNAP
        )
          return;
        const speedBefore = rideV.current;
        const correctionMeters = Math.hypot(c.x - pos.x, c.y - pos.z);
        const shortCorrection = setCityCorrectionOffset(
          correctionOffset,
          pos,
          c.x,
          c.y,
          c.riding === true,
        );
        // Collision and outgoing positions use the authoritative pose immediately.
        pos.set(c.x, 0, c.y);
        target.current = null;
        if (c.vehicleYaw !== undefined) yaw.current = c.vehicleYaw;
        if (c.riding === false) setRiding(false);
        if (c.riding !== undefined)
          rideV.current = correctedRideSpeed(
            speedBefore,
            c.riding,
            c.type === "cityCorrection" ? c.reason : undefined,
            shortCorrection,
          );
        if (
          c.type === "cityCorrection" &&
          (c.riding !== undefined || speedBefore !== 0)
        ) {
          markVehicleMovement("server", {
            reason: c.reason ?? "unknown",
            sequence: c.sequence,
            correctionMeters,
            beforeKmh: Math.abs(speedBefore) * 3.6,
            afterKmh: Math.abs(rideV.current) * 3.6,
          });
        }
        syncCam.current = true;
      }),
    [bridge, city, pos, yaw, rideV, target, setRiding, correctionOffset],
  );

  function sendPosition(heading: number, riding: boolean, pushing: boolean) {
    if (!city || !bridge) return;
    const at = performance.now();
    const prev = sent.current;
    if (at - prev.at < CITY_SEND_MS) return;
    const speed = Math.abs(rideV.current);
    const vehicleYaw = riding ? vehicleYawDelta(0, yaw.current) : undefined;
    if (
      pos.x === prev.x &&
      pos.z === prev.z &&
      Math.abs(heading - prev.heading) <= 0.05 &&
      riding === prev.riding &&
      Math.abs(speed - prev.speed) <= 0.3 &&
      Math.abs(vehicleYawDelta(prev.vehicleYaw ?? 0, vehicleYaw ?? 0)) <= 0.01
    )
      return;
    sent.current = {
      at,
      x: pos.x,
      z: pos.z,
      heading,
      riding,
      speed,
      vehicleYaw,
    };
    bridge.emit({
      type: "cityMove",
      x: pos.x,
      y: pos.z,
      heading,
      riding,
      speed,
      pushing,
      vehicleYaw,
    });
  }

  return { sendPosition, syncCam, correctionOffset };
}
