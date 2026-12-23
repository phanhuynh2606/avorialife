import {
  Component,
  Suspense,
  memo,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three/webgpu";
import {
  VEHICLES, PAINT_COLORS, type VehiclePaint,
  type VehicleCode,
  type VehicleKind,
} from "@avoria/game-config";
import { useDispose } from "./hooks/use-dispose";
import { usePrecompiled, waitForSceneCompiles } from "./hooks/use-precompiled";
import { paintMaterial, retainPaint } from "./vehicles/paint";
import { separateCarBody } from "./vehicles/body-lean";
import { RearMirrors } from "./vehicles/RearMirrors";
import { VehicleEffects, CarDetails, RIMS_URL, type CarDetailProps } from "./vehicles/CarDetails";
import { DriverCabin, type CabinStyle } from "./vehicles/DriverCabin";
import type { DriverWheel } from "./vehicles/DriverArms";
import { VehiclePlate, type PlateMount } from "./vehicles/VehiclePlate";
import { VehicleLights, type VehicleLampPositions } from "./VehicleLights";

export { paintMaterial, retainPaint };

/** Chỗ đặt nhân vật (động tác ngồi "driving", hông cao ~0,92 m): y nâng/hạ, z dời ra sau lên yên. */
// hạ 5 cm so với bản đầu để mông ngồi lún vào yên thay vì lơ lửng trên yên
// Standing anchor in the baked car_enter/car_exit clips, authored on the Hatchback.
export const CAR_CLIP_STAND = [1.32, -0.64] as const;

export const VEHICLE_RIDER: Record<VehicleKind, { y: number; z: number }> = {
  bicycle: { y: 0.02, z: -0.18 },
  ebike: { y: 0.08, z: -0.195 },
  motorbike: { y: 0.03, z: -0.09 },
  car: { y: 0.03, z: -0.28 },
};

/**
 * Xe dựng từ Meshy (đã tách bánh, nén meshopt + WebP): node `wheel_*` quay quanh trục X theo tốc độ.
 * logo: vị trí/độ nghiêng huy hiệu A trên yếm trước.
 */
const MODELS: Record<
  VehicleCode,
  {
    url: string;
    wheelRadius: number;
    /** Tâm màn hình km/h sau vành vô-lăng, tính từ mặt đường. */
    speedometer?: [number, number, number];
    /** Measured on the bumper centre strip after grounding the GLB. */
    plateMount?: PlateMount;
    exhaust?: [number, number, number];
    rimScale?: number;
    /** Tâm đèn đo trên GLB sau khi lấy đáy bánh làm y=0, +Z hướng về đầu xe. */
    lamps: VehicleLampPositions;
    logo?: { pos: [number, number, number]; tilt: number; size: number };
    /** node `steer` (tay lái + phuộc + chắn bùn + bánh trước) xoay quanh trục cổ lái này */
    steeringLamp?: boolean;
    steerAxis?: [number, number, number];
    /** Ô tô mui trần: hiện người ngồi ở ghế lái [x, y, z] (toạ độ xe, +z = đầu xe, +x = bên trái). */
    openSeat?: readonly [number, number, number];
    /** Vô-lăng ô tô mui trần [tâm x, bán kính r, y, z] để IK 2 tay nắm đúng vành vô-lăng. */
    wheelGrip?: readonly [number, number, number, number];
    /** Ô tô đã tách node `door_driver` và có clip car_enter/car_exit: chỗ đứng cạnh cửa lái [x, z] theo toạ độ xe. */
    driverDoor?: {
      stand: readonly [number, number];
      seatShift?: readonly [number, number, number];
      entryClose?: readonly [number, number];
      openDegrees?: number;
      keepWristClear?: boolean;
    };
    driverWheel?: DriverWheel;
    /** Tỉ lệ khoang quanh trục vô-lăng theo bề ngang, chiều cao và khoảng mắt. */
    cabin?: CabinStyle;
    cabinPaint?: string;
    /** Điểm mắt trong cabin, đầu xe hướng +Z. */
    windshield?: [number, number, number];
  }
> = {
  motorbike: {
    lamps: { front: [0, 0.968, 0.531], rear: [0, 0.643, -0.936] },
    url: "/models/vehicles/moto_classic.glb",
    plateMount: [[0, 0.54, -0.934]],
    wheelRadius: 0.282,
    logo: { pos: [0, 0.78, 0.512], tilt: -0.45, size: 0.05 },
    // cổ lái nghiêng 24° về sau (đo từ phuộc trên mô hình, scripts/vehicle-split-wheels + tách cụm lái)
    steeringLamp: true,
    steerAxis: [0, 0.915, -0.403],
  },
  // Sketchfab CC-BY-4.0 (ghi công trong Cài đặt), sửa cỡ 0.84x + tay lái + bàn đạp + cổ phốt bằng Blender 5.3
  bicycle: {
    url: "/models/vehicles/bicycle.glb",
    wheelRadius: 0.2856,
    steeringLamp: true,
    steerAxis: [0, 0.9608, -0.2773],
    lamps: { front: [0, 0.789, 0.224], rear: [0, 0.51, -0.658] },
  },
  ebike: {
    url: "/models/vehicles/ebike.glb",
    plateMount: [[0, 0.48, -0.893]],
    wheelRadius: 0.271,
    steeringLamp: true,
    steerAxis: [0, 0.976, -0.217],
    lamps: { front: [0, 0.758, 0.53], rear: [0, 0.588, -0.74] },
  },
  // Mẫu xe thêm 2026-11-24 (Assest/xe_co/chot, đúng mét, đầu xe +z)
  // bánh tách thành node wheel_* bằng Blender (tâm trục, quay quanh X); wheelRadius đo từ file
  scooter_ev: {
    url: "/models/vehicles/scooter_ev.glb",
    plateMount: [[0, 0.54, -0.896]],
    wheelRadius: 0.268,
    steerAxis: [0, 0.915, -0.403],
    lamps: { front: [0, 0.891, 0.582], rear: [0, 0.66, -0.826] },
  },
  supercar_ev: {
    url: "/models/vehicles/supercar_ev.glb",
    plateMount: [
      [0, 0.41, -2.336],
      [0, 0.42, 2.29],
    ],
    wheelRadius: 0.358,
    driverDoor: { stand: [1.43, -0.48], seatShift: [0.015, 0.03, 0.1] },
    cabin: { family: "falco", scale: [1, 1, 1], leather: "#252932", trim: "#9faab5", stitch: "#64dadc" },
    speedometer: [0.345, 0.836, 0.424],
    driverWheel: { center: [0.345, 0.805, 0.296], radius: 0.168, tilt: 0.233 },
    windshield: [0.345, 1.105, -0.219],
    lamps: { front: [0.597, 0.652, 1.98], rear: [0.519, 0.681, -2.32] },
  },
  adventure: {
    url: "/models/vehicles/adventure.glb",
    plateMount: [[0, 0.676, -1.06], undefined, 0.48],
    wheelRadius: 0.32,
    lamps: { front: [0, 0.916, 0.733], rear: [0, 0.905, -0.922] },
  },
  // cửa lái tách bằng scripts/split-hatchback-driver-door.py, clip dựng theo xe này (scripts/build-car-transitions.py)
  car: {
    url: "/models/vehicles/car_hatchback.glb",
    plateMount: [
      [0, 0.356, -2.006],
      [0, 0.366, 2.012],
    ],
    wheelRadius: 0.31,
    driverDoor: { stand: CAR_CLIP_STAND },
    speedometer: [0.33, 1.06, 0.17],
    driverWheel: { center: [0.33, 1, 0.066], radius: 0.15, tilt: 0.242 },
    cabin: { family: "corsa", scale: [0.95, 0.9, 0.9], leather: "#303944", trim: "#a1acb5", stitch: "#e4b063" },
    windshield: [0.33, 1.29, -0.365],
    lamps: { front: [0.511, 0.57, 1.987], rear: [0.541, 0.54, -2.005] },
  },
  jeep: {
    url: "/models/vehicles/jeep.glb",
    exhaust: [0.49, 0.48, -1.81],
    plateMount: [
      [-0.663, 0.671, -1.723],
      [0, 0.644, 2.328],
    ],
    wheelRadius: 0.46,
    driverDoor: { stand: [1.41, -0.61], seatShift: [0, 0.176, -0.024] },
    speedometer: [0.33, 1.236, 0.15],
    driverWheel: { center: [0.33, 1.176, 0.046], radius: 0.15, tilt: 0.242 },
    cabin: { family: "corsa", scale: [0.95, 1, 0.9], leather: "#555958", trim: "#373c39", stitch: "#b9ad85" },
    windshield: [0.33, 1.49, -0.38],
    lamps: { front: [0.642, 1.007, 2.337], rear: [0.692, 1.007, -1.741] },
  },
  muscle: {
    url: "/models/vehicles/muscle.glb",
    exhaust: [0.463, 0.195, -2.24],
    plateMount: [
      [0, 0.344, -2.197],
      [0, 0.36, 2.222],
    ],
    wheelRadius: 0.323,
    driverDoor: { stand: [1.38, -0.52], seatShift: [0, 0.05, -0.02] },
    cabin: { family: "strale", scale: [1, 1, 1], leather: "#442b25", trim: "#84462a", stitch: "#edbd78" },
    speedometer: [0.345, 0.837, 0.47],
    driverWheel: { center: [0.345, 0.803, 0.318], radius: 0.178, tilt: 0.321 },
    windshield: [0.345, 1.105, -0.219],
    lamps: { front: [0.602, 0.775, 1.845], rear: [0.6, 0.668, -2.19] },
  },
  sedan_ev: {
    url: "/models/vehicles/sedan_ev.glb",
    exhaust: [0.5, 0.38, -2.54],
    rimScale: 1.13, // Mâm vẽ trên atlas của Sedan chiếm gần 82% bán kính lốp.
    plateMount: [
      [0, 0.768, -2.47],
      [0, 0.466, 2.49],
    ],
    wheelRadius: 0.35,
    driverDoor: { stand: [1.41, -0.28], seatShift: [0, 0.026, 0.185] },
    speedometer: [0.33, 0.924, 0.3],
    cabinPaint: "#ee2422",
    driverWheel: { center: [0.33, 0.864, 0.196], radius: 0.15, tilt: 0.242 },
    cabin: { family: "corsa", scale: [0.95, 1, 0.92], leather: "#c6bcae", trim: "#121419", stitch: "#b27c4d" },
    windshield: [0.33, 1.185, -0.235],
    lamps: { front: [0.63, 0.699, 2.176], rear: [0.597, 0.898, -2.317] },
  },
  fullsize_suv: {
    url: "/models/vehicles/fullsize-suv.glb",
    exhaust: [0.49, 0.38, -2.30],
    plateMount: [
      [0, 0.85, -2.245],
      [0, 0.51, 2.316],
    ],
    wheelRadius: 0.376,
    driverDoor: { stand: [1.39, -0.3], seatShift: [0, 0.085, 0.185] },
    speedometer: [0.33, 1.138, 0.32],
    cabinPaint: "#b6c1c7",
    driverWheel: { center: [0.33, 1.078, 0.204], radius: 0.15, tilt: 0.242 },
    cabin: { family: "corsa", scale: [0.95, 0.96, 0.88], leather: "#824b31", trim: "#432820", stitch: "#f5cca0" },
    windshield: [0.33, 1.37, -0.18],
    lamps: { front: [0.654, 0.929, 2.082], rear: [0.654, 0.913, -2.207] },
  },
  suv: {
    url: "/models/vehicles/suv.glb",
    exhaust: [0.45, 0.43, -2.08],
    plateMount: [
      [0, 0.568, -2.012],
      [0, 0.733, 2.358],
    ],
    wheelRadius: 0.41,
    driverDoor: { stand: [1.36, -0.32], seatShift: [0, 0.111, 0.212] },
    speedometer: [0.33, 1.231, 0.36],
    cabinPaint: "#353638",
    driverWheel: { center: [0.33, 1.171, 0.251], radius: 0.15, tilt: 0.242 },
    cabin: { family: "corsa", scale: [0.95, 0.98, 0.91], leather: "#343438", trim: "#828687", stitch: "#cfd0ca" },
    windshield: [0.33, 1.5, -0.18],
    lamps: { front: [0.592, 0.965, 2.238], rear: [0.608, 0.716, -2.068] },
  },
  sport: {
    url: "/models/vehicles/sport.glb",
    exhaust: [0.241, 0.147, -1.99],
    plateMount: [
      [0, 0.536, -1.954],
      [0, 0.47, 2.317],
    ],
    wheelRadius: 0.34,
    driverDoor: { stand: [1.37, -0.58], seatShift: [0, -0.007, -0.12] },
    speedometer: [0.33, 0.76, 0.29],
    driverWheel: { center: [0.33, 0.7, 0.181], radius: 0.15, tilt: 0.233 },
    cabin: { family: "falco", scale: [0.95, 0.78, 0.84], leather: "#302c30", trim: "#151419", stitch: "#d34039" },
    windshield: [0.33, 0.933, -0.25],
    lamps: { front: [0.602, 0.615, 2.028], rear: [0.602, 0.555, -1.94] },
  },
  supercar: {
    url: "/models/vehicles/supercar.glb",
    plateMount: [
      [0, 0.561, -2.234],
      [0, 0.47, 2.205],
    ],
    wheelRadius: 0.31,
    driverDoor: { stand: [1.38, -0.66], seatShift: [0, -0.026, -0.155] },
    speedometer: [0.33, 0.734, 0.25],
    driverWheel: { center: [0.33, 0.674, 0.146], radius: 0.15, tilt: 0.233 },
    cabin: { family: "falco", scale: [0.95, 0.92, 0.84], leather: "#372f2a", trim: "#f06a12", stitch: "#ffa04f" },
    windshield: [0.33, 0.95, -0.285],
    lamps: { front: [0.617, 0.596, 1.68], rear: [0.587, 0.731, -2.106] },
  },
  coupe: {
    url: "/models/vehicles/coupe.glb",
    plateMount: [
      [0, 0.793, -2.27],
      [0, 0.328, 2.313],
    ],
    wheelRadius: 0.32,
    driverDoor: { stand: [1.32, -0.92], seatShift: [0, 0.013, -0.535] },
    speedometer: [0.33, 0.895, -0.25],
    cabinPaint: "#e1e0de",
    driverWheel: { center: [0.33, 0.835, -0.402], radius: 0.15, tilt: 0.321 },
    cabin: { family: "strale", scale: [0.95, 0.81, 0.8], leather: "#343847", trim: "#b8b9b8", stitch: "#d9e1f3" },
    windshield: [0.33, 1.08, -0.83],
    lamps: { front: [0.733, 0.651, 1.891], rear: [0.704, 0.78, -2.103] },
  },
  classic: {
    lamps: { front: [0.318, 0.657, 1.839], rear: [0.285, 0.47, -1.884] },
    url: "/models/vehicles/classic.glb",
    plateMount: [
      [0, 0.52, -1.954],
      [0, 0.373, 1.918],
    ],
    wheelRadius: 0.35,
    // The shared clip ends with hips at y=0.67 m. Match the classic driving pose at y=0.70 m.
    driverDoor: {
      stand: [1.1, -0.66],
      seatShift: [-0.05, 0.034, -0.21],
      entryClose: [2.08, 2.39],
      // The front hinge sits farther back on this short door. Swing clear of the rider's knees.
      openDegrees: -85,
      keepWristClear: true,
    },
    // Xe cổ 1936 mui trần (đo từ classic.glb trong Blender: vô-lăng bên trái +x = 0,28, y = 0,86, z = -0,12)
    openSeat: [0.28, -0.18, -0.52],
    wheelGrip: [0.28, 0.16, 0.86, -0.12],
    speedometer: [0.245, 1.0, -0.06],
    driverWheel: { center: [0.245, 0.94, -0.16], radius: 0.194, tilt: 0.48 },
    cabinPaint: "#efe8d9",
    cabin: { family: "classic", scale: [1, 1, 1], leather: "#693b29", trim: "#99512c", stitch: "#facc92" },
    windshield: [0.245, 1.21, -0.59],
  },
};

/** Loại xe của một mẫu (mã lạ → xe đạp). */
export const vehicleKindOf = (code: VehicleCode): VehicleKind =>
  VEHICLES[code]?.kind ?? "bicycle";

/** Vị trí và trạng thái hiển thị nhân vật khi ngồi xe: ô tô kín mui ẩn người lái, xe mui trần hiện đúng ghế lái. */
export function vehicleRiderSeat(code: VehicleCode) {
  const open = MODELS[code]?.openSeat;
  if (open) return { x: open[0], y: open[1], z: open[2], visible: true };
  const kind = vehicleKindOf(code);
  const r = GRIPS[code]?.seat ?? VEHICLE_RIDER[kind];
  return { x: 0, y: r.y, z: r.z, visible: kind !== "car", eyeHeight: GRIPS[code]?.eyeHeight };
}

export const vehicleDriverWheel = (code: VehicleCode) => MODELS[code]?.driverWheel;

export const vehicleWindshield = (code: VehicleCode) =>
  MODELS[code]?.windshield;

/** Chỗ đứng cạnh cửa lái khi lên/xuống ô tô; null = xe chưa tách cửa, lên xe ngay. */
export const vehicleDriverDoor = (code: VehicleCode) =>
  MODELS[code]?.driverDoor ?? null;

export function vehicleModelUrl(code: VehicleCode) {
  const { url, plateMount, driverDoor } = MODELS[code]!;
  if (driverDoor) return `${url}?v=materials-2`;
  // Bypass cached GLBs that still have a sample plate baked into the body.
  return plateMount ? `${url}?v=dynamic-plate-2` : url;
}

export const CAR_CLIP_DURATION = 2.4;

/** Blend the placement offsets while the shared clip carries the rider across the sill. */
export function driverSeatBlend(enter: boolean, seconds: number) {
  return THREE.MathUtils.smoothstep(
    enter ? seconds : CAR_CLIP_DURATION - seconds,
    enter ? 0.85 : 0.7,
    enter ? 1.85 : 1.65,
  );
}

// Nhịp cửa (giây) khớp hàm door_angle trong build-car-transitions.py: [bắt đầu mở, mở hết, bắt đầu đóng, đóng hẳn]
const DOOR_OPEN_DEGREES = -57;
const DOOR_TIMES = {
  enter: [10 / 30, 24 / 30, 54 / 30, 66 / 30],
  exit: [7 / 30, 21 / 30, 53 / 30, 65 / 30],
} as const;
/** Góc cửa lái (rad, quanh Y) ở giây thứ t của clip car_enter / car_exit. */
export function driverDoorAngle(
  enter: boolean,
  t: number,
  door?: { entryClose?: readonly [number, number]; openDegrees?: number },
) {
  const { entryClose, openDegrees = DOOR_OPEN_DEGREES } = door ?? {};
  const [a, b, c, d] = DOOR_TIMES[enter ? "enter" : "exit"];
  const { smoothstep } = THREE.MathUtils;
  // Narrow cabins need the door held open until the trailing shoe is across the sill.
  const open =
    !enter && entryClose
      ? smoothstep(
          t,
          CAR_CLIP_DURATION - entryClose[1],
          CAR_CLIP_DURATION - entryClose[0],
        )
      : smoothstep(t, a, b);
  const close =
    enter && entryClose ? smoothstep(t, ...entryClose) : smoothstep(t, c, d);
  return THREE.MathUtils.degToRad(openDegrees) * open ** 1.4 * (1 - close ** 2);
}

/** Mốc cửa bắt đầu mở và đóng hẳn (giây trong clip), cùng nhịp với driverDoorAngle. */
export function driverDoorMarks(
  enter: boolean,
  door?: { entryClose?: readonly [number, number] },
): readonly [number, number] {
  const { entryClose } = door ?? {};
  const [a, , , d] = DOOR_TIMES[enter ? "enter" : "exit"];
  return [
    !enter && entryClose ? CAR_CLIP_DURATION - entryClose[1] : a,
    enter && entryClose ? entryClose[1] : d,
  ];
}

/** Tiếng cửa phát trong khoảng giây (from, to] của clip: door_open lúc cửa bắt đầu mở, door_close lúc đóng hẳn. */
export function driverDoorSounds(
  enter: boolean,
  from: number,
  to: number,
  door?: { entryClose?: readonly [number, number] },
): ("door_open" | "door_close")[] {
  const [openAt, shutAt] = driverDoorMarks(enter, door);
  const sounds: ("door_open" | "door_close")[] = [];
  if (from < openAt && openAt <= to) sounds.push("door_open");
  if (from < shutAt && shutAt <= to) sounds.push("door_close");
  return sounds;
}

// Đánh lái tối đa ~29°, giảm dần khi chạy nhanh (xe chạy nhanh chỉ cần lái nhẹ)
const MAX_STEER = 0.5;
const steerAngle = (steer: number, speed: number) =>
  steer * MAX_STEER * (1 - Math.min(0.6, Math.abs(speed) / 14));

/**
 * Tay nắm bên TRÁI người lái (+x, xe hướng +z) theo toạ độ xe; bên phải lấy đối xứng.
 * Đo sau khi đặt đáy bánh lên mặt đất. rest là mặt đỡ dưới lòng bàn chân.
 * pivot: điểm trên cổ lái mà tay nắm xoay quanh khi đánh lái (chỉ xe có node `steer` xoay được).
 */
const GRIPS: Record<
  VehicleCode,
  {
    grip: [number, number, number];
    pivot?: [number, number, number];
    rest?: [number, number, number];
    seat?: { y: number; z: number };
    eyeHeight?: number;
  }
> = {
  bicycle: { grip: [0.185, 0.831, 0.115], pivot: [0, 0.752, 0.249] },
  ebike: {
    grip: [0.277, 0.974, 0.215],
    pivot: [0, 0.271, 0.574],
    rest: [0.12, 0.316, 0.12],
  },
  motorbike: {
    grip: [0.344, 0.956, 0.17],
    pivot: [0, 0.966, 0.361],
    rest: [0.228, 0.274, -0.036],
  },
  scooter_ev: {
    grip: [0.28, 0.989, 0.255],
    pivot: [0, 0.935, 0.34],
    rest: [0.16, 0.29, 0.12],
    seat: { y: 0, z: -0.09 },
  },
  adventure: {
    grip: [0.39, 1.088, 0.204],
    rest: [0.24, 0.305, 0],
    seat: { y: 0.05, z: -0.155 },
    // Clear the tall instrument cluster while keeping both wide grips in frame.
    eyeHeight: 1.6,
  },
  car: { grip: [0.13, 0.9, 0.36] },
};
export const vehicleFootrest = (code: VehicleCode) => GRIPS[code]?.rest;
const steerQ = new THREE.Quaternion();
const steerAxisV = new THREE.Vector3();
/** Vị trí tay nắm (side 1 = trái, -1 = phải) theo toạ độ xe, đã xoay theo góc lái hiện tại. */
export function vehicleGrip(
  code: VehicleCode,
  side: 1 | -1,
  steer: number,
  speed: number,
  out: THREE.Vector3,
) {
  const wg = MODELS[code]?.wheelGrip;
  if (wg) {
    out.set(wg[0] + wg[1] * side, wg[2], wg[3]);
    return out;
  }
  const kind = vehicleKindOf(code);
  const { grip, pivot } = GRIPS[code] ?? GRIPS[kind]!;
  out.set(grip[0] * side, grip[1], grip[2]);
  const axis = MODELS[code]?.steerAxis;
  if (pivot && axis) {
    steerQ.setFromAxisAngle(
      steerAxisV.set(...axis).normalize(),
      steerAngle(steer, speed),
    );
    out
      .sub(steerAxisV.set(...pivot))
      .applyQuaternion(steerQ)
      .add(steerAxisV.set(...pivot));
  }
  return out;
}

const CRANK_DRIVE_RADIUS = 0.46;
const DISPLAY_SHADOW_SIZE = [3, 5.4] as const;
const BULKY_BOX = [0.86, 0.43, 0.92] as const;

function displayShadow(wheels: THREE.Object3D[]) {
  const canvas = document.createElement("canvas");
  const size = (canvas.width = canvas.height = 128);
  const ctx = canvas.getContext("2d")!;
  const [width, length] = DISPLAY_SHADOW_SIZE;
  const dab = (
    x: number,
    z: number,
    rx: number,
    rz: number,
    opacity: number,
  ) => {
    ctx.save();
    ctx.translate(size * (0.5 + x / width), size * (0.5 + z / length));
    ctx.scale((size * rx) / width, (size * rz) / length);
    const falloff = ctx.createRadialGradient(0, 0, 0.2, 0, 0, 1);
    falloff.addColorStop(0, `rgba(13, 10, 9, ${opacity})`);
    falloff.addColorStop(1, "rgba(13, 10, 9, 0)");
    ctx.fillStyle = falloff;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  dab(0, 0, 1.15, 2.2, 0.5);
  const position = new THREE.Vector3();
  for (const wheel of wheels) {
    wheel.getWorldPosition(position);
    dab(position.x, position.z, 0.27, 0.33, 0.88);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const LOGO_URL = "/brand/logo.webp";

function GlbVehicle({
  kind,
  plate,
  customization,
  upgrades,
  throttleRef,
  speedRef,
  steerRef,
  doorRef,
  driverViewRef,
  hideBodyRef,
  suspensionRef,
  showroom,
  night,
  rain,
  bulky,
  onReadyChange,
}: CarDetailProps & {
  kind: VehicleCode;
  plate?: string;
  customization?: VehiclePaint;
  speedRef: React.MutableRefObject<number>;
  steerRef?: React.MutableRefObject<number>;
  doorRef?: React.MutableRefObject<number>;
  /** true = ẩn thân xe (góc nhìn thứ nhất trong ô tô), vẫn giữ đèn pha. */
  hideBodyRef?: React.RefObject<boolean>;
  suspensionRef?: React.RefObject<THREE.Group | null>;
  driverViewRef?: React.RefObject<boolean>;
  showroom: boolean;
  night: number;
  rain: boolean;
  bulky: boolean;
  onReadyChange?: (ready: boolean) => void;
}) {
  const def = MODELS[kind]!;
  const { scene, scenes } = useGLTF(vehicleModelUrl(kind));
  const logo = useTexture(LOGO_URL);
  const gl = useThree((state) => state.gl);
  logo.colorSpace = THREE.SRGBColorSpace;
  const {
    root,
    shell,
    hood,
    wheels,
    frontSteeringPivots,
    steer,
    crank,
    pedals,
    door,
    passengerDoor,
    finishes, painted,
    shadow,
    roofY,
  } = useMemo(() => {
    const root = scene.clone(true);
    const wheels: THREE.Object3D[] = [];
    const frontSteeringPivots: THREE.Object3D[] = [];
    const painted = new Set<THREE.Material>();
    const finishes = new Map<THREE.Material, THREE.Material>();
    const finish = (material: THREE.Material, wheel:boolean, style: VehiclePaint | undefined) => {
      const stock = material as THREE.MeshStandardMaterial;
      if (!stock.isMeshStandardMaterial) return material;
      if (style) {
        const paintedMaterial = paintMaterial(stock, style, wheel, painted);
        if (paintedMaterial !== stock) return paintedMaterial;
      }
      if (!showroom) return stock;
      const existing = finishes.get(material);
      if (existing) return existing;
      const tuned = stock.clone();
      if (tuned.name === "Glass") {
        tuned.color.multiply(new THREE.Color("#65818a"));
        tuned.roughness = 0.22;
      }
      // Atlas thiếu bản đồ độ nhám dùng chung hệ số cho sơn và lốp.
      if (tuned.map && !tuned.roughnessMap && tuned.roughness > 0.82) {
        tuned.roughness = Math.max(0.58, tuned.roughness * 0.65);
        tuned.metalness = Math.min(tuned.metalness, 0.28);
      }
      tuned.emissiveIntensity *= 0.28;
      finishes.set(material, tuned);
      return tuned;
    };
    const steer = root.getObjectByName("steer") ?? null;
    const wheelPivot = new THREE.Vector3();
    // Scene phụ chỉ dùng ở ghế lái, cùng lớp sơn với thân chính.
    const hood = scenes[1]?.getObjectByName("hood_view")?.clone();
    if (hood) root.add(hood);
    root.traverse((o) => {
      if (def.driverDoor ? /^wheel_[fr]_[lr]$/.test(o.name) : o.name.startsWith("wheel")) {
        wheels.push(o);
        // Một số GLB cũ đặt nhãn trước/sau ngược với đầu xe +Z.
        if (!steer && root.worldToLocal(o.getWorldPosition(wheelPivot)).z > 0) {
          // Xe không có node `steer` riêng (ô tô, adventure): xoay Y trước X để bánh trước vừa rẽ vừa lăn
          const pivot = o.parent?.name.startsWith("steer_f_") ? o.parent : o;
          pivot.rotation.order = "YXZ";
          frontSteeringPivots.push(pivot);
        }
      }
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      if (customization || showroom) {
        const wheel = wheels.some(w => w===mesh || w===mesh.parent || w===mesh.parent?.parent);
        const doorPanel = mesh.name.startsWith("door_") || mesh.parent?.name.startsWith("door_");
        const style = doorPanel && customization?.stripe ? {...customization, stripe:0} : customization;
        const tune = (m:THREE.Material)=>finish(m,wheel,style);
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(tune)
          : tune(mesh.material);
      }
    });
    hood?.removeFromParent();
    const crank = root.getObjectByName("crank") ?? null;
    const door = root.getObjectByName("door_driver") ?? null;
    const passengerDoor = root.getObjectByName("door_passenger") ?? null;
    const pedals = ["pedal_l", "pedal_r"]
      .map((n) => root.getObjectByName(n))
      .filter((p): p is THREE.Object3D => !!p);
    // vài mẫu (Jeep) gốc toạ độ cao hơn đáy bánh: kéo đáy xe về y = 0 để bánh không lún xuống mặt đường/bục
    const bounds = new THREE.Box3().setFromObject(root);
    root.position.y -= bounds.min.y;
    const shell = suspensionRef ? separateCarBody(root, wheels, def.wheelRadius, hood) : null;
    return {
      root,
      shell,
      hood,
      wheels,
      frontSteeringPivots,
      steer,
      crank,
      pedals,
      door,
      passengerDoor,
      finishes, painted,
      shadow: showroom ? displayShadow(wheels) : null,
      roofY: bounds.max.y - bounds.min.y,
    };
  }, [scene, scenes, showroom, kind, customization, suspensionRef]);
  useLayoutEffect(() => {
    const release = retainPaint(painted);
    return () => {
      void waitForSceneCompiles(gl).then(release);
    };
  }, [painted, gl]);
  useDispose(finishes, (mats) =>
    mats.forEach((material) => material.dispose()),
  );
  useDispose(shadow, (texture) => texture?.dispose());
  const axis = useMemo(
    () => new THREE.Vector3(...(def.steerAxis ?? [0, 1, 0])).normalize(),
    [def],
  );
  const bodyGroup = useRef<THREE.Group>(null);
  const effects = useContext(VehicleEffects);
  const vehicleGroup = useRef<THREE.Group>(null);
  const ready = usePrecompiled(root, vehicleGroup);
  useLayoutEffect(() => {
    if (!ready || !onReadyChange) return;
    onReadyChange(true);
    return () => onReadyChange(false);
  }, [ready, onReadyChange]);
  useFrame((_, dt) => {
    const v = speedRef.current;
    const step = Math.min(dt, 0.05);
    if (Math.abs(v) > 0.05) {
      for (const w of wheels) w.rotation.x += (v / def.wheelRadius) * step;
      if (crank) {
        crank.rotation.x += (v / CRANK_DRIVE_RADIUS) * step;
        for (const p of pedals) p.rotation.x = -crank.rotation.x;
      }
    }
    const ang = steerAngle(steerRef?.current ?? 0, v);
    if (steer && def.steerAxis) steer.quaternion.setFromAxisAngle(axis, ang);
    else for (const w of frontSteeringPivots) w.rotation.y = ang;
    const angle = doorRef?.current ?? 0;
    if (door) door.rotation.y = Math.min(0, angle);
    if (passengerDoor) passengerDoor.rotation.y = Math.max(0, angle);
    if (bodyGroup.current)
      bodyGroup.current.visible = ready && !hideBodyRef?.current;
  }, -0.1); // CarDetails reads these wheel rotations at priority 0.
  const trim = (
    <>
      {def.plateMount && (
        <VehiclePlate plate={plate} mount={def.plateMount} />
      )}
      {bulky && (
        <mesh position={[0, roofY + BULKY_BOX[1] / 2, -0.2]} castShadow>
          <boxGeometry args={BULKY_BOX} />
          <meshStandardMaterial color="#b4834d" roughness={0.9} />
        </mesh>
      )}
      {def.logo && (
        <mesh position={def.logo.pos} rotation-x={def.logo.tilt}>
          <circleGeometry args={[def.logo.size, 24]} />
          <meshStandardMaterial
            map={logo}
            roughness={0.4}
            polygonOffset
            polygonOffsetFactor={-2}
          />
        </mesh>
      )}
    </>
  );
  return (
    <group ref={vehicleGroup} visible={ready}>
      <group ref={bodyGroup}>
        {!shell && trim}
        <primitive object={root}>
          {shell && (
            <primitive object={shell} ref={suspensionRef}>
              <group position-y={-root.position.y}>{trim}</group>
            </primitive>
          )}
          {vehicleKindOf(kind) === "car" &&
            (!!customization?.rimStyle || (upgrades?.brakes ?? 0) >= 3 || (upgrades?.engine ?? 0) >= 3) && (
              <Suspense fallback={null}>
                <CarDetails
                  customization={customization}
                  upgrades={upgrades}
                  root={root}
                  wheels={wheels}
                  radius={def.wheelRadius * (def.rimScale ?? 1)}
                  mount={def.exhaust ?? [
                    def.lamps.rear[0] * 0.85,
                    def.wheelRadius * 0.85,
                    (def.plateMount?.[0][2] ?? def.lamps.rear[2]) - 0.06,
                  ]}
                  maxSpeed={VEHICLES[kind]!.speed}
                  speedRef={speedRef}
                  throttleRef={throttleRef}
                />
              </Suspense>
            )}
        </primitive>
        {effects && driverViewRef && def.windshield && def.cabin && def.driverWheel && (
          <RearMirrors
            kind={kind}
            eye={def.windshield}
            cabin={def.cabin}
            center={def.driverWheel.center}
            lift={hood ? root.position.y : 0}
            view={driverViewRef}
            vehicle={vehicleGroup}
          />
        )}
        {driverViewRef && def.speedometer && def.cabin && def.driverWheel && (
          <DriverCabin
            rain={rain}
            drops={effects}
            key={kind}
            night={night}
            view={driverViewRef}
            speed={speedRef}
            steer={steerRef}
            position={def.speedometer}
            wheel={def.driverWheel}
            kind={kind}
            paint={customization?.paint ? PAINT_COLORS[customization.paint] : def.cabinPaint}
            cabin={def.cabin}
            body={root}
            hood={hood}
          />
        )}
        {kind === "ebike" && (
          <mesh position={[0, 0.301, 0.12]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.015, 0.015, 0.33, 8]} />
            <meshStandardMaterial color="#333333" />
          </mesh>
        )}
      </group>
      {!showroom && (
        <VehicleLights
          lamps={def.lamps}
          steering={def.steeringLamp && steer ? steer : undefined}
          pivot={GRIPS[kind]?.pivot}
          enabled={rain || night > 0.4}
          speedRef={speedRef}
        />
      )}
      {shadow && (
        <mesh position-y={0.004} rotation-x={-Math.PI / 2}>
          <planeGeometry args={DISPLAY_SHADOW_SIZE} />
          <meshBasicMaterial map={shadow} transparent depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

export const VehicleMesh = memo(function VehicleMesh({
  kind,
  plate,
  customization,
  upgrades,
  throttleRef,
  speed = 0,
  speedRef: liveSpeed,
  steerRef,
  doorRef,
  driverViewRef,
  hideBodyRef,
  suspensionRef,
  showroom = false,
  night = 0,
  rain = false,
  bulky = false,
  onReadyChange,
  onLoadError,
}: CarDetailProps & {
  /** Góc mở theo radian, âm cho cửa lái và dương cho cửa đối diện. */
  doorRef?: React.MutableRefObject<number>;
  /** true = ẩn thân xe (góc nhìn thứ nhất trong ô tô), vẫn giữ đèn pha. */
  hideBodyRef?: React.RefObject<boolean>;
  suspensionRef?: React.RefObject<THREE.Group | null>;
  driverViewRef?: React.RefObject<boolean>;
  /** Mã mẫu xe (VEHICLES). */
  kind: VehicleCode;
  plate?: string;
  customization?: VehiclePaint;
  speed?: number;
  /** -1..1 (dương = rẽ trái), tay lái/bánh trước xoay theo */
  steerRef?: React.MutableRefObject<number>;
  /** Tốc độ thật mỗi frame (xe của mình); bỏ trống thì dùng `speed`. */
  speedRef?: React.MutableRefObject<number>;
  /** Ánh sáng đèn xe và bóng tiếp xúc khi trưng bày trong showroom. */
  showroom?: boolean;
  night?: number;
  rain?: boolean;
  bulky?: boolean;
  onReadyChange?: (ready: boolean) => void;
  onLoadError?: () => void;
}) {
  const own = useRef(speed);
  own.current = speed;
  const speedRef = liveSpeed ?? own;
  if (!Object.hasOwn(MODELS, kind)) return null;
  const model = (
    <Suspense fallback={null}>
      <GlbVehicle
        customization={customization} plate={plate}
        upgrades={upgrades}
        throttleRef={throttleRef}
        kind={kind}
        speedRef={speedRef}
        steerRef={steerRef}
        doorRef={doorRef}
        driverViewRef={driverViewRef}
        hideBodyRef={hideBodyRef}
        suspensionRef={suspensionRef}
        showroom={showroom}
        night={night}
        rain={rain}
        bulky={bulky}
        onReadyChange={onReadyChange}
      />
    </Suspense>
  );
  return onLoadError ? (
    <VehicleLoadBoundary key={kind} kind={kind} onLoadError={onLoadError}>
      {model}
    </VehicleLoadBoundary>
  ) : (
    model
  );
});

interface VehicleLoadBoundaryProps {
  kind: VehicleCode;
  onLoadError: () => void;
  children: ReactNode;
}

class VehicleLoadBoundary extends Component<VehicleLoadBoundaryProps> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // Loader giữ cả lỗi trong cache, nên xoá để lần bấm tiếp theo có thể thử lại.
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith(`Could not load ${RIMS_URL}:`)) useGLTF.clear(RIMS_URL);
    else if (message.startsWith(`Could not load ${LOGO_URL}:`)) useTexture.clear(LOGO_URL);
    else useGLTF.clear(vehicleModelUrl(this.props.kind));
    this.props.onLoadError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function BicycleMesh({ speed = 0 }: { speed?: number }) {
  return <VehicleMesh kind="bicycle" speed={speed} />;
}
