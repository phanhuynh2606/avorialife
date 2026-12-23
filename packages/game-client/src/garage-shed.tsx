// Lán xe mái ngói đỏ đặt sát mép ngõ bên trái cổng "VƯỜN NHÀ": tự mở rộng khi người chơi sở hữu ô tô,
// đậu chiếc xe đang chọn (VehicleMesh) bên dưới và bấm vào để mở bảng Tủ xe.
import { memo, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import type { VehicleCode } from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { useDispose } from "./hooks/use-dispose";
import { useDisposeMeshes } from "./hooks/use-dispose-meshes";
import { E, makeKit, tileSlope, v } from "./kit";
import { surfaceTexture, type Surface } from "./surface-textures";
import { lampLevel } from "./lamps";
import { curveTube } from "./trees";
import { VehicleMesh, vehicleKindOf } from "./vehicles";
import { useContactShadow } from "./ContactShadows";
import { useFarmHover } from "./farm/FarmLabels";

/** Tâm lán xe đặt ngoài hàng rào trái (gần ao, ngay trước cửa hông z = 12.5), mặt trước quay vào cửa (+X). */
export const GARAGE_POS: [number, number, number] = [-26.2, 0, 12.5];
export const GARAGE_ROT_Y = Math.PI / 2;

const SHED_SIZE = {
  normal: { W: 5.4, D: 3.4, H: 2.55, rise: 0.95 },
  wide: { W: 6.8, D: 4.0, H: 2.75, rise: 1.1 },
} as const;

/** Vùng va chạm thế giới [x0, z0, x1, z1] của Lán xe để nhân vật không đi xuyên qua lán/xe. */
export function garageFoot(hasCar: boolean): [number, number, number, number] {
  const { W, D } = hasCar ? SHED_SIZE.wide : SHED_SIZE.normal;
  const halfW = W / 2 + 0.1; // dọc trục Z sau khi xoay 90°
  const halfD = D / 2 + 0.1; // dọc trục X sau khi xoay 90°
  return [
    GARAGE_POS[0] - halfD,
    GARAGE_POS[2] - halfW,
    GARAGE_POS[0] + halfD,
    GARAGE_POS[2] + halfW,
  ];
}

const COLORS = {
  stone: "#9a968c",
  stoneLight: "#b4afa4",
  pad: "#c98f70",
  wood: "#8f5528",
  woodLight: "#bd7b3d",
  woodDark: "#5e3619",
  roof: "#b84e2e",
  tileRib: "#cf623b",
  ridge: "#9c3e22",
  redCan: "#c93b2e",
  metal: "#6f7780",
  lampCap: "#3c3a36",
  rubber: "#2b2927",
} as const;
const SURFACES: Partial<Record<keyof typeof COLORS, Surface>> = {
  stone: "stone", stoneLight: "stone", pad: "stone", wood: "wood", woodLight: "wood", woodDark: "wood", roof: "plaster", ridge: "plaster", tileRib: "plaster",
};

let signTexCache: THREE.CanvasTexture | null = null;
function garageSignTex() {
  if (signTexCache) return signTexCache;
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 112;
  const g = c.getContext("2d")!;
  g.fillStyle = "#6b3d1c";
  g.fillRect(0, 0, 384, 112);
  for (let i = 0; i < 10; i++) {
    g.fillStyle = i % 2 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.05)";
    g.fillRect(0, i * 11 + 2, 384, 4);
  }
  g.strokeStyle = "#d9a441";
  g.lineWidth = 5;
  g.strokeRect(8, 8, 368, 96);
  g.fillStyle = "#f4c85a";
  g.font = "bold 54px 'Be Vietnam Pro', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("LÁN XE", 192, 58);
  signTexCache = new THREE.CanvasTexture(c);
  signTexCache.colorSpace = THREE.SRGBColorSpace;
  return signTexCache;
}

