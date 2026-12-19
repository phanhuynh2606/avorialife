import { CAR_BOUNDS, CAR_CAMERA, VEHICLES } from "@avoria/game-config";
import CameraControls from "camera-controls";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";
import { expect, it, vi } from "vitest";
import { vehicleGrip, vehicleRiderSeat } from "../src/vehicles";
import { createCameraCollision } from "../src/hooks/use-camera-colliders";
import { beginPhoto, framePhoto, CAM, isCameraTooCloseToAvatar, updatePlayerCamera } from "../src/player-camera";

it("bounds photo orbits and restores the previous view and lens", () => {
  const camera = new THREE.PerspectiveCamera(76, 1, 0.035, 100);
  camera.position.set(3, 4, 5);
  camera.lookAt(1, 2, 0);
  const before = camera.clone();
  const restore = beginPhoto(camera);
  const target = new THREE.Vector3(8, 1, 9);
  const photo = { angle: 0, elevation: 0, radius: 100, hideNames: true, cancel: vi.fn() };
  framePhoto(camera, target, Math.PI / 2, photo, false);
  expect(camera.position.distanceTo(target)).toBeCloseTo(10);
  expect(camera.position.x).toBeCloseTo(18);
  framePhoto(camera, target, 0, { ...photo, radius: -1 }, true);
  expect(camera.position.distanceTo(target)).toBeCloseTo(4);
  restore();
  expect(camera.position).toEqual(before.position);
  expect(camera.quaternion.equals(before.quaternion)).toBe(true);
  expect(camera.projectionMatrix).toEqual(before.projectionMatrix);
});

