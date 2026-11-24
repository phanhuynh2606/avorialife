// Showroom ô tô trong nhà 44 × 30 m: 4 khu (Phổ thông, Sang trọng, Huyền thoại giữa phòng, Cao cấp trên sân khấu cuối),
// lễ tân có Anh Khoa, góc chờ sofa. Toạ độ phòng (x, y) vẽ ra 3D là (x, 0, y). Gần xe hiện bảng giá, E mở bảng mua; ra cửa thì về phố.
import { Environment, Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useDispose } from "../hooks/use-dispose";
import * as THREE from "three/webgpu";
import { INTERIORS, VEHICLES, nearInteriorDoor, type InteriorSlot } from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { setIndoorFloor } from "../city-surface";
import { usePlayerPos } from "../hooks/use-player-pos";
import { NpcModel } from "../npcs";
import { RemotePlayers } from "../RemotePlayers";
import { VehicleMesh } from "../vehicles";
import { createFoliageMaterial, foliageBuilder } from "../hanoi/nha-ong";

const WALL_H = 7;
const STAGE_H = 0.45;
// đứng trong bán kính này quanh tâm bục thì bảng giá sáng lên, E mở bảng mua
const NEAR = 4.2;
const vnd = (n: number) => n.toLocaleString("vi-VN");
// trần chỉ thấy từ dưới nhìn lên (mặt quay xuống)
const CEIL = { side: THREE.FrontSide };
// tường/trần chắn camera: lăn chuột lùi camera chạm tường thì tự kéo vào, không lọt ra ngoài thấy cả hộp phòng
const BLOCK = { camBlock: true };

/** Chậu cây hoa: thẻ lá + hoa (atlas như cây cảnh ngoài phố) mọc từ miệng chậu, dựng một lần dùng chung. */
let plantGeo: THREE.BufferGeometry | null = null;
function plantGeometry() {
  if (plantGeo) return plantGeo;
  const F = foliageBuilder(37);
  const root = new THREE.Vector3(0, 0.7, 0);
  const crown = new THREE.Vector3(0, 1.3, 0);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + F.rnd() * 0.5;
    // cứ 2 thẻ có 1 thẻ hoa cho chậu có màu
    F.card(root, new THREE.Vector3(Math.sin(a), 0.7 + F.rnd() * 1.1, Math.cos(a)), 0.55 + F.rnd() * 0.3, 0.3, i % 2 ? 1 : 0, 0.3, crown);
  }
  return (plantGeo = F.geometry());
}

function Plant({ x, y }: { x: number; y: number }) {
  const mat = useMemo(() => createFoliageMaterial(), []);
  return (
    <group position={[x, 0, y]}>
      <mesh position-y={0.35}>
        <cylinderGeometry args={[0.38, 0.3, 0.7, 20]} />
        <meshStandardMaterial color="#e9e2d6" roughness={0.35} />
      </mesh>
      <mesh position-y={0.68} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.36, 20]} />
        <meshStandardMaterial color="#4a3526" />
      </mesh>
      <mesh geometry={plantGeometry()} material={mat} dispose={null} />
    </group>
  );
}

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
      {near && (
        <Html center position={[0, 1.9, 0]} style={{ pointerEvents: "none" }} zIndexRange={[20, 0]}>
          <div className="sr-prompt">
            <kbd>E</kbd> Xem &amp; mua xe
          </div>
        </Html>
      )}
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

/** Biển treo khu: sprite 3D (tường/xe che được), chữ vàng trên nền tối viền vàng. */
function ZoneSign({ name, x, y, h, size = 3 }: { name: string; x: number; y: number; h: number; size?: number }) {
  const sprite = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 96;
    const g = c.getContext("2d")!;
    g.fillStyle = "#1f2128";
    g.beginPath();
    g.roundRect(8, 8, 496, 80, 14);
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = "#c9a24a";
    g.stroke();
    g.fillStyle = "#f6d48a";
    g.font = "700 44px serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(name.toUpperCase(), 256, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true }));
    sp.scale.set(size, (size * 96) / 512, 1);
    return sp;
  }, [name, size]);
  useDispose(sprite, (sp) => {
    sp.material.map?.dispose();
    sp.material.dispose();
  });
  return <primitive object={sprite} position={[x, h, y]} />;
}

