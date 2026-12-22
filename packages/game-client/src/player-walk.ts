// Va chạm và tìm đường của người chơi: vật cản vườn (rào, nhà, ao, chuồng, cây, đồ sân), mép phố và A* lưới 0,5 m.
import { DECOR_BLOCKS, decorObstacleHeight } from "./decor";
import { barnFoot } from "./barns";
import {
  FARM_NPCS,
  HANOI_VEHICLE_FOOTPRINTS,
  VEHICLES,
  findCityRoute,
  findCityVault,
  findVault,
  fromHanoiWorld,
  isOnHanoiLakeDeck,
  isPathWalkable,
  isWalkable,
  PLAYER_COLLISION_RADIUS,
  zoneAt,
  type Point,
  type VaultObstacle,
  type VaultPlan,
  type VehicleCode,
} from "@avoria/game-config";
import { BAMBOO_SPOTS, CLOTHESLINE, FARM, FARM_BOUNDS, FARM_FENCE_MAX_HEIGHT, FARM_FENCE_RAIL_TOP, HOUSE_TREES, YARD_LAMP, courtyard, houseSize, innerFences, insidePond, pondEdge, potLine, yardJars } from "./farm/layout";
import { farmPropFeet } from "./farm-props";
import { coopHalfSize } from "./coop";
import { CITY_GATE, GARDEN_BENCH_SEATS, LANE } from "./surroundings";
import { SHOP_POLES } from "./shops";
import * as THREE from "three/webgpu";
import { bodyHitsDynamic, dynamicAt, dynamicOutline, type DynamicCollider } from "./dynamic-colliders";
import { BENCH_HALF_DEPTH, BENCH_HALF_WIDTH, benchAt, type BenchSeat } from "./hanoi/hanoi-benches";
import { bodyHitsStreetTree } from "./hanoi/street-tree-trunks";
import { bodyHitsProp, propOutline, propsAt, type PropBox } from "./hanoi/prop-colliders";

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
export type BarnTiers = Partial<Record<"CHICKEN" | "COW" | "PIG", 1 | 2 | 3>>;
/** Chân ba chuồng theo bậc đang có; chưa xây thì chặn bằng cỡ bậc 1. */
export function barnFeet(tiers: BarnTiers = {}): [number, number, number, number][] {
  const [cw, cd] = coopHalfSize(tiers.CHICKEN ?? 1);
  const [coopX, , coopZ] = FARM.coop;
  const [cowX, , cowZ] = FARM.cowBarn;
  const [pigX, , pigZ] = FARM.pigSty;
  const cow = barnFoot("cow", tiers.COW ?? 1);
  const pig = barnFoot("pig", tiers.PIG ?? 1);
  return [
    [coopX - cw - 0.2, coopZ - cd - 0.2, coopX + cw + 0.2, coopZ + cd + 0.2],
    // chuồng bò quay cửa vào trong (xoay π) nên lật cả hai trục
    [cowX - cow[2], cowZ - cow[3], cowX - cow[0], cowZ - cow[1]],
    [pigX + pig[0], pigZ + pig[1], pigX + pig[2], pigZ + pig[3]],
  ];
}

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

type FarmYardItem =
  | { kind: "rect"; rect: readonly [number, number, number, number]; height: number; outline: Point[] }
  | { kind: "circle"; x: number; z: number; r: number; height: number; outline: Point[] };

const rectToOutline = ([x0, z0, x1, z1]: readonly [number, number, number, number]): Point[] => [
  { x: x0, y: z0 }, { x: x1, y: z0 }, { x: x1, y: z1 }, { x: x0, y: z1 }, { x: x0, y: z0 },
];
const circleToOutline = (x: number, z: number, r: number): Point[] =>
  rectToOutline([x - r, z - r, x + r, z + r]);
const yardRect = (rect: readonly [number, number, number, number], height: number): FarmYardItem =>
  ({ kind: "rect", rect, height, outline: rectToOutline(rect) });
const yardCircle = (x: number, z: number, r: number, height: number): FarmYardItem =>
  ({ kind: "circle", x, z, r, height, outline: circleToOutline(x, z, r) });

const yardCache = new Map<string, readonly FarmYardItem[]>();

