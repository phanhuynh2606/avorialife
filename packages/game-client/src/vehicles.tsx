// 4 mẫu phương tiện 3D phong vị Hà Nội (Xe đạp · Xe đạp điện · Xe máy · Ô tô mini), dựng bằng makeKit + bánh quay theo vận tốc.
import { Suspense, memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { VEHICLES, type VehicleCode, type VehicleKind } from "@avoria/game-config";
import { E, makeKit, v } from "./kit";
import { useDispose } from "./hooks/use-dispose";

const COLORS = {
  tire: "#25272b",
  rim: "#cfd5db",
  chrome: "#d8dee4",
  dark: "#363a40",
  seat: "#6e472b",
  basket: "#c89b54",
  red: "#cf4236",
  teal: "#4ea398",
  cream: "#f3ead8",
  yellow: "#e8b948",
  glass: "#7eb8cc",
  headlight: "#fff6cc",
  taillight: "#e0352b",
} as const;

type P = keyof typeof COLORS;

/** Chỗ đặt nhân vật (động tác ngồi "driving", hông cao ~0,92 m): y nâng/hạ, z dời ra sau lên yên. */
// hạ 5 cm so với bản đầu để mông ngồi lún vào yên thay vì lơ lửng trên yên
export const VEHICLE_RIDER: Record<VehicleKind, { y: number; z: number }> = {
  bicycle: { y: -0.02, z: -0.14 },
  ebike: { y: -0.1, z: -0.16 },
  motorbike: { y: -0.02, z: -0.17 },
  car: { y: 0.03, z: -0.28 },
};

interface WheelSpec {
  readonly pos: [number, number, number];
  readonly radius: number;
  readonly width: number;
}

const WHEEL_SPECS: Record<VehicleKind, readonly WheelSpec[]> = {
  bicycle: [
    { pos: [0, 0.3, 0.56], radius: 0.3, width: 0.055 },
    { pos: [0, 0.3, -0.56], radius: 0.3, width: 0.055 },
  ],
  ebike: [
    { pos: [0, 0.25, 0.58], radius: 0.25, width: 0.09 },
    { pos: [0, 0.25, -0.58], radius: 0.25, width: 0.09 },
  ],
  motorbike: [
    { pos: [0, 0.27, 0.68], radius: 0.27, width: 0.11 },
    { pos: [0, 0.27, -0.68], radius: 0.27, width: 0.11 },
  ],
  car: [
    { pos: [-0.72, 0.28, 0.85], radius: 0.28, width: 0.18 },
    { pos: [0.72, 0.28, 0.85], radius: 0.28, width: 0.18 },
    { pos: [-0.72, 0.28, -0.85], radius: 0.28, width: 0.18 },
    { pos: [0.72, 0.28, -0.85], radius: 0.28, width: 0.18 },
  ],
};

function mergeAll(entries: readonly (readonly [P, THREE.BufferGeometry])[]) {
  const geos = entries.map(([, g]) => g);
  const merged = mergeGeometries(geos);
  geos.forEach((g) => g.dispose());
  return merged;
}

/** Xe đạp mini / Thống Nhất Hà Nội: khung cong đỏ, giỏ mây trước, yên da, gác-ba-ga sau, ghi-đông cong. */
function buildBicycleBody() {
  const k = makeKit(COLORS, 201);
  const B = (p: P, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) =>
    k.add(p, k.box(w, h, d), [x, y, z], E(rx, 0, 0), 0.04);

  // Khung cong chữ U + càng trước/sau
  k.rod("red", v(0, 0.3, -0.56), v(0, 0.68, -0.18), 0.024);
  k.rod("red", v(0, 0.3, -0.56), v(0, 0.36, -0.05), 0.022);
  k.rod("red", v(0, 0.36, -0.05), v(0, 0.72, -0.18), 0.025);
  k.rod("red", v(0, 0.36, -0.05), v(0, 0.68, 0.44), 0.026);
  k.rod("red", v(0, 0.3, 0.56), v(0, 0.86, 0.42), 0.025);
  // Ghi-đông cong + 2 tay nắm + chuông
  k.rod("chrome", v(-0.26, 0.88, 0.36), v(0.26, 0.88, 0.36), 0.018);
  for (const s of [-1, 1]) {
    B("seat", 0.09, 0.035, 0.035, s * 0.25, 0.88, 0.36);
  }
  // Giỏ mây trước đầu xe
  B("basket", 0.32, 0.22, 0.24, 0, 0.74, 0.62);
  // Yên da nâu + gác-ba-ga sau
  B("seat", 0.18, 0.07, 0.26, 0, 0.76, -0.2);
  B("chrome", 0.22, 0.04, 0.42, 0, 0.64, -0.58);
  // Bàn đạp
  B("dark", 0.28, 0.04, 0.08, 0, 0.34, -0.05);
  return mergeAll(k.finish());
}

/** Xe đạp điện phố Hà Nội: thân gọn xanh ngọc–trắng, hộp ắc quy dưới yên, sàn để chân, đèn pha tròn, giỏ trước. */
function buildEbikeBody() {
  const k = makeKit(COLORS, 211);
  const B = (p: P, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) =>
    k.add(p, k.box(w, h, d), [x, y, z], E(rx, 0, 0), 0.04);

  // Sàn để chân + hộp ắc quy + khung cổ
  B("dark", 0.34, 0.09, 0.52, 0, 0.26, 0.08);
  B("teal", 0.26, 0.36, 0.34, 0, 0.48, -0.24);
  B("cream", 0.28, 0.42, 0.14, 0, 0.62, 0.46, -0.18);
  k.rod("chrome", v(0, 0.25, 0.58), v(0, 0.9, 0.4), 0.028);
  k.rod("dark", v(-0.28, 0.92, 0.36), v(0.28, 0.92, 0.36), 0.02);
  // Đèn pha tròn sáng + giỏ trước
  k.add("headlight", new THREE.CylinderGeometry(0.08, 0.08, 0.08, 10).rotateX(Math.PI / 2), [0, 0.84, 0.52]);
  B("basket", 0.3, 0.2, 0.22, 0, 0.66, 0.62);
  // Yên trước + yên sau + đèn hậu đỏ
  B("seat", 0.24, 0.09, 0.32, 0, 0.72, -0.22);
  B("seat", 0.24, 0.08, 0.34, 0, 0.68, -0.58);
  B("taillight", 0.14, 0.07, 0.05, 0, 0.56, -0.78);
  return mergeAll(k.finish());
}

/** Xe máy Honda Cub / Vespa cổ Hà Nội: yếm trắng, thân xanh ngọc, đèn pha tròn, gương chiếu hậu, yên da, ống pô inox. */
function buildMotorbikeBody() {
  const k = makeKit(COLORS, 221);
  const B = (p: P, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) =>
    k.add(p, k.box(w, h, d), [x, y, z], E(rx, 0, 0), 0.04);

  // Thân xe & yếm trắng đặc trưng Cub/Vespa
  B("teal", 0.42, 0.44, 0.88, 0, 0.52, -0.34);
  B("cream", 0.46, 0.58, 0.18, 0, 0.56, 0.48, -0.2);
  B("dark", 0.38, 0.08, 0.44, 0, 0.28, 0.14);
  // Chắn bùn trước/sau
  B("teal", 0.18, 0.14, 0.38, 0, 0.5, 0.68, 0.25);
  B("teal", 0.2, 0.14, 0.36, 0, 0.52, -0.72, -0.2);
  // Đầu xe + đèn pha tròn + 2 gương chiếu hậu
  B("teal", 0.44, 0.16, 0.2, 0, 0.96, 0.42);
  k.add("headlight", new THREE.CylinderGeometry(0.1, 0.1, 0.09, 12).rotateX(Math.PI / 2), [0, 0.96, 0.54]);
  for (const s of [-1, 1]) {
    k.rod("chrome", v(s * 0.22, 1.0, 0.42), v(s * 0.34, 1.16, 0.4), 0.012);
    k.add("chrome", new THREE.CylinderGeometry(0.06, 0.06, 0.02, 8).rotateX(Math.PI / 2), [s * 0.35, 1.18, 0.4]);
  }
  // Yên da đôi + đèn hậu + ống pô inox bên phải
  B("seat", 0.34, 0.12, 0.74, 0, 0.78, -0.32);
  B("taillight", 0.16, 0.1, 0.06, 0, 0.66, -0.82);
  k.rod("chrome", v(0.24, 0.3, -0.15), v(0.26, 0.36, -0.78), 0.045);
  return mergeAll(k.finish());
}

/** Ô tô mini đô thị gọn vừa phố Hà Nội (kiểu VF3 / Kei-car): thân vàng kem, nóc trắng, kính xanh, đèn pha & hậu. */
function buildCarBody() {
  const k = makeKit(COLORS, 231);
  const B = (p: P, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) =>
    k.add(p, k.box(w, h, d), [x, y, z], E(rx, 0, 0), 0.04);

  // Thân dưới + cản trước/sau
  B("yellow", 1.52, 0.54, 2.68, 0, 0.56, 0);
  B("dark", 1.56, 0.18, 0.2, 0, 0.32, 1.32);
  B("dark", 1.56, 0.18, 0.2, 0, 0.32, -1.32);
  // 4 cột kính + nóc trắng (để khoang lái thoáng thấy nhân vật ngồi bên trong)
  for (const sx of [-0.66, 0.66]) {
    B("dark", 0.08, 0.62, 0.08, sx, 1.12, 0.62, -0.18);
    B("dark", 0.08, 0.62, 0.08, sx, 1.12, -0.82);
  }
  B("cream", 1.44, 0.1, 1.62, 0, 1.46, -0.12);
  // Kính chắn gió trước & kính hậu: mesh trong suốt riêng (CAR_GLASS) để góc thứ nhất nhìn xuyên ra đường
  // Đèn pha sáng + lưới tản nhiệt + đèn hậu đỏ + 2 gương
  for (const sx of [-0.52, 0.52]) {
    B("headlight", 0.26, 0.16, 0.08, sx, 0.62, 1.35);
    B("taillight", 0.26, 0.16, 0.08, sx, 0.62, -1.35);
    B("yellow", 0.14, 0.1, 0.14, sx * 1.58, 0.92, 0.55);
  }
  B("dark", 0.68, 0.18, 0.06, 0, 0.58, 1.35);
  // Vô-lăng & ghế lái trong khoang
  B("seat", 0.54, 0.52, 0.48, 0, 0.64, -0.28);
  k.add("dark", new THREE.TorusGeometry(0.14, 0.025, 6, 12).rotateX(0.5), [0, 0.88, 0.38]);
  return mergeAll(k.finish());
}

/** [rộng, cao, dày, y, z, nghiêng] hai tấm kính ô tô */
const CAR_GLASS = [
  [1.28, 0.52, 0.05, 1.12, 0.66, -0.2],
  [1.28, 0.5, 0.05, 1.12, -0.84, 0.12],
] as const;

const BODY_BUILDERS: Record<VehicleKind, () => THREE.BufferGeometry | null> = {
  bicycle: buildBicycleBody,
  ebike: buildEbikeBody,
  motorbike: buildMotorbikeBody,
  car: buildCarBody,
};

function Wheel({
  spec,
  speedRef,
  steerRef,
}: {
  spec: WheelSpec;
  speedRef: React.MutableRefObject<number>;
  steerRef?: React.MutableRefObject<number>;
}) {
  const steerG = useRef<THREE.Group>(null);
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const v = speedRef.current;
    if (ref.current && Math.abs(v) > 0.05) ref.current.rotation.x += (v / spec.radius) * Math.min(dt, 0.05);
    if (steerG.current && steerRef) steerG.current.rotation.y = steerAngle(steerRef.current, v);
  });
  return (
    <group ref={steerG} position={spec.pos}>
    <group ref={ref}>
      <mesh rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[spec.radius, spec.radius, spec.width, 14]} />
        <meshStandardMaterial color="#25272b" roughness={0.78} />
      </mesh>
      <mesh rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[spec.radius * 0.62, spec.radius * 0.62, spec.width + 0.012, 10]} />
        <meshStandardMaterial color="#cfd5db" roughness={0.45} />
      </mesh>
      {/* Thanh nan hoa ngang giúp nhìn rõ bánh đang quay */}
      <mesh>
        <boxGeometry args={[spec.width + 0.02, spec.radius * 1.15, 0.035]} />
        <meshStandardMaterial color="#585e66" roughness={0.5} />
      </mesh>
    </group>
    </group>
  );
}