it("eases the camera over a curb while walking and settles after the player stops", () => {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.35, 100);
  const moveTo = vi.fn<CameraControls["moveTo"]>();
  const controls = {
    moveTo,
    update: vi.fn(),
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
    windshield: null,
    activeVehicle: "bicycle" as const,
    yaw: 0,
    speed: 0,
    cameraRideSpeed: { current: 0 },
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

function drivingCamera() {
  const moveTo = vi.fn<CameraControls["moveTo"]>();
  const controls = {
    moveTo,
    rotateTo: vi.fn(),
    dollyTo: vi.fn(),
    update: vi.fn(),
    currentAction: CameraControls.ACTION.NONE,
    azimuthAngle: 0,
    polarAngle: 1,
    distance: 6,
  } as unknown as CameraControls;
  const camera = new THREE.PerspectiveCamera(40);
  const frame: Parameters<typeof updatePlayerCamera>[0] = {
    controls,
    camera,
    pos: new THREE.Vector3(),
    surfaceHeight: 0.04,
    cameraSurfaceHeight: { current: 0.04 },
    city: true,
    riding: true,
    windshield: null,
    activeVehicle: "car",
    yaw: 0,
    speed: 10,
    cameraRideSpeed: { current: 10 },
    moved: false,
    held: new Set(),
    rideView: { current: 0 },
    viewBlend: { current: 0 },
    firstPersonRef: { current: false },
    syncCam: { current: false },
    sinceDrag: { current: 0 },
    forwardFor: { current: 0 },
    dt: 1 / 60,
  };
  return { frame, camera, moveTo };
}

it("keeps the adventure bike cluster below the road and both grips in frame", () => {
  const { frame, camera, moveTo } = drivingCamera();
  frame.activeVehicle = "motorbike";
  frame.riderSeat = vehicleRiderSeat("adventure");
  frame.rideView.current = frame.viewBlend.current = 1;
  vi.mocked(frame.controls.rotateTo).mockImplementation(async (_, polar) => {
    frame.controls.polarAngle = polar;
  });
  camera.aspect = 1.6;
  for (let i = 0; i < 100; i++) updatePlayerCamera(frame);
  const [x, y, z] = moveTo.mock.lastCall!;
  const target = new THREE.Vector3(x, y, z);
  const polar = vi.mocked(frame.controls.rotateTo).mock.lastCall![1];
  const distance = vi.mocked(frame.controls.dollyTo).mock.lastCall![0];
  const eye = target.clone().add(new THREE.Vector3(0, Math.cos(polar), -Math.sin(polar)).multiplyScalar(distance));
  expect(eye.y - frame.surfaceHeight).toBeGreaterThan(1.55);
  camera.position.copy(eye);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  for (const side of [-1, 1] as const) {
    const grip = vehicleGrip("adventure", side, 0, 0, new THREE.Vector3());
    grip.y += frame.surfaceHeight;
    grip.project(camera);
    expect(Math.max(Math.abs(grip.x), Math.abs(grip.y), Math.abs(grip.z))).toBeLessThan(1);
  }
});

it("frames tall cars higher and farther, keeping the rear in view at speed", () => {
  const measure = (carCode: string, carZoom = 1, speed = 0) => {
    const { frame, moveTo } = drivingCamera();
    const dolly = vi.fn<CameraControls["dollyTo"]>();
    frame.controls.dollyTo = dolly;
    frame.cameraRideSpeed.current = speed;
    updatePlayerCamera({ ...frame, carCode, carZoom, speed, reset: true });
    const distance = dolly.mock.lastCall![0];
    const [, y, z] = moveTo.mock.lastCall!;
    return {
      height: y + distance * Math.cos(CAR_CAMERA.polar),
      behind: distance * Math.sin(CAR_CAMERA.polar) - z,
    };
  };
  const low = measure("supercar");
  for (const code of ["suv", "jeep", "fullsize_suv"]) {
    const tall = measure(code);
    expect(tall.height).toBeGreaterThan(low.height);
    expect(tall.behind).toBeGreaterThan(low.behind);
  }
  for (const [code, vehicle] of Object.entries(VEHICLES)) {
    if (vehicle.kind !== "car") continue;
    const near = measure(code, CAR_CAMERA.minZoom, vehicle.speed);
    const far = measure(code, CAR_CAMERA.maxZoom, vehicle.speed);
    expect(far.behind).toBeGreaterThan(near.behind);
    const bottomAngle = Math.atan2(near.height, near.behind - CAR_BOUNDS[code]!.rear);
    expect(bottomAngle).toBeLessThan(Math.PI / 2 - CAR_CAMERA.polar + THREE.MathUtils.degToRad(20));
  }
});

it("ignores car zoom on two wheels and in the driver's seat", () => {
  const { frame } = drivingCamera();
  const dolly = vi.fn<CameraControls["dollyTo"]>();
  frame.controls.dollyTo = dolly;
  for (const activeVehicle of ["motorbike", "bicycle", "car"] as const) {
    frame.activeVehicle = activeVehicle;
    frame.rideView.current = frame.viewBlend.current = activeVehicle === "car" ? 1 : 0;
    updatePlayerCamera({ ...frame, carZoom: CAR_CAMERA.minZoom });
    const near = dolly.mock.lastCall;
    updatePlayerCamera({ ...frame, carZoom: CAR_CAMERA.maxZoom });
    expect(dolly.mock.lastCall).toEqual(near);
  }
});

it("eases the camera look-ahead when a collision stops a car immediately", () => {
  const { frame, moveTo } = drivingCamera();
  updatePlayerCamera(frame);
  const before = moveTo.mock.lastCall![2];
  frame.speed = 0;
  updatePlayerCamera(frame);
  expect(before - moveTo.mock.lastCall![2]).toBeGreaterThan(0);
  expect(before - moveTo.mock.lastCall![2]).toBeLessThan(1);
  for (let i = 0; i < 60; i++) updatePlayerCamera(frame);
  expect(before - moveTo.mock.lastCall![2]).toBeCloseTo(5);
});

it("changes driving FOV with the view, independently of speed", () => {
  const { frame, camera } = drivingCamera();
  frame.speed = 13;
  for (let i = 0; i < 60; i++) updatePlayerCamera(frame);
  expect(camera.fov).toBe(40);

  frame.rideView.current = 1;
  updatePlayerCamera(frame);
  expect(camera.fov).toBeGreaterThan(40);
  expect(camera.fov).toBeLessThan(66);
  for (let i = 0; i < 120; i++) updatePlayerCamera(frame);
  expect(camera.fov).toBeCloseTo(66, 1);
});

it("eases curb height in chase view and tracks it immediately at the rider's eye", () => {
  const { frame, moveTo } = drivingCamera();
  updatePlayerCamera(frame);
  const before = moveTo.mock.lastCall![1];
  frame.surfaceHeight = 0.18;
  updatePlayerCamera(frame);
  expect(moveTo.mock.lastCall![1] - before).toBeGreaterThan(0);
  expect(moveTo.mock.lastCall![1] - before).toBeLessThan(0.14);

  frame.syncCam.current = true;
  updatePlayerCamera(frame);
  expect(moveTo.mock.lastCall![1] - before).toBeCloseTo(0.14);

  frame.rideView.current = 1;
  frame.viewBlend.current = 1;
  updatePlayerCamera(frame);
  const firstPersonHeight = moveTo.mock.lastCall![1];
  frame.surfaceHeight = 0.04;
  updatePlayerCamera(frame);
  expect(firstPersonHeight - moveTo.mock.lastCall![1]).toBeCloseTo(0.14);
});

it("locks the driver's eye to the moving windshield when turning and reversing", () => {
  const { frame } = drivingCamera();
  const pose = new THREE.Group();
  const mount = new THREE.Object3D();
  pose.add(mount);
  mount.position.set(0.39, 1.02, 0.715);
  frame.windshield = mount;
  frame.controls.setLookAt = vi.fn();
  frame.rideView.current = frame.viewBlend.current = 1;
  for (const heading of [0, Math.PI / 2, Math.PI]) {
    pose.position.set(12, 0.18, -3);
    pose.rotation.y = heading;
    frame.speed = -4;
    updatePlayerCamera(frame);
    const eye = mount.getWorldPosition(new THREE.Vector3());
    const target = mount.localToWorld(new THREE.Vector3(0, -2.3 * Math.sin(0.225), 2.3 * Math.cos(0.225)));
    expect(frame.controls.setLookAt).toHaveBeenLastCalledWith(...eye.toArray(), ...target.toArray().map(v => expect.closeTo(v, 8)), false);
  }
});

it("looks to either side and behind the car without moving the driver mount", () => {
  const { frame } = drivingCamera();
  const mount = new THREE.Object3D();
  new THREE.Group().add(mount);
  mount.position.set(0.33, 1.29, -0.365);
  frame.windshield = mount;
  const aim = vi.fn();
  frame.controls.setLookAt = aim;
  frame.rideView.current = frame.viewBlend.current = 1;
  for (const side of [1, -1, 0]) {
    for (let i = 0; i < 90; i++) updatePlayerCamera({ ...frame, look: { side, rear: false } });
    expect(mount.rotation.y).toBeCloseTo(1.1 * side);
  }
  updatePlayerCamera({ ...frame, look: { side: 0, rear: true } });
  expect(aim.mock.lastCall![5]).toBeLessThan(aim.mock.lastCall![2]);
  expect(mount.position.toArray()).toEqual([0.33, 1.29, -0.365]);
});

it("leaves the cabin when dismounting even without walking input", () => {
  const {frame} = drivingCamera();
  frame.rideView.current = frame.viewBlend.current = 1;
  frame.firstPersonRef.current = true;
  updatePlayerCamera({...frame, riding:false, moved:false});
  expect(frame.rideView.current).toBe(0);
  expect(frame.firstPersonRef.current).toBe(false);
  expect(frame.controls.dollyTo).toHaveBeenCalledWith(CAM.distance, false);
});

it("resets the cabin camera directly behind the vehicle", () => {
  const { frame } = drivingCamera();
  frame.rideView.current = frame.viewBlend.current = 1;
  frame.yaw = Math.PI / 2;
  updatePlayerCamera({ ...frame, reset: true });
  expect(frame.controls.rotateTo).toHaveBeenLastCalledWith(3 * Math.PI / 2, expect.closeTo(1.3), false);
  expect(frame.controls.dollyTo).toHaveBeenCalled();
  expect(frame.firstPersonRef.current).toBe(false);
});

it("shortens the camera at the nearest wall and eases back after the path clears", () => {
  const scene = new THREE.Scene();
  const blocker = (x: number, z: number, width = 8) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 4, 1), new THREE.MeshBasicMaterial());
    mesh.position.set(x, 1.6, z);
    mesh.userData.camBlock = true;
    scene.add(mesh);
    return mesh;
  };
  const wall = blocker(0, -3);
  const far = blocker(30, -3);
  const farRaycast = vi.spyOn(far, "raycast");
  const collision = createCameraCollision();
  collision.refresh(scene);
  const origin = new THREE.Vector3(0, 1.6, 0);
  const target = new THREE.Vector3(0, 1.6, 2);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.35);
  const update = () => {
    camera.position.set(0, 1.6, -6);
    camera.lookAt(target);
    collision.clip(camera, origin, target, 1 / 60);
  };

  update();
  const blockedZ = camera.position.z;
  expect(blockedZ).toBeCloseTo(-2.45);
  expect(farRaycast).not.toHaveBeenCalled();
  scene.remove(wall);
  collision.refresh(scene);
  update();
  expect(camera.position.z).toBeLessThan(blockedZ);
  expect(camera.position.z).toBeGreaterThan(-6);
  for (let i = 0; i < 90; i++) update();
  expect(camera.position.z).toBe(-6);

  blocker(0.11, -5.8, 0.1);
  collision.refresh(scene);
  update();
  expect(camera.position.z).toBeGreaterThan(-5.3);
});