/** Đồ sân vườn cố định (bàn trà, chum sành, luống hoa, kiện rơm, dây phơi, bụi tre, cây cảnh, biển MUA) kèm chiều cao. */
export function farmYardObstacles(houseLevel = 1, unlocked?: number): readonly FarmYardItem[] {
  const key = `${houseLevel}:${unlocked ?? -1}`;
  const cached = yardCache.get(key);
  if (cached) return cached;
  const yard = courtyard(houseLevel);
  const [hx, , hz] = FARM.house;
  const [tx, , tz] = FARM.tree;
  const seatX = tx + 1.9, seatZ = tz + 2.6;
  const [px, , pz] = FARM.pond;
  const [pjx, pjz] = pondEdge(2.6, 1.3);
  const front = potLine(houseLevel);
  const items: FarmYardItem[] = [
    // Bàn trà + ghế tựa + ghế đẩu dưới gốc khế (yard-geometry.ts)
    yardRect([seatX - 0.6, seatZ - 0.35, seatX + 0.6, seatZ + 0.35], 0.75),
    yardRect([seatX - 0.7, seatZ - 0.99, seatX + 0.7, seatZ - 0.56], 0.95),
    yardRect([seatX - 0.7, seatZ + 0.51, seatX + 0.7, seatZ + 0.89], 0.48),
    // 2 chum men nâu góc sân + 1 chum bên bờ ao
    ...yardJars(houseLevel).map(([x, z]) => yardCircle(x, z, 0.44, 0.8)),
    yardCircle(px + pjx, pz + pjz, 0.38, 0.7),
    // Dây phơi quần áo cao 1,8 m (2 cột + hàng áo)
    yardRect([CLOTHESLINE.x - 0.12, CLOTHESLINE.z0 - 0.08, CLOTHESLINE.x + 0.12, CLOTHESLINE.z1 + 0.08], 1.8),
    // 3 kiện rơm khu gà
    yardRect([5.45, 11.67, 7.7, 12.43], 1.0),
    // 4 bụi tre góc vườn, 2 cây chuối + 2 cây đu đủ quanh nhà, chậu đào/quất và 2 chậu hoa giấy đầu ngõ
    ...BAMBOO_SPOTS.map(([bx, bz]) => yardCircle(bx, bz, 0.55, 4.5)),
    ...[...HOUSE_TREES.banana, ...HOUSE_TREES.papaya].map(([x, z]) => yardCircle(x, z, 0.35, 3.5)),
    yardCircle(hx - 1.9, front, 0.35, 1.7),
    yardCircle(hx + 1.9, front, 0.35, 1.3),
    ...([-1, 1] as const).map((s) => yardCircle(hx + s * (yard.walkW / 2 + 0.5), -FARM_BOUNDS.PATH - 0.6, 0.38, 1.8)),
  ];
  if (houseLevel === 3) {
    const { D, porch } = houseSize(3);
    for (const s of [-1, 1]) items.push(yardCircle(hx + s * YARD_LAMP.x, hz + D / 2 + porch + YARD_LAMP.out, 0.15, 2.2));
  }
  // 2 luống hoa viền gạch dọc rào trong
  for (const [x0, x1] of [
    [-HW + 1, hx - yard.walkW / 2 - 1.2],
    [hx + yard.walkW / 2 + 1.2, -FARM_BOUNDS.PATH - 0.8],
  ] as const) {
    if (x1 - x0 >= 0.8) items.push(yardRect([x0, -FARM_BOUNDS.PATH - 1.1, x1, -FARM_BOUNDS.PATH - 0.1], 0.48));
  }
  // Biển "MUA" cắm ở ô đất kế tiếp chưa khai hoang
  const buySpot = unlocked !== undefined ? FARM.plots[unlocked] : undefined;
  if (buySpot) items.push(yardRect([buySpot[0] - 0.36, buySpot[1] + 0.26, buySpot[0] + 0.36, buySpot[1] + 0.38], 0.95));
  yardCache.set(key, items);
  return items;
}

const touchesYard = (x: number, z: number, item: FarmYardItem) =>
  item.kind === "rect"
    ? touchesRect(x, z, item.rect)
    : Math.hypot(x - item.x, z - item.z) < item.r + BODY_R;

