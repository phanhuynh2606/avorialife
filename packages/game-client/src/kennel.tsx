// Cũi chó mái ngói + khay bát ăn, dựng theo bảng góc ~/Downloads/avoria-meshy/kennel_views.png, dog_bowl.png.
// Hệ "cửa nhìn +z", gốc ở giữa chân cũi. Mỗi vật liệu gộp 1 lần vẽ như chuồng bò/gà.
import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { PETS_CONFIG, SHIBA_PET_SPECIES } from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { FarmAnimal } from "./FarmAnimal";
import { bestieLine, Grow, PetHold, PetLabel, PetResponse, type PetReaction } from "./PetCompanion";
import { E, makeKit } from "./kit";
import { KitMeshes } from "./kit-meshes";
import type { Surface } from "./surface-textures";
import { Lot, Sign } from "./livestockLayer";
import { useFarmHover } from "./farm/FarmLabels";

const COLORS = {
  wood: "#b8783e",
  woodLight: "#c98a4a",
  post: "#7a4a26",
  dark: "#2a1a10",
  tile: "#d8673a",
  tileOld: "#c25a34",
  plaque: "#c8322a",
  trim: "#c99a4a",
  mat: "#e0b45a",
  check: "#c83a32",
  cream: "#f2e6d0",
  steel: "#d4d8dc",
  rice: "#efe6d2",
  meat: "#8a4636",
  water: "#8fb8d0",
} as const;
type P = keyof typeof COLORS;
const SURFACES: Partial<Record<P, Surface>> = { wood: "wood", woodLight: "wood", post: "wood", tile: "plaster", tileOld: "plaster" };

// Kích thước cũi (m): vừa con chó ~0,6 m cao nằm trong
const W = 1.0, D = 1.2, H = 0.72, FEET = 0.1;

