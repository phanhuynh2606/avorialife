// Người chơi điều khiển được trong vườn và ngoài phố: WASD/mũi tên (theo hướng camera) hoặc bấm xuống đất để tự đi tới;
// camera CameraControls bám theo (vẫn xoay/zoom được). Vườn: va chạm rào (chỉ ra ngõ qua cổng), nhà, ao, chuồng, gốc khế.
// Phố: va chạm theo OBSTACLES của world.ts (cùng nguồn server dùng), toạ độ bản đồ (x, y) = cảnh (x, z); gửi vị trí qua
// bridge "cityMove" để trang chơi đẩy lên realtime. shortcut: chưa chặn luống ruộng.
import { DECOR_BLOCKS } from "./decor";
import { barnFoot } from "./barns";
import { FARM_KENNEL_FOOT } from "./kennel";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { type AvatarClip } from "./avatar/constants";
import { PresetAvatar } from "./avatar/PresetAvatar";
import { usePlayerPos } from "./hooks/use-player-pos";
import type { CharacterLook } from "@avoria/contracts";
import type { GameBridge } from "./bridge";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import CameraControlsImpl from "camera-controls";
import * as THREE from "three/webgpu";
import {
  FARM_NPCS,
  WORLD_CONFIG,
  pushingInWalkingStreet,
  RIDE_HANDLING,
  vehicleSpeed,
  isWalkable,
  interiorWalkable,
  findCityRoute,
  CHARACTERS_CONFIG,
  type EmoteCode,
  type VehicleKind,
  type VehicleCode,
  VEHICLES,
} from "@avoria/game-config";
import { BicycleMesh, VEHICLE_RIDER, VehicleMesh, vehicleGrip } from "./vehicles";
export { BicycleMesh };
import {
  Character,
  SAMPLE_LOOKS,
} from "./character";
import {
  FARM,
  FARM_BOUNDS,
  houseFootprint,
  innerFences,
  insidePond,
} from "./farm";
import { coopHalfSize } from "./coop";
import { CITY_GATE, LANE } from "./surroundings";
import { SHOP_POLES } from "./shops";
import { OverheadBubble } from "./speechBubble";
import { citySurfaceHeight } from "./city-surface";

const { HW, HD } = FARM_BOUNDS,
  GATE = FARM_BOUNDS.gateW / 2 - 0.4, // nửa lòng cổng trừ bề dày cột
  LANE_X = 60, // ngõ dài 140 m (surroundings), cho đi trong đoạn giữa
  BODY_R = 0.3; // bán kính thân khi va chạm
// Gốc cây cần đi tới: mã cây ăn quả trong FARM.orchard, còn lại là cây khế
const treeXZ = (t: boolean | string) => {
  const at = (typeof t === "string" && FARM.orchard[t]) || FARM.tree;
  return [at[0], at[2]] as const;
};
// Vật cản tròn [x, z, r]: gốc khế + NPC đứng yên (ao dùng đúng đường viền lượn insidePond)
const CIRCLES: [number, number, number][] = [
  [FARM.tree[0], FARM.tree[2], 0.6],
  [FARM.well[0], FARM.well[2], 0.8],
  [FARM.bath[0], FARM.bath[2] - 1, 1.3],
  // NPC đứng yên (tiệm/lán sau lưng nằm ngoài mép ngõ nên vốn không đi tới được)
  ...Object.values(FARM_NPCS).map(
    (n) => [n.position[0], n.position[2], 0.35] as [number, number, number],
  ),
  // cột đèn trước tiệm/lán đứng sát mép ngõ
  ...SHOP_POLES.map(([x, z]) => [x, z, 0.12] as [number, number, number]),
];

// Chuồng gà bậc 1 (cảnh hiện dựng bậc mặc định); rào sân gà cộng 0,2 m bề dày
const [CW, CD] = coopHalfSize(1);
// chân chuồng bò/lợn theo vị trí đặt trong vườn (chuồng bò xoay π nên lật hình chữ nhật quanh gốc)
const BARNS = (["cow", "pig"] as const).map((k) => {
  const [x0, z0, x1, z1] = barnFoot(k, 1),
    [px, , pz] = k === "cow" ? FARM.cowBarn : FARM.pigSty;
  return (
    k === "cow"
      ? [px - x1, pz - z1, px - x0, pz - z0]
      : [px + x0, pz + z0, px + x1, pz + z1]
  ) as [number, number, number, number];
});
const COOP: [number, number, number, number] = [
  FARM.coop[0] - CW - 0.2,
  FARM.coop[2] - CD - 0.2,
  FARM.coop[0] + CW + 0.2,
  FARM.coop[2] + CD + 0.2,
];

/** Đoạn rào đặc (bỏ khe) dạng [ax, az, bx, bz] để thử khoảng cách điểm–đoạn. */
function solidFences(houseLevel: number) {
  const out: [number, number, number, number][] = [];
  for (const [a, b, gaps] of innerFences(houseLevel)) {
    const cuts = [0, ...gaps.flat(), 1];
    for (let k = 0; k < cuts.length; k += 2) {
      const lerp = (t: number) =>
        [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as const;
      const [x0, z0] = lerp(cuts[k]!),
        [x1, z1] = lerp(cuts[k + 1]!);
      out.push([x0, z0, x1, z1]);
    }
  }
  return out;
}
const segDist = (
  x: number,
  z: number,
  [ax, az, bx, bz]: [number, number, number, number],
) => {
  const dx = bx - ax,
    dz = bz - az;
  const t = Math.max(
    0,
    Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)),
  );
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
};

function walkable(
  x: number,
  z: number,
  rects: [number, number, number, number][],
  fences: [number, number, number, number][],
) {
  const r = BODY_R;
  const inFarm =
    Math.abs(x) < HW - 0.4 - r && z > -HD + 0.4 + r && z < HD - 0.2;
  const inGate = Math.abs(x) < GATE - r && z >= HD - 0.4 && z <= LANE.z0 + 0.5;
  const inLane = Math.abs(x) < LANE_X && z > LANE.z0 + r && z < LANE.z1 - r;
  const inCityGate =
    Math.abs(x - CITY_GATE.x) < CITY_GATE.halfW &&
    z >= LANE.z1 - 0.5 &&
    z <= CITY_GATE.z + 0.2;
  if (!inFarm && !inGate && !inLane && !inCityGate) return false;
  for (const f of fences) if (segDist(x, z, f) < r) return false;
  for (const list of [rects, DECOR_BLOCKS])
    for (const [x0, z0, x1, z1] of list)
      if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) return false;
  if (insidePond(x, z, r)) return false;
  for (const [cx, cz, cr] of CIRCLES)
    if (Math.hypot(x - cx, z - cz) < cr + r) return false;
  return true;
}