function inFarmArea(x: number, z: number) {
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
  return inFarm || inGate || inSideGate || inGarageYard || inLane || inCityGate;
}

export function walkable(
  x: number,
  z: number,
  rects: [number, number, number, number][],
  fences: [number, number, number, number][],
  skipDecor = false,
  houseLevel = 1,
  unlocked?: number,
) {
  const r = BODY_R;
  if (!inFarmArea(x, z)) return false;
  for (const f of fences) if (segDist(x, z, f) < r) return false;
  if (rects.some((rect) => touchesRect(x, z, rect))) return false;
  if (farmYardObstacles(houseLevel, unlocked).some((item) => touchesYard(x, z, item))) return false;
  if (!skipDecor && DECOR_BLOCKS.some(({ rect }) => touchesRect(x, z, rect))) return false;
  if (insidePond(x, z, r)) return false;
  for (const [cx, cz, cr] of CIRCLES)
    if (Math.hypot(x - cx, z - cz) < cr + r) return false;
  if (bodyHitsDynamic(x, z, r)) return false;
  return true;
}

const sameRect = (a: readonly [number, number, number, number], b: readonly [number, number, number, number]) =>
  a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
const FARM_PROP_HEIGHTS = [1.25, 0.85, 0.95] as const; // khớp thứ tự logBoard, chest, stove của farmPropFeet

const dynamicVaultCache = new WeakMap<DynamicCollider, VaultObstacle>();
const asDynamicVault = (c: DynamicCollider): VaultObstacle => {
  let obs = dynamicVaultCache.get(c);
  if (!obs) dynamicVaultCache.set(c, (obs = { height: c.height, outline: dynamicOutline(c) }));
  return obs;
};

const benchVaultCache = new WeakMap<BenchSeat, VaultObstacle>();
const asBenchVault = (seat: BenchSeat, height: number, supportHeight?: number): VaultObstacle => {
  let obs = benchVaultCache.get(seat);
  if (!obs) {
    obs = {
      height,
      ...(supportHeight !== undefined ? { supportHeight } : {}),
      outline: propOutline({ x: seat.x, z: seat.z, yaw: seat.yaw, halfL: BENCH_HALF_WIDTH, halfD: BENCH_HALF_DEPTH }),
    };
    benchVaultCache.set(seat, obs);
  }
  return obs;
};

const propVaultCache = new WeakMap<PropBox, VaultObstacle>();
const asPropVault = (box: PropBox): VaultObstacle => {
  let obs = propVaultCache.get(box);
  if (!obs) {
    obs = {
      height: box.height ?? Infinity,
      ...(box.supportHeight !== undefined ? { supportHeight: box.supportHeight } : {}),
      outline: propOutline(box),
    };
    propVaultCache.set(box, obs);
  }
  return obs;
};

export function findFarmVault(
  from: { x: number; y: number },
  forward: { x: number; y: number },
  rects: Parameters<typeof walkable>[2],
  fences: Parameters<typeof walkable>[3],
  houseLevel = 1,
  unlocked?: number,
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
    outline: rectToOutline(rect),
  }));
  // Tách rương/bếp/bảng nhật ký (thấp, lộn qua được) khỏi nhà/chuồng/cây (cao, chặn cứng)
  const lowFarmProps = farmPropFeet(houseLevel).map((rect, i) => ({
    rect,
    height: FARM_PROP_HEIGHTS[i] ?? Infinity,
    outline: rectToOutline(rect),
  }));
  const tallRects = rects.filter((rect) => !lowFarmProps.some((p) => sameRect(p.rect, rect)));
  const yardItems = farmYardObstacles(houseLevel, unlocked);
  return findVault(from, forward, ({ x, y }) => {
    // Ranh vườn, ao, nhà, chuồng, cây khế và NPC đứng yên luôn chặn cứng (không vượt được)
    if (!inFarmArea(x, y) || insidePond(x, y, BODY_R)) return false;
    if (tallRects.some((rect) => touchesRect(x, y, rect))) return false;
    for (const [cx, cz, cr] of CIRCLES)
      if (Math.hypot(x - cx, y - cz) < cr + BODY_R) return false;
    const bench = benchAt(x, y, GARDEN_BENCH_SEATS);
    const hits: VaultObstacle[] = [
      ...obstacles.filter(({ segment }) => segDist(x, y, segment) < BODY_R),
      ...decor.filter(({ rect }) => touchesRect(x, y, rect)),
      ...lowFarmProps.filter(({ rect }) => touchesRect(x, y, rect)),
      ...yardItems.filter((item) => touchesYard(x, y, item)),
      ...(bench ? [asBenchVault(bench, 0.51)] : []),
      ...dynamicAt(x, y, BODY_R).map(asDynamicVault),
    ];
    return hits.length > 1 ? false : hits[0];
  });
}

