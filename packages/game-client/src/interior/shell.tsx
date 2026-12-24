// Vỏ phòng trong nhà dùng chung: tường, mặt kính có cửa đôi, trần đèn, quầy lễ tân có NPC,
// cùng biển treo, chậu cây, sofa. Toạ độ phòng (x, y) vẽ ra 3D là (x, 0, y); cửa ở cạnh y = d.
import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import { INTERIORS, POI_SERVICE, nearInteriorDoor } from "@avoria/game-config";
import { hasNpcModel } from "@avoria/assets-manifest";
import { CONTEXT_ACTION, type GameBridge } from "../bridge";
import { useContextInteraction } from "../hooks/use-context-interaction";
import { setIndoorFloor } from "../city-surface";
import { useDispose } from "../hooks/use-dispose";
import { useDisposeMeshes } from "../hooks/use-dispose-meshes";
import { usePlayerPos } from "../hooks/use-player-pos";
import { NpcModel } from "../npcs";
import { createFoliageMaterial, foliageBuilder } from "../hanoi/nha-ong";

export const WALL_H = 7;
export const SHOP_WALL_H = 4.2;
export const MARKET_WALL_H = 5.5;
// trần chỉ thấy từ dưới nhìn lên (mặt quay xuống)
const CEIL = { side: THREE.FrontSide };
// tường/trần chắn camera: lăn chuột lùi camera chạm tường thì tự kéo vào, không lọt ra ngoài thấy cả hộp phòng
export const BLOCK = { camBlock: true };

/** Bật sàn phẳng trong nhà khi vào phòng và báo HUD ra phố khi người chơi quay lại cửa. */
export function useRoomDoor(bridge: GameBridge, code: string, floor: boolean | ((x: number, y: number) => number) = true) {
  const playerPos = usePlayerPos();
  const atDoor = useRef(true);
  useEffect(() => {
    setIndoorFloor(floor);
    return () => setIndoorFloor(false);
  }, [floor]);
  useFrame(() => {
    // vừa vào đứng sát cửa: phải bước vào trong rồi quay ra mới tính là ra
    const door = nearInteriorDoor(code, { x: playerPos.x, y: playerPos.z });
    if (door && !atDoor.current) bridge.emit({ type: "leaveInterior" });
    atDoor.current = door;
  });
  useContextInteraction(bridge, () => {
    const door = INTERIORS[code]?.door;
    if (!door || !nearInteriorDoor(code, { x: playerPos.x, y: playerPos.z })) return null;
    return {
      id: `exit:${code}`, kind: CONTEXT_ACTION.LEAVE,
      distance: Math.hypot(playerPos.x - door.x, playerPos.z - door.y),
      activate: () => bridge.emit({ type: "leaveInterior" }),
    };
  });
  return playerPos;
}

/** Bấm E (ngoài ô nhập chữ) thì gọi `fn`. */
export function useKeyE(fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.code !== "KeyE" || e.repeat || e.defaultPrevented || el?.isContentEditable ||
          (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) || document.querySelector('[aria-modal="true"]')) return;
      ref.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
}

/** Gợi ý phím nổi trên đầu vật (bảng giá, bàn chơi). */
export function KeyPrompt({ y, text }: { y: number; text: string }) {
  return (
    <Html center position={[0, y, 0]} style={{ pointerEvents: "none" }} zIndexRange={[20, 0]}>
      <div className="sr-prompt">
        <kbd>E</kbd> {text}
      </div>
    </Html>
  );
}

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

export function Plant({ x, y }: { x: number; y: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  useDisposeMeshes(() => [mesh.current]);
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
      <mesh ref={mesh} geometry={plantGeometry()} material={mat} dispose={null} />
    </group>
  );
}

