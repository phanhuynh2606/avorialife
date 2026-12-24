import { useMemo, type ReactNode } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { HOME_CONFIG } from "@avoria/game-config";
import { CONTEXT_ACTION, type FarmProp, type GameBridge } from "./bridge";
import { useContextInteraction } from "./hooks/use-context-interaction";
import { usePlayerPos } from "./hooks/use-player-pos";
import { useDispose } from "./hooks/use-dispose";
import { FARM, houseFootprint, houseSize } from "./farm";
import { useFarmHover } from "./farm/FarmLabels";
import type { BenchSeat } from "./hanoi/hanoi-benches";
import { GARDEN_BENCH_SEATS } from "./surroundings";
import { E, tileSlope, v } from "./kit";
import { YardProp, propKit } from "./yard-prop";

/** Ghế đá trước cổng vườn: bấm vào ghế hoặc nút "Ngồi ghế" để nhân vật tới ngồi (vườn không có chat/biểu cảm). */
export function GardenBenches({ bridge }: { bridge: GameBridge }) {
  const hover = useFarmHover("Ghế đá");
  const sit = (seat: BenchSeat) => {
    hover.clear();
    bridge.send({ type: "sitBench", seat });
  };
  return GARDEN_BENCH_SEATS.map((seat) => (
    <mesh
      key={seat.x}
      position={[seat.x, 0.3, seat.z]}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        sit(seat);
      }}
      onPointerMove={hover.show}
      onPointerOut={hover.clear}
    >
      <boxGeometry args={[1.5, 0.6, 0.45]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  ));
}

/** Bọc vật thể vườn để bấm vào mở panel tương ứng (cùng kiểu giếng/chuồng: con trỏ tay khi rê). */
interface FarmClickProps {
  bridge: GameBridge;
  prop: FarmProp;
  label: string;
  children: ReactNode;
  homeLevel?: number;
}

export function FarmClick({ bridge, prop, label, children, homeLevel }: FarmClickProps) {
  const hover = useFarmHover(label);
  const player = usePlayerPos();
  const porch = homeLevel === undefined ? undefined : houseFootprint(homeLevel)[0]?.[3];
  const open = () => {
    hover.clear();
    bridge.emit({ type: "openFarmProp", prop });
  };
  useContextInteraction(bridge, () => {
    if (porch === undefined || player.z < porch) return null;
    const distance = Math.hypot(player.x - FARM.house[0], player.z - porch);
    return distance <= 2 ? { id: "farm-home", kind: CONTEXT_ACTION.HOME, distance, activate: open } : null;
  });
  return (
    <group
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        open();
      }}
      onPointerMove={hover.show}
      onPointerOut={hover.clear}
    >
      {children}
    </group>
  );
}

// Cấp nhà mở Nhà kho / Bếp đọc từ config nhà, không gõ cứng
const unlockAt = (feature: string) => HOME_CONFIG.houseLevels.find((l) => l.unlocks.includes(feature))?.level ?? Infinity;
// Bếp củi đứng sẵn từ nhà cấp 1; mở theo cấp người chơi ở server, chưa mở thì bảng bếp báo cấp
export const HOUSE_UNLOCK = { chest: unlockAt("chest"), kitchen: 1 };

type Rect = [number, number, number, number];
const foot = ([x, , z]: [number, number, number], hw: number, hd: number): Rect => [x - hw, z - hd, x + hw, z + hd];
/** Chân rương/bếp/bảng cho va chạm người chơi, theo cấp nhà đang mở được vật nào. */
export function farmPropFeet(houseLevel: number): Rect[] {
  return [
    foot(FARM.logBoard, 0.55, 0.15),
    ...(houseLevel >= HOUSE_UNLOCK.chest ? [foot(FARM.chest, 0.55, 0.38)] : []),
    ...(houseLevel >= HOUSE_UNLOCK.kitchen ? [foot(FARM.stove, 0.65, 0.45)] : []),
  ];
}

const BAMBOO = "#b89a55";