/** Xe của chính mình đang đỗ ngoài phố: dùng chung cho chặn đi bộ và nhảy/lộn ngang qua xe 2 bánh. */
export interface ParkedCityVehicle {
  x: number;
  z: number;
  yaw: number;
  code: VehicleCode;
}

export function bodyHitsParkedVehicle(x: number, z: number, parked: ParkedCityVehicle) {
  const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[parked.code]!;
  const dx = x - parked.x, dz = z - parked.z;
  const sin = Math.sin(parked.yaw), cos = Math.cos(parked.yaw);
  const along = dx * sin + dz * cos, side = dx * cos - dz * sin;
  return Math.abs(side) < half + BODY_R && along > -rear - BODY_R && along < front + BODY_R;
}

const mapWalkableAt = (x: number, z: number) => {
  // Lối lên chòi đã chừa khoảng cách tới lan can trong HANOI_WALK.
  const point = { x, y: z };
  if (isOnHanoiLakeDeck(fromHanoiWorld(point))) return isWalkable(point);
  return (
    isWalkable({ x: x - BODY_R, y: z - BODY_R }) &&
    isWalkable({ x: x + BODY_R, y: z - BODY_R }) &&
    isWalkable({ x: x - BODY_R, y: z + BODY_R }) &&
    isWalkable({ x: x + BODY_R, y: z + BODY_R })
  );
};

// Ngoài phố: thân người (bán kính BODY_R) không chạm vật cản nào của bản đồ, đồ phố client lẫn thực thể động
export const cityWalkable = (x: number, z: number, excludeDynamic?: ReadonlySet<string>) =>
  !bodyHitsStreetTree(x, z, BODY_R) &&
  !bodyHitsProp(x, z, BODY_R) &&
  !bodyHitsDynamic(x, z, BODY_R, excludeDynamic) &&
  mapWalkableAt(x, z);

/** Nhóm vật cản động di chuyển liên tục (không đưa vào tính tuyến bấm đất dài vì sẽ rời chỗ ngay sau đó). */
export const MOVING_DYNAMIC_GROUPS: ReadonlySet<string> = new Set(["ambient", "ride-drivers", "remote-players"]);

export type CityVaultPlan = VaultPlan & {
  /** true = vượt vật cản nằm trong HANOI_WALK (phải gửi `vault: true` lên server); false = vượt đồ chỉ có ở client. */
  serverVault: boolean;
};