// Ngoài phố: thân người (bán kính BODY_R) không chạm vật cản nào của bản đồ
const cityWalkable = (x: number, z: number) =>
  isWalkable({ x: x - BODY_R, y: z - BODY_R }) &&
  isWalkable({ x: x + BODY_R, y: z - BODY_R }) &&
  isWalkable({ x: x - BODY_R, y: z + BODY_R }) &&
  isWalkable({ x: x + BODY_R, y: z + BODY_R });
// Khung lưới A* [x0, x1, z0, z1] mỗi cảnh
const FARM_GRID: [number, number, number, number] = [
  -LANE_X,
  LANE_X,
  -FARM_BOUNDS.HD - 1,
  CITY_GATE.z + 1,
];
// Phố: đi chậm hơn trần server 10% để gói đến dồn (mạng giật) vẫn không vượt quãng cho phép → không bị kéo ngược
const CITY_SPEED = WORLD_CONFIG.walkSpeed * 0.9,
  CITY_SEND_MS = 150,
  // server lệch quá ngần này mới dịch về chỗ server (lệch nhỏ do trễ mạng tự khớp lại sau vài gói)
  CITY_SNAP = 1.5;

// Camera sau lưng: tâm ngang vai, cách 5,5 m, nhìn chếch xuống ~13° (gần ngang tầm mắt, thấy đường phía trước);
// mái nhà/cổng (userData.camBlock) chắn giữa thì camera tự kéo lại gần thay vì chui vào trong mái.
// recenter: tốc độ tự xoay về sau lưng (1/giây, chậm cho êm); idle: chờ bao lâu sau khi người chơi kéo xoay (giây)
const CAM_H = 1.6;
/**
 * Góc nhìn khi lái (phím V): 0 = thứ ba (sau lưng), 1 = thứ nhất (mắt người lái).
 * Thứ nhất: nhìn vào điểm cách mắt `dist` m phía trước nên camera nằm đúng ở mắt (đầu đã ẩn nên đặt mắt ngay chỗ đầu);
 * FOV rộng + chúc ~17° để thấy tay lái và hai tay ở mép dưới màn hình.
 */
const RIDE_VIEWS = [
  { first: false, fov: 40, dist: 6.5, carDist: 2, polar: 1.33, height: CAM_H, carHeight: CAM_H, ahead: 2, eyeZ: 0 },
  { first: true, fov: 62, dist: 3, carDist: 0, polar: Math.PI / 2 - 0.3, height: 1.43, carHeight: 1.3, ahead: 0, eyeZ: 0.02 },
] as const;
const _a = new THREE.Vector3(),
  _b = new THREE.Vector3(),
  _c = new THREE.Vector3(),
  _t = new THREE.Vector3(),
  _grip = new THREE.Vector3(),
  _x0 = new THREE.Vector3(),
  _x1 = new THREE.Vector3(),
  _qa = new THREE.Quaternion(),
  _qb = new THREE.Quaternion(),
  _qp = new THREE.Quaternion(),
  _r0 = new THREE.Quaternion(),
  _r1 = new THREE.Quaternion(),
  _r2 = new THREE.Quaternion();
const clampAcos = (x: number) => Math.acos(Math.min(1, Math.max(-1, x)));

/** IK 2 khớp (vai–khuỷu) giải tích: đưa cổ tay tới `target` (toạ độ thế giới), giữ mặt phẳng gập khuỷu sẵn có của clip. */
export function solveTwoBone(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, target: THREE.Vector3) {
  upper.getWorldPosition(_a);
  fore.getWorldPosition(_b);
  hand.getWorldPosition(_c);
  const lab = _b.distanceTo(_a),
    lcb = _c.distanceTo(_b);
  const lat = Math.min(Math.max(target.distanceTo(_a), 0.01), (lab + lcb) * 0.999);
  const ac = _x0.subVectors(_c, _a).normalize();
  const ab = _x1.subVectors(_b, _a).normalize();
  const ac_ab0 = clampAcos(ac.dot(ab));
  const ba_bc0 = clampAcos(_t.subVectors(_a, _b).normalize().dot(_x1.subVectors(_c, _b).normalize()));
  const at = _t.subVectors(target, _a).normalize();
  const ac_at0 = clampAcos(ac.dot(at));
  const ac_ab1 = clampAcos((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat));
  const ba_bc1 = clampAcos((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb));
  // trục gập: pháp tuyến mặt phẳng vai–khuỷu–cổ tay; trục xoay hướng: từ a→c sang a→target
  const axis0 = _x1.subVectors(_b, _a).cross(ac).negate().normalize();
  const axis1 = _c.copy(ac).cross(at);
  if (axis0.lengthSq() < 1e-8) return;
  _r0.setFromAxisAngle(axis0, ac_ab1 - ac_ab0);
  _r1.setFromAxisAngle(axis0, ba_bc1 - ba_bc0);
  if (axis1.lengthSq() > 1e-10) _r2.setFromAxisAngle(axis1.normalize(), ac_at0);
  else _r2.identity();
  upper.getWorldQuaternion(_qa);
  fore.getWorldQuaternion(_qb);
  upper.parent!.getWorldQuaternion(_qp);
  // thế giới mới: vai = r2·r0·vai, khuỷu = r2·r1·r0·khuỷu → đổi lại về toạ độ cha
  _qa.premultiply(_r0).premultiply(_r2);
  _qb.premultiply(_r0).premultiply(_r1).premultiply(_r2);
  upper.quaternion.copy(_qp.invert().multiply(_qa));
  fore.quaternion.copy(_qa.invert().multiply(_qb));
  upper.updateMatrixWorld(true);
}

/**
 * Chỉnh xương SAU khi clip đã cập nhật (gắn ngay sau <Avatar> nên useFrame chạy sau mixer):
 * đang lái thì hai tay nắm đúng tay nắm/vô lăng (xoay theo tay lái) và đầu ngoái theo hướng đánh lái;
 * góc thứ nhất thu nhỏ đầu để camera không thấy trong mặt.
 */