/**
 * Xe dựng từ Meshy (đã tách bánh, nén meshopt + WebP): node `wheel_*` quay quanh trục X theo tốc độ.
 * logo: vị trí/độ nghiêng huy hiệu A trên yếm trước.
 */
const MODELS: Partial<
  Record<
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
    }
  >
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
  adventure: { url: "/models/vehicles/adventure.glb", wheelRadius: 0.32 },
  car: { url: "/models/vehicles/car_hatchback.glb", wheelRadius: 0.31 },
  jeep: { url: "/models/vehicles/jeep.glb", wheelRadius: 0.46 },
  muscle: { url: "/models/vehicles/muscle.glb", wheelRadius: 0.33 },
  sedan_ev: { url: "/models/vehicles/sedan_ev.glb", wheelRadius: 0.35 },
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
  showroom,
}: {
  kind: VehicleCode;
  speedRef: React.MutableRefObject<number>;
  steerRef?: React.MutableRefObject<number>;
  showroom: boolean;
}) {
  const def = MODELS[kind]!;
  const { scene } = useGLTF(def.url);
  const logo = useTexture("/brand/logo.webp");
  logo.colorSpace = THREE.SRGBColorSpace;
  const { root, wheels, frontWheels, steer, crank, pedals, finishes, shadow } = useMemo(() => {
    const root = scene.clone(true);
    const wheels: THREE.Object3D[] = [];
    const frontWheels: THREE.Object3D[] = [];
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
    root.traverse((o) => {
      if (o.name.startsWith("wheel")) {
        wheels.push(o);
        if (!steer && o.name.startsWith("wheel_f")) {
          // Xe không có node `steer` riêng (ô tô, adventure): xoay Y trước X để bánh trước vừa rẽ vừa lăn
          o.rotation.order = "YXZ";
          frontWheels.push(o);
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
    const pedals = ["pedal_l", "pedal_r"]
      .map((n) => root.getObjectByName(n))
      .filter((p): p is THREE.Object3D => !!p);
    // vài mẫu (Jeep) gốc toạ độ cao hơn đáy bánh: kéo đáy xe về y = 0 để bánh không lún xuống mặt đường/bục
    root.position.y -= new THREE.Box3().setFromObject(root).min.y;
    return { root, wheels, frontWheels, steer, crank, pedals, finishes, shadow: showroom ? displayShadow(wheels) : null };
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
    else for (const w of frontWheels) w.rotation.y = ang;
  });
  return (
    <group>
      <primitive object={root} />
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

const BODY_CACHE: Partial<Record<VehicleKind, THREE.BufferGeometry | null>> = {};

function ProceduralVehicle({
  kind,
  speedRef,
  steerRef,
}: {
  kind: VehicleKind;
  speedRef: React.MutableRefObject<number>;
  steerRef?: React.MutableRefObject<number>;
}) {
  // dựng 1 lần mỗi loại xe, dùng chung suốt phiên: huỷ trong cleanup thì StrictMode gỡ/gắn lại sẽ vẽ buffer đã huỷ (lỗi WebGPU)
  const body = (BODY_CACHE[kind] ??= BODY_BUILDERS[kind]());
  return (
    <group name={`vehicle:${kind}`}>
      {body && (
        <mesh geometry={body} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.58} />
        </mesh>
      )}
      {kind === "car" &&
        CAR_GLASS.map(([w, h, d, y, z, rx], i) => (
          <mesh key={i} position={[0, y, z]} rotation-x={rx}>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={COLORS.glass} transparent opacity={0.28} roughness={0.1} depthWrite={false} />
          </mesh>
        ))}
      {WHEEL_SPECS[kind].map((spec, idx) => (
        <Wheel key={idx} spec={spec} speedRef={speedRef} steerRef={spec.pos[2] > 0 ? steerRef : undefined} />
      ))}
    </group>
  );
}

export const VehicleMesh = memo(function VehicleMesh({
  kind,
  speed = 0,
  speedRef: liveSpeed,
  steerRef,
  showroom = false,
}: {
  /** Mã mẫu xe (VEHICLES). */
  kind: VehicleCode;
  speed?: number;
  /** -1..1 (dương = rẽ trái), tay lái/bánh trước xoay theo */
  steerRef?: React.MutableRefObject<number>;
  /** Tốc độ thật mỗi frame (xe của mình); bỏ trống thì dùng `speed`. */
  speedRef?: React.MutableRefObject<number>;
  /** Ánh sáng đèn xe và bóng tiếp xúc khi trưng bày trong showroom. */
  showroom?: boolean;
}) {
  const own = useRef(speed);
  own.current = speed;
  const speedRef = liveSpeed ?? own;
  const fallback = <ProceduralVehicle kind={vehicleKindOf(kind)} speedRef={speedRef} steerRef={steerRef} />;
  // Đang tải GLB thì hiện xe dựng bằng code
  return MODELS[kind] ? (
    <Suspense fallback={fallback}>
      <GlbVehicle kind={kind} speedRef={speedRef} steerRef={steerRef} showroom={showroom} />
    </Suspense>
  ) : (
    fallback
  );
});

export function BicycleMesh({ speed = 0 }: { speed?: number }) {
  return <VehicleMesh kind="bicycle" speed={speed} />;
}
