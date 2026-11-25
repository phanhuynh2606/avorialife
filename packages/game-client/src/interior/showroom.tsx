// Showroom ô tô trong nhà 44 × 30 m: 4 khu (Phổ thông, Sang trọng, Huyền thoại giữa phòng, Cao cấp trên sân khấu cuối),
// lễ tân có Anh Khoa, góc chờ sofa. Toạ độ phòng (x, y) vẽ ra 3D là (x, 0, y). Gần xe hiện bảng giá, E mở bảng mua; ra cửa thì về phố.
import { Environment } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useMemo, useRef, useState } from "react";
import { useDispose } from "../hooks/use-dispose";
import * as THREE from "three/webgpu";
import { INTERIORS, VEHICLES, type InteriorSlot, type ShowroomDef } from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { RemotePlayers } from "../RemotePlayers";
import { VehicleMesh } from "../vehicles";
import { KeyPrompt, Plant, RoomShell, Sofa, ZoneSign, useKeyE, useRoomDoor } from "./shell";

const STAGE_H = 0.45;
// đứng trong bán kính này quanh tâm bục thì bảng giá sáng lên, E mở bảng mua
const NEAR = 4.2;
const vnd = (n: number) => n.toLocaleString("vi-VN");
const TIER: Record<string, [string, string]> = {
  basic: ["CƠ BẢN", "#7a8a6a"],
  mid: ["TRUNG BÌNH", "#3f7fb8"],
  luxury: ["SANG TRỌNG", "#8a5cc0"],
  premium: ["CAO CẤP", "#d07a1e"],
  legend: ["HUYỀN THOẠI", "#b8862b"],
};

/** Bảng thông số đứng trước xe như showroom thật: dải màu hạng, tên, giá Xu/KC, cấp mở. */
function makeSpecBoard(car: string) {
  const v = VEHICLES[car]!;
  const [tier, color] = TIER[v.tier] ?? ["", "#555"];
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 320;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1c1e23";
  g.beginPath();
  g.roundRect(0, 0, 512, 320, 22);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(0, 0, 512, 64, [22, 22, 0, 0]);
  g.fill();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  g.font = "800 34px 'Be Vietnam Pro', sans-serif";
  g.fillText(tier, 256, 34);
  g.font = "800 46px 'Be Vietnam Pro', sans-serif";
  g.fillText(v.name, 256, 112);
  g.fillStyle = "#f6c948";
  g.font = "800 50px 'Be Vietnam Pro', sans-serif";
  g.fillText(`🪙 ${vnd(v.priceXu)}`, 256, 182);
  g.fillStyle = "#c9b6ff";
  g.font = "700 36px 'Be Vietnam Pro', sans-serif";
  g.fillText(v.priceGems != null ? `💎 ${vnd(v.priceGems)} KC` : "Không bán bằng KC", 256, 238);
  g.fillStyle = "#c8c2b6";
  g.font = "600 30px 'Be Vietnam Pro', sans-serif";
  g.fillText(`Cấp ${v.unlockLevel} · ${Math.round(v.speed * 3.6)} km/h`, 256, 290);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function SpecStand({ car, near }: { car: string; near: boolean }) {
  const tex = useMemo(() => makeSpecBoard(car), [car]);
  useDispose(tex, (t) => t.dispose());
  return (
    <group>
      <mesh position-y={0.5}>
        <cylinderGeometry args={[0.04, 0.04, 1, 8]} />
        <meshStandardMaterial color="#9a9a9a" metalness={0.9} roughness={0.3} />
      </mesh>
      <mesh position-y={0.02}>
        <cylinderGeometry args={[0.25, 0.25, 0.04, 16]} />
        <meshStandardMaterial color="#555" metalness={0.8} roughness={0.3} />
      </mesh>
      {/* nghiêng ra sau cho người đứng trước đọc dễ */}
      <mesh position-y={1.15} rotation-x={-0.25}>
        <planeGeometry args={[1.25, 0.78]} />
        <meshBasicMaterial map={tex} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      {near && <KeyPrompt y={1.9} text="Xem & mua xe" />}
    </group>
  );
}

function Car({ slot, near, onStage }: { slot: InteriorSlot; near: boolean; onStage: boolean }) {
  const g = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (slot.spin && g.current) g.current.rotation.y += dt * 0.3;
  });
  const base = onStage ? STAGE_H : 0;
  const legend = slot.car === "classic";
  return (
    <group position={[slot.x, base, slot.y]}>
      {slot.spin ? (
        <mesh position={[0, 0.1, 0]} receiveShadow>
          <cylinderGeometry args={[legend ? 3 : 2.7, legend ? 3.1 : 2.8, 0.2, 56]} />
          <meshStandardMaterial color={legend ? "#d9b76a" : "#1d2026"} metalness={0.8} roughness={0.2} />
        </mesh>
      ) : (
        <mesh position={[0, 0.08, 0]} rotation-y={slot.yaw} receiveShadow>
          {/* dài theo thân xe (xe hướng +Z) */}
          <boxGeometry args={[3, 0.16, 5.4]} />
          <meshStandardMaterial color="#f7f4ee" roughness={0.3} />
        </mesh>
      )}
      <group ref={g} position-y={slot.spin ? 0.2 : 0.16} rotation-y={slot.yaw}>
        <VehicleMesh kind={slot.car} />
      </group>
      {/* đèn rọi riêng từng xe; Huyền thoại sáng hơn */}
      <pointLight position={[0, 4.5, 0]} intensity={legend ? 60 : 30} distance={9} color="#fff1d6" />
      {legend &&
        [0, 1, 2, 3].map((i) => {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          return (
            <mesh key={i} position={[Math.cos(a) * 3.4, 0.45, Math.sin(a) * 3.4]}>
              <cylinderGeometry args={[0.06, 0.09, 0.9, 10]} />
              <meshStandardMaterial color="#d9b76a" metalness={0.9} roughness={0.25} />
            </mesh>
          );
        })}
      {legend && (
        <mesh position-y={0.8} rotation-x={Math.PI / 2}>
          <torusGeometry args={[3.4, 0.035, 6, 64]} />
          <meshStandardMaterial color="#8b1c24" />
        </mesh>
      )}
      {/* bảng đứng trước mũi xe: xe chéo thì bảng xoay theo (xe xoay tròn thì đứng thẳng) */}
      <group rotation-y={slot.spin ? 0 : slot.yaw}>
        <group position={[0, 0, onStage ? 3.9 : 3.3]}>
          <SpecStand car={slot.car} near={near} />
        </group>
      </group>
    </group>
  );
}

