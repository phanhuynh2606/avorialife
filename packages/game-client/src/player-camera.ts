import { drivingPreferences } from "./hanoi/drive-controls";
import type { PhotoSession, WalkView } from "./bridge";
import { CAR_BOUNDS, CAR_CAMERA, PLAYER_HEIGHT, type VehicleCode, type VehicleKind } from "@avoria/game-config";
import type { RefObject } from "react";
import CameraControlsImpl from "camera-controls";
import * as THREE from "three/webgpu";
import { VEHICLE_RIDER, type vehicleRiderSeat } from "./vehicles";

// Camera sau lưng: tâm ngang vai, cách 5,5 m, nhìn chếch xuống ~13° (gần ngang tầm mắt, thấy đường phía trước);
// mái nhà/cổng (userData.camBlock) chắn giữa thì camera tự kéo lại gần thay vì chui vào trong mái.
// recenter: tốc độ tự xoay về sau lưng (1/giây, chậm cho êm); idle: chờ bao lâu sau khi người chơi kéo xoay (giây)
const CAM_H = 1.6;
const AVATAR_CAMERA_MARGIN = 0.45;

export function isCameraTooCloseToAvatar(camera: THREE.PerspectiveCamera, feet: THREE.Vector3) {
  const { x, y, z } = camera.position;
  const height = THREE.MathUtils.clamp(y - feet.y, 0, PLAYER_HEIGHT);
  return Math.hypot(x - feet.x, y - feet.y - height, z - feet.z) < AVATAR_CAMERA_MARGIN + camera.near;
}
/**
 * Góc nhìn khi lái (phím V): 0 = thứ ba (sau lưng), 1 = thứ nhất (mắt người lái).
 * Thứ nhất: nhìn vào điểm cách mắt `dist` m phía trước nên camera nằm đúng ở mắt (đầu đã ẩn nên đặt mắt ngay chỗ đầu);
 * FOV rộng + chúc ~17° để thấy tay lái và hai tay ở mép dưới màn hình.
 */
const RIDE_VIEWS = [
  {
    first: false,
    fov: 40,
    dist: 6.5,
    polar: 1.33,
    height: CAM_H,
    ahead: 2,
    eyeZ: 0,
  },
  {
    first: true,
    fov: 66,
    bikeFov: 89,
    dist: 2.3,
    polar: Math.PI / 2 - 0.34,
    height: 1.47,
    carHeight: 1.32,
    ahead: 0,
    eyeZ: -0.13,
  },
] as const;
/** Sa hình xe máy: camera cao và chúc xuống để thấy bánh xe so với hai vạch và khúc cua kế tiếp. */
const COURSE_VIEW = { dist: 9.5, polar: 0.88, height: 0.6, ahead: 2.2 };
/** Màn hình dọc (điện thoại cầm đứng): góc ngang hẹp nên mở FOV dọc và lùi camera xe để vẫn thấy hai bên đường. */
const PORTRAIT = { fovAdd: 16, rideDist: 1.2 };

// Giữ nguyên CameraControls và chế độ lái trong lúc mượn camera để chụp.
export function beginPhoto(camera: THREE.PerspectiveCamera) {
  const position = camera.position.clone();
  const rotation = camera.quaternion.clone();
  const { fov, near } = camera;
  return () => {
    camera.position.copy(position);
    camera.quaternion.copy(rotation);
    camera.fov = fov;
    camera.near = near;
    camera.updateProjectionMatrix();
  };
}

export function framePhoto(camera: THREE.PerspectiveCamera, target: THREE.Vector3, yaw: number,
  photo: PhotoSession, car: boolean) {
  // Cùng một thao tác zoom cần chừa khoảng trống cho cả thân xe.
  const zoom = THREE.MathUtils.clamp(photo.radius, 1.6, 10);
  const radius = car ? THREE.MathUtils.mapLinear(zoom, 1.6, 10, 4, 10) : zoom;
  const elevation = THREE.MathUtils.clamp(photo.elevation, 0, 1.45);
  camera.position.setFromSphericalCoords(radius, Math.PI / 2 - elevation, yaw + photo.angle).add(target);
  camera.lookAt(target);
  const fov = camera.aspect < 1 ? 64 : 44;
  if (camera.fov !== fov || camera.near !== 0.1) {
    camera.fov = fov;
    camera.near = 0.1;
    camera.updateProjectionMatrix();
  }
}

