// NPC buôn bán trong xóm (Notion 27/28.6): Chú Sáu bán giống/phân/thức ăn ở sạp, Anh Tín thu mua nông sản cạnh xe ba
// gác. Đứng ngoài ngõ trước cổng vườn theo FARM_NPCS (game-config). Người chơi lại gần thì NPC quay mặt nhìn theo + hiện gợi ý "E"; bấm vào NPC hoặc
// đứng gần bấm E → bridge.emit("openNpc") để HUD mở bảng mua bán (bảng ở apps/web).
import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { FARM_NPCS } from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { Character, type Appearance, type Outfit } from "./character";
import { usePlayerPos } from "./player";

type NpcId = keyof typeof FARM_NPCS;
// Khoảng cách (m): quay mặt nhìn người chơi / được bấm E để mở bảng
const LOOK_RANGE = 6,
  TALK_RANGE = 2.2,
  LABEL_Y = 1.8; // bảng tên ngay trên đỉnh nón
const LABEL_POS: [number, number, number] = [0, LABEL_Y, 0];

/** Sạp Chú Sáu: bàn gỗ + bao hạt giống/phân + mái bạt; xe ba gác Anh Tín: thùng gỗ, 3 bánh, sọt rau củ. */
const PROPS: Record<NpcId, THREE.Group> = (() => {
  const m = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const box = (g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, c: string) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m(c));
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
    return o;
  };
  const stall = new THREE.Group();
  box(stall, 1.6, 0.06, 0.7, 0, 0.75, 0.8, "#b07a45");
  for (const sx of [-0.7, 0.7]) for (const sz of [0.5, 1.1]) box(stall, 0.06, 0.75, 0.06, sx, 0.375, sz, "#7a5230");
  // bao hạt giống (vàng nhạt) + bao phân (xanh) trên bàn, 2 bao dưới đất
  ["#e8d6a0", "#e8d6a0", "#6f8f4a"].forEach((c, i) => {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.32, 8), m(c));
    s.position.set(-0.5 + i * 0.45, 0.94, 0.8);
    stall.add(s);
  });
  for (const x of [-0.9, 0.95]) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.5, 8), m("#c9a55a"));
    s.position.set(x, 0.25, 0.75);
    stall.add(s);
  }
  for (const sx of [-0.8, 0.8]) box(stall, 0.05, 2.0, 0.05, sx, 1.0, 1.15, "#5d4a36");
  box(stall, 1.9, 0.03, 0.9, 0, 2.0, 0.85, "#3f6fa8").rotation.x = -0.25; // mái bạt xanh
  const cart = new THREE.Group();
  box(cart, 1.4, 0.35, 0.8, 0.9, 0.62, 0.7, "#8a5a34");
  box(cart, 1.4, 0.05, 0.8, 0.9, 0.44, 0.7, "#6b4a2c");
  for (const [x, z] of [[0.35, 0.25], [0.35, 1.15], [1.75, 0.7]] as const) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 14), m("#2d2a28"));
    w.position.set(x, 0.24, z);
    w.rotation.y = Math.PI / 2;
    cart.add(w);
  }
  // sọt tre đầy rau củ
  ["#c9a55a", "#c9a55a"].forEach((c, i) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.26, 10), m(c));
    b.position.set(0.6 + i * 0.55, 0.92, 0.7);
    cart.add(b);
    const veg = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), m(i ? "#e07a2a" : "#5fa83a"));
    veg.position.set(0.6 + i * 0.55, 1.03, 0.7);
    cart.add(veg);
  });
  return { sau: stall, tin: cart };
})();
const HINT_POS: [number, number, number] = [0, LABEL_Y - 0.32, 0];

/**
 * Bảng tên vẽ canvas → sprite. Không dùng Html của drei: nó tạo root React riêng, bị gỡ giữa lúc render mỗi khi một
 * nhánh trong cảnh đang Suspense (tải ảnh) → lỗi "unmount a root while rendering".
 */
function namePlate(title: string, sub: string, bg?: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = sub ? 128 : 72;
  const g = c.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  // nền bo tròn sẫm: chữ trắng đọc được cả trên trời sáng lẫn tán lá
  g.fillStyle = bg ?? "#1f2a1c";
  g.globalAlpha = 0.72;
  g.beginPath();
  g.roundRect(40, 4, 432, c.height - 8, 28);
  g.fill();
  g.globalAlpha = 1;
  g.shadowColor = "rgba(0,0,0,.6)";
  g.shadowBlur = 6;
  g.fillStyle = "#fff";
  g.font = `600 ${bg ? 30 : 46}px 'Be Vietnam Pro', sans-serif`;
  g.fillText(title, 256, sub ? 40 : 36);
  if (sub) {
    g.font = "400 32px 'Be Vietnam Pro', sans-serif";
    g.fillText(sub, 256, 96);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  // NPC đứng dưới tán khế nên lá/quả luôn che bảng tên nếu thử chiều sâu: vẽ đè lên trên cùng
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false }));
  s.renderOrder = 10;
  // bề rộng 1,6 m trong cảnh, giữ tỉ lệ ảnh
  s.scale.set(1.6, (1.6 * c.height) / c.width, 1);
  s.visible = !bg;
  return s;
}