function buildKennel() {
  const k = makeKit(COLORS, 913, SURFACES);
  const B = (p: P, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, tone = 0.08) =>
    k.add(p, k.box(w, h, d), [x, y, z], E(rx, ry, rz), tone);
  const plank = (w: number, h: number, d: number, x: number, y: number, z: number) => B(k.rnd() > 0.2 ? "wood" : "woodLight", w, h, d, x, y, z);
  const y0 = FEET + 0.06; // mặt sàn

  // ── chân + khung đế + sàn chiếu rơm
  for (const x of [-W / 2 + 0.08, W / 2 - 0.08]) for (const z of [-D / 2 + 0.08, D / 2 - 0.08]) B("post", 0.12, FEET, 0.12, x, FEET / 2, z);
  B("post", W + 0.08, 0.08, 0.1, 0, FEET + 0.02, D / 2);
  B("post", W + 0.08, 0.08, 0.1, 0, FEET + 0.02, -D / 2);
  B("woodLight", W, 0.04, D, 0, y0 - 0.02, 0);
  B("mat", W - 0.12, 0.015, D - 0.14, 0, y0 + 0.01, 0, 0, 0, 0, 0.05);
  // chăn caro gấp góc trong: lớp đỏ/kem xen kẽ
  for (let i = 0; i < 3; i++) B(i % 2 ? "cream" : "check", 0.34, 0.035, 0.26, W / 2 - 0.26, y0 + 0.035 + i * 0.035, -D / 2 + 0.24, 0, 0.1, 0, 0.04);

  const dw = 0.44, dh = 0.46, dr = dw / 2; // cửa: thân chữ nhật + vòm bán nguyệt
  // ── cột góc
  for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) B("post", 0.08, H, 0.08, x, y0 + H / 2, z);

  // ── vách hông + vách sau: ván ngang
  const rows = 5, ph = H / rows;
  for (let r = 0; r < rows; r++) {
    const y = y0 + ph * (r + 0.5);
    for (const x of [-W / 2, W / 2]) plank(0.04, ph - 0.012, D - 0.06, x, y, 0);
    plank(W - 0.06, ph - 0.012, 0.04, 0, y, -D / 2);
  }
  // tấm lót trong vách (gỗ sẫm) để khe giữa các ván không lọt sáng
  for (const x of [-W / 2 + 0.03, W / 2 - 0.03]) B("post", 0.01, H + 0.02, D - 0.06, x, y0 + H / 2, 0);
  B("post", W - 0.06, H + 0.02, 0.01, 0, y0 + H / 2, -D / 2 + 0.03);
  for (const s of [-1, 1]) B("post", (W - dw) / 2 - 0.03, dh + dr, 0.01, s * (dw / 2 + (W - dw) / 4), y0 + (dh + dr) / 2, D / 2 - 0.03);
  B("post", W - 0.06, H - dh - dr + 0.01, 0.01, 0, y0 + dh + dr + (H - dh - dr) / 2, D / 2 - 0.03);
  // ── vách trước có cửa vòm: ván hai bên cửa + ván trên đỉnh vòm
  const side = (W - dw) / 2;
  for (let r = 0; r < rows; r++) {
    const y = y0 + ph * (r + 0.5);
    if (y < y0 + dh + dr) for (const s of [-1, 1]) plank(side - 0.03, ph - 0.012, 0.04, s * (dw / 2 + side / 2), y, D / 2);
    else plank(W - 0.06, ph - 0.012, 0.04, 0, y, D / 2);
  }
  // góc vuông giữa vòm và ván trên: lấp bằng tấm đặc cắt hình vòm
  const fill = new THREE.Shape();
  fill.moveTo(-dr, 0).lineTo(-dr, dr + 0.02).lineTo(dr, dr + 0.02).lineTo(dr, 0).absarc(0, 0, dr, 0, Math.PI, false);
  k.add("wood", new THREE.ExtrudeGeometry(fill, { depth: 0.04, bevelEnabled: false }).translate(0, 0, -0.02), [0, y0 + dh, D / 2], E(0, 0, 0));
  // viền cửa: 2 thanh đứng + vòm cung
  for (const s of [-1, 1]) B("post", 0.05, dh, 0.06, s * (dr + 0.025), y0 + dh / 2, D / 2 + 0.01);
  k.add("post", new THREE.TorusGeometry(dr + 0.025, 0.028, 6, 16, Math.PI), [0, y0 + dh, D / 2 + 0.01], E(0, 0, 0));
  // lòng cửa tối để nhìn vào thấy sâu
  B("dark", dw - 0.02, 0.01, 0.01, 0, y0 + 0.01, D / 2 - 0.05);

  // ── hồi tam giác trước/sau
  const rise = 0.42, ov = 0.12;
  for (const z of [-D / 2, D / 2]) {
    for (let i = 0; i < 4; i++) {
      const h = rise / 4, w = (W * (4 - i - 0.4)) / 4;
      plank(w, h - 0.01, 0.04, 0, y0 + H + h * (i + 0.5), z);
    }
  }
  // lót hồi tam giác bằng tấm đặc để khe ván không lọt sáng
  const tri = new THREE.Shape().moveTo(-W / 2, 0).lineTo(W / 2, 0).lineTo(0, rise).closePath();
  for (const z of [-D / 2 + 0.025, D / 2 - 0.025]) k.add("post", new THREE.ShapeGeometry(tri), [0, y0 + H, z], E(0, z < 0 ? Math.PI : 0, 0));
  // biển đỏ trên cửa (viền vàng), vent song gỗ ở vách sau
  B("trim", 0.36, 0.13, 0.02, 0, y0 + H + 0.1, D / 2 + 0.025);
  B("plaque", 0.32, 0.1, 0.03, 0, y0 + H + 0.1, D / 2 + 0.03);
  B("dark", 0.16, 0.12, 0.02, 0, y0 + H + 0.08, -D / 2 - 0.02);
  for (let i = -1.5; i <= 1.5; i++) B("post", 0.02, 0.12, 0.03, i * 0.035, y0 + H + 0.08, -D / 2 - 0.025);

  // ── mái ngói 2 dốc, nóc chạy dọc z (từ cửa ra sau)
  const run = W / 2 + ov, ang = Math.atan2(rise, W / 2), slope = run / Math.cos(ang), len = D + 0.2;
  for (const s of [-1, 1]) {
    const cx = (s * run) / 2, cy = y0 + H + rise - (run / 2) * Math.tan(ang) + 0.04;
    B("post", slope, 0.03, len, cx, cy - 0.03, 0, 0, 0, -s * ang);
    // ngói ống xuôi dốc, hàng cách 0,13 m; mỗi viên hơi lệch tông
    for (let z = -len / 2 + 0.07; z <= len / 2; z += 0.13) {
      const tile = new THREE.CylinderGeometry(0.065, 0.065, slope + 0.04, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.55, 1);
      k.add(k.rnd() > 0.3 ? "tile" : "tileOld", tile, [cx, cy + 0.015, z], E(0, 0, -s * ang), 0.1);
    }
    // gờ ngang chồng mí ngói mỗi ~0,16 m xuôi dốc (như hàng ngói chồng trong ảnh)
    for (let u = -slope / 2 + 0.16; u < slope / 2 - 0.05; u += 0.16)
      k.add("tileOld", new THREE.BoxGeometry(0.03, 0.03, len), [cx + s * u * Math.cos(ang), cy + 0.045 - u * Math.sin(ang), 0], E(0, 0, -s * ang), 0.1);
    // gờ mép mái
    k.add("tileOld", new THREE.CylinderGeometry(0.035, 0.035, len, 8).rotateX(Math.PI / 2), [s * (run - 0.02), cy - (run / 2 - 0.02) * Math.tan(ang) - 0.01, 0], E(0, 0, 0));
  }
  // ván gió che đầu ngói ở hai hồi
  for (const s of [-1, 1]) for (const z of [-len / 2 - 0.02, len / 2 + 0.02])
    B("post", slope + 0.03, 0.09, 0.03, (s * run) / 2, y0 + H + rise - (run / 2) * Math.tan(ang) + 0.045, z, 0, 0, -s * ang);
  // bờ nóc + 2 đầu đao cuộn (xoắn đất nung)
  const ridgeY = y0 + H + rise + 0.07;
  k.add("tile", new THREE.CylinderGeometry(0.05, 0.05, len + 0.04, 10).rotateX(Math.PI / 2), [0, ridgeY, 0], E(0, 0, 0));
  for (const z of [-len / 2 - 0.02, len / 2 + 0.02]) {
    k.add("tile", new THREE.TorusGeometry(0.055, 0.025, 6, 12, Math.PI * 1.5), [0, ridgeY + 0.07, z], E(0, Math.PI / 2, 0));
    k.add("tileOld", new THREE.SphereGeometry(0.04, 8, 6), [0, ridgeY + 0.03, z], E(0, 0, 0));
  }
  return k.finish();
}