/** Tìm đường nhảy/lộn nhào qua mọi vật cản thấp ngoài phố (rào bản đồ, ghế đá, đồ vỉa hè, xe 2 bánh đỗ, thú cưng). */
export function findCityObstacleVault(
  from: Point,
  forward: Point,
  parked?: ParkedCityVehicle | null,
): CityVaultPlan | null {
  const zone = zoneAt(from);
  if (zone === null) return null;
  const clientBlocked = (x: number, z: number) =>
    bodyHitsStreetTree(x, z, BODY_R) ||
    bodyHitsProp(x, z, BODY_R) ||
    benchAt(x, z) !== null ||
    bodyHitsDynamic(x, z, BODY_R) ||
    (!!parked && bodyHitsParkedVehicle(x, z, parked));

  // 1. Ưu tiên vượt rào/bồn thấp thuộc bản đồ HANOI_WALK (để khớp kiểm duyệt server), miễn chỗ đứng/đáp không vướng đồ client
  const mapPlan = findCityVault(from, forward);
  if (mapPlan && !clientBlocked(from.x, from.y) && !clientBlocked(mapPlan.landing.x, mapPlan.landing.y)) {
    return { ...mapPlan, serverVault: true };
  }

  // 2. Vượt đồ chỉ có ở client (ghế đá, đồ vỉa hè, quán cóc, ghế hẻm, xe 2 bánh đỗ, thú cưng)
  let parkedObstacle: VaultObstacle | undefined;
  if (parked) {
    const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[parked.code]!;
    const sin = Math.sin(parked.yaw), cos = Math.cos(parked.yaw);
    const mid = (front - rear) / 2;
    parkedObstacle = {
      height: VEHICLES[parked.code]?.kind === "car" ? 1.65 : 1.05,
      outline: propOutline({
        x: parked.x + sin * mid,
        z: parked.z + cos * mid,
        yaw: parked.yaw,
        halfL: half,
        halfD: (front + rear) / 2,
      }),
    };
  }
  const plan = findVault(from, forward, (p) => {
    if (zoneAt(p) !== zone || !mapWalkableAt(p.x, p.y) || bodyHitsStreetTree(p.x, p.y, BODY_R)) return false;
    const bench = benchAt(p.x, p.y);
    const hits: VaultObstacle[] = [
      ...propsAt(p.x, p.y, BODY_R).map(asPropVault),
      ...(bench ? [asBenchVault(bench, 0.95, 0.49)] : []),
      ...(parked && parkedObstacle && bodyHitsParkedVehicle(p.x, p.y, parked) ? [parkedObstacle] : []),
      ...dynamicAt(p.x, p.y, BODY_R).map(asDynamicVault),
    ];
    return hits.length > 1 ? false : hits[0];
  });
  if (!plan || zoneAt(plan.landing) !== zone || !isPathWalkable(from, plan.landing)) return null;
  return { ...plan, serverVault: false };
}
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
  // [cỡ ô, bước soi, trần số ô đã duyệt]; ngoài phố truyền ô nhỏ + soi dày để luồn lối hẹp 0,4–0,6 m và không bám mép
  [cell, step, limit]: [number, number, number] = [CELL, 0.2, 20000],
): THREE.Vector3[] | null {
  // lưới = khung bao điểm đi/đến nới 12 m (đủ vòng qua cổng/rào/khối nhà), kẹp trong cảnh: nhỏ để A* nhanh
  // (truyền null = ngoài phố, chỉ cần vòng quanh điểm đi/đến)
  const PAD = 12;
  const X0 = Math.max(grid?.[0] ?? -Infinity, Math.min(from.x, to.x) - PAD),
    X1 = Math.min(grid?.[1] ?? Infinity, Math.max(from.x, to.x) + PAD);
  const Z0 = Math.max(grid?.[2] ?? -Infinity, Math.min(from.z, to.z) - PAD),
    Z1 = Math.min(grid?.[3] ?? Infinity, Math.max(from.z, to.z) + PAD);
  const NX = Math.ceil((X1 - X0) / cell) + 1,
    NZ = Math.ceil((Z1 - Z0) / cell) + 1;
  const cx = (x: number) => Math.round((x - X0) / cell),
    cz = (z: number) => Math.round((z - Z0) / cell);
  const wx = (i: number) => X0 + i * cell,
    wz = (j: number) => Z0 + j * cell;
  const clear = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / step);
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
  while (open.length && done.size < limit) {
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
    const next = cells[far]!;
    // bước sát nhau (hoặc bước vào điểm đích lệch lưới) chưa chắc thông: đầu và cuối đều đứng được nhưng góc vật cản
    // ló vào giữa đoạn. Khi đó vòng qua điểm giữa của đoạn đẩy sang ngang nửa ô.
    if (!clear(at.x, at.z, next.x, next.z)) {
      const len = at.distanceTo(next),
        px = ((next.z - at.z) / len) * (cell / 2),
        pz = ((next.x - at.x) / len) * (cell / 2);
      for (const side of [1, -1]) {
        const vx = (at.x + next.x) / 2 + px * side, vz = (at.z + next.z) / 2 - pz * side;
        if (!clear(at.x, at.z, vx, vz) || !clear(vx, vz, next.x, next.z)) continue;
        out.push(new THREE.Vector3(vx, 0, vz));
        break;
      }
    }
    out.push(next);
    at = next;
    k = far + 1;
  }
  return out;
}