const LOOKS: Record<NpcId, { appearance: Appearance; outfit: Outfit; role: string }> = {
  // chú nông dân đứng tuổi: tóc muối tiêu, áo bà ba nâu, quần đen, nón lá
  sau: {
    role: "Bán giống · phân · thức ăn",
    appearance: { gender: "male", skin: "#d9a57e", hair: "short", hairColor: "#8a8580" },
    outfit: {
      top: { style: "baba", color: "#7a4a2a" },
      bottom: { style: "pants", color: "#2d2a28" },
      shoes: { style: "sandals", color: "#6b4a2c" },
      hat: { style: "nonla", color: "#e8d6a0" },
    },
  },
  // anh lái buôn trẻ: áo dài tay xanh, quần dài, ủng, mũ lưỡi trai
  tin: {
    role: "Thu mua nông sản",
    appearance: { gender: "male", skin: "#e8b892", hair: "short", hairColor: "#2a211d" },
    outfit: {
      top: { style: "longsleeve", color: "#3b5f8a" },
      bottom: { style: "pants", color: "#8a6a48" },
      shoes: { style: "boots", color: "#2d2a28" },
      hat: { style: "cap", color: "#5f9a35" },
    },
  },
};

function Npc({ id, bridge, distances }: { id: NpcId; bridge: GameBridge; distances: Record<NpcId, number> }) {
  const def = FARM_NPCS[id];
  const look = LOOKS[id];
  const group = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(...def.position), [def]);
  const nearRef = useRef(false);
  const restYaw = Math.PI; // không ai lại gần: quay mặt về phía cổng vườn (-z)
  const playerPos = usePlayerPos();
  const plate = useMemo(() => namePlate(def.name, look.role), [def, look]);
  const hint = useMemo(() => namePlate("Bấm E hoặc chạm để mua bán", "", "#2e7d32"), []);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const d = home.distanceTo(playerPos);
    distances[id] = d;
    const want = d < LOOK_RANGE ? Math.atan2(playerPos.x - home.x, playerPos.z - home.z) : restYaw;
    g.rotation.y += Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * Math.min(1, dt * 4);
    const n = d < TALK_RANGE;
    if (n !== nearRef.current) {
      nearRef.current = n;
      hint.visible = n;
    }
  });

  const open = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation(); // không để mặt đất nhận cú bấm (đi tới chỗ bấm)
    resetCursor(); // bảng mua bán che canvas nên pointerout không tới: trả con trỏ ngay
    bridge.emit({ type: "openNpc", npc: id });
  };

  return (
    <group position={def.position as unknown as [number, number, number]}>
      {/* đồ nghề sau lưng NPC (phía nhà bên kia ngõ, +z): không xoay theo NPC */}
      <primitive object={PROPS[id]} />
      <group ref={group} onClick={open} onPointerOver={() => (document.body.style.cursor = "pointer")} onPointerOut={resetCursor}>
        <Character appearance={look.appearance} outfit={look.outfit} />
      </group>
      {/* Bảng tên nổi trên đầu (sprite: luôn quay về camera, bị nhà/cây che theo chiều sâu); gần thì hiện gợi ý E */}
      <primitive object={plate} position={LABEL_POS} />
      <primitive object={hint} position={HINT_POS} />
    </group>
  );
}

const resetCursor = () => (document.body.style.cursor = "");

export function FarmNpcs({ bridge }: { bridge: GameBridge }) {
  // Khoảng cách tới từng NPC (cập nhật mỗi frame): phím E chỉ mở NPC gần nhất trong tầm, kể cả khi đứng giữa 2 người
  const distances = useMemo(() => ({}) as Record<NpcId, number>, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.code !== "KeyE" || e.repeat || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      const [best] = (Object.keys(distances) as NpcId[]).filter((k) => distances[k] < TALK_RANGE).sort((a, b) => distances[a] - distances[b]);
      if (best) bridge.emit({ type: "openNpc", npc: best });
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      resetCursor(); // rời cảnh lúc đang trỏ vào NPC: không để kẹt con trỏ bàn tay
    };
  }, [bridge, distances]);
  return (
    <>
      {(Object.keys(FARM_NPCS) as NpcId[]).map((id) => (
        <Npc key={id} id={id} bridge={bridge} distances={distances} />
      ))}
    </>
  );
}
