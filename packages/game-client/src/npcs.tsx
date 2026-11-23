// NPC buôn bán trong xóm (Notion 27/28.6): Chú Sáu bán giống/phân/thức ăn trước tiệm, Anh Tín thu mua nông sản trước lán
// (shops.tsx). Đứng ngoài ngõ trước cổng vườn theo FARM_NPCS (game-config). Người chơi lại gần thì NPC quay mặt nhìn theo + hiện gợi ý "E"; bấm vào NPC hoặc
// đứng gần bấm E → bridge.emit("openNpc") để HUD mở bảng mua bán (bảng ở apps/web).
import { useDispose } from "./hooks/use-dispose";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { FARM_NPCS } from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { usePlayerPos } from "./hooks/use-player-pos";
import { Shop, SHOP_BACK } from "./shops";

type NpcId = keyof typeof FARM_NPCS;
// Khoảng cách (m): quay mặt nhìn người chơi / được bấm E để mở bảng
const LOOK_RANGE = 6,
  TALK_RANGE = 2.2,
  LABEL_Y = 1.8; // bảng tên ngay trên đỉnh nón
const LABEL_POS: [number, number, number] = [0, LABEL_Y, 0];

const HINT_POS: [number, number, number] = [0, LABEL_Y - 0.32, 0];

/**
 * Bảng tên vẽ canvas → sprite. Không dùng Html của drei: nó tạo root React riêng, bị gỡ giữa lúc render mỗi khi một
 * nhánh trong cảnh đang Suspense (tải ảnh) → lỗi "unmount a root while rendering".
 */
export function namePlate(title: string, sub: string, bg?: string) {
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
  // có thử chiều sâu: nhà/tường che thì bảng tên bị che theo, không lộ vị trí NPC sau vật chắn
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.renderOrder = 10;
  // bề rộng 1,6 m trong cảnh, giữ tỉ lệ ảnh
  s.scale.set(1.6, (1.6 * c.height) / c.width, 1);
  s.visible = !bg;
  return s;
}

const NPC_HEIGHT = 1.6;

// NPC chưa có .glb riêng mượn mô hình NPC cùng dáng (thiếu file là cả cảnh phố lỗi 404)
const MODEL_ALIAS: Partial<Record<string, string>> = { npc_anh_khoa: "npc_anh_phuc" };

/** Hiển thị mô hình .glb của NPC (đã căn đáy Y=0) phóng về chiều cao chuẩn 1,6 m. */
export function NpcModel({ code }: { code: string }) {
  const { scene } = useGLTF(`/models/npcs/${MODEL_ALIAS[code] ?? code}.glb`);
  const model = useMemo(() => {
    const clone = scene.clone();
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const h = box.max.y - box.min.y;
    const s = h > 0.05 ? NPC_HEIGHT / h : 1;
    clone.scale.setScalar(s);
    clone.position.y = -box.min.y * s;
    clone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    return clone;
  }, [scene]);
  return <primitive object={model} />;
}

const FARM_NPC_CODES: Record<NpcId, { code: string; role: string }> = {
  sau: { code: "npc_chu_sau", role: "Bán giống · phân · thức ăn" },
  tu: { code: "npc_ba_tu", role: "Hàng xóm · dẫn đường" },
  tin: { code: "npc_anh_tin", role: "Thu mua nông sản" },
};

function Npc({ id, bridge, distances, night }: { id: NpcId; bridge: GameBridge; distances: Record<NpcId, number>; night: number }) {
  const def = FARM_NPCS[id];
  const meta = FARM_NPC_CODES[id];
  const group = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(...def.position), [def]);
  const nearRef = useRef(false);
  const restYaw = Math.PI; // không ai lại gần: quay mặt về phía cổng vườn (-z)
  const playerPos = usePlayerPos();
  const plate = useMemo(() => namePlate(def.name, meta.role), [def, meta]);
  const hint = useMemo(() => namePlate(id === "tu" ? "Bấm E hoặc chạm để nói chuyện" : "Bấm E hoặc chạm để mua bán", "", "#2e7d32"), [id]);
  useDispose(plate, () => {
      for (const sp of [plate, hint]) {
        sp.material.map?.dispose();
        sp.material.dispose();
      }
    });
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
      {/* tiệm/lán sau lưng NPC bên kia ngõ; dựng mặt tiền +z nên xoay π cho quay ra ngõ */}
      {id !== "tu" && (
        <group position={[0, 0, SHOP_BACK[id]]} rotation-y={Math.PI}>
          <Shop id={id} night={night} />
        </group>
      )}
      <group ref={group} onClick={open} onPointerOver={() => (document.body.style.cursor = "pointer")} onPointerOut={resetCursor}>
        <Suspense fallback={null}>
          <NpcModel code={meta.code} />
        </Suspense>
      </group>
      {/* Bảng tên nổi trên đầu (sprite: luôn quay về camera, bị nhà/cây che theo chiều sâu); gần thì hiện gợi ý E */}
      <primitive object={plate} position={LABEL_POS} />
      <primitive object={hint} position={HINT_POS} />
    </group>
  );
}

const resetCursor = () => (document.body.style.cursor = "");

export function FarmNpcs({ bridge, night = 0 }: { bridge: GameBridge; night?: number }) {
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
        <Npc key={id} id={id} bridge={bridge} distances={distances} night={night} />
      ))}
    </>
  );
}