/** `code`: mã phòng trong INTERIORS (game-config). */
export function Showroom({ bridge, code }: { bridge: GameBridge; code: string }) {
  const def = INTERIORS[code] as ShowroomDef;
  const { w, d, stage, counter } = def;
  const playerPos = useRoomDoor(bridge, code);
  const [near, setNear] = useState<number | null>(null);
  const nearRef = useRef<number | null>(null);
  useFrame(() => {
    const p = { x: playerPos.x, y: playerPos.z };
    let best: number | null = null;
    let bestD = NEAR;
    def.slots.forEach((s, i) => {
      // xe trên sân khấu: đứng dưới mép sân khấu cũng tính là gần
      const sy = s.y < stage.y + stage.h ? stage.y + stage.h : s.y;
      const dist = Math.hypot(s.x - p.x, sy - p.y);
      if (dist < bestD) [best, bestD] = [i, dist];
    });
    if (best !== nearRef.current) setNear((nearRef.current = best));
  });
  useKeyE(() => {
    const p = { x: playerPos.x, y: playerPos.z };
    if (nearRef.current !== null || Math.hypot(counter.x - p.x, counter.y - p.y) < 3)
      bridge.emit({ type: "openCityPoi", code: def.poi });
  });

  return (
    <group>
      {/* phản chiếu môi trường để sơn/kính xe bóng lên thay vì đen đặc */}
      <Suspense fallback={null}>
        <Environment preset="lobby" environmentIntensity={0.55} />
      </Suspense>
      <hemisphereLight args={["#fff8ec", "#b9b2a6", 0.9]} />
      {/* sàn đá bóng + lối đi thảm từ cửa vào sân khấu */}
      <mesh rotation-x={-Math.PI / 2} position={[w / 2, 0, d / 2]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#efeae2" roughness={0.12} metalness={0.15} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[w / 2, 0.006, (stage.y + stage.h + d) / 2]}>
        <planeGeometry args={[4, d - stage.y - stage.h]} />
        <meshStandardMaterial color="#3b3f47" roughness={0.9} />
      </mesh>
      {def.zones
        .filter((z) => z.name !== "Cao cấp")
        .map((z) => (
          <group key={z.name}>
            <mesh rotation-x={-Math.PI / 2} position={[z.x + z.w / 2, 0.004, z.y + z.d / 2]}>
              <planeGeometry args={[z.w, z.d]} />
              <meshStandardMaterial color={z.color} roughness={0.6} />
            </mesh>
            <ZoneSign name={z.name} x={z.x + z.w / 2} y={z.name === "Huyền thoại" ? z.y - 0.5 : z.y + 0.6} h={z.name === "Huyền thoại" ? 4.6 : 3.4} />
          </group>
        ))}
      {/* sân khấu Cao cấp + màn LED phía sau */}
      <mesh position={[stage.x + stage.w / 2, STAGE_H / 2, stage.y + stage.h / 2]} receiveShadow>
        <boxGeometry args={[stage.w, STAGE_H, stage.h]} />
        <meshStandardMaterial color="#22252b" metalness={0.4} roughness={0.3} />
      </mesh>
      <mesh position={[stage.x + stage.w / 2, STAGE_H + 0.02, stage.y + stage.h - 0.05]}>
        <boxGeometry args={[stage.w, 0.04, 0.1]} />
        <meshBasicMaterial color="#ffd27a" toneMapped={false} />
      </mesh>
      <mesh position={[w / 2, 3.6, 0.15]}>
        <planeGeometry args={[30, 4.4]} />
        <meshBasicMaterial color="#132a45" toneMapped={false} />
      </mesh>
      <ZoneSign name="Cao cấp" x={w / 2} y={0.4} h={6.4} size={5} />
      <RoomShell code={code} npc="npc_anh_khoa" counterLabel="Lễ tân · Anh Khoa" backWall="#2c2f35" />
      {/* góc chờ: sofa, bàn trà, chậu cây */}
      <Sofa x={34.8} y={26} />
      <Sofa x={39.3} y={26} />
      <mesh position={[36.5, 0.25, 27.7]}>
        <boxGeometry args={[1.8, 0.5, 1]} />
        <meshStandardMaterial color="#e9e2d6" roughness={0.25} />
      </mesh>
      {[
        [2, 28.5],
        [42, 28.5],
        [17.5, 28.5],
        [26.5, 28.5],
        [2, 11],
        [42, 11],
      ].map(([x, y]) => (
        <Plant key={`${x}:${y}`} x={x!} y={y!} />
      ))}
      {def.slots.map((s, i) => (
        <Car key={s.car} slot={s} near={near === i} onStage={s.y < stage.y + stage.h} />
      ))}
      <RemotePlayers bridge={bridge} />
    </group>
  );
}
