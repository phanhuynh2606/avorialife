// NPC buôn bán trong xóm (Notion 27/28.6): Chú Sáu bán giống/phân/thức ăn trước tiệm, Anh Tín thu mua nông sản trước lán
// (shops.tsx). Đứng ngoài ngõ trước cổng vườn theo FARM_NPCS (game-config). Người chơi lại gần thì NPC quay mặt nhìn theo + hiện gợi ý "E"; bấm vào NPC hoặc
// đứng gần bấm E → bridge.emit("openNpc") để HUD mở bảng mua bán (bảng ở apps/web).
import { useDispose } from "./hooks/use-dispose";
import { usePrecompiled } from "./hooks/use-precompiled";
import { useContactShadow } from "./ContactShadows";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { npcModelPath } from "@avoria/assets-manifest";
import * as THREE from "three/webgpu";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { FARM_NPCS } from "@avoria/game-config";
import { CONTEXT_ACTION, type GameBridge } from "./bridge";
import { usePlayerPos } from "./hooks/use-player-pos";
import { useContextInteraction } from "./hooks/use-context-interaction";
import { Shop, SHOP_BACK, TIN_SHOP_STOOL } from "./shops";
import { bindNpcActions, createNpcPoseClips, findNpcWalkClip, NPC_ACTION, type NpcAction } from "./npc-animation";
import { advanceNpcSeat, NPC_SEAT_TRANSITION_SECONDS, SEATED_NPC } from "./npc-seat-routine";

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
export function namePlate(title: string, sub: string, { bg, border, compact }: {
  bg?: string;
  border?: string;
  compact?: boolean;
} = {}) {
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const titleFont = `600 ${compact ? 37 : bg ? 30 : 46}px 'Be Vietnam Pro', sans-serif`;
  const subFont = `400 ${compact ? 22 : 32}px 'Be Vietnam Pro', sans-serif`;
  c.width = 512;
  c.height = sub ? 128 : 72;
  if (compact) {
    g.font = titleFont;
    const titleWidth = g.measureText(title).width;
    g.font = subFont;
    c.width = Math.ceil(Math.min(408, Math.max(titleWidth, g.measureText(sub).width)) + 24);
    c.height = sub ? 80 : 52;
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  // nền bo tròn sẫm: chữ trắng đọc được cả trên trời sáng lẫn tán lá
  g.fillStyle = bg ?? "#1f2a1c";
  g.globalAlpha = compact ? 0.48 : 0.72;
  g.beginPath();
  if (compact) g.roundRect(2, 2, c.width - 4, c.height - 4, 12);
  else g.roundRect(40, 4, 432, c.height - 8, 28);
  g.fill();
  g.globalAlpha = 1;
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = 4;
    g.stroke();
  }
  g.shadowColor = "rgba(0,0,0,.6)";
  g.shadowBlur = 6;
  g.fillStyle = "#fff";
  const textWidth = compact ? c.width - 24 : 408;
  g.font = titleFont;
  g.fillText(title, c.width / 2, sub ? (compact ? 25 : 40) : c.height / 2, textWidth);
  if (sub) {
    g.font = subFont;
    g.fillText(sub, c.width / 2, compact ? 60 : 96, textWidth);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  // có thử chiều sâu: nhà/tường che thì bảng tên bị che theo, không lộ vị trí NPC sau vật chắn
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.renderOrder = 10;
  // Cùng tỉ lệ px → mét cho mọi nhãn, để camera tự thu nhỏ theo khoảng cách.
  s.scale.set((1.6 * c.width) / 512, (1.6 * c.height) / 512, 1);
  s.visible = !bg;
  return s;
}

const NPC_HEIGHT = 1.6;

interface NpcModelProps {
  code: string;
  action?: NpcAction;
  actionNonce?: number;
  isVisible?: () => boolean;
  /** Neo hông vào gốc nhóm cha khi ngồi trên yên xe. */
  anchorSeatedHips?: boolean;
  onReady?: () => void;
}

export function NpcModel({ code, action = NPC_ACTION.IDLE, actionNonce = 0, isVisible, anchorSeatedHips = false, onReady }: NpcModelProps) {
  const { scene, animations } = useGLTF(npcModelPath(code));
  const { model, mixer, clips, walk } = useMemo(() => {
    const clone = cloneSkeleton(scene);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const h = box.max.y - box.min.y;
    const s = h > 0.05 ? NPC_HEIGHT / h : 1;
    const clips = createNpcPoseClips(clone);
    const walk = findNpcWalkClip(animations);
    clone.scale.setScalar(s);
    clone.position.y = -box.min.y * s;
    clone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    const mixer = new THREE.AnimationMixer(clone);
    if (anchorSeatedHips) {
      const sit = clips.find((clip) => clip.name === NPC_ACTION.SIT);
      const hips = clone.getObjectByProperty("uuid", sit?.tracks[0]?.name.split(".")[0]);
      if (sit && hips) {
        mixer.clipAction(sit).play();
        mixer.update(0);
        const anchor = hips.getWorldPosition(new THREE.Vector3());
        mixer.stopAllAction();
        mixer.uncacheRoot(clone);
        clone.position.sub(anchor);
      }
    }
    return { model: clone, mixer, clips, walk };
  }, [scene, animations, anchorSeatedHips]);
  const actions = useRef<ReturnType<typeof bindNpcActions>>(null);
  const playback = useRef<{ active?: THREE.AnimationAction; blend: number }>({ blend: 0 });

  useDispose(model, (copy) => {
    copy.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh) mesh.skeleton.dispose();
      if ((object as THREE.Mesh).isMesh) (object as THREE.Object3D & { dispose?: () => void }).dispose?.();
    });
  });

  useLayoutEffect(() => {
    // StrictMode và Suspense có thể gắn lại cùng model. Action đã uncache không được phát lại.
    actions.current = bindNpcActions(mixer, clips, walk);
    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      actions.current = null;
      playback.current = { blend: 0 };
    };
  }, [clips, mixer, model, walk]);

  useLayoutEffect(() => {
    const idle = actions.current?.get(NPC_ACTION.IDLE);
    const next = actions.current?.get(action) ?? idle;
    const play = (target: THREE.AnimationAction | undefined, duration: number) => {
      if (!target) return;
      const previous = playback.current.active;
      if (previous === target && target.loop !== THREE.LoopOnce) return;
      target.reset().play();
      if (previous && previous !== target) target.crossFadeFrom(previous, duration, false);
      playback.current = { active: target, blend: duration };
    };
    play(next, action === NPC_ACTION.SIT || action === NPC_ACTION.STAND_UP ? NPC_SEAT_TRANSITION_SECONDS : 0.20);
    const onFinished = (event: { action: THREE.AnimationAction }) => {
      if (event.action.loop === THREE.LoopOnce && playback.current.active === event.action) play(idle, 0.15);
    };
    mixer.addEventListener("finished", onFinished);
    return () => mixer.removeEventListener("finished", onFinished);
  }, [action, actionNonce, mixer]);

  useFrame((_, delta) => {
    if (isVisible && !isVisible()) return;
    const { active, blend } = playback.current;
    if (!active || (blend <= 0 && active !== actions.current?.get(NPC_ACTION.WALK) && active.loop !== THREE.LoopOnce)) return;
    playback.current.blend = Math.max(0, blend - delta);
    mixer.update(delta);
  });

  const ready = usePrecompiled(model);
  useEffect(() => { if (ready) onReady?.(); }, [ready, onReady]);
  return <group visible={ready}><primitive object={model} /></group>;
}