function Sofa({ x, y }: { x: number; y: number }) {
  return (
    <group position={[x, 0, y]}>
      <mesh position-y={0.25}>
        <boxGeometry args={[3.6, 0.5, 1]} />
        <meshStandardMaterial color="#6e4b3a" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.65, 0.4]}>
        <boxGeometry args={[3.6, 0.8, 0.2]} />
        <meshStandardMaterial color="#5b3c2e" roughness={0.8} />
      </mesh>
    </group>
  );
}

/** `code`: mã phòng trong INTERIORS (game-config). */
export function Showroom({ bridge, code }: { bridge: GameBridge; code: string }) {
  const def = INTERIORS[code]!;
  const { w, d, stage, counter } = def;
  const playerPos = usePlayerPos();
  const [near, setNear] = useState<number | null>(null);
  const nearRef = useRef<number | null>(null);
  const atDoor = useRef(true);
  useEffect(() => {
    setIndoorFloor(true);
    return () => setIndoorFloor(false);
  }, []);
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
    // vừa vào đứng sát cửa: phải bước vào trong rồi quay ra mới tính là ra
    const door = nearInteriorDoor(code, p);
    if (door && !atDoor.current) bridge.emit({ type: "leaveInterior" });
    atDoor.current = door;
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.code !== "KeyE" || e.repeat || (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName))) return;
      const p = { x: playerPos.x, y: playerPos.z };
      if (nearRef.current !== null || Math.hypot(counter.x - p.x, counter.y - p.y) < 3)
        bridge.emit({ type: "openCityPoi", code: def.poi });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [bridge, counter, playerPos, def.poi]);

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
      {/* tường: trong đá tối, hai bên ốp gỗ chân + sơn kem */}
      <mesh position={[w / 2, WALL_H / 2, -0.1]} userData={BLOCK}>
        <boxGeometry args={[w, WALL_H, 0.2]} />
        <meshStandardMaterial color="#2c2f35" roughness={0.6} />
      </mesh>
      {[-0.1, w + 0.1].map((x) => (
        <group key={x}>
          <mesh position={[x, WALL_H / 2, d / 2]} userData={BLOCK}>
            <boxGeometry args={[0.2, WALL_H, d]} />
            <meshStandardMaterial color="#f1ece4" />
          </mesh>
          <mesh position={[x + (x < 0 ? 0.12 : -0.12), 0.7, d / 2]}>
            <boxGeometry args={[0.06, 1.4, d]} />
            <meshStandardMaterial color="#7a5232" roughness={0.6} />
          </mesh>
        </group>
      ))}
      {/* mặt tiền kính, chừa cửa giữa */}
      {[
        [(def.door.x - 1.6) / 2, def.door.x - 1.6],
        [(w + def.door.x + 1.6) / 2, w - def.door.x - 1.6],
      ].map(([cx, len]) => (
        <mesh key={cx} position={[cx!, WALL_H / 2, d + 0.05]} userData={BLOCK}>
          <boxGeometry args={[len!, WALL_H, 0.08]} />
          <meshStandardMaterial color="#a9cde0" transparent opacity={0.22} roughness={0.05} />
        </mesh>
      ))}
      {/* trần + dải đèn (chỉ thấy từ dưới) */}
      <mesh rotation-x={Math.PI / 2} position={[w / 2, WALL_H, d / 2]} userData={BLOCK}>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#f4f1ec" {...CEIL} />
      </mesh>
      {[8, 15, 22, 29, 36].map((x) => (
        <mesh key={x} rotation-x={Math.PI / 2} position={[x, WALL_H - 0.02, d / 2]}>
          <planeGeometry args={[0.35, d - 4]} />
          <meshBasicMaterial color="#fffaf0" toneMapped={false} {...CEIL} />
        </mesh>
      ))}
      {/* cảnh phố đêm sau mặt kính (thay nền trời đen) */}
      <mesh position={[w / 2, WALL_H / 2, d + 3]}>
        <planeGeometry args={[w + 10, WALL_H + 4]} />
        <meshBasicMaterial color="#2b3a4c" toneMapped={false} />
      </mesh>
      <mesh position={[w / 2, 0.5, d + 2.9]}>
        <planeGeometry args={[w + 10, 1]} />
        <meshBasicMaterial color="#4b5563" toneMapped={false} />
      </mesh>
      {/* khung nhôm mặt kính mỗi 4 m */}
      {Array.from({ length: 12 }, (_, i) => i * 4).filter((x) => Math.abs(x - def.door.x) > 2.2).map((x) => (
        <mesh key={x} position={[x, WALL_H / 2, d + 0.05]}>
          <boxGeometry args={[0.12, WALL_H, 0.14]} />
          <meshStandardMaterial color="#2b2e33" metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      {/* cửa kính đôi: khung nhôm, 2 cánh kính, tay nắm, biển LỐI RA */}
      <group position={[def.door.x, 0, d + 0.05]}>
        {[-1.6, 1.6].map((x) => (
          <mesh key={x} position={[x, 1.6, 0]}>
            <boxGeometry args={[0.16, 3.2, 0.2]} />
            <meshStandardMaterial color="#2b2e33" metalness={0.6} roughness={0.4} />
          </mesh>
        ))}
        <mesh position={[0, 3.25, 0]}>
          <boxGeometry args={[3.36, 0.16, 0.2]} />
          <meshStandardMaterial color="#2b2e33" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, (3.33 + WALL_H) / 2, 0]} userData={BLOCK}>
          <boxGeometry args={[3.36, WALL_H - 3.33, 0.08]} />
          <meshStandardMaterial color="#a9cde0" transparent opacity={0.22} roughness={0.05} />
        </mesh>
        {[-0.78, 0.78].map((x) => (
          <group key={x} position={[x, 1.6, 0]}>
            <mesh userData={BLOCK}>
              <boxGeometry args={[1.5, 3.1, 0.05]} />
              <meshStandardMaterial color="#b8dcef" transparent opacity={0.3} roughness={0.05} />
            </mesh>
            <mesh position={[x < 0 ? 0.6 : -0.6, 0, 0.08]}>
              <boxGeometry args={[0.05, 0.9, 0.05]} />
              <meshStandardMaterial color="#d8d8d8" metalness={0.9} roughness={0.2} />
            </mesh>
          </group>
        ))}
      </group>
      <ZoneSign name="Lối ra" x={def.door.x} y={d - 0.15} h={3.75} size={1.6} />
      {/* thảm đỏ cửa */}
      <mesh rotation-x={-Math.PI / 2} position={[def.door.x, 0.01, d - 0.8]}>
        <planeGeometry args={[3, 1.6]} />
        <meshStandardMaterial color="#8a2f2f" />
      </mesh>
      {/* lễ tân: quầy gỗ + Anh Khoa đứng sau quầy */}
      <mesh position={[counter.x, 0.55, counter.y]} castShadow>
        <boxGeometry args={[5, 1.1, 1.2]} />
        <meshStandardMaterial color="#6b4423" roughness={0.45} />
      </mesh>
      <mesh position={[counter.x, 1.12, counter.y]}>
        <boxGeometry args={[5.1, 0.05, 1.3]} />
        <meshStandardMaterial color="#e9e2d6" roughness={0.2} />
      </mesh>
      <Suspense fallback={null}>
        <group position={[counter.x, 0, counter.y - 1.3]}>
          <NpcModel code="npc_anh_khoa" />
        </group>
      </Suspense>
      <ZoneSign name="Lễ tân · Anh Khoa" x={counter.x} y={counter.y - 1.6} h={2.6} size={2.6} />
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