function buildShed(wide: boolean) {
  const K = makeKit(COLORS, wide ? 83 : 79, SURFACES);
  const { add, box, rod, finish } = K;
  const { W, D, H, rise } = wide ? SHED_SIZE.wide : SHED_SIZE.normal;

  // ── Nền bê tông bo viền đá xám + mép vát cho xe lên xuống
  add("stone", box(W + 0.36, 0.06, D + 0.36), [0, 0.03, 0], E(0, 0, 0), 0.05);
  add("pad", box(W + 0.12, 0.065, D + 0.12), [0, 0.035, 0], E(0, 0, 0), 0.03);
  add("stoneLight", box(W - 0.4, 0.04, 0.32), [0, 0.02, D / 2 + 0.24], E(0.18, 0, 0), 0.04);

  // ── Cột gỗ tròn kê chân đá tảng 2 tầng + cổ cột + giằng góc (6 cột đủ vững cho khổ rộng)
  const xs = [-W / 2 + 0.25, 0, W / 2 - 0.25];
  const zs = [-D / 2 + 0.22, D / 2 - 0.22];
  for (const x of xs) {
    for (const z of zs) {
      add("stone", box(0.34, 0.18, 0.34), [x, 0.15, z], E(0, 0, 0), 0.05);
      add("stoneLight", box(0.26, 0.07, 0.26), [x, 0.27, z], E(0, 0, 0), 0.04);
      rod("wood", v(x, 0.3, z), v(x, H, z), 0.09);
      add("woodLight", new THREE.CylinderGeometry(0.115, 0.115, 0.07, 10), [x, H - 0.14, z], E(0, 0, 0), 0.04);
    }
    // Kèo ngang nối cột trước–sau + thanh kèo chống giữa lên nóc
    rod("wood", v(x, H - 0.04, zs[0]!), v(x, H - 0.04, zs[1]!), 0.075);
    rod("woodLight", v(x, H, 0), v(x, H + rise - 0.06, 0), 0.06);
    for (const sz of [-1, 1]) {
      rod("woodLight", v(x, H - 0.48, sz * (D / 2 - 0.22)), v(x, H - 0.04, sz * (D / 2 - 0.65)), 0.042);
    }
  }

  // ── Xà dọc trước/sau + giằng chéo góc mặt trước
  for (const z of zs) {
    rod("wood", v(-W / 2 - 0.12, H, z), v(W / 2 + 0.12, H, z), 0.08);
    rod("woodDark", v(-W / 2 + 0.25, H - 0.28, z), v(W / 2 - 0.25, H - 0.28, z), 0.045);
  }
  for (const s of [-1, 1]) {
    rod("woodLight", v(s * (W / 2 - 0.25), H - 0.62, zs[1]!), v(s * (W / 2 - 0.72), H - 0.04, zs[1]!), 0.045);
  }

  // ── Vách nan gỗ thưa phía lưng (-z, sát rào) tạo chiều sâu, chống hắt mưa
  const backZ = zs[0]! - 0.06;
  add("woodDark", box(W - 0.4, 0.1, 0.05), [0, 0.45, backZ], E(0, 0, 0), 0.05);
  add("woodDark", box(W - 0.4, 0.1, 0.05), [0, 1.35, backZ], E(0, 0, 0), 0.05);
  const slats = Math.floor((W - 0.6) / 0.24);
  for (let i = 0; i <= slats; i++) {
    const sx = -(W - 0.6) / 2 + (i * (W - 0.6)) / slats;
    add("woodLight", box(0.09, 1.25, 0.03), [sx, 0.92, backZ], E(0, 0, 0), 0.09);
  }

  // ── Kệ nhỏ góc sau-trái: can dầu đỏ + hộp đồ nghề
  const shelfX = -W / 2 + 0.68;
  const shelfZ = backZ + 0.22;
  add("wood", box(0.75, 0.05, 0.28), [shelfX, 0.95, shelfZ], E(0, 0, 0), 0.05);
  add("redCan", box(0.18, 0.26, 0.12), [shelfX - 0.18, 1.11, shelfZ], E(0, 0.15, 0), 0.04);
  add("metal", box(0.32, 0.16, 0.18), [shelfX + 0.14, 1.06, shelfZ], E(0, -0.08, 0), 0.05);

  // Can xăng có quai và nắp, hộp đồ nghề có quai xách
  add("redCan", new THREE.TorusGeometry(0.045, 0.013, 5, 10, Math.PI), [shelfX - 0.2, 1.24, shelfZ], E(0, 0.15, 0), 0.03);
  add("lampCap", new THREE.CylinderGeometry(0.022, 0.022, 0.05, 8), [shelfX - 0.11, 1.26, shelfZ], E(0, 0, 0), 0.03);
  add("lampCap", new THREE.TorusGeometry(0.06, 0.012, 5, 10, Math.PI), [shelfX + 0.14, 1.14, shelfZ], E(0, -0.08, 0), 0.03);
  add("lampCap", box(0.33, 0.012, 0.19), [shelfX + 0.14, 1.09, shelfZ], E(0, -0.08, 0), 0.03);
  // Bảng treo đồ nghề và hai lốp dự phòng áp vách sau, không lấn chỗ đỗ xe
  const toolX = shelfX + 1.25;
  add("wood", box(0.9, 0.6, 0.03), [toolX, 1.2, backZ + 0.04], E(0, 0, 0), 0.05);
  for (let i = 0; i < 4; i++) {
    const tx = toolX - 0.3 + i * 0.2, h = 0.3 - i * 0.04;
    add("metal", box(0.028, h, 0.018), [tx, 1.36 - h / 2, backZ + 0.07], E(0, 0, 0), 0.08);
    add("metal", new THREE.TorusGeometry(0.032, 0.013, 5, 10, Math.PI * 1.5), [tx, 1.36 - h - 0.02, backZ + 0.07], E(0, 0, 0.8), 0.08);
  }
  for (const [i, y] of [0.72, 1.28].entries()) {
    const wx = W / 2 - 0.75 - i * 0.12;
    add("rubber", new THREE.TorusGeometry(0.21, 0.075, 8, 20), [wx, y, backZ + 0.1], E(0, 0, 0), 0.05);
    add("metal", new THREE.TorusGeometry(0.135, 0.02, 6, 18), [wx, y, backZ + 0.1], E(0, 0, 0), 0.05);
  }

  // ── Mái ngói đỏ 2 dốc + hàng ngói ống nổi + bờ nóc + 2 đầu đao cong
  const ovX = 0.42;
  const ovZ = 0.45;
  const halfSpan = D / 2 + ovZ;
  const pitch = Math.atan2(rise, D / 2);
  const slope = halfSpan / Math.cos(pitch);
  const roofW = W + ovX * 2;

  for (const sz of [-1, 1]) tileSlope(K, ["roof", "ridge"], v(0, H + rise + 0.05, 0), v(0, -Math.tan(pitch), sz), v(1, 0, 0), slope, roofW);
  // Bờ nóc + đầu đao cong 2 bên giống cổng "VƯỜN NHÀ"
  const ridgeY = H + rise + 0.1;
  rod("ridge", v(-roofW / 2, ridgeY, 0), v(roofW / 2, ridgeY, 0), 0.075);
  for (const s of [-1, 1]) {
    add(
      "tileRib",
      curveTube(v(s * (roofW / 2 - 0.04), ridgeY, 0), v(s * (roofW / 2 + 0.22), ridgeY + 0.02, 0), v(s * (roofW / 2 + 0.34), ridgeY + 0.26, 0), 0.065, 0.022, 5, 5),
      v(0, 0, 0),
      E(0, 0, 0),
      0.04,
    );
  }
  // Đầu hồi nan gỗ tam giác ở 2 đầu mái
  const gable = new THREE.Shape([
    new THREE.Vector2(-D / 2, 0),
    new THREE.Vector2(D / 2, 0),
    new THREE.Vector2(0, rise),
  ]);
  for (const s of [-1, 1]) {
    add(
      "woodDark",
      new THREE.ExtrudeGeometry(gable, { depth: 0.06, bevelEnabled: false }).rotateY(Math.PI / 2),
      [s * (W / 2 - 0.25) - 0.03, H, 0],
      E(0, 0, 0),
      0.05,
    );
  }

  // Chụp đèn kim loại treo dưới xà trước
  for (const lx of [-1.45, 1.45]) {
    add("lampCap", new THREE.ConeGeometry(0.16, 0.1, 10), [lx, H - 0.18, zs[1]! - 0.12], E(0, 0, 0), 0.04);
  }

  const eaveZ = halfSpan;
  const eaveY = H - ovZ * (rise / (D / 2)) + 0.05;
  return { geos: finish(), W, D, H, frontZ: zs[1]!, eaveZ, eaveY };
}

