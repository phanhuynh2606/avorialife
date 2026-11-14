// NPC buôn bán trong vườn (Notion 27/28.6): Chú Sáu bán giống/phân/thức ăn, Anh Tín thu mua nông sản. Đứng cạnh gốc
// khế theo FARM_NPCS (game-config). Người chơi lại gần thì NPC quay mặt nhìn theo + hiện gợi ý "E"; bấm vào NPC hoặc
// đứng gần bấm E → bridge.emit("openNpc") để HUD mở bảng mua bán (bảng ở apps/web).
import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three/webgpu";
import { FARM_NPCS } from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { OCCLUDER_LAYER } from "./kit";
import { Character, type Appearance, type Outfit } from "./character";
import { usePlayerPos } from "./player";

type NpcId = keyof typeof FARM_NPCS;
// Khoảng cách (m): quay mặt nhìn người chơi / được bấm E để mở bảng
const LOOK_RANGE = 6,
  TALK_RANGE = 2.2,
  LABEL_Y = 1.95; // bảng tên cao hơn đỉnh nón
// props của Html giữ nguyên tham chiếu giữa các lần render (đổi tham chiếu là drei dựng lại root của nó)
const LABEL_POS: [number, number, number] = [0, LABEL_Y, 0];
const HTML_STYLE = { pointerEvents: "none" } as const;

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
  const hint = useRef<HTMLDivElement>(null);
  const nearRef = useRef(false);
  const restYaw = 0; // đứng quay mặt ra lối đi (+z) khi không có ai
  const playerPos = usePlayerPos();
  // Bảng tên bị nhà/cây che thì ẩn: 4 lần/giây bắn tia camera → bảng tên, chỉ thử lớp vật che (rẻ hơn occlude của drei
  // vốn quét cả cảnh mỗi frame)
  const label = useRef<HTMLDivElement>(null);
  const occl = useMemo(() => {
    const r = new THREE.Raycaster();
    r.layers.set(OCCLUDER_LAYER);
    return { r, t: 0, scan: 0, list: [] as THREE.Object3D[], label: new THREE.Vector3(), dir: new THREE.Vector3() };
  }, []);

  useFrame(({ camera, scene }, dt) => {
    occl.t -= dt;
    if (occl.t <= 0) {
      occl.t = 0.25;
      occl.label.copy(home).setY(LABEL_Y);
      const dist = occl.dir.subVectors(occl.label, camera.position).length();
      occl.r.set(camera.position, occl.dir.normalize());
      occl.r.far = dist - 0.3;
      // danh sách vật che gom lại 2 giây/lần (duyệt cây scene), mỗi lần bắn tia chỉ thử các mesh đó
      occl.scan -= 0.25;
      if (occl.scan <= 0) {
        occl.scan = 2;
        occl.list = [];
        scene.traverse((o) => void (o.layers.isEnabled(OCCLUDER_LAYER) && occl.list.push(o)));
      }
      const blocked = occl.r.intersectObjects(occl.list, false).length > 0;
      // đổi thẳng trên DOM: không setState → Html (root React riêng của drei) không bị dựng lại giữa lúc render
      if (label.current) label.current.style.opacity = blocked ? "0" : "1";
    }
    const g = group.current;
    if (!g) return;
    const d = home.distanceTo(playerPos);
    distances[id] = d;
    const want = d < LOOK_RANGE ? Math.atan2(playerPos.x - home.x, playerPos.z - home.z) : restYaw;
    g.rotation.y += Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * Math.min(1, dt * 4);
    const n = d < TALK_RANGE;
    if (n !== nearRef.current) {
      nearRef.current = n;
      if (hint.current) hint.current.style.display = n ? "block" : "none";
    }
  });

  const open = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation(); // không để mặt đất nhận cú bấm (đi tới chỗ bấm)
    resetCursor(); // bảng mua bán che canvas nên pointerout không tới: trả con trỏ ngay
    bridge.emit({ type: "openNpc", npc: id });
  };

  return (
    <group position={def.position as unknown as [number, number, number]}>
      <group ref={group} onClick={open} onPointerOver={() => (document.body.style.cursor = "pointer")} onPointerOut={resetCursor}>
        <Character appearance={look.appearance} outfit={look.outfit} />
      </group>
      {/* Bảng tên nổi trên đầu; gần thì hiện gợi ý phím E */}
      <Html position={LABEL_POS} center distanceFactor={9} zIndexRange={[10, 0]} style={HTML_STYLE}>
        <div
          ref={label}
          style={{
            transition: "opacity .2s",
            whiteSpace: "nowrap",
            textAlign: "center",
            font: "600 13px 'Be Vietnam Pro', sans-serif",
            color: "#fff",
            textShadow: "0 1px 3px rgba(0,0,0,.6)",
          }}
        >
          <div>{def.name}</div>
          <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.9 }}>{look.role}</div>
          <div ref={hint} style={{ display: "none", marginTop: 4, padding: "2px 8px", borderRadius: 8, background: "rgba(46,125,50,.85)", fontSize: 12 }}>
            Bấm E hoặc chạm để mua bán
          </div>
        </div>
      </Html>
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