function RiderRig({
  hide,
  steer,
  speed,
  vehicle,
}: {
  hide: { current: boolean };
  steer: { current: number };
  speed: { current: number };
  /** null = không lái */
  vehicle: VehicleKind | null;
}) {
  const anchor = useRef<THREE.Group>(null);
  const bones = useRef<Record<string, THREE.Object3D | undefined> | null>(null);
  const look = useRef(0);
  useFrame((_, dt) => {
    const rig = anchor.current?.parent;
    if (!rig) return;
    // đổi giới tính/tải lại mô hình thì xương cũ rời khỏi cây → tìm lại
    let n: THREE.Object3D | null | undefined = bones.current?.head;
    while (n && n !== rig) n = n.parent;
    if (!n) bones.current = null;
    if (!bones.current) {
      const get = (n: string) => rig.getObjectByName(`mixamorig${n}`);
      const b = { head: get("Head") } as Record<string, THREE.Object3D | undefined>;
      for (const side of ["Left", "Right"]) for (const j of ["Arm", "ForeArm", "Hand"]) b[side + j] = get(side + j);
      if (!b.head) return;
      bones.current = b;
    }
    const b = bones.current;
    look.current += ((vehicle ? steer.current * 0.45 : 0) - look.current) * Math.min(1, dt * 5);
    if (Math.abs(look.current) > 0.001) b.head!.rotateY(look.current);
    b.head!.scale.setScalar(hide.current ? 0.001 : 1);
    // khung xe = nhóm thân người chơi (cha của nhóm nhân vật đã dịch theo VEHICLE_RIDER)
    const frame = rig.parent;
    if (!vehicle || !frame) return;
    frame.updateWorldMatrix(true, true);
    for (const [side, name] of [[1, "Left"], [-1, "Right"]] as const) {
      const u = b[name + "Arm"],
        f = b[name + "ForeArm"],
        h = b[name + "Hand"];
      if (!u || !f || !h) continue;
      const target = frame.localToWorld(vehicleGrip(vehicle, side, steer.current, speed.current, _grip));
      solveTwoBone(u, f, h, target);
    }
  });
  return <group ref={anchor} />;
}

const CAM = {
  height: CAM_H,
  distance: 5.5,
  polar: 1.35,
  recenter: 1.2,
  idle: 1.5,
};

// WASD theo hướng camera (kiểu góc nhìn thứ ba phổ biến): W = đi về phía trước màn hình, A/D = đi ngang; nhân vật
// tự quay mặt theo hướng đi. Camera KHÔNG xoay theo nhân vật quay (đó là thứ gây chóng mặt), chỉ tự về sau lưng
// từ từ khi đi thẳng bằng W một lúc.
const KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};
const UP_AXIS = new THREE.Vector3(0, 1, 0);

// Tìm đường A* trên lưới 0,5 m phủ vườn + ngõ (đi chéo được), rồi rút gọn bằng nhìn thẳng; null = không có đường
const CELL = 0.5;
/** Đoạn thẳng a→b đi được (bỏ `skip` m cuối: ô/cây ở đích vốn có thể là vật cản). */
function lineClear(
  a: THREE.Vector3,
  b: THREE.Vector3,
  ok: (x: number, z: number) => boolean,
  skip = 0,
) {
  const len = Math.hypot(b.x - a.x, b.z - a.z) - skip;
  if (len <= 0) return true;
  const n = Math.ceil(len / 0.2),
    ux = (b.x - a.x) / (len + skip),
    uz = (b.z - a.z) / (len + skip);
  for (let k = 1; k <= n; k++)
    if (!ok(a.x + (ux * (len * k)) / n, a.z + (uz * (len * k)) / n))
      return false;
  return true;
}
function findPath(
  from: THREE.Vector3,
  to: THREE.Vector3,
  ok: (x: number, z: number) => boolean,
  grid = FARM_GRID,
): THREE.Vector3[] | null {
  // lưới = khung bao điểm đi/đến nới 12 m (đủ vòng qua cổng/rào/khối nhà), kẹp trong cảnh: nhỏ để A* nhanh
  const PAD = 12;
  const X0 = Math.max(grid[0], Math.min(from.x, to.x) - PAD),
    X1 = Math.min(grid[1], Math.max(from.x, to.x) + PAD);
  const Z0 = Math.max(grid[2], Math.min(from.z, to.z) - PAD),
    Z1 = Math.min(grid[3], Math.max(from.z, to.z) + PAD);
  const NX = Math.ceil((X1 - X0) / CELL) + 1,
    NZ = Math.ceil((Z1 - Z0) / CELL) + 1;
  const cx = (x: number) => Math.round((x - X0) / CELL),
    cz = (z: number) => Math.round((z - Z0) / CELL);
  const wx = (i: number) => X0 + i * CELL,
    wz = (j: number) => Z0 + j * CELL;
  const clear = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2);
    for (let k = 1; k <= n; k++)
      if (!ok(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    return true;
  };
  if (clear(from.x, from.z, to.x, to.z)) return [to];
  if (!ok(to.x, to.z)) return null;
  const s = cx(from.x) + cz(from.z) * NX,
    goal = cx(to.x) + cz(to.z) * NX;
  const g = new Map<number, number>([[s, 0]]),
    prev = new Map<number, number>(),
    open = [s],
    done = new Set<number>();
  const h = (c: number) =>
    Math.hypot(
      (c % NX) - (goal % NX),
      Math.floor(c / NX) - Math.floor(goal / NX),
    );
  while (open.length && done.size < 20000) {
    let bi = 0;
    for (let i = 1; i < open.length; i++)
      if (g.get(open[i]!)! + h(open[i]!) < g.get(open[bi]!)! + h(open[bi]!))
        bi = i;
    const c = open.splice(bi, 1)[0]!;
    if (c === goal) break;
    done.add(c);
    const i = c % NX,
      j = Math.floor(c / NX);
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      const ni = i + di,
        nj = j + dj,
        n = ni + nj * NX;
      if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ || done.has(n)) continue;
      if (n !== goal && !ok(wx(ni), wz(nj))) continue;
      if (di && dj && (!ok(wx(i + di), wz(j)) || !ok(wx(i), wz(j + dj))))
        continue; // không cắt góc vật cản
      const ng = g.get(c)! + (di && dj ? Math.SQRT2 : 1);
      if (ng < (g.get(n) ?? Infinity)) {
        g.set(n, ng);
        prev.set(n, c);
        if (!open.includes(n)) open.push(n);
      }
    }
  }
  if (!prev.has(goal)) return null;
  const cells: THREE.Vector3[] = [];
  for (let c = goal; c !== s; c = prev.get(c)!)
    cells.unshift(new THREE.Vector3(wx(c % NX), 0, wz(Math.floor(c / NX))));
  cells[cells.length - 1] = to; // giữ đúng object đích để nhận biết "tới nơi"
  // rút gọn: từ điểm hiện tại nhảy tới điểm xa nhất còn nhìn thẳng được
  const out: THREE.Vector3[] = [];
  let at = from;
  for (let k = 0; k < cells.length;) {
    let far = k;
    for (let m = cells.length - 1; m > k; m--)
      if (clear(at.x, at.z, cells[m]!.x, cells[m]!.z)) {
        far = m;
        break;
      }
    out.push(cells[far]!);
    at = cells[far]!;
    k = far + 1;
  }
  return out;
}

const FORWARD_KEYS = new Set(["KeyW", "ArrowUp"]);