interface FarmNpcModel {
  code: string;
  role: string;
  seat?: { x: number; z: number; lift: number };
}

const FARM_NPC_CODES: Record<NpcId, FarmNpcModel> = {
  sau: { code: "npc_chu_sau", role: "Bán giống · phân · thức ăn" },
  tu: { code: "npc_ba_tu", role: "Hàng xóm · dẫn đường" },
  tin: {
    code: "npc_anh_tin",
    role: "Thu mua nông sản",
    // Lán xoay π. Bù 8,4 cm để đế giày và mặt ghế cùng khớp tư thế ngồi của rig.
    seat: { x: -TIN_SHOP_STOOL[0], z: SHOP_BACK.tin - TIN_SHOP_STOOL[1], lift: 0.084 },
  },
};

function Npc({ id, bridge, distances, night }: { id: NpcId; bridge: GameBridge; distances: Record<NpcId, number>; night: number }) {
  const def = FARM_NPCS[id];
  const { code, role, seat } = FARM_NPC_CODES[id];
  const group = useRef<THREE.Group>(null);
  const anchor = useRef<THREE.Group>(null);
  useContactShadow(anchor);
  const home = useMemo(() => new THREE.Vector3(...def.position), [def]);
  const nearRef = useRef(false);
  const approaching = useRef(false);
  const routine = useRef(SEATED_NPC);
  const [action, setAction] = useState<NpcAction>(seat ? NPC_ACTION.SIT : NPC_ACTION.IDLE);
  const restYaw = Math.PI; // không ai lại gần: quay mặt về phía cổng vườn (-z)
  const seatYaw = seat ? Math.atan2(-seat.x, -seat.z) : restYaw;
  const playerPos = usePlayerPos();
  const plate = useMemo(() => namePlate(def.name, role), [def, role]);
  const hint = useMemo(() => namePlate(id === "tu" ? "Bấm E hoặc chạm để nói chuyện" : "Bấm E hoặc chạm để mua bán", "", { bg: "#2e7d32" }), [id]);
  useDispose(plate, () => {
      for (const sp of [plate, hint]) {
        sp.material.map?.dispose();
        sp.material.dispose();
      }
    });
  useFrame((_, dt) => {
    const g = group.current;
    const at = anchor.current;
    if (!g || !at) return;
    const homeDistance = home.distanceTo(playerPos);
    let turnSpeed = 4;
    let want = homeDistance < LOOK_RANGE ? Math.atan2(playerPos.x - home.x, playerPos.z - home.z) : restYaw;
    if (seat) {
      // Dùng khoảng cách tới điểm giao dịch cố định để không đổi hướng khi tự đi ra.
      approaching.current = homeDistance < (approaching.current ? 4.2 : 3.8);
      const previous = routine.current;
      const next = advanceNpcSeat(previous, approaching.current, Math.min(dt, 0.08));
      routine.current = next;
      if (next.action !== previous.action) setAction(next.action);
      at.position.set(seat.x * (1 - next.progress), 0, seat.z * (1 - next.progress));
      g.position.y = THREE.MathUtils.damp(g.position.y, next.action === NPC_ACTION.SIT ? seat.lift : 0, 11, dt);
      const labelDrop = next.action === NPC_ACTION.SIT ? 0.42 : 0;
      plate.position.y = THREE.MathUtils.damp(plate.position.y, LABEL_Y - labelDrop, 11, dt);
      hint.position.y = plate.position.y - 0.32;
      if (next.action !== NPC_ACTION.GREET) {
        want = next.action === NPC_ACTION.WALK && !approaching.current ? seatYaw + Math.PI : seatYaw;
      }
      if (next.action === NPC_ACTION.IDLE) turnSpeed = 9;
    }
    const d = Math.hypot(playerPos.x - home.x - at.position.x, playerPos.y - home.y, playerPos.z - home.z - at.position.z);
    distances[id] = d;
    g.rotation.y += Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * Math.min(1, dt * turnSpeed);
    const n = d < TALK_RANGE;
    if (n !== nearRef.current) {
      nearRef.current = n;
      if (!seat) setAction(n ? NPC_ACTION.GREET : NPC_ACTION.IDLE);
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
      <group ref={anchor} position={seat ? [seat.x, 0, seat.z] : undefined}>
        <group ref={group} position-y={seat?.lift ?? 0} rotation-y={seat ? seatYaw : undefined} onClick={open} onPointerOver={() => (document.body.style.cursor = "pointer")} onPointerOut={resetCursor}>
          <Suspense fallback={null}>
            <NpcModel code={code} action={action} />
          </Suspense>
        </group>
        <primitive object={plate} position={LABEL_POS} />
        <primitive object={hint} position={HINT_POS} />
      </group>
    </group>
  );
}

const resetCursor = () => (document.body.style.cursor = "");

export function FarmNpcs({ bridge, night = 0 }: { bridge: GameBridge; night?: number }) {
  // Khoảng cách tới từng NPC (cập nhật mỗi frame): phím E chỉ mở NPC gần nhất trong tầm, kể cả khi đứng giữa 2 người
  const distances = useMemo(() => ({}) as Record<NpcId, number>, []);
  useContextInteraction(bridge, () => {
    const npc = nearestFarmNpc(distances);
    return npc ? {
      id: `farm-npc:${npc}`, kind: CONTEXT_ACTION.TALK, distance: distances[npc],
      activate: () => bridge.emit({ type: "openNpc", npc }),
    } : null;
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.code !== "KeyE" || e.repeat || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      const best = nearestFarmNpc(distances);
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

function nearestFarmNpc(distances: Record<NpcId, number>) {
  let best: NpcId | undefined;
  let bestDistance = TALK_RANGE;
  for (const npc of Object.keys(distances) as NpcId[]) {
    if (distances[npc] < bestDistance) {
      best = npc;
      bestDistance = distances[npc];
    }
  }
  return best;
}