export const CAM = {
  closeDistance: 3,
  height: CAM_H,
  distance: 5.5,
  polar: 1.35,
  recenter: 1.2,
  idle: 1.5,
};

const FORWARD_KEYS = new Set(["KeyW", "ArrowUp"]);
export const DRIVER_VIEW_READY = 0.995;

export const RIDE_VIEW_COUNT = RIDE_VIEWS.length;

const glassEye = new THREE.Vector3();
const glassTarget = new THREE.Vector3();
const blendEye = new THREE.Vector3();
const blendTarget = new THREE.Vector3();

interface PlayerCameraFrame {
  shake?: number;
  controls: CameraControlsImpl;
  camera: THREE.Camera;
  pos: THREE.Vector3;
  surfaceHeight: number;
  cameraSurfaceHeight: RefObject<number>;
  city: boolean;
  outdoor?: boolean;
  riding: boolean;
  activeVehicle: VehicleKind;
  /** Đang lái xe máy trong sân sa hình. */
  course?: boolean;
  carCode?: VehicleCode;
  riderSeat?: ReturnType<typeof vehicleRiderSeat>;
  carZoom?: number;
  windshield: THREE.Object3D | null;
  look?: { side: number; rear: boolean };
  yaw: number;
  speed: number;
  cameraRideSpeed: RefObject<number>;
  moved: boolean;
  held: ReadonlySet<string>;
  rideView: RefObject<number>;
  viewBlend: RefObject<number>;
  firstPersonRef: RefObject<boolean>;
  syncCam: RefObject<boolean>;
  sinceDrag: RefObject<number>;
  forwardFor: RefObject<number>;
  fovDeg?: number;
  walkView?: WalkView;
  reset?: boolean;
  dt: number;
}