export const GarageShed = memo(function GarageShed({
  bridge,
  vehicle,
  vehiclePaint,
  vehiclePlate,
  hasCar = false,
  night = 0,
  castShadow = true,
}: {
  bridge: GameBridge;
  /** Xe đang chọn để đậu dưới lán (null = lán trống). */
  vehiclePaint?: import("@avoria/game-config").VehiclePaint;
  vehiclePlate?: string;
  vehicle?: VehicleCode | null;
  /** Sở hữu ít nhất 1 ô tô → tự mở rộng kích thước lán. */
  hasCar?: boolean;
  night?: number;
  castShadow?: boolean;
}) {
  const { geos, H, frontZ, eaveZ, eaveY } = useMemo(() => buildShed(hasCar), [hasCar]);
  useDispose(geos, (list) => list.forEach(([, g]) => g.dispose()));
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  useDisposeMeshes(() => meshRefs.current);
  const parked = useRef<THREE.Group>(null);
  useContactShadow(parked, vehicle ? vehicleKindOf(vehicle) : undefined);
  const signTex = useMemo(garageSignTex, []);
  useDispose(signTex, (texture) => texture.dispose());
  const k = lampLevel(night);
  const lampXs = [-1.45, 1.45];
  const hover = useFarmHover("Lán xe");

  return (
    <group
      position={GARAGE_POS}
      rotation-y={GARAGE_ROT_Y}
      onClick={(e) => {
        e.stopPropagation();
        hover.clear();
        bridge.emit({ type: "openGarage" });
      }}
      onPointerMove={hover.show}
      onPointerOut={hover.clear}
    >
      {geos.map(([part, geo], index) => (
        <mesh key={part} ref={(mesh) => { meshRefs.current[index] = mesh; }} geometry={geo} dispose={null} castShadow={castShadow} receiveShadow>
          <meshStandardMaterial vertexColors map={SURFACES[part] ? surfaceTexture(SURFACES[part]) : null} roughness={part === "metal" ? 0.45 : 0.85} metalness={part === "metal" ? 0.35 : 0} flatShading={part === "roof"} side={part === "roof" ? THREE.DoubleSide : THREE.FrontSide} />
        </mesh>
      ))}
      {/* Biển gỗ "LÁN XE" treo ngay mép ngoài diềm mái trước để không bị mái che khuất */}
      <mesh position={[0, eaveY + 0.05, eaveZ + 0.05]} castShadow={castShadow}>
        <boxGeometry args={[1.5, 0.42, 0.05]} />
        <meshStandardMaterial color="#6b3d1c" roughness={0.85} />
      </mesh>
      <mesh position={[0, eaveY + 0.05, eaveZ + 0.08]}>
        <planeGeometry args={[1.42, 0.36]} />
        <meshStandardMaterial map={signTex} roughness={0.75} />
      </mesh>
      {/* Bóng đèn vàng treo dưới mái, tự sáng ấm áp ban đêm (emissive, không tốn đèn thật) */}
      {lampXs.map((lx) => (
        <mesh key={lx} position={[lx, H - 0.25, frontZ - 0.12]}>
          <sphereGeometry args={[0.075, 10, 8]} />
          <meshStandardMaterial color="#fff4d6" emissive="#ffc86e" emissiveIntensity={0.2 + k * 4.5} roughness={0.25} />
        </mesh>
      ))}
      {/* Xe đang chọn đậu song song cửa hông, đầu hướng ra ngõ (+Z thế giới) */}
      {vehicle && (
        <group ref={parked} position={[0, 0.065, 0.05]} rotation-y={-Math.PI / 2}>
          <VehicleMesh customization={vehiclePaint} plate={vehiclePlate} kind={vehicle} />
        </group>
      )}
    </group>
  );
});
