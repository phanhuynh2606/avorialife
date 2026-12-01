import { useEffect, useRef, type RefObject } from "react";
import type { Vector3 } from "three/webgpu";
import { vehicleYawDelta } from "@avoria/game-config";
import type { GameBridge } from "../bridge";

const CITY_SEND_MS = 150;
const CITY_SNAP = 1.5;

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
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        if (c.type !== "citySync" || !city) return;
        if (
          c.riding === undefined &&
          Math.hypot(c.x - pos.x, c.y - pos.z) <= CITY_SNAP
        )
          return;
        pos.set(c.x, 0, c.y);
        target.current = null;
        if (c.vehicleYaw !== undefined) yaw.current = c.vehicleYaw;
        if (c.riding === false) setRiding(false);
        if (c.riding !== undefined) rideV.current = 0;
        syncCam.current = true;
      }),
    [bridge, city, pos, yaw, rideV, target, setRiding],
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

  return { sendPosition, syncCam };
}