/** Giàn giáo tre quanh nhà khi đang nâng cấp: cột 4 góc + thanh ngang mỗi 1,3 m, chung 1 geometry/material. */
export function HouseScaffold({ position, size }: { position: [number, number, number]; size: ReturnType<typeof houseSize> }) {
  const [geo, mat] = useMemo(
    () => [new THREE.CylinderGeometry(0.05, 0.05, 1, 6), new THREE.MeshStandardNodeMaterial({ color: BAMBOO, roughness: 0.8 })],
    [],
  );
  useDispose(geo, (g) => g.dispose());
  useDispose(mat, (m) => m.dispose());
  const H = size.height;
  const hw = size.W / 2 + 0.4;
  const hd = size.D / 2 + 0.4;
  const poles: { p: [number, number, number]; r: [number, number, number]; s: [number, number, number] }[] = [];
  for (const x of [-hw, 0, hw]) for (const z of [-hd, hd]) poles.push({ p: [x, H / 2, z], r: [0, 0, 0], s: [1, H, 1] });
  for (let y = 1.3; y < H; y += 1.3) {
    for (const z of [-hd, hd]) poles.push({ p: [0, y, z], r: [0, 0, Math.PI / 2], s: [1, hw * 2, 1] });
    for (const x of [-hw, hw]) poles.push({ p: [x, y, 0], r: [Math.PI / 2, 0, 0], s: [1, hd * 2, 1] });
  }
  return (
    <group position={position}>
      {poles.map((b, i) => (
        <mesh key={i} geometry={geo} material={mat} position={b.p} rotation={b.r} scale={b.s} castShadow />
      ))}
    </group>
  );
}

function buildChest() {
  const { add, box, finish } = propKit(31);
  // Thân ghép ván ngang trên hai thanh kê, nắp vòm ghép nan dọc
  for (const x of [-0.36, 0.36]) add("wood", box(0.12, 0.07, 0.62), [x, 0.035, 0]);
  for (let i = 0; i < 3; i++) add(i % 2 ? "woodLight" : "wood", box(1, 0.17, 0.62), [0, 0.155 + i * 0.18, 0], E(0, 0, 0), 0.1);
  add("wood", box(0.98, 0.5, 0.58), [0, 0.33, 0]);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI;
    add(i % 2 ? "woodLight" : "wood", box(1.02, 0.05, 0.135), [0, 0.63 + Math.sin(a) * 0.24, Math.cos(a) * 0.3], E(Math.PI / 2 - a, 0, 0), 0.1);
  }
  const lid = new THREE.CylinderGeometry(0.28, 0.28, 0.96, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.8, 1);
  add("wood", lid, [0, 0.62, 0]);
  // Đai sắt ôm thân và nắp, đinh tán, khoá đồng, quai hai đầu
  for (const x of [-0.38, 0.38]) {
    for (const s of [-1, 1]) add("iron", box(0.07, 0.54, 0.02), [x, 0.35, s * 0.32], E(0, 0, 0), 0.03);
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI;
      add("iron", box(0.07, 0.02, 0.14), [x, 0.63 + Math.sin(a) * 0.27, Math.cos(a) * 0.33], E(Math.PI / 2 - a, 0, 0), 0.03);
    }
    for (const y of [0.18, 0.36, 0.54]) add("brass", new THREE.SphereGeometry(0.016, 6, 4), [x, y, 0.332]);
  }
  add("brass", box(0.17, 0.2, 0.03), [0, 0.55, 0.33]);
  add("soot", box(0.03, 0.06, 0.01), [0, 0.52, 0.348]);
  add("brass", new THREE.TorusGeometry(0.045, 0.012, 6, 12, Math.PI), [0, 0.6, 0.35]);
  for (const s of [-1, 1]) add("iron", new THREE.TorusGeometry(0.075, 0.013, 6, 12).rotateY(Math.PI / 2), [s * 0.515, 0.4, 0]);
  return finish();
}

/** Rương gỗ Nhà kho (mở từ nhà cấp 2). */
export function FarmChest({ position }: { position: [number, number, number] }) {
  return <group position={position}><YardProp build={buildChest} /></group>;
}