/** `spawn` [x, z] + `spawnYaw`: chỗ đứng lúc vào cảnh (bỏ trống = giữa sân vườn); `mode` city = ngoài phố. */
export function PlayerController({
  character,
  houseLevel = 1,
  bridge,
  mode = "farm",
  spawn,
  spawnYaw = Math.PI,
  vehicle,
  fuelM = Infinity,
  autoRide = false,
  kennel = false,
  selfPlayerId,
  interior,
}: {
  /** Mã phòng (INTERIORS) khi mode = "interior": va chạm theo phòng đó. */
  interior?: string | null;
  /** Nhân vật chọn sẵn + màu (GET /characters/me); chưa tải xong thì hiện nhân vật mẫu */
  character?: CharacterLook;
  houseLevel?: number;
  kennel?: boolean;
  bridge?: GameBridge;
  /** interior = trong phòng (showroom): đi bộ, gửi vị trí như ngoài phố nhưng va chạm theo phòng. */
  mode?: "farm" | "city" | "interior";
  spawn?: [number, number];
  spawnYaw?: number;
  /** Xe đang chọn (đã sở hữu); null/undefined = chưa có xe, phím B không làm gì. */
  vehicle?: VehicleCode | null;
  /** Số mét còn chạy được; hết thì xe chỉ dắt bộ (vehicleSpeed). */
  fuelM?: number;
  /** Trang thử: chọn xe là ngồi lên luôn, khỏi bấm B. */
  autoRide?: boolean;
  selfPlayerId?: string;
}) {
  const hasBicycle = !!vehicle;
  const city = mode !== "farm";
  const indoor = mode === "interior";
  const [chatBubble, setChatBubble] = useState<string | null>(null);
  const [emote, setEmote] = useState<EmoteCode | null>(null);
  const chatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (chatTimerRef.current) clearTimeout(chatTimerRef.current);
      if (emoteTimerRef.current) clearTimeout(emoteTimerRef.current);
    },
    [],
  );
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        const isSelf = (id: string) =>
          id === "self" || (!!selfPlayerId && id === selfPlayerId);
        if (c.type === "clearChatVisuals") {
          if (chatTimerRef.current) clearTimeout(chatTimerRef.current);
          if (emoteTimerRef.current) clearTimeout(emoteTimerRef.current);
          chatTimerRef.current = null;
          emoteTimerRef.current = null;
          setChatBubble(null);
          setEmote(null);
          setOneShot((o) => (o?.clip === "waving" ? null : o));
          return;
        }
        if (c.type === "chatBubble" && isSelf(c.playerId)) {
          if (chatTimerRef.current) clearTimeout(chatTimerRef.current);
          setChatBubble(c.text);
          chatTimerRef.current = setTimeout(() => {
            chatTimerRef.current = null;
            setChatBubble(null);
          }, c.durationMs ?? 5000);
        } else if (c.type === "playEmote" && isSelf(c.playerId)) {
          if (emoteTimerRef.current) clearTimeout(emoteTimerRef.current);
          setEmote(c.code);
          // Replay even when two consecutive events have the same emote code.
          setOneShot((o) =>
            c.code === "wave"
              ? { clip: "waving", n: (o?.n ?? 0) + 1 }
              : o?.clip === "waving"
                ? null
                : o,
          );
          emoteTimerRef.current = setTimeout(() => {
            emoteTimerRef.current = null;
            setEmote(null);
          }, c.durationMs ?? 3000);
        }
      }),
    [bridge, selfPlayerId],
  );
  const [riding, setRiding] = useState(false);
  const ridingRef = useRef(false);
  ridingRef.current = riding;
  useEffect(() => {
    if (!city || !hasBicycle) {
      setRiding(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (
        e.code !== "KeyB" ||
        e.repeat ||
        (el &&
          (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))
      )
        return;
      setRiding((r) => !r);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [city, hasBicycle]);
  useEffect(() => {
    if (autoRide && city) setRiding(!!vehicle);
  }, [autoRide, city, vehicle]);
  // mã mẫu xe (giá/tốc độ/hình) và loại xe (chỗ ngồi, tay lái, cảm giác lái)
  const activeCode: VehicleCode = vehicle ?? "bicycle";
  const activeVehicle: VehicleKind = VEHICLES[activeCode]?.kind ?? "bicycle";
  // Động tác 1 lần do HUD yêu cầu (gieo/tưới…); bước đi là huỷ
  // n tăng mỗi lệnh: bấm cùng thao tác 2 lần liên tiếp vẫn diễn lại từ đầu
  const [oneShot, setOneShot] = useState<{
    clip: AvatarClip;
    n: number;
  } | null>(null);
  const faceTo = useRef<[number, number] | null>(null);
  // Lệnh đi-tới-rồi-làm đang chạy: goal là điểm đứng cạnh ô/cây, face là chỗ quay mặt khi tới
  const walk = useRef<{
    id: number;
    goal: THREE.Vector3;
    face: [number, number];
    clip: AvatarClip;
    route: THREE.Vector3[];
    cur: THREE.Vector3 | null;
  } | null>(null);
  // target hiện tại là điểm đang đi tới của lệnh đi-tới-rồi-làm (bấm phím/bấm chỗ khác sẽ thay target → không còn)
  const onRoute = (w: { cur: THREE.Vector3 | null }) =>
    !!target.current && target.current === w.cur;
  const arrived = useRef(false); // chỉ true khi chạm đích thật (không phải bị phím/bấm chỗ khác thay target)
  const stuckFor = useRef(0); // giây đi mà không nhích: kẹt rào/vật cản thì huỷ
  const finishWalk = (ok: boolean) => {
    const w = walk.current;
    if (!w) return;
    walk.current = null;
    bridge?.emit({ type: "walkDone", id: w.id, ok });
    if (!ok) return;
    faceTo.current = w.face;
    setOneShot((o) => ({ clip: w.clip, n: (o?.n ?? 0) + 1 }));
  };
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        if (c.type !== "walkTo") return;
        const p = c.tree
          ? treeXZ(c.tree)
          : c.plotIndex != null
            ? FARM.plots[c.plotIndex]
            : undefined;
        if (!p)
          return void bridge.emit({ type: "walkDone", id: c.id, ok: true });
        if (walk.current) finishWalk(false); // lệnh mới thay lệnh cũ
        target.current = null; // dừng bước cũ trước khi tính đường mới
        const ok = okRef.current; // va chạm theo cấp nhà hiện tại (listener chỉ đăng ký 1 lần)
        // ô đất: bước hẳn lên ô (cách tâm 0,25 m, vẫn trong ô 1 × 1 m); cây khế đứng ngoài tán 1,4 m
        const reach = c.tree ? 1.4 : 0.25;
        const d = Math.hypot(pos.x - p[0], pos.z - p[1]) || 1;
        // điểm đứng: phía người chơi trước, rồi 12 hướng quanh ô/cây gần người chơi nhất; lấy cái đầu tiên có đường tới
        const front = new THREE.Vector3(
          p[0] + ((pos.x - p[0]) / d) * reach,
          0,
          p[1] + ((pos.z - p[1]) / d) * reach,
        );
        const cands = [
          front,
          ...Array.from(
            { length: 12 },
            (_, k) =>
              new THREE.Vector3(
                p[0] + Math.cos((k * Math.PI) / 6) * reach,
                0,
                p[1] + Math.sin((k * Math.PI) / 6) * reach,
              ),
          ).sort((a, b) => a.distanceTo(pos) - b.distanceTo(pos)),
        ].filter((v) => ok(v.x, v.z));
        // đứng sẵn cạnh ô mà nhìn thẳng tới được (không cách rào) thì làm luôn
        const near =
          d <= reach + (c.tree ? 0.5 : 0.15) &&
          lineClear(pos, new THREE.Vector3(p[0], 0, p[1]), ok, reach * 0.6);
        let goal = front,
          route: THREE.Vector3[] | null = null;
        if (!near)
          for (const v of cands)
            if ((route = findPath(pos, v, ok))) {
              goal = v;
              break;
            }
        walk.current = {
          id: c.id,
          goal,
          face: [p[0], p[1]],
          clip: c.clip,
          route: route ?? [],
          cur: null,
        };
        if (!near && !route) return void finishWalk(false); // không có đường tới
        if (near) {
          target.current = null; // đứng sẵn cạnh: dừng bước cũ rồi làm luôn
          finishWalk(true);
        } else {
          arrived.current = false;
          stuckFor.current = 0;
          walk.current.cur = walk.current.route.shift() ?? goal;
          target.current = walk.current.cur;
        }
      }),
    [bridge],
  );
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        if (c.type !== "playClip") return;
        const p = c.plotIndex != null ? FARM.plots[c.plotIndex] : undefined;
        faceTo.current = c.tree
          ? [...treeXZ(c.tree)]
          : p
            ? [p[0], p[1]]
            : null;
        setOneShot((o) => ({ clip: c.clip, n: (o?.n ?? 0) + 1 }));
      }),
    [bridge],
  );
  const look = SAMPLE_LOOKS[0]!;
  const controls = useThree(
    (s) => s.controls,
  ) as unknown as CameraControlsImpl | null;
  // Khi lái xe ngoài phố: khóa xoay camera bằng chuột/chạm để chase-cam bám cố định sau đuôi xe, xuống xe thì mở lại.
  useEffect(() => {
    if (!controls || !city || !riding) return;
    const prevLeft = controls.mouseButtons.left;
    const prevRight = controls.mouseButtons.right;
    const prevTouch = controls.touches.one;
    const prevMin = controls.minDistance;
    const prevMaxPolar = controls.maxPolarAngle;
    controls.mouseButtons.left = CameraControlsImpl.ACTION.NONE;
    controls.mouseButtons.right = CameraControlsImpl.ACTION.NONE;
    controls.touches.one = CameraControlsImpl.ACTION.NONE;
    // góc lái (nhìn từ đầu người lái) cần camera sát hơn giới hạn thường
    controls.minDistance = 0.05;
    // góc thứ nhất nhìn gần ngang mặt đường
    controls.maxPolarAngle = Math.PI / 2;
    // V: đổi góc nhìn khi đang lái
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.code !== "KeyV" || e.repeat || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      rideView.current = (rideView.current + 1) % RIDE_VIEWS.length;
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      controls.mouseButtons.left = prevLeft;
      controls.mouseButtons.right = prevRight;
      controls.touches.one = prevTouch;
      controls.minDistance = prevMin;
      controls.maxPolarAngle = prevMaxPolar;
    };
  }, [controls, city, riding]);
  const body = useRef<THREE.Group>(null);
  const playerPos = usePlayerPos();
  const pos = useMemo(
    () =>
      spawn
        ? new THREE.Vector3(spawn[0], 0, spawn[1])
        : new THREE.Vector3(...FARM.spawn),
    [],
  ); // eslint-disable-line react-hooks/exhaustive-deps -- chỉ lấy chỗ đứng lúc vào cảnh
  // Phố: lần gửi vị trí/góc nhìn gần nhất để chỉ gửi khi đổi vị trí, xoay camera hoặc lên/xuống xe, ≤ 1 gói / CITY_SEND_MS
  const sent = useRef({ at: 0, x: NaN, z: NaN, az: 0, riding: false, speed: 0 });
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        if (c.type !== "citySync" || !city) return;
        if (Math.hypot(c.x - pos.x, c.y - pos.z) <= CITY_SNAP) return;
        pos.set(c.x, 0, c.y);
        target.current = null;
      }),
    [bridge, city, pos],
  );
  const target = useRef<THREE.Vector3 | null>(null);
  const walkRoute = useRef<THREE.Vector3[]>([]); // các điểm rẽ còn lại khi bấm đất ngoài phố
  const held = useRef(new Set<string>());
  const [moving, setMoving] = useState(false);
  const run = useRef(false); // đang giữ Shift
  const [running, setRunning] = useState(false);
  // Lái xe: vận tốc có dấu (m/s, âm = lùi) và độ nghiêng thân xe (rad)
  const rideV = useRef(0);
  const pushing = useRef(false);
  const pushCheck = useRef(1);
  const rideView = useRef(0);
  const firstPersonRef = useRef(false);
  // tay lái: tiến dần tới hướng bấm A/D thay vì bẻ ngoặt ngay
  const steer = useRef(0);
  const lean = useRef(0);
  const wantLean = useRef(0);
  const yaw = useRef(spawnYaw); // mặc định quay mặt về phía nhà (-z) lúc vào
  const sinceDrag = useRef(Infinity); // giây kể từ lần người chơi kéo xoay camera
  const forwardFor = useRef(0); // giây đã giữ riêng W
  // cây táo/cam chỉ chặn đường khi đã trồng (chưa mua thì chỗ đó là cỏ trống)
  const [orchard, setOrchard] = useState("");
  useEffect(() => bridge?.onCommand((c) => {
    if (c.type === "setFarm") setOrchard(c.trees.filter((t) => t.owned && t.code in FARM.orchard).map((t) => t.code).join());
  }), [bridge]);
  // vật cản theo cấp nhà hiện tại (nhà to thêm khi nâng cấp)
  const rects = useMemo(
    () => [
      ...houseFootprint(houseLevel), COOP, ...BARNS, ...(kennel ? [FARM_KENNEL_FOOT] : []),
      ...(orchard ? orchard.split(",") : []).map((code) => {
        const [x, , z] = FARM.orchard[code]!;
        return [x - 0.4, z - 0.4, x + 0.4, z + 0.4] as [number, number, number, number];
      }),
    ],
    [houseLevel, kennel, orchard],
  );
  const fences = useMemo(() => solidFences(houseLevel), [houseLevel]);
  const ok = indoor
    ? (x: number, z: number) => interiorWalkable(interior ?? "", { x, y: z })
    : city
    ? cityWalkable
    : (x: number, z: number) => walkable(x, z, rects, fences);
  const okRef = useRef(ok);
  okRef.current = ok;
  // Camera góc nhìn thứ ba (chế độ mặc định): đứng sau lưng, cao hơn đầu, nhìn chếch xuống. Tắt kéo dời (pan) để
  // camera luôn lấy nhân vật làm tâm; kéo chuột trái vẫn xoay quanh, lăn chuột vẫn zoom.
  useEffect(() => {
    if (!controls) return;
    controls.mouseButtons.right = CameraControlsImpl.ACTION.NONE;
    controls.touches.two = CameraControlsImpl.ACTION.TOUCH_DOLLY;
    controls.touches.three = CameraControlsImpl.ACTION.NONE;
    controls.moveTo(
      pos.x,
      CAM.height + (city ? citySurfaceHeight(pos.x, pos.z) : 0),
      pos.z,
      false,
    );
    controls.rotateTo(yaw.current + Math.PI, CAM.polar, false);
    controls.dollyTo(CAM.distance, false);
  }, [controls, pos]);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (!controls) return;
    // gom sau 1 nhịp để nhà/cổng (dựng trong Suspense) đã gắn vào cảnh; nâng cấp nhà thì gom lại
    const id = setInterval(() => {
      const list: THREE.Mesh[] = [];
      scene.traverse(
        (o) =>
          o.userData.camBlock &&
          (o as THREE.Mesh).isMesh &&
          list.push(o as THREE.Mesh),
      );
      // đang lái xe: bỏ va chạm camera, không thì chạy ngang cổng/đền camera bị giật sát vào như đổi góc nhìn
      controls.colliderMeshes = ridingRef.current ? [] : list;
    }, 500);
    return () => {
      clearInterval(id);
      if (controls) controls.colliderMeshes = [];
    };
  }, [controls, scene, houseLevel]);

  useEffect(() => {
    const typing = () => {
      const el = document.activeElement as HTMLElement | null;
      return (
        !!el &&
        (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable)
      );
    };
    const down = (e: KeyboardEvent) => {
      run.current = e.shiftKey;
      if (!KEYS[e.code] || typing()) return;
      held.current.add(e.code);
      target.current = null; // phím thắng lệnh bấm-để-đi
      walkRoute.current = [];
    };
    const up = (e: KeyboardEvent) => {
      run.current = e.shiftKey;
      held.current.delete(e.code);
    };
    const blur = () => {
      run.current = false;
      held.current.clear();
      target.current = null; // quay lại tab không tự đi tiếp tới chỗ bấm cũ
    };
    // bấm vào ô chat lúc đang giữ phím: dừng hẳn, không đi tiếp
    const focus = () => {
      if (!typing()) return;
      held.current.clear();
      target.current = null;
    };
    window.addEventListener("focusin", focus);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("focusin", focus);
    };
  }, []);

  useFrame(({ camera }, dt) => {
    // kiểm vùng phố đi bộ 4 lần/giây (quét đoạn phố + mép hồ), không phải mỗi frame
    if ((pushCheck.current += dt) > 0.25) {
      pushCheck.current = 0;
      pushing.current = city && pushingInWalkingStreet({ x: pos.x, y: pos.z });
    }
    const onRaised = city && ridingRef.current && citySurfaceHeight(pos.x, pos.z) > RIDE_HANDLING.raisedAbove;
    const citySpeed = ridingRef.current
      ? Math.min(
          (pushing.current
            ? Math.min(WORLD_CONFIG.walkSpeed, vehicleSpeed(activeCode, fuelM))
            : vehicleSpeed(activeCode, fuelM)) * 0.9,
          onRaised ? RIDE_HANDLING.sidewalkSpeed : Infinity,
        )
      : run.current
        ? WORLD_CONFIG.runSpeed * 0.9
        : CITY_SPEED;
    const step =
      Math.min(dt, 0.05) *
      (city
        ? citySpeed
        : run.current
          ? WORLD_CONFIG.runSpeed
          : WORLD_CONFIG.walkSpeed);
    const dir = new THREE.Vector3();
    let stepNow = step;
    const driving =
      city && ridingRef.current && (held.current.size > 0 || Math.abs(rideV.current) > 0.05);
    if (driving) {
      // Lái xe có quán tính: W ga, thả ga trôi chậm dần, S phanh rồi lùi; A/D đánh lái theo tốc độ
      const fwd =
        (held.current.has("KeyW") || held.current.has("ArrowUp") ? 1 : 0) -
        (held.current.has("KeyS") || held.current.has("ArrowDown") ? 1 : 0);
      const turn =
        (held.current.has("KeyA") || held.current.has("ArrowLeft") ? 1 : 0) -
        (held.current.has("KeyD") || held.current.has("ArrowRight") ? 1 : 0);
      const max = citySpeed;
      const accel = max / (activeVehicle === "car" ? 2.4 : 1.6);
      const want = fwd > 0 ? max : fwd < 0 ? -0.45 * max : 0;
      const v = rideV.current;
      const rate =
        want === 0 ? accel * 0.7 : Math.sign(want) !== Math.sign(v) && Math.abs(v) > 0.05 ? accel * 2.5 : accel;
      const t = Math.min(dt, 0.05);
      rideV.current = v + Math.max(-rate * t, Math.min(rate * t, want - v));
      const sp = Math.abs(rideV.current);
      const turnRate = activeVehicle === "car" ? 1.85 : 2.45;
      // đứng yên không xoay được đầu xe; chạy chậm thì quay hẹp hơn
      // đánh lái mượt: ~0,3 giây mới bẻ hết lái, thả phím thì tay lái tự trả về
      steer.current += (turn - steer.current) * Math.min(1, t * (turn === 0 ? 6 : 3.5));
      if (Math.abs(steer.current) > 0.01 && sp > 0.2)
        yaw.current +=
          (steer.current * Math.sign(rideV.current) * turnRate * Math.min(1, sp / 3) * t) /
          (1 + (sp / RIDE_HANDLING.steerFalloffSpeed) ** 2);
      wantLean.current =
        activeVehicle === "car" ? steer.current * 0.03 * (sp / max) : -steer.current * 0.35 * Math.min(1, sp / max);
      if (sp > 0.05) {
        dir.set(Math.sin(yaw.current) * Math.sign(rideV.current), 0, Math.cos(yaw.current) * Math.sign(rideV.current));
        stepNow = sp * t;
      }
    } else {
      if (!ridingRef.current) rideV.current = 0;
      steer.current = 0;
      wantLean.current = 0;
      for (const k of held.current) {
        const [x, z] = KEYS[k]!;
        dir.x += x;
        dir.z += z;
      }
      if (dir.lengthSq() > 0)
        dir.normalize().applyAxisAngle(UP_AXIS, controls?.azimuthAngle ?? 0);
    }
    if (dir.lengthSq() === 0 && target.current) {
      dir.subVectors(target.current, pos).setY(0);
      // tới nơi thì dừng luôn, không bước thêm 1 bước lố
      if (dir.length() < 0.1) {
        // đang đi theo đường tìm được: chạm điểm rẽ thì sang điểm kế, chạm điểm cuối mới là tới nơi
        const w = walk.current && onRoute(walk.current) ? walk.current : null;
        if (w && w.cur === w.goal) arrived.current = true;
        // bấm đất ngoài phố: đi tiếp điểm rẽ của đường vòng (walkRoute)
        const next = w
          ? w.route.length
            ? w.route.shift()!
            : null
          : (walkRoute.current.shift() ?? null);
        if (w) w.cur = next;
        target.current = next;
        if (next) dir.subVectors(next, pos).setY(0).normalize();
        else dir.set(0, 0, 0);
      } else dir.normalize();
    }
    const go = dir.lengthSq() > 0;
    const px = pos.x,
      pz = pos.z;
    if (go) {
      // Chia bước nhỏ khi chạy xe nhanh để trượt êm qua mép nhà/vỉa hè thay vì khựng cứng
      const subSteps = stepNow > 0.3 ? Math.ceil(stepNow / 0.25) : 1;
      const sub = stepNow / subSteps;
      // đang dưới lòng đường mà chạy nhanh quá thì bó vỉa chặn như tường (vẫn trượt dọc mép được)
      const curb = driving && !onRaised && Math.abs(rideV.current) > RIDE_HANDLING.curbClimbSpeed;
      const pass = (x: number, z: number) =>
        ok(x, z) && !(curb && citySurfaceHeight(x, z) > RIDE_HANDLING.raisedAbove);
      for (let s = 0; s < subSteps; s++) {
        const nx = pos.x + dir.x * sub,
          nz = pos.z + dir.z * sub;
        if (!ok(pos.x, pos.z)) pos.set(nx, 0, nz);
        else if (pass(nx, nz)) pos.set(nx, 0, nz);
        else if (pass(nx, pos.z)) pos.x = nx;
        else if (pass(pos.x, nz)) pos.z = nz;
        else {
          target.current = null;
          // đâm vào tường: xe khựng lại
          rideV.current = 0;
          break;
        }
      }
      // Đi bộ hoặc đi tự động theo điểm bấm thì quay mặt theo hướng di chuyển; lái xe phím đã tự xoay bằng A/D
      if (!driving) {
        const want = Math.atan2(dir.x, dir.z);
        yaw.current +=
          Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) *
          Math.min(1, dt * 10);
      }
    }
    // kẹt (đi ~0,6 giây không nhích được bao nhiêu) thì bỏ target → huỷ bên dưới
    if (walk.current && onRoute(walk.current)) {
      stuckFor.current =
        Math.hypot(pos.x - px, pos.z - pz) < step * 0.2
          ? stuckFor.current + dt
          : 0;
      if (stuckFor.current > 0.6) target.current = null;
    }
    // target bị bỏ: chạm đích thật thì làm, còn bấm phím/bấm chỗ khác/kẹt thì huỷ
    if (walk.current && !onRoute(walk.current)) finishWalk(arrived.current);
    if (go !== moving) setMoving(go);
    if (go && oneShot) setOneShot(null);
    if (!go && oneShot && faceTo.current) {
      // đứng diễn động tác: quay mặt mượt về ô đang thao tác
      const want = Math.atan2(
        faceTo.current[0] - pos.x,
        faceTo.current[1] - pos.z,
      );
      yaw.current +=
        Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) *
        Math.min(1, dt * 10);
    }
    if (go && run.current !== running) setRunning(run.current);
    const now = performance.now();
    const az = controls?.azimuthAngle ?? 0;
    if (
      city &&
      bridge &&
      now - sent.current.at >= CITY_SEND_MS &&
      (pos.x !== sent.current.x ||
        pos.z !== sent.current.z ||
        Math.abs(az - sent.current.az) > 0.05 ||
        ridingRef.current !== sent.current.riding ||
        Math.abs(Math.abs(rideV.current) - sent.current.speed) > 0.3)
    ) {
      sent.current = {
        at: now,
        x: pos.x,
        z: pos.z,
        az,
        riding: ridingRef.current,
        speed: Math.abs(rideV.current),
      };
      bridge.emit({
        type: "cityMove",
        x: pos.x,
        y: pos.z,
        heading: az,
        riding: ridingRef.current,
        speed: Math.abs(rideV.current),
        pushing: ridingRef.current && pushing.current,
      });
    }
    body.current?.position.copy(pos);
    // City slabs are raised above logical y=0. Only offset rendering, never the 2D network position.
    if (body.current && city)
      body.current.position.y = citySurfaceHeight(pos.x, pos.z) + 0.008;
    playerPos.copy(pos);
    // Xe hai bánh nghiêng vào cua, thân nhún nhẹ theo tốc độ
    lean.current += (wantLean.current - lean.current) * Math.min(1, dt * 6);
    if (body.current) {
      body.current.rotation.set(0, yaw.current, lean.current, "YXZ");
      if (ridingRef.current && city)
        body.current.position.y += Math.sin(performance.now() / 70) * 0.004 * Math.min(1, Math.abs(rideV.current) / 4);
    }
    if (!controls) return;
    // Lái xe: camera nhìn ra phía trước đầu xe, chạy càng nhanh nhìn càng xa và góc nhìn mở rộng
    const ride = city && ridingRef.current;
    const sp = Math.abs(rideV.current);
    const view = RIDE_VIEWS[rideView.current]!;
    const firstPerson = view.first;
    firstPersonRef.current = !!ride && firstPerson;
    // góc thứ nhất: camera quay quanh điểm nhìn nên dời điểm nhìn ra trước + xuống theo góc chúc để camera nằm đúng ở mắt
    const fpDrop = firstPerson ? view.dist * Math.cos(view.polar) : 0;
    const ahead = ride
      ? view.eyeZ + VEHICLE_RIDER[activeVehicle].z + (firstPerson ? view.dist * Math.sin(view.polar) : view.ahead + sp * 0.5)
      : 0;
    const persp = camera as THREE.PerspectiveCamera;
    const wantFov = ride ? view.fov + Math.min(1, sp / 13) * 12 : 40;
    if (Math.abs(persp.fov - wantFov) > 0.05) {
      persp.fov += (wantFov - persp.fov) * Math.min(1, dt * 3);
      persp.updateProjectionMatrix();
    }
    // tâm camera bám nhân vật (không xoay); dời đúng theo nhân vật, không transition mỗi frame
    if (pos.x !== px || pos.z !== pz || ride)
      controls.moveTo(
        pos.x + Math.sin(yaw.current) * ahead,
        (ride ? (activeVehicle === "car" ? view.carHeight : view.height) + VEHICLE_RIDER[activeVehicle].y - fpDrop : CAM.height) +
          (city ? citySurfaceHeight(pos.x, pos.z) : 0),
        pos.z + Math.cos(yaw.current) * ahead,
        false,
      );
    // người chơi kéo xoay: tính thời gian rảnh tay để chưa tự xoay về
    if (controls.currentAction !== CameraControlsImpl.ACTION.NONE)
      sinceDrag.current = 0;
    else sinceDrag.current += dt;
    // chỉ tự về sau lưng khi đang đi thẳng bằng W (không khi đi ngang/lùi — tránh vòng xoay) và đã rảnh tay một lúc
    const onlyForward =
      held.current.size > 0 &&
      [...held.current].every((k) => FORWARD_KEYS.has(k));
    // phải giữ riêng W đủ lâu (nhân vật đã quay mặt xong theo hướng camera) mới tự xoay: đổi từ đi ngang sang W
    // không làm camera xoay theo yaw còn đang quay dở (rẽ lệch ngoài ý muốn)
    forwardFor.current = onlyForward ? forwardFor.current + dt : 0;
    // Khi lái xe: chase-cam luôn bám mượt sau đuôi xe & giữ góc nhìn cố định thoáng mặt đường
    if (city && ridingRef.current) {
      const behind = yaw.current + Math.PI;
      const az = controls.azimuthAngle;
      const diff = Math.atan2(Math.sin(behind - az), Math.cos(behind - az));
      // camera thấp sau đuôi xe (~15° chúc xuống) để thấy mặt đường phía trước
      const wantPolar = view.polar - (activeVehicle === "car" ? 0.03 : 0);
      controls.rotateTo(
        az + diff * Math.min(1, dt * 6),
        controls.polarAngle + (wantPolar - controls.polarAngle) * Math.min(1, dt * 4),
        false,
      );
      // điểm nhìn đã dời ra trước đầu xe `ahead` m: lùi camera thêm đúng bấy nhiêu để vẫn đứng sau đuôi xe
      const wantDist =
        view.dist + (activeVehicle === "car" ? view.carDist : 0) + (firstPerson ? 0 : ahead);
      if (Math.abs(controls.distance - wantDist) > 0.08) {
        controls.dollyTo(
          controls.distance + (wantDist - controls.distance) * Math.min(1, dt * 4),
          false,
        );
      }
    } else if (
      forwardFor.current > CAM.idle &&
      (pos.x !== px || pos.z !== pz) &&
      sinceDrag.current > CAM.idle
    ) {
      const behind = yaw.current + Math.PI;
      const az = controls.azimuthAngle;
      const diff = Math.atan2(Math.sin(behind - az), Math.cos(behind - az));
      controls.rotateTo(
        az + diff * Math.min(1, dt * CAM.recenter),
        controls.polarAngle,
        false,
      );
    }
  });

  // Bấm xuống đất (không kéo xoay camera) thì đi tới chỗ bấm
  const onGround = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    if (!ok(e.point.x, e.point.z)) return;
    const to = e.point.clone().setY(0);
    // phố có khối nhà chắn giữa: tìm đường vòng (vườn rộng thoáng nên đi thẳng như cũ)
    const route = city
      ? findCityRoute({ x: pos.x, y: pos.z }, { x: to.x, y: to.z }).map(
          (p) => new THREE.Vector3(p.x, 0, p.y),
        )
      : null;
    if (city && !route?.length) return;
    if (route && route.length > 1) {
      walkRoute.current = route;
      target.current = route.shift()!;
    } else {
      walkRoute.current = [];
      target.current = to;
    }
  };

  // shortcut: giữ tư thế idle khi đạp xe, thay khi có clip đạp xe
  const act: AvatarClip = riding
    ? "driving"
    : moving
      ? running
        ? "run"
        : "walk"
      : (oneShot?.clip ?? "idle");
  return (
    <>
      <mesh
        rotation-x={-Math.PI / 2}
        position={
          city
            ? [WORLD_CONFIG.width / 2, 0.001, WORLD_CONFIG.height / 2]
            : [0, 0.001, 0]
        }
        onClick={onGround}
        visible={false}
      >
        <planeGeometry
          args={city ? [WORLD_CONFIG.width, WORLD_CONFIG.height] : [160, 160]}
        />
      </mesh>
      <group ref={body} name="local-player">
        {/* Nhân vật Mixamo; lúc đang tải file thì hiện nhân vật dựng bằng code */}
        {/* ô tô mô hình kín mui, kính đục: ngồi trong thì đầu xuyên nóc, nên ẩn người lái */}
        <group
          position-y={riding ? VEHICLE_RIDER[activeVehicle].y : 0}
          position-z={riding ? VEHICLE_RIDER[activeVehicle].z : 0}
          visible={!(riding && activeVehicle === "car")}
        >
          <Suspense
            fallback={
              <Character
                appearance={look.appearance}
                outfit={look.outfit}
                action={
                  riding
                    ? "sit"
                    : moving
                      ? running
                        ? "run"
                        : "walk"
                      : oneShot?.clip === "waving"
                        ? "wave"
                        : "idle"
                }
                speed={running ? WORLD_CONFIG.runSpeed : WORLD_CONFIG.walkSpeed}
              />
            }
          >
            <PresetAvatar
              preset={character?.preset}
              colors={character?.colors ?? CHARACTERS_CONFIG.presets[CHARACTERS_CONFIG.defaultPreset]!.defaultColors}
              clip={act}
              nonce={oneShot?.n}
              timeScale={city && moving && !riding ? 0.9 : 1}
              onFinished={() => setOneShot(null)}
            />
            <RiderRig hide={firstPersonRef} steer={steer} speed={rideV} vehicle={riding ? activeVehicle : null} />
          </Suspense>
        </group>
        {riding && (
          <VehicleMesh kind={activeCode} speedRef={rideV} steerRef={steer} />
        )}
        {city && <OverheadBubble chat={chatBubble} emote={emote} baseY={2.2} />}
      </group>
    </>
  );
}