/** Biển treo khu: sprite 3D (tường/xe che được), chữ vàng trên nền tối viền vàng. */
export function ZoneSign({ name, x, y, h, size = 3 }: { name: string; x: number; y: number; h: number; size?: number }) {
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

export function Sofa({ x, y }: { x: number; y: number }) {
  return (
    <group position={[x, 0, y]}>
      <mesh position-y={0.25}>
        <boxGeometry args={[3.6, 0.5, 1]} />
        <meshStandardMaterial color="#6e4b3a" roughness={0.8} />
      </mesh>
      {/* Tựa cắm vào đệm, lùi mặt hông và mặt sau để hai khối không đồng phẳng. */}
      <mesh position={[0, 0.73, 0.36]}>
        <boxGeometry args={[3.52, 0.64, 0.22]} />
        <meshStandardMaterial color="#5b3c2e" roughness={0.8} />
      </mesh>
    </group>
  );
}

/**
 * Tường, mặt kính cửa đôi, trần đèn, cảnh phố sau kính, thảm cửa và quầy lễ tân có NPC.
 * `backWall`: màu tường cuối; `sideWall`: màu tường hông.
 */
export function RoomShell({
  code,
  npc,
  counterLabel,
  backWall,
  sideWall = "#f1ece4",
}: {
  code: string;
  npc?: string;
  counterLabel: string;
  backWall: string;
  sideWall?: string;
}) {
  const def = INTERIORS[code]!;
  const { w, d, counter, door } = def;
  const shop = def.kind === "npc_shop" ? def : undefined;
  const market = shop?.service === POI_SERVICE.MARKET;
  const furnished = shop?.service === POI_SERVICE.SALON || shop?.service === POI_SERVICE.VET;
  const tailor = shop?.service === POI_SERVICE.TAILOR;
  const wallHeight = market ? MARKET_WALL_H : shop ? SHOP_WALL_H : WALL_H;
  const doorHalfWidth = market ? 2.6 : 1.6;
  const doorFrameWidth = 2 * doorHalfWidth + 0.16;
  return (
    <>
      {/* tường: cuối phòng theo màu riêng, hai bên ốp gỗ chân + sơn */}
      <mesh position={[w / 2, wallHeight / 2, -0.1]} userData={BLOCK}>
        <boxGeometry args={[w, wallHeight, 0.2]} />
        <meshStandardMaterial color={backWall} roughness={0.6} />
      </mesh>
      {[-0.1, w + 0.1].map((x) => (
        <group key={x}>
          <mesh position={[x, wallHeight / 2, d / 2]} userData={BLOCK}>
            <boxGeometry args={[0.2, wallHeight, d]} />
            <meshStandardMaterial color={sideWall} />
          </mesh>
          <mesh position={[x + (x < 0 ? 0.12 : -0.12), 0.7, d / 2]}>
            <boxGeometry args={[0.06, 1.4, d]} />
            <meshStandardMaterial color={tailor || furnished ? "#deb686" : "#604031"} roughness={0.62} />
          </mesh>
        </group>
      ))}
      {/* mặt tiền kính, chừa cửa giữa */}
      {[
        [(door.x - doorHalfWidth) / 2, door.x - doorHalfWidth],
        [(w + door.x + doorHalfWidth) / 2, w - door.x - doorHalfWidth],
      ].map(([cx, len]) => (
        <mesh key={cx} position={[cx!, wallHeight / 2, d + 0.05]} userData={BLOCK}>
          <boxGeometry args={[len!, wallHeight, 0.08]} />
          <meshStandardMaterial color="#a9cde0" transparent opacity={0.22} roughness={0.05} />
        </mesh>
      ))}
      {/* trần + dải đèn mỗi ~7 m (chỉ thấy từ dưới) */}
      <mesh position={[w / 2, market ? 8.36 : wallHeight + 0.1, d / 2]} userData={BLOCK}>
        <boxGeometry args={[w, 0.2, d]} />
        <meshStandardMaterial color={market || furnished ? "#fff1cc" : tailor ? "#eee1ca" : "#4c4140"} roughness={0.76} {...CEIL} />
      </mesh>
      {!shop && [0.22, 0.78].flatMap((side) => [0.22, 0.68].map((depth) => (
        <group key={`${side}:${depth}`} position={[w * side, WALL_H, d * depth]}>
          <mesh position-y={-0.06}>
            <boxGeometry args={[0.42, 0.12, 7]} />
            <meshStandardMaterial color="#3a2d2b" roughness={0.54} />
          </mesh>
          <mesh rotation-x={Math.PI / 2} position-y={-0.122}>
            <planeGeometry args={[0.29, 6.8]} />
            <meshBasicMaterial color="#fff2d8" toneMapped={false} {...CEIL} />
          </mesh>
          <pointLight position-y={-0.17} color="#ffe9d5" intensity={205} distance={21} />
        </group>
      )))}
      {/* cảnh phố đêm sau mặt kính (thay nền trời đen) */}
      <mesh position={[w / 2, wallHeight / 2, d + 3]}>
        <planeGeometry args={[w + 10, wallHeight + 4]} />
        <meshBasicMaterial color={market || furnished ? "#fff1cb" : "#2b3a4c"} toneMapped={false} />
      </mesh>
      <mesh position={[w / 2, 0.5, d + 2.9]}>
        <planeGeometry args={[w + 10, 1]} />
        <meshBasicMaterial color="#4b5563" toneMapped={false} />
      </mesh>
      {/* khung nhôm mặt kính mỗi 4 m */}
      {Array.from({ length: Math.floor(w / 4) + 1 }, (_, i) => i * 4).filter((x) => Math.abs(x - door.x) > doorHalfWidth + 0.6).map((x) => (
        <mesh key={x} position={[x, wallHeight / 2, d + 0.05]}>
          <boxGeometry args={[0.12, wallHeight, 0.14]} />
          <meshStandardMaterial color="#2b2e33" metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      {/* cửa kính đôi: khung nhôm, 2 cánh kính, tay nắm, biển LỐI RA */}
      <group position={[door.x, 0, d + 0.05]}>
        {[-doorHalfWidth, doorHalfWidth].map((x) => (
          <mesh key={x} position={[x, 1.6, 0]}>
            <boxGeometry args={[0.16, 3.2, 0.2]} />
            <meshStandardMaterial color="#2b2e33" metalness={0.6} roughness={0.4} />
          </mesh>
        ))}
        <mesh position={[0, 3.25, 0]}>
          <boxGeometry args={[doorFrameWidth, 0.16, 0.2]} />
          <meshStandardMaterial color="#2b2e33" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, (3.33 + wallHeight) / 2, 0]} userData={BLOCK}>
          <boxGeometry args={[doorFrameWidth, wallHeight - 3.33, 0.08]} />
          <meshStandardMaterial color="#a9cde0" transparent opacity={0.22} roughness={0.05} />
        </mesh>
        {!market && [-0.78, 0.78].map((x) => (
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
      <ZoneSign name="Lối ra" x={door.x} y={d - 0.15} h={3.75} size={1.6} />
      {/* thảm đỏ cửa */}
      <mesh rotation-x={-Math.PI / 2} position={[door.x, 0.01, d - 0.8]}>
        <planeGeometry args={[market ? 4.9 : 3, 1.6]} />
        <meshStandardMaterial color="#4e222b" roughness={0.95} />
      </mesh>
      {/* lễ tân: quầy gỗ + NPC đứng sau quầy */}
      {!furnished && (<>
        <mesh position={[counter.x, 0.55, counter.y]} castShadow>
          <boxGeometry args={[shop?.desk.w ?? 5, 1.1, shop?.desk.h ?? 1.2]} />
          <meshStandardMaterial color="#683e30" roughness={0.55} />
        </mesh>
        <mesh position={[counter.x, 1.12, counter.y]}>
          <boxGeometry args={[shop?.desk.w ?? 5.1, 0.05, shop?.desk.h ?? 1.3]} />
          <meshStandardMaterial color="#e9e2d6" roughness={0.2} />
        </mesh>
      </>)}
      {npc && hasNpcModel(npc) && <Suspense fallback={null}>
        <group position={[counter.x, 0, counter.y - 1.3]}>
          <NpcModel code={npc} />
        </group>
      </Suspense>}
      <ZoneSign name={counterLabel} x={counter.x} y={counter.y - 1.6} h={2.6} size={2.6} />
    </>
  );
}