function buildStove() {
  const { add, box, rod, rnd, finish } = propKit(37);
  // Thân gạch chừa cửa lò, mặt bếp đá, viền gạch quanh miệng ám khói
  for (const s of [-1, 1]) add("brick", box(0.39, 0.62, 0.8), [s * 0.405, 0.31, 0], E(0, 0, 0), 0.03);
  add("brick", box(0.42, 0.24, 0.8), [0, 0.5, 0], E(0, 0, 0), 0.03);
  add("soot", box(0.42, 0.4, 0.5), [0, 0.19, -0.14], E(0, 0, 0), 0);
  add("stone", box(1.28, 0.09, 0.88), [0, 0.665, 0], E(0, 0, 0), 0.03);
  for (const s of [-1, 1]) add("soot", box(0.035, 0.38, 0.03), [s * 0.215, 0.19, 0.395], E(0, 0, 0), 0);
  add("soot", box(0.46, 0.05, 0.03), [0, 0.395, 0.395], E(0, 0, 0), 0);
  // Củi cháy trong lò, lửa ba lưỡi
  for (let i = 0; i < 4; i++) rod("wood", v(-0.14 + i * 0.09, 0.05 + (i % 2) * 0.05, 0.46), v(-0.08 + i * 0.05, 0.08, 0.1), 0.032);
  // Lưỡi lửa bầu ở gốc, nhọn và ngả ở ngọn
  for (const [x, z, k] of [[-0.1, 0.24, 0.75], [0.01, 0.22, 1.1], [0.1, 0.25, 0.7], [-0.04, 0.3, 0.5], [0.06, 0.31, 0.45]] as const)
    add("fire", new THREE.LatheGeometry([[0, 0], [0.05, 0.03], [0.055, 0.08], [0.03, 0.16], [0, 0.25]].map(([r, y]) => new THREE.Vector2(r! * k, y! * k)), 9), [x, 0.09, z], E(rnd() * 0.2, 0, rnd() * 0.5), 0.18);
  // Nồi gang có vung, quai hai bên; ấm nhỏ bên cạnh
  const pot = new THREE.LatheGeometry([[0, 0], [0.17, 0.01], [0.26, 0.09], [0.28, 0.19], [0.25, 0.27], [0.28, 0.29]].map(([r, y]) => new THREE.Vector2(r, y)), 20);
  add("iron", pot, [-0.16, 0.71, 0]);
  add("iron", new THREE.SphereGeometry(0.27, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1), [-0.16, 0.99, 0], E(0, 0, 0), 0.12);
  add("wood", new THREE.SphereGeometry(0.035, 8, 6), [-0.16, 1.09, 0]);
  for (const s of [-1, 1]) add("iron", new THREE.TorusGeometry(0.05, 0.013, 6, 12).rotateX(Math.PI / 2), [-0.16 + s * 0.31, 0.92, 0]);
  add("iron", new THREE.SphereGeometry(0.12, 14, 8).scale(1, 0.85, 1), [0.4, 0.81, 0.05]);
  rod("iron", v(0.48, 0.82, 0.05), v(0.61, 0.92, 0.05), 0.018);
  add("iron", new THREE.TorusGeometry(0.095, 0.01, 5, 12, Math.PI), [0.4, 0.88, 0.05]);
  // Bó củi dựng sát hông bếp
  for (let i = 0; i < 6; i++) rod("woodLight", v(0.5 + (i % 3) * 0.05, 0.04 + Math.floor(i / 3) * 0.08, 0.44), v(0.22 + (i % 3) * 0.02, 0.04 + Math.floor(i / 3) * 0.08, 0.47), 0.034);
  return finish();
}

/** Bếp lò gạch có nồi, đun củi; chỉ đỏ lửa khi đang nấu. */
export function FarmStove({ position, cooking }: { position: [number, number, number]; cooking: boolean }) {
  return <group position={position}><YardProp build={buildStove} lit={cooking} /></group>;
}

function buildLogBoard() {
  const K = propKit(41);
  const { add, box, rod, finish } = K;
  for (const x of [-0.46, 0.46]) {
    add("stone", box(0.16, 0.1, 0.16), [x, 0.05, 0]);
    rod("wood", v(x, 0.05, 0), v(x, 1.5, 0), 0.045);
  }
  // Bảng ghép bốn ván trong khung, mái ngói con che mưa
  for (let i = 0; i < 4; i++) add("woodLight", box(0.86, 0.145, 0.03), [0, 0.83 + i * 0.15, 0.03], E(0, 0, 0), 0.12);
  for (const y of [0.74, 1.37]) add("wood", box(0.96, 0.05, 0.07), [0, y, 0.035]);
  for (const s of [-1, 1]) tileSlope(K, ["tile", "ridge"], v(0, 1.68, 0), v(0, -0.55, s), v(1, 0, 0), 0.36, 1.2, 0.16);
  rod("ridge", v(-0.62, 1.74, 0), v(0.62, 1.74, 0), 0.045);
  // Giấy ghi chép ghim lệch nhau
  for (const [x, y, w, h, a] of [[-0.24, 1.08, 0.27, 0.36, 0.06], [0.08, 1.12, 0.24, 0.28, -0.05], [0.32, 1.0, 0.17, 0.24, 0.1]] as const) {
    const q = E(0, 0, a);
    add("paper", box(w, h, 0.006), [x, y, 0.05], q, 0.04);
    for (let i = 0; i < 5; i++) add("ink", box(w * (i % 2 ? 0.55 : 0.72), 0.011, 0.004), [x, y + h * (0.3 - i * 0.14), 0.055], q, 0.05);
    add("brass", new THREE.SphereGeometry(0.014, 6, 4), [x, y + h * 0.43, 0.056]);
  }
  return finish();
}

/** Bảng gỗ Nhật ký vườn (ai ghé thăm, ai vặt trộm). */
export function FarmLogBoard({ position }: { position: [number, number, number] }) {
  return <group position={position}><YardProp build={buildLogBoard} /></group>;
}