function buildBowls(full: boolean) {
  const k = makeKit(COLORS, 77, SURFACES);
  const B = (p: P, w: number, h: number, d: number, x: number, y: number, z: number) => k.add(p, k.box(w, h, d), [x, y, z], E(0, 0, 0), 0.06);
  // khay gỗ thấp 4 chân
  B("wood", 0.5, 0.035, 0.24, 0, 0.09, 0);
  for (const x of [-0.2, 0.2]) for (const z of [-0.08, 0.08]) B("post", 0.04, 0.08, 0.04, x, 0.04, z);
  // 2 bát inox: thân cụt + lòng tối, bát trái thức ăn, bát phải nước
  for (const [x, food] of [[-0.12, true], [0.12, false]] as const) {
    k.add("steel", new THREE.CylinderGeometry(0.1, 0.085, 0.07, 16, 1, true), [x, 0.143, 0], E(0, 0, 0));
    k.add("steel", new THREE.TorusGeometry(0.1, 0.008, 4, 16).rotateX(Math.PI / 2), [x, 0.178, 0], E(0, 0, 0));
    k.add("steel", new THREE.CircleGeometry(0.085, 16).rotateX(-Math.PI / 2), [x, 0.112, 0], E(0, 0, 0));
    if (!full) continue;
    if (food) {
      // cơm vun + mấy miếng thịt
      k.add("rice", new THREE.SphereGeometry(0.095, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1), [x, 0.16, 0], E(0, 0, 0));
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3, r = 0.04 + (i % 2) * 0.03;
        k.add("meat", k.box(0.045, 0.035, 0.04), [x + Math.cos(a) * r, 0.19 - r * 0.25, Math.sin(a) * r], E(0.3, a, 0.2));
      }
    } else k.add("water", new THREE.CircleGeometry(0.09, 16).rotateX(-Math.PI / 2), [x, 0.165, 0], E(0, 0, 0));
  }
  return k.finish();
}