it("hides the walking avatar under a low roof until the camera pulls back", () => {
  const scene = new THREE.Scene();
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 4), new THREE.MeshBasicMaterial());
  roof.position.y = 2.1;
  roof.userData.camBlock = true;
  scene.add(roof);
  const collision = createCameraCollision();
  collision.refresh(scene);
  const feet = new THREE.Vector3();
  const origin = new THREE.Vector3(0, CAM.height, 0);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.35);
  const update = () => {
    camera.position.set(0, 5, -2);
    camera.lookAt(origin);
    collision.clip(camera, origin, origin, 1 / 60);
  };
  update();
  expect(camera.position.y).toBeLessThan(2);
  expect(isCameraTooCloseToAvatar(camera, feet)).toBe(true);

  scene.remove(roof);
  collision.refresh(scene);
  for (let i = 0; i < 90; i++) update();
  expect(isCameraTooCloseToAvatar(camera, feet)).toBe(false);
});

it("keeps the camera outside the opening of a tube house even before its render slot activates", () => {
  const scene = new THREE.Scene();
  const geometry = mergeGeometries([
    new THREE.BoxGeometry(1, 4, 1).translate(-1.5, 0, -0.5),
    new THREE.BoxGeometry(1, 4, 1).translate(1.5, 0, -0.5),
  ]);
  const batch = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), 2);
  batch.position.set(10, 0, 10);
  const far = new THREE.Matrix4().makeTranslation(60, 2, -3);
  const near = new THREE.Matrix4().makeTranslation(0, 2, -2.5);
  batch.setMatrixAt(0, far);
  batch.count = 1;
  batch.userData = { camBlock: true, camBlockPoses: [far, near] };
  scene.add(batch);

  const origin = new THREE.Vector3(10, 1.6, 10);
  const camera = new THREE.PerspectiveCamera(40);
  camera.position.set(10, 1.6, 4);
  camera.lookAt(origin);
  const collision = createCameraCollision();
  collision.refresh(scene);
  collision.clip(camera, origin, origin, 1 / 60);
  expect(camera.position.z).toBeCloseTo(7.55);
});

