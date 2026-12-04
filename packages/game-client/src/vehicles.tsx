import { Suspense, memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three/webgpu";
import { VEHICLES, type VehicleCode, type VehicleKind } from "@avoria/game-config";
import { useDispose } from "./hooks/use-dispose";

/** Chỗ đặt nhân vật (động tác ngồi "driving", hông cao ~0,92 m): y nâng/hạ, z dời ra sau lên yên. */
// hạ 5 cm so với bản đầu để mông ngồi lún vào yên thay vì lơ lửng trên yên
export const VEHICLE_RIDER: Record<VehicleKind, { y: number; z: number }> = {
  bicycle: { y: -0.02, z: -0.14 },
  ebike: { y: -0.1, z: -0.16 },
  motorbike: { y: -0.02, z: -0.17 },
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
    logo?: { pos: [number, number, number]; tilt: number; size: number };
    /** node `steer` (tay lái + phuộc + chắn bùn + bánh trước) xoay quanh trục cổ lái này */
    steerAxis?: [number, number, number];
    /** Ô tô mui trần: hiện người ngồi ở ghế lái [x, y, z] (toạ độ xe, +z = đầu xe, +x = bên trái). */
    openSeat?: readonly [number, number, number];
    /** Vô-lăng ô tô mui trần [tâm x, bán kính r, y, z] để IK 2 tay nắm đúng vành vô-lăng. */
    wheelGrip?: readonly [number, number, number, number];
    /** Ô tô đã tách node `door_driver` và có clip car_enter/car_exit: chỗ đứng cạnh cửa lái [x, z] theo toạ độ xe. */
    driverDoor?: { stand: readonly [number, number] };
  }
> = {
  motorbike: {
    url: "/models/vehicles/moto_classic.glb",
    wheelRadius: 0.29,
    logo: { pos: [0, 0.78, 0.512], tilt: -0.45, size: 0.05 },
    // cổ lái nghiêng 24° về sau (đo từ phuộc trên mô hình, scripts/vehicle-split-wheels + tách cụm lái)
    steerAxis: [0, 0.915, -0.403],
  },
  // Sketchfab CC-BY-4.0 (ghi công trong Cài đặt), sửa cỡ 0.84x + tay lái + bàn đạp + cổ phốt bằng Blender 5.3
  bicycle: { url: "/models/vehicles/bicycle.glb", wheelRadius: 0.2856, steerAxis: [0, 0.9608, -0.2773] },
  ebike: { url: "/models/vehicles/ebike.glb", wheelRadius: 0.271, steerAxis: [0, 0.976, -0.217] },
  // Mẫu xe thêm 2026-11-24 (Assest/xe_co/chot, đúng mét, đầu xe +z); chưa đánh lái bánh trước
  // bánh tách thành node wheel_* bằng Blender (tâm trục, quay quanh X); wheelRadius đo từ file
  scooter_ev: { url: "/models/vehicles/scooter_ev.glb", wheelRadius: 0.268, steerAxis: [0, 0.915, -0.403] },
  supercar_ev: { url: "/models/vehicles/supercar_ev.glb", wheelRadius: 0.35 },
  adventure: { url: "/models/vehicles/adventure.glb", wheelRadius: 0.32 },
  // cửa lái tách bằng scripts/split-hatchback-driver-door.py, clip dựng theo xe này (scripts/build-car-transitions.py)
  car: { url: "/models/vehicles/car_hatchback.glb", wheelRadius: 0.31, driverDoor: { stand: [1.32, -0.64] } },
  jeep: { url: "/models/vehicles/jeep.glb", wheelRadius: 0.46 },
  muscle: { url: "/models/vehicles/muscle.glb", wheelRadius: 0.33 },
  sedan_ev: { url: "/models/vehicles/sedan_ev.glb", wheelRadius: 0.35 },
  fullsize_suv: { url: "/models/vehicles/fullsize-suv.glb", wheelRadius: 0.376 },
  suv: { url: "/models/vehicles/suv.glb", wheelRadius: 0.41 },
  sport: { url: "/models/vehicles/sport.glb", wheelRadius: 0.34 },
  supercar: { url: "/models/vehicles/supercar.glb", wheelRadius: 0.31 },
  coupe: { url: "/models/vehicles/coupe.glb", wheelRadius: 0.32 },
  classic: {
    url: "/models/vehicles/classic.glb",
    wheelRadius: 0.35,
    // Xe cổ 1936 mui trần (đo từ classic.glb trong Blender: vô-lăng bên trái +x = 0,28, y = 0,86, z = -0,12)
    openSeat: [0.28, -0.18, -0.52],
    wheelGrip: [0.28, 0.16, 0.86, -0.12],
  },
};

/** Loại xe của một mẫu (mã lạ → xe đạp). */
export const vehicleKindOf = (code: VehicleCode): VehicleKind => VEHICLES[code]?.kind ?? "bicycle";

/** Vị trí và trạng thái hiển thị nhân vật khi ngồi xe: ô tô kín mui ẩn người lái, xe mui trần hiện đúng ghế lái. */
export function vehicleRiderSeat(code: VehicleCode) {
  const open = MODELS[code]?.openSeat;
  if (open) return { x: open[0], y: open[1], z: open[2], visible: true };
  const kind = vehicleKindOf(code);
  const r = VEHICLE_RIDER[kind];
  return { x: 0, y: r.y, z: r.z, visible: kind !== "car" };
}

/** Chỗ đứng cạnh cửa lái khi lên/xuống ô tô; null = xe chưa tách cửa, lên xe ngay. */
export const driverDoorStand = (code: VehicleCode) => MODELS[code]?.driverDoor?.stand ?? null;

// Nhịp cửa (giây) khớp đường DOOR trong build-car-transitions.py: [bắt đầu mở, mở hết, bắt đầu đóng, đóng hẳn]
const DOOR_OPEN = THREE.MathUtils.degToRad(-57);
const DOOR_TIMES = { enter: [0.233, 0.567, 1.367, 1.7], exit: [0.1, 0.433, 1.233, 1.567] } as const;
/** Góc cửa lái (rad, quanh Y) ở giây thứ t của clip car_enter / car_exit. */
export function driverDoorAngle(enter: boolean, t: number) {
  const [a, b, c, d] = DOOR_TIMES[enter ? "enter" : "exit"];
  const { smoothstep } = THREE.MathUtils;
  return DOOR_OPEN * smoothstep(t, a, b) * (1 - smoothstep(t, c, d));
}

// Đánh lái tối đa ~29°, giảm dần khi chạy nhanh (xe chạy nhanh chỉ cần lái nhẹ)
const MAX_STEER = 0.5;
const steerAngle = (steer: number, speed: number) =>
  steer * MAX_STEER * (1 - Math.min(0.6, Math.abs(speed) / 14));

/**
 * Tay nắm bên TRÁI người lái (+x, xe hướng +z) theo toạ độ xe; bên phải lấy đối xứng.
 * Xe máy đo từ moto_classic.glb, xe đạp/xe điện/vô lăng ô tô lấy từ dựng hình thủ tục ở trên.
 * pivot: điểm trên cổ lái mà tay nắm xoay quanh khi đánh lái (chỉ xe có node `steer` xoay được).
 */
const GRIPS: Record<VehicleKind, { grip: [number, number, number]; pivot?: [number, number, number] }> = {
  bicycle: { grip: [0.185, 0.831, 0.115], pivot: [0, 0.753, 0.249] },
  ebike: { grip: [0.277, 0.978, 0.293], pivot: [0, 0.271, 0.574] },
  motorbike: { grip: [0.36, 1.076, 0.21], pivot: [0, 0.97, 0.361] },
  car: { grip: [0.13, 0.9, 0.36] },
};
const steerQ = new THREE.Quaternion();
const steerAxisV = new THREE.Vector3();
/** Vị trí tay nắm (side 1 = trái, -1 = phải) theo toạ độ xe, đã xoay theo góc lái hiện tại. */
export function vehicleGrip(code: VehicleCode, side: 1 | -1, steer: number, speed: number, out: THREE.Vector3) {
  const wg = MODELS[code]?.wheelGrip;
  if (wg) {
    out.set(wg[0] + wg[1] * side, wg[2], wg[3]);
    return out;
  }
  const kind = vehicleKindOf(code);
  const { grip, pivot } = GRIPS[kind];
  out.set(grip[0] * side, grip[1], grip[2]);
  const axis = MODELS[code]?.steerAxis ?? MODELS[kind]?.steerAxis;
  if (pivot && axis) {
    steerQ.setFromAxisAngle(steerAxisV.set(...axis).normalize(), steerAngle(steer, speed));
    out.sub(steerAxisV.set(...pivot)).applyQuaternion(steerQ).add(steerAxisV.set(...pivot));
  }
  return out;
}

const CRANK_DRIVE_RADIUS = 0.46;
const DISPLAY_SHADOW_SIZE = [3, 5.4] as const;

function displayShadow(wheels: THREE.Object3D[]) {
  const canvas = document.createElement("canvas");
  const size = (canvas.width = canvas.height = 128);
  const ctx = canvas.getContext("2d")!;
  const [width, length] = DISPLAY_SHADOW_SIZE;
  const dab = (x: number, z: number, rx: number, rz: number, opacity: number) => {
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

function GlbVehicle({
  kind,
  speedRef,
  steerRef,
  doorRef,
  showroom,
  night,
}: {
  kind: VehicleCode;
  speedRef: React.MutableRefObject<number>;
  steerRef?: React.MutableRefObject<number>;
  doorRef?: React.MutableRefObject<number>;
  showroom: boolean;
  night: number;
}) {
  const def = MODELS[kind]!;
  const { scene } = useGLTF(def.url);
  const logo = useTexture("/brand/logo.webp");
  logo.colorSpace = THREE.SRGBColorSpace;
  const { root, wheels, frontSteeringPivots, steer, crank, pedals, door, finishes, shadow, headlight } = useMemo(() => {
    const root = scene.clone(true);
    const wheels: THREE.Object3D[] = [];
    const frontSteeringPivots: THREE.Object3D[] = [];
    const finishes = new Map<THREE.Material, THREE.Material>();
    const finish = (material: THREE.Material) => {
      const stock = material as THREE.MeshStandardMaterial;
      if (!stock.isMeshStandardMaterial) return material;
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
    root.traverse((o) => {
      if (o.name.startsWith("wheel")) {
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
      if (showroom) {
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(finish)
          : finish(mesh.material);
      }
    });
    const crank = root.getObjectByName("crank") ?? null;
    const door = root.getObjectByName("door_driver") ?? null;
    const pedals = ["pedal_l", "pedal_r"]
      .map((n) => root.getObjectByName(n))
      .filter((p): p is THREE.Object3D => !!p);
    // vài mẫu (Jeep) gốc toạ độ cao hơn đáy bánh: kéo đáy xe về y = 0 để bánh không lún xuống mặt đường/bục
    root.position.y -= new THREE.Box3().setFromObject(root).min.y;
    const bounds = new THREE.Box3().setFromObject(root);
    return { root, wheels, frontSteeringPivots, steer, crank, pedals, door, finishes, shadow: showroom ? displayShadow(wheels) : null, headlight: [0, bounds.max.y * 0.68, bounds.max.z + 0.04] as const };
  }, [scene, showroom]);
  useDispose(finishes, (mats) => mats.forEach((material) => material.dispose()));
  useDispose(shadow, (texture) => texture?.dispose());
  const axis = useMemo(() => new THREE.Vector3(...(def.steerAxis ?? [0, 1, 0])).normalize(), [def]);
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
    if (door) door.rotation.y = doorRef?.current ?? 0;
  });
  return (
    <group>
      <primitive object={root} />
      {night > 0.4 && (vehicleKindOf(kind) === "motorbike" || vehicleKindOf(kind) === "car") && (
        <>
          <mesh position={headlight}>
            <sphereGeometry args={[0.12, 8, 6]} />
            <meshStandardMaterial color="#fff3bf" emissive="#fff0a8" emissiveIntensity={3} />
          </mesh>
          <mesh position={[0, 0.025, headlight[2] + 2]} rotation-x={-Math.PI / 2} scale={[1.4, 3.2, 1]}>
            <circleGeometry args={[1, 24]} />
            <meshBasicMaterial color="#ffe7a1" transparent opacity={0.1} depthWrite={false} />
          </mesh>
        </>
      )}
      {shadow && (
        <mesh position-y={0.004} rotation-x={-Math.PI / 2}>
          <planeGeometry args={DISPLAY_SHADOW_SIZE} />
          <meshBasicMaterial map={shadow} transparent depthWrite={false} />
        </mesh>
      )}
      {def.logo && (
        <mesh position={def.logo.pos} rotation-x={def.logo.tilt}>
          <circleGeometry args={[def.logo.size, 24]} />
          <meshStandardMaterial map={logo} roughness={0.4} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      )}
    </group>
  );
}

export const VehicleMesh = memo(function VehicleMesh({
  kind,
  speed = 0,
  speedRef: liveSpeed,
  steerRef,
  doorRef,
  showroom = false,
  night = 0,
}: {
  /** Góc cửa lái (rad) mỗi frame, cho xe có node `door_driver`. */
  doorRef?: React.MutableRefObject<number>;
  /** Mã mẫu xe (VEHICLES). */
  kind: VehicleCode;
  speed?: number;
  /** -1..1 (dương = rẽ trái), tay lái/bánh trước xoay theo */
  steerRef?: React.MutableRefObject<number>;
  /** Tốc độ thật mỗi frame (xe của mình); bỏ trống thì dùng `speed`. */
  speedRef?: React.MutableRefObject<number>;
  /** Ánh sáng đèn xe và bóng tiếp xúc khi trưng bày trong showroom. */
  showroom?: boolean;
  night?: number;
}) {
  const own = useRef(speed);
  own.current = speed;
  const speedRef = liveSpeed ?? own;
  return Object.hasOwn(MODELS, kind) ? (
    <Suspense fallback={null}>
      <GlbVehicle kind={kind} speedRef={speedRef} steerRef={steerRef} doorRef={doorRef} showroom={showroom} night={night} />
    </Suspense>
  ) : null;
});

export function BicycleMesh({ speed = 0 }: { speed?: number }) {
  return <VehicleMesh kind="bicycle" speed={speed} />;
}