const MAT_ROUGH: Partial<Record<P, number>> = { steel: 0.3, water: 0.1, plaque: 0.6 };

function Parts({ geos }: { geos: ReturnType<typeof buildKennel> }) {
  return <KitMeshes geos={geos} surfaces={SURFACES} noShadow={["mat", "dark"]} material={(p) => ({ roughness: MAT_ROUGH[p] ?? 0.85, metalness: p === "steel" ? 0.15 : 0 })} />;
}

/** Cũi chó giữ nhà (tĩnh) + khay bát trước cửa; `fed` = bát có cơm/nước (chó còn no). */
export function Kennel({ position, rotY = 0, fed = true, bridge, petId }: {
  position: [number, number, number]; rotY?: number; fed?: boolean; bridge?: GameBridge; petId?: string;
}) {
  const kennel = useMemo(buildKennel, []);
  return (
    <group position={position} rotation-y={rotY}>
      <Parts geos={kennel} />
      <group position={[0.15, 0, D / 2 + 0.35]} rotation-y={-0.2}>
        <PetBowls fed={fed} bridge={bridge} petId={petId} />
      </group>
    </group>
  );
}

export function PetBowls({ fed, bridge, petId }: { fed: boolean; bridge?: GameBridge; petId?: string }) {
  const bowls = useMemo(() => buildBowls(fed), [fed]);
  const hover = useFarmHover("Bát ăn thú cưng", !!bridge && !!petId);
  return (
    <group onPointerMove={bridge && petId ? hover.show : undefined} onPointerOut={bridge && petId ? hover.clear : undefined}
      onClick={bridge && petId ? (event) => {
        event.stopPropagation();
        hover.clear();
        bridge.emit({ type: "petCare", action: "feed", petId });
      } : undefined}>
      <Parts geos={bowls} />
    </group>
  );
}

/** Chân cũi + bát trong hệ cục bộ [x0, z0, x1, z1] để chặn người chơi đi xuyên. */
export const KENNEL_FOOT: [number, number, number, number] = [-W / 2 - 0.1, -D / 2 - 0.1, W / 2 + 0.1, D / 2 + 0.6];

const FARM_KENNEL: [number, number, number] = [-2.8, 0, 16.2];
export const FARM_KENNEL_FOOT: [number, number, number, number] = [
  FARM_KENNEL[0] + KENNEL_FOOT[0], FARM_KENNEL[2] + KENNEL_FOOT[1],
  FARM_KENNEL[0] + KENNEL_FOOT[2], FARM_KENNEL[2] + KENNEL_FOOT[3],
];

interface FarmKennelProps {
  /** Tên, tỉ lệ giai đoạn lớn và cờ "Bạn thân" của chó canh (máy chủ tính). */
  pet?: { id?: string; name: string; scale?: number; bestie?: boolean; ownerName?: string | null; accessory?: string | null };
  reaction?: PetReaction;
  foodHours?: number;
  unlockLevel?: number;
  bridge?: GameBridge;
  owned: boolean;
  /** Chưa đủ cấp mở cũi chó: hiện bãi đất chưa xây + biển thông báo cấp mở. */
  locked?: boolean;
  fedUntil: string | null;
  clockOffset?: number;
  position?: [number, number, number];
  /** Đang thăm vườn bạn: chó còn no thì chạy ra chặn và sủa khách lại gần. */
  guardVisitor?: boolean;
}