export function updatePlayerCamera({
  shake = 0,
  controls,
  camera,
  pos,
  surfaceHeight,
  cameraSurfaceHeight,
  city,
  outdoor = city,
  riding,
  activeVehicle,
  course = false,
  carCode,
  riderSeat,
  carZoom = 1,
  windshield,
  look,
  yaw,
  speed,
  cameraRideSpeed,
  moved,
  held,
  rideView,
  viewBlend,
  firstPersonRef,
  syncCam,
  sinceDrag,
  forwardFor,
  fovDeg,
  walkView,
  reset = false,
  dt,
}: PlayerCameraFrame) {
  // Lái xe: nội suy đồng bộ tâm nhìn, góc ngẩng, khoảng cách, FOV và near-plane khi chuyển V để mượt và không cắt cụt cánh tay
  const ride = city && riding;
  // Lúc xuống xe, neo mắt biến mất trước khi nhân vật bắt đầu đi bộ.
  if (!ride && activeVehicle === "car" && firstPersonRef.current) reset = true;
  if (reset) {
    rideView.current = 0;
    viewBlend.current = 0;
    sinceDrag.current = Infinity;
    forwardFor.current = 0;
  }
  // The car stops at the obstacle immediately. Ease the change in chase framing.
  cameraRideSpeed.current = ride
    ? cameraRideSpeed.current +
      (Math.abs(speed) - cameraRideSpeed.current) * (1 - Math.exp(-8 * dt))
    : 0;
  const stable = ride && drivingPreferences().reduceMotion;
  const bounce = ride && !stable ? shake : 0;
  const sp = stable ? 0 : cameraRideSpeed.current;
  const targetFirst = !!ride && RIDE_VIEWS[rideView.current]!.first;
  // Ô tô kín: cắt thẳng vào/ra ghế lái, vì đường camera xuyên qua vỏ xe chỉ thấy cảnh trống không thấy xe.
  viewBlend.current = !ride
    ? 0
    : activeVehicle === "car"
      ? targetFirst ? 1 : 0
      : viewBlend.current +
        ((targetFirst ? 1 : 0) - viewBlend.current) * (1 - Math.exp(-8 * dt));
  const u = viewBlend.current;
  const v3 = course ? COURSE_VIEW : RIDE_VIEWS[0];
  const v1 = RIDE_VIEWS[1];
  firstPersonRef.current = !!ride && u > 0.55;
  // Ô tô nhìn qua kính chắn gió; xe hai bánh chúc xuống để thấy tay lái.
  const firstPolar = activeVehicle === "car" ? Math.PI / 2 - 0.225 : v1.polar;
  const fpDrop1 = v1.dist * Math.cos(firstPolar);
  const riderOffset = VEHICLE_RIDER[activeVehicle];
  const seat = activeVehicle !== "car" && riderSeat ? riderSeat : riderOffset;
  const ahead3 = v3.ahead + (course ? 0 : sp * 0.5);
  const ahead1 = v1.dist * Math.sin(firstPolar);
  const ahead = ride
    ? (v1.eyeZ + seat.z + ahead1) * u + (riderOffset.z + ahead3) * (1 - u)
    : 0;
  const bounds = activeVehicle === "car" ? CAR_BOUNDS[carCode ?? "car"] : undefined;
  // Dịch dọc trục nhìn để tăng tốc không đẩy đuôi xe ra khỏi khung.
  const extra = bounds ? (ahead3 - v3.ahead) / Math.sin(CAR_CAMERA.polar) : 0;
  const h3 = bounds
    ? bounds.height * CAR_CAMERA.targetHeightRatio -
      extra * Math.cos(CAR_CAMERA.polar) -
      Math.max(0, 1 - carZoom) * CAR_CAMERA.clearance
    : v3.height;
  const h1 = activeVehicle === "car"
    ? windshield?.position.y ?? v1.carHeight
    : seat.y + (riderSeat?.eyeHeight ?? v1.height);
  const targetY = ride
    ? (h3 + riderOffset.y) * (1 - u) + (h1 - fpDrop1) * u
    : CAM.height;
  const persp = camera as THREE.PerspectiveCamera;
  const portrait = persp.aspect < 1;
  // Cài đặt dùng góc ngang chuẩn 16:9; giữ khung hình dọc và góc riêng khi lái xe.
  const walkFov = fovDeg === undefined ? 40 : THREE.MathUtils.radToDeg(
    2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2) / (16 / 9)),
  );
  const driverFov = activeVehicle !== "car" ? v1.bikeFov : windshield ? 76 : v1.fov;
  const wantFov = (ride ? RIDE_VIEWS[0].fov + (driverFov - RIDE_VIEWS[0].fov) * u : walkFov) + (portrait ? PORTRAIT.fovAdd : 0);
  const wantNear = ride && u > 0.12 ? 0.05 : 0.35;
  if (
    Math.abs(persp.fov - wantFov) > 0.05 ||
    Math.abs(persp.near - wantNear) > 0.01
  ) {
    if (Math.abs(persp.fov - wantFov) > 0.05)
      persp.fov += (wantFov - persp.fov) * Math.min(1, dt * 6);
    persp.near = wantNear;
    persp.updateProjectionMatrix();
  }
  // Làm êm nhịp lên xuống vỉa hè, vẫn bám ngay vị trí dịch chuyển từ server.
  const previousHeight = cameraSurfaceHeight.current;
  const heightDelta = surfaceHeight - previousHeight;
  cameraSurfaceHeight.current =
    syncCam.current || Math.abs(heightDelta) < 0.001
      ? surfaceHeight
      : previousHeight + heightDelta * (1 - Math.exp((stable ? -5 : -12) * dt));
  if (ride && windshield && u > 0) {
    const rear = targetFirst && look?.rear;
    windshield.rotation.y = THREE.MathUtils.damp(windshield.rotation.y, targetFirst ? (look?.side ?? 0) * 1.1 : 0, stable ? 5 : 9, dt);
    if (rear) {
      // Position behind the boot so opaque seat backs cannot block reversing.
      windshield.parent!.localToWorld(glassEye.set(0, h1, -2.6));
      windshield.parent!.localToWorld(glassTarget.set(0, h1 - fpDrop1, -2.6 - ahead1));
    } else {
      windshield.getWorldPosition(glassEye);
      windshield.localToWorld(glassTarget.set(0, -fpDrop1, ahead1));
    }
    if (stable) {
      const offset = THREE.MathUtils.clamp(cameraSurfaceHeight.current - surfaceHeight, -0.06, 0.06);
      glassEye.y += offset;
      glassTarget.y += offset;
    }
    glassEye.y += bounce;
    glassTarget.y += bounce;
    if (u >= DRIVER_VIEW_READY) {
      controls.setLookAt(glassEye.x, glassEye.y, glassEye.z, glassTarget.x, glassTarget.y, glassTarget.z, false);
      controls.update(0);
      return;
    }
  }
  // tâm camera bám nhân vật (không xoay); nội suy sẵn qua u nên chuyển góc nhìn không nhảy khựng
  const moveTarget = moved || ride || syncCam.current || reset || cameraSurfaceHeight.current !== previousHeight;
  if (moveTarget) {
    syncCam.current = false;
    // In first person, keep the camera at the rider's eye as the vehicle changes height.
    controls.moveTo(
      pos.x + Math.sin(yaw) * ahead,
      targetY + cameraSurfaceHeight.current * (1 - u) + surfaceHeight * u + bounce,
      pos.z + Math.cos(yaw) * ahead,
      false,
    );
  }
  // người chơi kéo xoay: tính thời gian rảnh tay để chưa tự xoay về
  if (controls.currentAction !== CameraControlsImpl.ACTION.NONE)
    sinceDrag.current = 0;
  else sinceDrag.current += dt;
  // chỉ tự về sau lưng khi đang đi thẳng bằng W (không khi đi ngang/lùi — tránh vòng xoay) và đã rảnh tay một lúc
  const onlyForward =
    held.size > 0 && [...held].every((k) => FORWARD_KEYS.has(k));
  // phải giữ riêng W đủ lâu (nhân vật đã quay mặt xong theo hướng camera) mới tự xoay: đổi từ đi ngang sang W
  // không làm camera xoay theo yaw còn đang quay dở (rẽ lệch ngoài ý muốn)
  forwardFor.current = onlyForward ? forwardFor.current + dt : 0;
  // Khi lái xe: chase-cam luôn bám mượt sau đuôi xe & giữ góc nhìn cố định thoáng mặt đường
  const recenter = forwardFor.current > CAM.idle && moved && sinceDrag.current > CAM.idle;
  if (ride) {
    const behind = yaw + Math.PI;
    const az = controls.azimuthAngle;
    const diff = Math.atan2(Math.sin(behind - az), Math.cos(behind - az));
    // camera thấp sau đuôi xe (~15° chúc xuống) để thấy mặt đường phía trước
    const chasePolar = bounds ? CAR_CAMERA.polar : v3.polar;
    const wantPolar = chasePolar + (firstPolar - chasePolar) * u;
    controls.rotateTo(
      reset ? behind : az + diff * Math.min(1, dt * 6),
      controls.polarAngle +
        (wantPolar - controls.polarAngle) * (reset ? 1 : Math.min(1, dt * 6)),
      false,
    );
    // điểm nhìn đã dời ra trước đầu xe `ahead3` m: lùi camera thêm đúng bấy nhiêu khi ở góc nhìn thứ 3
    const distance = bounds
      ? bounds.rear + (CAR_CAMERA.clearance + bounds.height * CAR_CAMERA.distancePerHeight) * carZoom
      : v3.dist;
    const dist3 = distance + (bounds ? v3.ahead + extra : ahead3);
    const wantDist = dist3 * (portrait ? PORTRAIT.rideDist : 1) * (1 - u) + v1.dist * u;
    if (reset || Math.abs(controls.distance - wantDist) > 0.02) {
      controls.dollyTo(
        reset ? wantDist : controls.distance +
          (wantDist - controls.distance) * Math.min(1, dt * 8),
        false,
      );
    }
  } else if (reset) {
    controls.rotateTo(yaw + Math.PI, CAM.polar, false);
    controls.dollyTo(walkView === "close" ? CAM.closeDistance : CAM.distance, false);
  } else if (recenter) {
    const behind = yaw + Math.PI;
    const az = controls.azimuthAngle;
    const diff = Math.atan2(Math.sin(behind - az), Math.cos(behind - az));
    controls.rotateTo(
      az + diff * Math.min(1, dt * CAM.recenter),
      controls.polarAngle,
      false,
    );
  }
  // CameraControls chạy trước PlayerController. Áp dụng pose mới ngay trước khi dò tường.
  if (ride || (outdoor && (moveTarget || recenter))) {
    if (windshield && u > 0) {
      controls.getPosition(blendEye).lerp(glassEye, u);
      controls.getTarget(blendTarget).lerp(glassTarget, u);
      controls.setLookAt(blendEye.x, blendEye.y, blendEye.z, blendTarget.x, blendTarget.y, blendTarget.z, false);
    }
    controls.update(0);
  }
}
