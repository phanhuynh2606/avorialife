import { useEffect, useRef, type RefObject } from "react";
import type CameraControls from "camera-controls";
import type { GameBridge } from "../bridge";

const ROTATE_PER_PIXEL = 0.008;
const ZOOM_PER_PIXEL = 0.005;

export function useMobilePlayerInput(
  bridge: GameBridge | undefined,
  controls: CameraControls | null,
  riding: boolean,
  outdoors: boolean,
  enabled: boolean,
  sinceDrag: RefObject<number>,
  car: boolean,
) {
  const walkPad = useRef<{ x: number; z: number; running: boolean } | null>(
    null,
  );
  const drivePad = useRef<{ throttle: number; turn: number; drift?: boolean } | null>(null);
  useEffect(() => {
    bridge?.emit({ type: "rideControls", riding: outdoors && riding, car });
  }, [bridge, outdoors, riding, car]);
  useEffect(
    () =>
      bridge?.onCommand((command) => {
        if (command.type === "drivePad") {
          drivePad.current = command.throttle || command.turn || command.drift ? command : null;
        } else if (enabled && !riding && command.type === "walkPad") {
          walkPad.current = command.x || command.z ? command : null;
        } else if (
          enabled &&
          !riding &&
          command.type === "touchCamera" &&
          controls
        ) {
          sinceDrag.current = 0;
          if (command.zoom)
            controls.dollyTo(
              controls.distance * Math.exp(-command.zoom * ZOOM_PER_PIXEL),
              false,
            );
          else
            controls.rotate(
              -command.dx * ROTATE_PER_PIXEL * controls.azimuthRotateSpeed,
              -command.dy * ROTATE_PER_PIXEL * controls.polarRotateSpeed,
              false,
            );
        }
      }),
    [bridge, controls, enabled, riding, sinceDrag],
  );
  useEffect(() => {
    if (riding || !enabled) walkPad.current = null;
  }, [riding, enabled]);
  return { walkPad, drivePad };
}