// Chỗ chó đứng canh cạnh cũi (toạ độ trong cũi) và tầm đuổi khách
const POST = new THREE.Vector3(-0.98, 0, 0.05);
const NOTICE_M = 7; // khách vào trong tầm này thì chó chạy ra
const GIVE_UP_M = 9; // khách ra xa hơn thì chó về chỗ
const LEASH_M = 6; // chó không rời cũi quá xa
const STOP_M = 1.4; // dừng trước mặt khách
const playerAt = new THREE.Vector3();
const step = new THREE.Vector3();
type GuardMode = "post" | "run" | "bark" | "back";

export function FarmKennel({ bridge, owned, locked = false, fedUntil, clockOffset = 0, position = FARM_KENNEL, guardVisitor = false, foodHours = PETS_CONFIG.foodHours, unlockLevel, pet, reaction }: FarmKennelProps) {
  const [, setNow] = useState(0);
  const [eatingUntil, setEatingUntil] = useState<string | null>(null);
  const previousFedUntil = useRef(fedUntil);
  const end = fedUntil ? Date.parse(fedUntil) - clockOffset : 0;
  const fed = owned && Date.now() < end;
  const eating = fed && eatingUntil === fedUntil;

  useEffect(() => {
    const remaining = end - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), remaining + 5);
    return () => clearTimeout(timer);
  }, [end]);

  useEffect(() => {
    const previous = previousFedUntil.current;
    previousFedUntil.current = fedUntil;
    if (!fedUntil || (previous && Date.parse(fedUntil) <= Date.parse(previous))) return;
    // null → có hạn: có thể chỉ là lần tải đầu, nên chỉ diễn khi bữa vừa bắt đầu (cho ăn lúc còn no thì server cộng dồn, previous đã có)
    const startedAgo = Date.now() + clockOffset - (Date.parse(fedUntil) - foodHours * 3_600_000);
    if (!previous && (startedAgo < 0 || startedAgo > 30_000)) return;
    setEatingUntil(fedUntil);
    // Clip dog_chigouliang dài 4,17 giây.
    const timer = setTimeout(() => setEatingUntil(null), 4200);
    return () => clearTimeout(timer);
  }, [fedUntil, clockOffset, foodHours]);

  const home = useRef<THREE.Group>(null);
  const dog = useRef<THREE.Group>(null);
  const player = useRef<THREE.Object3D | null>(null);
  const [mode, setMode] = useState<GuardMode>("post");
  const guarding = guardVisitor && fed;
  const pose = eating
    ? { at: [0.54, 0, 0.94] as const, turn: -Math.PI / 2 }
    : fed ? { at: [POST.x, 0, POST.z] as const, turn: 0.4 } : { at: [0, 0.18, -0.05] as const, turn: 0 };
  // đứng/nằm cố định khi không đuổi khách; khi đuổi thì useFrame dời nhóm chó
  useLayoutEffect(() => {
    if (!dog.current || (guarding && mode !== "post")) return;
    dog.current.position.set(pose.at[0], pose.at[1], pose.at[2]);
    dog.current.rotation.y = pose.turn;
  });
  if (!guarding && mode !== "post") setMode("post");

  useFrame(({ scene, clock }, dt) => {
    if (!guarding || !home.current || !dog.current) return;
    player.current ??= scene.getObjectByName("local-player") ?? null;
    if (!player.current) return;
    home.current.worldToLocal(player.current.getWorldPosition(playerAt));
    playerAt.y = 0;
    const d = dog.current.position;
    const near = playerAt.distanceTo(POST) < (mode === "post" || mode === "back" ? NOTICE_M : GIVE_UP_M);
    // đích: trước mặt khách một đoạn, nhưng không quá dây xích tính từ chỗ canh
    const target = near
      ? step.subVectors(d, playerAt).setLength(STOP_M).add(playerAt).sub(POST).clampLength(0, LEASH_M).add(POST)
      : POST;
    const gap = target.distanceTo(d);
    const speed = mode === "back" ? 1.3 : 3.4;
    if (gap > 0.05) {
      const move = Math.min(gap, speed * Math.min(dt, 0.05));
      const dx = target.x - d.x, dz = target.z - d.z;
      dog.current.rotation.y = Math.atan2(dx, dz);
      d.x += (dx / gap) * move;
      d.z += (dz / gap) * move;
      d.y = 0;
    } else if (near) {
      // đứng sủa: quay mặt vào khách, nảy người theo từng tiếng
      dog.current.rotation.y = Math.atan2(playerAt.x - d.x, playerAt.z - d.z);
      d.y = Math.max(0, Math.sin(clock.elapsedTime * 11)) * 0.05 * (Math.sin(clock.elapsedTime * 1.6) > -0.3 ? 1 : 0);
    }
    const next: GuardMode = near ? (gap > 0.05 ? "run" : "bark") : gap > 0.05 ? "back" : "post";
    if (next !== mode) setMode(next);
  });

  const dogAction = mode === "run" ? "run" : mode === "back" ? "walk" : eating ? "eat" : fed ? "idle" : "sleep";
  const hover = useFarmHover("Chó canh vườn", !!bridge);
  return (
    <group
      ref={home}
      position={position}
      onClick={bridge && ((event) => {
        event.stopPropagation();
        hover.clear();
        bridge.emit({ type: "openKennel" });
      })}
      onPointerMove={bridge && hover.show}
      onPointerOut={bridge && hover.clear}
    >
      {locked && !owned ? (
        <>
          <Lot foot={KENNEL_FOOT} locked />
          <Sign
            at={[0, 0, KENNEL_FOOT[1] - 0.35]}
            height={1.6}
            scale={0.72}
            lines={["🔒 Cũi chó", unlockLevel ? `Chưa xây · Cấp ${unlockLevel}` : "Chưa xây"]}
          />
        </>
      ) : (
        <>
          <Kennel position={[0, 0, 0]} fed={fed} bridge={bridge} petId={pet?.id} />
          {!owned && !guardVisitor && (
            <Sign
              at={[0, 0, KENNEL_FOOT[1] - 0.35]}
              height={1.6}
              scale={0.72}
              hot
              lines={["🐶 Cũi chó", "Nhận nuôi ở Thú Y"]}
            />
          )}
        </>
      )}
      {owned && (
        <Suspense fallback={null}>
          <group ref={dog} position={[...pose.at]} rotation-y={pose.turn}>
            <PetHold bridge={pet?.id ? bridge : undefined} petId={pet?.id ?? ""}>
              <PetResponse species={SHIBA_PET_SPECIES} scale={pet?.scale} reaction={reaction && reaction.petId === pet?.id ? reaction : undefined}>
                <Grow scale={pet?.scale}>
                  <FarmAnimal species="DOG" at={[0, 0, 0]} action={dogAction} accessory={pet?.accessory} />
                </Grow>
              </PetResponse>
            </PetHold>
            {pet && <PetLabel name={pet.name} sub={bestieLine(pet.bestie, pet.ownerName)} scale={pet.scale} />}
            {mode === "bark" && (
              <Html center position={[0, 0.95, 0]} style={{ pointerEvents: "none" }}>
                <div style={{ font: "900 15px system-ui, sans-serif", color: "#5e3a1c", background: "#fff6dc", border: "2px solid #5e3a1c", borderRadius: 12, padding: "2px 8px", whiteSpace: "nowrap" }}>
                  Gâu! Gâu!
                </div>
              </Html>
            )}
          </group>
        </Suspense>
      )}
    </group>
  );
}
