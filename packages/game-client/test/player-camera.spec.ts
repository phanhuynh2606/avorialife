import CameraControls from "camera-controls";
import * as THREE from "three/webgpu";
import { expect, it, vi } from "vitest";
import { CAM, updatePlayerCamera } from "../src/player-camera";

it("eases the camera over a curb while walking and settles after the player stops", () => {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.35, 100);
  const moveTo = vi.fn<CameraControls["moveTo"]>();
  const controls = {
    moveTo,
    currentAction: CameraControls.ACTION.NONE,
  } as CameraControls;
  const frame = {
    controls,
    camera,
    pos: new THREE.Vector3(10, 0, 20),
    surfaceHeight: 0.18,
    cameraSurfaceHeight: { current: 0.04 },
    city: true,
    riding: false,
    activeVehicle: "bicycle" as const,
    yaw: 0,
    speed: 0,
    moved: true,
    held: new Set<string>(),
    rideView: { current: 0 },
    viewBlend: { current: 0 },
    firstPersonRef: { current: false },
    syncCam: { current: false },
    sinceDrag: { current: 0 },
    forwardFor: { current: 0 },
    dt: 1 / 60,
  };

  updatePlayerCamera(frame);
  expect(frame.cameraSurfaceHeight.current).toBeGreaterThan(0.04);
  expect(frame.cameraSurfaceHeight.current).toBeLessThan(0.18);
  expect(moveTo).toHaveBeenLastCalledWith(
    10,
    CAM.height + frame.cameraSurfaceHeight.current,
    20,
    false,
  );

  frame.moved = false;
  for (let i = 0; i < 30; i++) updatePlayerCamera(frame);
  expect(moveTo).toHaveBeenLastCalledWith(10, CAM.height + 0.18, 20, false);

  frame.surfaceHeight = 0.04;
  frame.syncCam.current = true;
  updatePlayerCamera(frame);
  expect(moveTo).toHaveBeenLastCalledWith(10, CAM.height + 0.04, 20, false);
  expect(frame.syncCam.current).toBe(false);
});
