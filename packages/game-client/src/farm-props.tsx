import { useMemo, type ReactNode } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { HOME_CONFIG } from "@avoria/game-config";
import { CONTEXT_ACTION, type FarmProp, type GameBridge } from "./bridge";
import { useContextInteraction } from "./hooks/use-context-interaction";
import { usePlayerPos } from "./hooks/use-player-pos";
import { useDispose } from "./hooks/use-dispose";
import { FARM, houseFootprint } from "./farm";
import { useFarmHover } from "./farm/FarmLabels";
import { nearestBenchSeat, type BenchSeat } from "./hanoi/hanoi-benches";
import { GARDEN_BENCH_SEATS } from "./surroundings";

/** Ghế đá trước cổng vườn: bấm vào ghế hoặc nút "Ngồi ghế" để nhân vật tới ngồi (vườn không có chat/biểu cảm). */
export function GardenBenches({ bridge }: { bridge: GameBridge }) {
  const hover = useFarmHover("Ghế đá");
  const player = usePlayerPos();
  const sit = (seat: BenchSeat) => {
    hover.clear();
    bridge.send({ type: "sitBench", seat });
  };
  useContextInteraction(bridge, () => {
    const seat = nearestBenchSeat(player.x, player.z, undefined, GARDEN_BENCH_SEATS);
    return seat && {
      id: `garden-bench:${seat.x}`,
      kind: CONTEXT_ACTION.SIT,
      distance: Math.hypot(player.x - seat.x, player.z - seat.z),
      activate: () => sit(seat),
    };
  });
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

const WOOD = "#8a5a2b";
const BAMBOO = "#b89a55";

/** Giàn giáo tre quanh nhà khi đang nâng cấp: cột 4 góc + 3 tầng thanh ngang, chung 1 geometry/material. */
export function HouseScaffold({ position, width, depth }: { position: [number, number, number]; width: number; depth: number }) {
  const [geo, mat] = useMemo(
    () => [new THREE.CylinderGeometry(0.05, 0.05, 1, 6), new THREE.MeshStandardNodeMaterial({ color: BAMBOO, roughness: 0.8 })],
    [],
  );
  useDispose(geo, (g) => g.dispose());
  useDispose(mat, (m) => m.dispose());
  const H = 4.2;
  const hw = width / 2 + 0.4;
  const hd = depth / 2 + 0.4;
  const poles: { p: [number, number, number]; r: [number, number, number]; s: [number, number, number] }[] = [];
  for (const x of [-hw, 0, hw]) for (const z of [-hd, hd]) poles.push({ p: [x, H / 2, z], r: [0, 0, 0], s: [1, H, 1] });
  for (const y of [1.3, 2.6, 3.9]) {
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

/** Rương gỗ Nhà kho (mở từ nhà cấp 2). */
export function FarmChest({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[1, 0.6, 0.65]} />
        <meshStandardMaterial color={WOOD} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.62, 0]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.33, 0.33, 1, 12, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color="#9b6833" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.5, 0.33]}>
        <boxGeometry args={[0.14, 0.18, 0.04]} />
        <meshStandardMaterial color="#d4a72c" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  );
}

/** Bếp lò đất có nồi (mở từ nhà cấp 3). */
export function FarmStove({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 0.7, 0.8]} />
        <meshStandardMaterial color="#a0603a" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.25, 0.41]}>
        <boxGeometry args={[0.4, 0.3, 0.02]} />
        <meshStandardMaterial color="#e8792e" emissive="#c2410c" emissiveIntensity={0.8} />
      </mesh>
      <mesh position={[0, 0.85, 0]} castShadow>
        <cylinderGeometry args={[0.3, 0.24, 0.3, 14]} />
        <meshStandardMaterial color="#3f3f46" metalness={0.5} roughness={0.5} />
      </mesh>
    </group>
  );
}

/** Bảng gỗ Nhật ký vườn (ai ghé thăm, ai vặt trộm). */
export function FarmLogBoard({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {[-0.4, 0.4].map((x) => (
        <mesh key={x} position={[x, 0.6, 0]} castShadow>
          <boxGeometry args={[0.08, 1.2, 0.08]} />
          <meshStandardMaterial color={WOOD} roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0, 1.05, 0.05]} castShadow>
        <boxGeometry args={[1, 0.6, 0.06]} />
        <meshStandardMaterial color="#c89a5e" roughness={0.9} />
      </mesh>
      {[0.15, 0, -0.15].map((y) => (
        <mesh key={y} position={[0, 1.05 + y, 0.085]}>
          <boxGeometry args={[0.7, 0.04, 0.01]} />
          <meshStandardMaterial color="#5b3a1a" />
        </mesh>
      ))}
    </group>
  );
}