it("clips a Hanoi building footprint without filling in its recessed corner", () => {
  const scene = new THREE.Scene();
  const buildings = new THREE.Group();
  buildings.position.set(10, 0, 20);
  buildings.userData.cameraFootprints = [{
    outline: [
      { x: -3, y: -4 }, { x: 3, y: -4 }, { x: 3, y: -3 },
      { x: -1, y: -3 }, { x: -1, y: -1 }, { x: -3, y: -1 }, { x: -3, y: -4 },
    ],
    bottom: 0,
    top: 4,
  }];
  scene.add(buildings);
  const collision = createCameraCollision();
  collision.refresh(scene);
  const camera = new THREE.PerspectiveCamera(40);
  const origin = new THREE.Vector3(10, 1.6, 20);
  const cast = (eye: THREE.Vector3) => {
    collision.reset();
    camera.position.copy(eye);
    camera.lookAt(origin);
    collision.clip(camera, origin, origin, 1 / 60);
  };
  cast(new THREE.Vector3(10, 1.6, 18));
  expect(camera.position.z).toBe(18);
  cast(new THREE.Vector3(10, 1.6, 15));
  expect(camera.position.z).toBeCloseTo(17.05);
  cast(new THREE.Vector3(10, 6, 20));
  expect(camera.position.y).toBe(6);
});

it("applies the selected walking FOV and keeps the driving composition", () => {
  const { frame, camera } = drivingCamera();
  frame.riding = false;
  frame.fovDeg = 70;
  for (let i = 0; i < 90; i++) updatePlayerCamera(frame);
  const narrow = camera.fov;
  frame.fovDeg = 95;
  for (let i = 0; i < 90; i++) updatePlayerCamera(frame);
  expect(camera.fov).toBeGreaterThan(narrow + 15);

  frame.riding = true;
  for (let i = 0; i < 90; i++) updatePlayerCamera(frame);
  expect(camera.fov).toBeCloseTo(40, 1);
});