// Soát đoạn a→b mỗi DENSE m: chỉ số mẫu cuối cùng đứng được trước chỗ đầu tiên không đứng được (0 = chính điểm a);
// -1 = cả đoạn đứng được.
const DENSE = 0.05;
function stallAt(a: THREE.Vector3, b: THREE.Vector3, ok: (x: number, z: number) => boolean) {
  const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) / DENSE);
  for (let k = 1; k <= n; k++) if (!ok(a.x + (dx * k) / n, a.z + (dz * k) / n)) return k - 1;
  return -1;
}
/** Polyline đứng được suốt. */
const standable = (points: THREE.Vector3[], ok: (x: number, z: number) => boolean) =>
  points.every((p, i) => !i || stallAt(points[i - 1]!, p, ok) < 0);

// Tìm đường chỉ lấy mẫu mỗi 0,2 m: bám sát mép vật cản thì điểm giữa hai mẫu vẫn chạm vào đó và nhân vật khựng lại
// giữa chừng. Ưu tiên đường mà thân còn đứng được khi dịch thêm lề này.
const ROUTE_MARGIN = 0.12;
// A* chỉ được duyệt thêm bấy nhiêu ô. Không tới được thì A* duyệt hết vùng trong khung mới chịu thua, nên phải chặn trên
// để lần bấm đất không giật; A* chừa lề tốn 5 lần kiểm tra mỗi ô nên trần thấp hơn, lưới càng mịn trần càng cao.
const DETOUR_CELLS = 1500, ROOMY_CELLS = 250, TIGHT_CELLS = 2500;
const withMargin = (ok: (x: number, z: number) => boolean) => (x: number, z: number) =>
  ok(x, z) && ok(x + ROUTE_MARGIN, z) && ok(x - ROUTE_MARGIN, z) && ok(x, z + ROUTE_MARGIN) && ok(x, z - ROUTE_MARGIN);

/** Đoạn thẳng a→b đứng được kể cả khi thân dịch ROUTE_MARGIN sang hai bên đường (mẫu mỗi 0,2 m): đi thẳng mà không chạm vai.
 * Vật cản nào cũng đã nở ra ít nhất bán kính thân nên đoạn thẳng cắt vào đó dài ít nhất 0,4 m: mẫu 0,2 m chắc chắn rơi vào. */
function roomyLine(a: THREE.Vector3, b: THREE.Vector3, ok: (x: number, z: number) => boolean) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz), n = Math.ceil(len / 0.2);
  const mx = (-dz / len) * ROUTE_MARGIN, mz = (dx / len) * ROUTE_MARGIN;
  for (let k = 0; k <= n; k++) {
    const x = a.x + (dx * k) / n, z = a.z + (dz * k) / n;
    if (!(ok(x, z) && ok(x + mx, z + mz) && ok(x - mx, z - mz))) return false;
  }
  return true;
}

/** Đưa tuyến đường đã có qua mọi vật cản của `ok` (kể cả món chỉ client biết như ghế đá, đồ vỉa hè, gốc cây):
 *  chỗ nào vướng thì vòng cục bộ qua chỗ đó; không vòng được thì dừng lại trước chỗ vướng. Mỗi điểm của tuyến đều đứng được. */
