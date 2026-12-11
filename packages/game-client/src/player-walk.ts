// Va chạm và tìm đường của người chơi: vật cản vườn (rào, nhà, ao, chuồng, cây), mép phố và A* lưới 0,5 m.
import { DECOR_BLOCKS, decorObstacleHeight } from "./decor";
import { barnFoot } from "./barns";
import { FARM_NPCS, findVault, isWalkable, PLAYER_COLLISION_RADIUS } from "@avoria/game-config";
import { FARM, FARM_BOUNDS, FARM_FENCE_MAX_HEIGHT, FARM_FENCE_RAIL_TOP, innerFences, insidePond } from "./farm";
import { coopHalfSize } from "./coop";
import { CITY_GATE, LANE } from "./surroundings";
import { SHOP_POLES } from "./shops";
import * as THREE from "three/webgpu";
import { bodyHitsStreetTree } from "./hanoi/street-tree-trunks";

const { HW, HD } = FARM_BOUNDS,
  GATE = FARM_BOUNDS.gateW / 2 - 0.4, // nửa lòng cổng trừ bề dày cột
  LANE_X = 60, // ngõ dài 140 m (surroundings), cho đi trong đoạn giữa
  BODY_R = PLAYER_COLLISION_RADIUS;
// Gốc cây cần đi tới: mã cây ăn quả trong FARM.orchard, còn lại là cây khế
export const treeXZ = (t: boolean | string) => {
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
export const BARNS = (["cow", "pig"] as const).map((k) => {
  const [x0, z0, x1, z1] = barnFoot(k, 1),
    [px, , pz] = k === "cow" ? FARM.cowBarn : FARM.pigSty;
  return (
    k === "cow"
      ? [px - x1, pz - z1, px - x0, pz - z0]
      : [px + x0, pz + z0, px + x1, pz + z1]
  ) as [number, number, number, number];
});
export const COOP: [number, number, number, number] = [
  FARM.coop[0] - CW - 0.2,
  FARM.coop[2] - CD - 0.2,
  FARM.coop[0] + CW + 0.2,
  FARM.coop[2] + CD + 0.2,
];

/** Đoạn rào đặc (bỏ khe) dạng [ax, az, bx, bz] để thử khoảng cách điểm–đoạn. */
export function solidFences(houseLevel: number) {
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
const touchesRect = (x: number, z: number, [x0, z0, x1, z1]: readonly [number, number, number, number]) =>
  x > x0 - BODY_R && x < x1 + BODY_R && z > z0 - BODY_R && z < z1 + BODY_R;

export function walkable(
  x: number,
  z: number,
  rects: [number, number, number, number][],
  fences: [number, number, number, number][],
  skipDecor = false,
) {
  const r = BODY_R;
  const inFarm =
    Math.abs(x) < HW - 0.4 - r && z > -HD + 0.4 + r && z < HD - 0.2;
  const inGate = Math.abs(x) < GATE - r && z >= HD - 0.4 && z <= LANE.z0 + 0.5;
  const inSideGate =
    x >= -HW - 0.8 &&
    x <= -HW + 0.8 &&
    Math.abs(z - FARM_BOUNDS.sideGateZ) < FARM_BOUNDS.sideGateW / 2 - r;
  // Sân Lán xe bên kia hàng rào trái (nối từ cửa hông ra tới ngõ)
  const inGarageYard =
    x > -30.9 + r && x <= -HW - 0.4 - r && z > 7.0 + r && z <= LANE.z0 + 0.5;
  const inLane = Math.abs(x) < LANE_X && z > LANE.z0 + r && z < LANE.z1 - r;
  const inCityGate =
    Math.abs(x - CITY_GATE.x) < CITY_GATE.halfW &&
    z >= LANE.z1 - 0.5 &&
    z <= CITY_GATE.z + 0.2;
  if (!inFarm && !inGate && !inSideGate && !inGarageYard && !inLane && !inCityGate) return false;
  for (const f of fences) if (segDist(x, z, f) < r) return false;
  if (rects.some((rect) => touchesRect(x, z, rect))) return false;
  if (!skipDecor && DECOR_BLOCKS.some(({ rect }) => touchesRect(x, z, rect))) return false;
  if (insidePond(x, z, r)) return false;
  for (const [cx, cz, cr] of CIRCLES)
    if (Math.hypot(x - cx, z - cz) < cr + r) return false;
  return true;
}

export function findFarmVault(
  from: { x: number; y: number },
  forward: { x: number; y: number },
  rects: Parameters<typeof walkable>[2],
  fences: Parameters<typeof walkable>[3],
) {
  const obstacles = fences.map((segment) => {
    const [ax, az, bx, bz] = segment;
    const dx = bx - ax, dz = bz - az;
    const length = Math.hypot(dx, dz) || 1;
    const rail = (x: number, z: number, inset: number) =>
      ({ x: x - dz / length * inset, y: z + dx / length * inset });
    return {
      segment, height: FARM_FENCE_MAX_HEIGHT, supportHeight: FARM_FENCE_RAIL_TOP,
      outline: [rail(ax, az, 0.06), rail(bx, bz, 0.06), rail(bx, bz, 0.10), rail(ax, az, 0.10)],
    };
  });
  const decor = DECOR_BLOCKS.map(({ id, rect }) => ({
    rect,
    get height() { return decorObstacleHeight(id); },
  }));
  return findVault(from, forward, ({ x, y }) => {
    // Ranh vườn, ao và vật cản ngoài nhóm có chiều cao vẫn chặn.
    if (!walkable(x, y, rects, [], true)) return false;
    const hits = [
      ...obstacles.filter(({ segment }) => segDist(x, y, segment) < BODY_R),
      ...decor.filter(({ rect }) => touchesRect(x, y, rect)),
    ];
    return hits.length > 1 ? false : hits[0];
  });
}

// Ngoài phố: thân người (bán kính BODY_R) không chạm vật cản nào của bản đồ
export const cityWalkable = (x: number, z: number) =>
  !bodyHitsStreetTree(x, z, BODY_R) &&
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
// Tìm đường A* trên lưới 0,5 m phủ vườn + ngõ (đi chéo được), rồi rút gọn bằng nhìn thẳng; null = không có đường
const CELL = 0.5;
/** Đoạn thẳng a→b đi được (bỏ `skip` m cuối: ô/cây ở đích vốn có thể là vật cản). */
export function lineClear(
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
export function findPath(
  from: THREE.Vector3,
  to: THREE.Vector3,
  ok: (x: number, z: number) => boolean,
  grid: [number, number, number, number] | null = FARM_GRID,
): THREE.Vector3[] | null {
  // lưới = khung bao điểm đi/đến nới 12 m (đủ vòng qua cổng/rào/khối nhà), kẹp trong cảnh: nhỏ để A* nhanh
  // (truyền null = ngoài phố, chỉ cần vòng quanh điểm đi/đến)
  const PAD = 12;
  const X0 = Math.max(grid?.[0] ?? -Infinity, Math.min(from.x, to.x) - PAD),
    X1 = Math.min(grid?.[1] ?? Infinity, Math.max(from.x, to.x) + PAD);
  const Z0 = Math.max(grid?.[2] ?? -Infinity, Math.min(from.z, to.z) - PAD),
    Z1 = Math.min(grid?.[3] ?? Infinity, Math.max(from.z, to.z) + PAD);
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
