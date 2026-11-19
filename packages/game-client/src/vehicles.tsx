// 4 mẫu phương tiện 3D phong vị Hà Nội (Xe đạp · Xe đạp điện · Xe máy · Ô tô mini), dựng bằng makeKit + bánh quay theo vận tốc.
import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { VehicleKind } from "@avoria/game-config";
import { E, makeKit, v } from "./kit";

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

export const VEHICLE_SEAT_Y: Record<VehicleKind, number> = {
  bicycle: 0.34,
  ebike: 0.36,
  motorbike: 0.4,
  car: 0.24,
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
  // Kính chắn gió trước & kính hậu
  B("glass", 1.28, 0.52, 0.05, 0, 1.12, 0.66, -0.2);
  B("glass", 1.28, 0.5, 0.05, 0, 1.12, -0.84, 0.12);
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

const BODY_BUILDERS: Record<VehicleKind, () => THREE.BufferGeometry | null> = {
  bicycle: buildBicycleBody,
  ebike: buildEbikeBody,
  motorbike: buildMotorbikeBody,
  car: buildCarBody,
};

function Wheel({
  spec,
  speedRef,
}: {
  spec: WheelSpec;
  speedRef: React.MutableRefObject<number>;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (ref.current && speedRef.current > 0.05) {
      ref.current.rotation.x += (speedRef.current / spec.radius) * Math.min(dt, 0.05);
    }
  });
  return (
    <group ref={ref} position={spec.pos}>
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
  );
}

export const VehicleMesh = memo(function VehicleMesh({
  kind,
  speed = 0,
}: {
  kind: VehicleKind;
  speed?: number;
}) {
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const body = useMemo(() => BODY_BUILDERS[kind](), [kind]);
  useEffect(() => () => body?.dispose(), [body]);
  return (
    <group name={`vehicle:${kind}`}>
      {body && (
        <mesh geometry={body} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.58} />
        </mesh>
      )}
      {WHEEL_SPECS[kind].map((spec, idx) => (
        <Wheel key={idx} spec={spec} speedRef={speedRef} />
      ))}
    </group>
  );
});

export function BicycleMesh({ speed = 0 }: { speed?: number }) {
  return <VehicleMesh kind="bicycle" speed={speed} />;
}