export function avoidObstacles(points: THREE.Vector3[], ok: (x: number, z: number) => boolean) {
  const roomy = withMargin(ok);
  // thứ tự thử: đường chừa lề (đỡ chạm vai), đường bám mép soi dày, rồi bám mép bằng ô nhỏ dần
  // (lối hẹp 0,4–0,6 m mà lưới 0,5 m bỏ qua; đứng sát món quá thì lưới 0,25 m vẫn còn bỏ)
  const detour = (from: THREE.Vector3, to: THREE.Vector3) => {
    for (const [cell, step, limit, pass] of [
      [CELL, 0.2, ROOMY_CELLS, roomy],
      [CELL, DENSE, DETOUR_CELLS, ok],
      [CELL / 2, DENSE, DETOUR_CELLS, ok],
      [CELL / 4, DENSE, TIGHT_CELLS, ok],
    ] as const) {
      const path = findPath(from, to, pass, null, [cell, step, limit]);
      if (path && standable([from, ...path], ok)) return path;
    }
    return null;
  };
  const out: THREE.Vector3[] = [];
  // bỏ điểm trùng điểm trước nó: waypoint cách 0 m vô nghĩa, chỉ làm rối bên theo dấu
  const push = (p: THREE.Vector3) => {
    if (out.at(-1)?.equals(p) !== true) out.push(p);
  };
  let at = points[0]!;
  for (const [i, point] of points.entries()) {
    // điểm gãy giữa đường nằm sát vật cản: bỏ qua, đi thẳng tới điểm kế
    if (i < points.length - 1 && !roomy(point.x, point.z)) continue;
    for (;;) {
      const dx = point.x - at.x, dz = point.z - at.z, n = Math.ceil(Math.hypot(dx, dz) / DENSE);
      // đi thẳng được thì thôi: đường chừa lề, không có thì chịu đường bám mép (từng 5 cm vẫn đứng được)
      const good = n && !roomyLine(at, point, ok) ? stallAt(at, point, ok) : -1;
      if (good < 0) break;
      const spot = (k: number) => new THREE.Vector3(at.x + (dx * k) / n, 0, at.z + (dz * k) / n);
      // lùi về mẫu cuối trước chỗ vướng mà còn chừa lề được: đường vòng xuất phát có lề, và nhân vật không tiến sát mép đồ mới rẽ
      let k = good;
      while (k > 0 && !roomy(at.x + (dx * k) / n, at.z + (dz * k) / n)) k--;
      // điểm gặp lại trên đường thẳng: mẫu đầu sau chỗ vướng mà thân không còn chạm đồ dù dịch sang hai bên đường
      // (không có thì lấy luôn điểm tới). Sát vật cản quá thì đường vòng phải luồn vào khe nên hay vướng.
      // Chỉ vòng quanh chỗ vướng nên A* luôn ngắn dù đoạn đường dài bao nhiêu.
      const len = Math.hypot(dx, dz), mx = (-dz / len) * ROUTE_MARGIN, mz = (dx / len) * ROUTE_MARGIN;
      let join = point;
      for (let m = good + 2; m < n; m++) {
        const x = at.x + (dx * m) / n, z = at.z + (dz * m) / n;
        if (roomy(x, z) && ok(x + mx, z + mz) && ok(x - mx, z - mz)) {
          join = spot(m);
          break;
        }
      }
      const start = k > 0 ? spot(k) : at;
      let path = detour(start, join);
      // Một điểm gặp lại có thể nằm trong khe kín giữa ghế và tường.
      if (!path && join !== point) {
        join = point;
        path = detour(start, point);
      }
      if (!path) {
        push(spot(good));
        return out;
      }
      if (k > 0) push(spot(k));
      for (const p of path) push(p);
      at = join;
    }
    push(point);
    at = point;
  }
  return out;
}

/** Đường bấm-tới ngoài phố khi đi bộ: tuyến tim đường của findCityRoute rồi vòng quanh vật cản chỉ client biết; null = không tới được. */
export function cityRoute(from: THREE.Vector3, to: THREE.Vector3, ok: (x: number, z: number) => boolean) {
  const road = findCityRoute({ x: from.x, y: from.z }, { x: to.x, y: to.z });
  if (!road.length) return null;
  return avoidObstacles(road.map((p) => new THREE.Vector3(p.x, 0, p.y)), ok);
}

/** Đang đi theo tuyến bấm đất mà bị chặn: tới điểm rẽ là đổi hướng ngay trong 10 cm nên ở chỗ hẹp nhân vật lệch khỏi tuyến
 *  đã soát một nhịp rồi chạm vật cản. Tính lại từ chỗ đứng tới điểm đang tới, không tới được thì tới điểm kế.
 *  Trả về [điểm đang tới mới, ...các điểm còn lại]; null = bỏ cuộc. */
export function rerouteWalk(
  from: THREE.Vector3,
  target: THREE.Vector3,
  rest: readonly THREE.Vector3[],
  plan: (from: THREE.Vector3, to: THREE.Vector3) => THREE.Vector3[] | null,
) {
  for (const [i, goal] of [target, ...rest].entries()) {
    const route = plan(from, goal);
    // tuyến dừng ngay tại chỗ đứng = không nhích được về phía đích
    if (route?.length && !route.at(-1)!.equals(from)) return [...route, ...rest.slice(i)];
  }
  return null;
}
