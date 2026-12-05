import { BIKE_SHOP_LOT_ID, CHO_TROI_LOT_ID, NHA_VAN_HOA_LOT_ID, SALON_LOT_ID, TIEM_MAY_LOT_ID, VAN_PHONG_PHUONG_LOT_ID, groundFloorOutline, hasSimpleFacade, isOpenShop, proceduralBuildings } from "./hanoi-house-footprints";
import { bridgeFootHeight, THE_HUC } from "./hanoi-bridge";
import { HANOI_MAP, type HanoiMap } from "./hanoi-map";
import { hanoiPerimeterBounds, perimeterWalls } from "./hanoi-perimeter";
import { DEN_BA_KIEU_BUILDING_ID, DEN_NGOC_SON_BUILDING_ID, DINH_NAM_HUONG_BUILDING_ID, DINH_NAM_HUONG_OBSTACLES, DINH_TRAN_BA_BUILDING_ID, HANOI_LANDMARK_POSE, hanoiAccess, namHuongEntranceRise } from "./hanoi-planning";
import { HANOI_STREET_POST, planStreetLife as planStreetLifeForMap } from "./hanoi-street-life";
import { indexHanoiStreets } from "./hanoi-street-layout";
import { containsStationDriveway, stationDriveway, stationRamp, stationSolidParts, STATION_DRIVEWAY_WIDTH } from "./hanoi-station-layout";
import { FUEL_STATIONS } from "./world";
import { FISHING_CONFIG } from "./fishing";
export { THE_HUC } from "./hanoi-bridge";
import { createHanoiWalk, type Point, type Polygon } from "./hanoi-walk";
import { lakeBoardwalkHeight, lakeDockFront, LAKE_BOARDWALK_DOCKS, LAKE_BOARDWALK_RAILS, LAKE_BOARDWALK_TOP, routeLakeBoardwalk } from "./hanoi-lake-boardwalk";

/** Lô riêng sinh bởi scripts/hanoi-frontage.py (luôn sát vỉa hè, không đè nhà/đường). */
export function hanoiLot(id: string) {
  const lot = HANOI_MAP.lots?.find((l) => l.id === id);
  if (!lot) throw new Error(`Missing Hanoi lot: ${id}`);
  return lot;
}
const gateFromLot = <Id extends string, Name extends string>(id: Id, name: Name) => {
  const { x, y, angle, entrance } = hanoiLot(`gate:${id}`);
  return { id, name, x, y, angle, entrance };
};

export const HANOI_GATES = [
  gateFromLot("hang-trong", "Cổng Hàng Trống"),
  gateFromLot("north", "Cổng Bắc"),
  gateFromLot("east", "Cổng Đông Hồ"),
  gateFromLot("south", "Cổng Nam"),
] as const;

export type HanoiGate = (typeof HANOI_GATES)[number];

export const COURT_WIDTH = 15.2;
export const COURT_DEPTH = 11.2;
export const HANOI_SURFACE = {
  ground: 0.02,
  greenery: 0.037,
  road: 0.04,
  // vỉa hè ~18 cm như phố thật (bó vỉa cao hơn lòng đường rõ rệt)
  sidewalk: 0.22,
  footway: 0.075,
  entrance: 0.15,
  court: 0.22,
  guide: 0.253,
  // mặt nước hồ (cầu câu, bến tàu đứng trên cọc từ mặt nước)
  water: 0.05,
} as const;
export const GATE_Z = -4.3;
export const STALL_Z = -2.5;
export const STALL_WIDTH = 3.5;
export const HANOI_STALLS = [
  { x: -5.3, name: "Mua giống", color: "#456b52" },
  { x: 5.3, name: "Thu mua nông sản", color: "#ac752f" },
] as const;
export const COURT_PLANTERS = [-5.15, 5.15].map((x) => ({
  x,
  z: 4,
  width: 2.25,
  depth: 1.55,
}));

// Các điểm trồng nằm trong vườn hoa và dải cây xanh trên ô dữ liệu.
export const PARK_TREES = (
  [
    [-180, 77],
    [-177, 95],
    [-168, 107],
    [-162, 77],
    [-150, 83],
    [177, 268],
    [182, 280],
    [194, 268],
    [206, 274],
    [212, 262],
    [212, 286],
    [218, 256],
    [218, 268],
    [229, 237],
    [217, 255],
    [236, -260],
    [242, -248],
    [248, -236],
    [242, -206],
    [248, -188],
  ] as const
).map(([x, y]) => ({ x, y }));

export function courtPoint(gate: Pick<HanoiGate, "x" | "y" | "angle">, x: number, z: number): Point {
  const angle = (gate.angle * Math.PI) / 180;
  return {
    x: gate.x + x * Math.cos(angle) + z * Math.sin(angle),
    y: gate.y - x * Math.sin(angle) + z * Math.cos(angle),
  };
}

function courtRect(
  gate: Pick<HanoiGate, "x" | "y" | "angle">,
  id: number,
  x: number,
  z: number,
  width: number,
  depth: number,
): Polygon {
  return {
    id,
    outline: [
      courtPoint(gate, x - width / 2, z - depth / 2),
      courtPoint(gate, x + width / 2, z - depth / 2),
      courtPoint(gate, x + width / 2, z + depth / 2),
      courtPoint(gate, x - width / 2, z + depth / 2),
      courtPoint(gate, x - width / 2, z - depth / 2),
    ],
  };
}

export const gateCourt = (gate: HanoiGate) =>
  courtRect(gate, 0, 0, 0, COURT_WIDTH, COURT_DEPTH);

export const gateSpawn = (gate: HanoiGate) => courtPoint(gate, 0, 2.8);

const authoredPaths = [
  [-68.86, 117.84, -35.74, 105.66, 1.525],
  [50.3, -48, 46.65, -9, 1.775],
  [46.65, -9, 45.75, 12, 1.775],
  [45.75, 12, 46.3, 20, 1.775],
  [46.3, 20, 50.15, 34, 1.775],
  [50.15, 34, 53.05, 52, 1.775],
] as const;

let streetSurface: ReturnType<typeof indexHanoiStreets> | undefined;

/** Trả về loại mặt đất tại tọa độ bản đồ Hà Nội ("road" | "sidewalk" | "footway" | "ground"). */
export const hanoiSurfaceAt = (p: Point) => (streetSurface ??= indexHanoiStreets(HANOI_MAP.roads))(p);

/** Sân lát của cây xăng / trạm sạc (lô xoay theo phố). */
export function onStationLot(p: Point) {
  return (HANOI_MAP.lots ?? []).some((l) => {
    if (l.id.startsWith("gate:")) return false;
    const a = (l.angle * Math.PI) / 180,
      dx = p.x - l.x,
      dz = p.y - l.y;
    return (
      Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) <= l.w / 2 + 1e-7 &&
      Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) <= l.d / 2 + 1e-7
    );
  });
}

const stationLots = (HANOI_MAP.lots ?? []).filter(({ id }) => id in FUEL_STATIONS);
const stationDriveways = stationLots.map(stationDriveway);
let stationRamps: ReturnType<typeof stationRamp>[] | undefined;
export const onStationDriveway = (p: Point) => stationDriveways.some((driveway) => containsStationDriveway(p, driveway));

export function namHuongEntranceHeight(point: Point) {
  const rise = namHuongEntranceRise(point);
  return rise === undefined ? undefined : HANOI_SURFACE.ground + rise;
}

const BA_KIEU = HANOI_LANDMARK_POSE.denBaKieu;
const BA_KIEU_COS = Math.cos(BA_KIEU.rotY);
const BA_KIEU_SIN = Math.sin(BA_KIEU.rotY);

export function hanoiFootHeight({ x, y }: Point, surfaceAt = hanoiSurfaceAt) {
  const temple = HANOI_LANDMARK_POSE.dinhTranBa;
  const u = Math.abs(x - temple.x);
  const v = Math.abs(y - temple.y);
  if (u <= 3.55 && v <= 3.42) return temple.base + 0.63;
  if (u <= 1.43 && v <= 3.86) {
    return temple.base + (v <= 3.63 ? 0.51 : v <= 3.76 ? 0.33 : 0.16);
  }
  const dx = x - BA_KIEU.x, dy = y - BA_KIEU.y;
  const bx = Math.abs(dx * BA_KIEU_COS - dy * BA_KIEU_SIN);
  const bz = dx * BA_KIEU_SIN + dy * BA_KIEU_COS;
  if (bx <= 5.55 && bz >= 2.15 && bz <= 6.4) return HANOI_SURFACE.ground + 0.3;
  if (bx <= 1.2 && bz > 6.4 && bz <= 6.58) return HANOI_SURFACE.ground + 0.1;
  const templeHeight = namHuongEntranceHeight({ x, y });
  if (templeHeight !== undefined) return templeHeight;
  const stairHeight = npcStairHeight({ x, y });
  if (stairHeight !== undefined) return stairHeight;
  const bridgeHeight = bridgeFootHeight({ x, y });
  if (bridgeHeight !== undefined) return bridgeHeight;
  const fishingHeight = fishingDeckHeight({ x, y }) ?? lakeBoardwalkHeight({ x, y });
  if (fishingHeight !== undefined) return fishingHeight;
  const ramp = (stationRamps ??= stationLots.map((lot) => stationRamp(lot, hanoiSurfaceAt)))
    .find((r) => containsStationDriveway({ x, y }, r));
  if (ramp) {
    const dx = ramp.to.x - ramp.from.x, dy = ramp.to.y - ramp.from.y;
    const progress = Math.max(0, Math.min(1,
      ((x - ramp.from.x) * dx + (y - ramp.from.y) * dy) / (dx * dx + dy * dy)));
    return HANOI_SURFACE.court + progress * (HANOI_SURFACE.road - HANOI_SURFACE.court);
  }
  const onCourt = HANOI_GATES.some((gate) => {
    const angle = (gate.angle * Math.PI) / 180;
    const dx = x - gate.x;
    const dz = y - gate.y;
    return (
      Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle)) <=
        COURT_WIDTH / 2 &&
      Math.abs(dx * Math.sin(angle) + dz * Math.cos(angle)) <= COURT_DEPTH / 2
    );
  });
  if (onCourt || onStationLot({ x, y })) return HANOI_SURFACE.court;
  for (const gate of HANOI_GATES) {
    const front = courtPoint(gate, 0, COURT_DEPTH / 2),
      to = gate.entrance;
    const dx = to.x - front.x,
      dy = to.y - front.y;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((x - front.x) * dx + (y - front.y) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
    if (Math.hypot(x - front.x - dx * t, y - front.y - dy * t) <= 1.95)
      return HANOI_SURFACE.entrance;
  }
  // The promenade and sample alley are authored footpaths outside the simplified tile roads.
  for (const [ax, ay, bx, by, radius] of authoredPaths) {
    const dx = bx - ax,
      dy = by - ay;
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)),
    );
    if (Math.hypot(x - ax - dx * t, y - ay - dy * t) <= radius)
      return HANOI_SURFACE.footway;
  }
  return HANOI_SURFACE[surfaceAt({ x, y })];
}

export const COURT_OBSTACLES = HANOI_GATES.flatMap((gate, index) =>
  [
    ...[-2.08, 2.08].map((x) => ({ x, z: GATE_Z, width: 0.54, depth: 0.65 })),
    ...HANOI_STALLS.map(({ x }) => ({
      x,
      z: STALL_Z,
      width: STALL_WIDTH,
      depth: 1.85,
    })),
    ...COURT_PLANTERS,
  ].map(({ x, z, width, depth }, i) =>
    courtRect(gate, -1 - index * 6 - i, x, z, width, depth),
  ),
);

export const TREE_OBSTACLES: Polygon[] = PARK_TREES.map(({ x, y }, index) => ({
  id: -25 - index,
  outline: [
    { x: x - 0.26, y: y - 0.26 },
    { x: x + 0.26, y: y - 0.26 },
    { x: x + 0.26, y: y + 0.26 },
    { x: x - 0.26, y: y + 0.26 },
    { x: x - 0.26, y: y - 0.26 },
  ],
}));

export const CONVENIENCE_STORES = [
  {
    id: "hang-trong",
    variant: "old-quarter" as const,
    name: "TIỆM TIỆN LỢI CÔ MAI · 24H",
    x: -102,
    y: 125.6,
    /** Góc quay mặt tiền (+Z local hướng ra phía phố): Math.PI quay về -Z (phố Hàng Trống). */
    rotY: Math.PI,
    width: 6.2,
    depth: 4.0,
  },
  {
    id: "quang-truong",
    variant: "circle-2f" as const,
    name: "TIỆM TIỆN LỢI 24H · BỜ NAM",
    x: 122,
    y: 246.5,
    /** Mặt tiền (+Z local) quay thẳng ra Quảng Trường Bờ Nam (+Z). */
    rotY: 0,
    width: 6.2,
    depth: 4.0,
  },
] as const;

export type HanoiConvenienceStoreDef = (typeof CONVENIENCE_STORES)[number];

/** Tường bao 3 phía + 2 bên cửa kính (chừa lối cửa rộng 2,0 m ở giữa mặt tiền để bước thẳng vào trong tiệm). */
export const STORE_WALL_OBSTACLES: Polygon[] = CONVENIENCE_STORES.flatMap(
  (store, idx) => {
    const hw = store.width / 2;
    const hd = store.depth / 2;
    const t = 0.24;
    const doorHalf = 1.05;
    const cos = Math.cos(store.rotY);
    const sin = Math.sin(store.rotY);
    const toMap = (lx: number, lz: number): Point => ({
      x: store.x + lx * cos + lz * sin,
      y: store.y - lx * sin + lz * cos,
    });
    const rect = (
      id: number,
      cx: number,
      cz: number,
      w: number,
      d: number,
    ): Polygon => ({
      id,
      outline: [
        toMap(cx - w / 2, cz - d / 2),
        toMap(cx + w / 2, cz - d / 2),
        toMap(cx + w / 2, cz + d / 2),
        toMap(cx - w / 2, cz + d / 2),
        toMap(cx - w / 2, cz - d / 2),
      ],
    });
    const frontSegW = hw - doorHalf;
    const baseId = -200 - idx * 10;
    return [
      // Tường hậu, tường trái, tường phải
      rect(baseId, 0, -hd + t / 2, store.width, t),
      rect(baseId - 1, -hw + t / 2, 0, t, store.depth),
      rect(baseId - 2, hw - t / 2, 0, t, store.depth),
      // Hai mảng vách kính mặt tiền chừa cửa trượt rộng 2,1 m ở giữa
      rect(baseId - 3, -doorHalf - frontSegW / 2, hd - t / 2, frontSegW, t),
      rect(baseId - 4, doorHalf + frontSegW / 2, hd - t / 2, frontSegW, t),
    ];
  },
);

// Tháp Bút & Đài Nghiên: cổng đứng trên lối từ phố Đinh Tiên Hoàng ra cầu Thê Húc, tháp trên gò đá
// phía Nam lối đi (đúng vị trí OSM ~ (248, -266)). Trục Z mô hình hướng ra phố → trục X mô hình (tháp → cổng)
// tự trỏ về phía Bắc, nên tháp nằm ở phía Nam cổng mà không cần lật mô hình.
const TB_OUT = { x: 0.991, y: 0.137 }; // từ cầu ra phố
const TB_X = { x: TB_OUT.y, y: -TB_OUT.x }; // trục X mô hình trên bản đồ (y × z, hệ tay phải)
const TB_GATE = { x: 245.7, y: -273.3 };
const TB_OFFSET = 8.5; // khớp THAP_BUT_GATE_OFFSET trong game-client
export const THAP_BUT = {
  gate: TB_GATE,
  tower: { x: TB_GATE.x - TB_X.x * TB_OFFSET, y: TB_GATE.y - TB_X.y * TB_OFFSET },
  rotY: Math.atan2(TB_OUT.x, TB_OUT.y),
};
const TB_SIDE = TB_X;
export const THAP_BUT_OBSTACLES: Polygon[] = [
  { center: THAP_BUT.tower, half: 2.9 },
  { center: { x: TB_GATE.x + TB_SIDE.x * 2.1, y: TB_GATE.y + TB_SIDE.y * 2.1 }, half: 0.55 },
  { center: { x: TB_GATE.x - TB_SIDE.x * 2.1, y: TB_GATE.y - TB_SIDE.y * 2.1 }, half: 0.55 },
].map(({ center: c, half: h }, i) => ({
  id: -300 - i,
  outline: [
    { x: c.x - h, y: c.y - h },
    { x: c.x + h, y: c.y - h },
    { x: c.x + h, y: c.y + h },
    { x: c.x - h, y: c.y + h },
    { x: c.x - h, y: c.y - h },
  ],
}));

export const TURTLE_TOWER = { x: 134.3, y: 42.1, name: "Tháp Rùa" };
export const NGOC_SON = { x: 144, y: -275, name: "Đền Ngọc Sơn" };
export const DAC_NGUYET_LAU = {
  x: 160.3,
  y: -282.65,
  rotY: Math.atan2(
    THE_HUC.shore.x - THE_HUC.island.x,
    THE_HUC.shore.y - THE_HUC.island.y,
  ),
} as const;

// Lô dịch vụ theo chất từng khu của bản đồ v2: dùng hằng ngày ở phía Tây gần cổng,
// Chợ Trời ở Hàng Đào, Tiệm may ở Hàng Gai (phố tơ lụa), Cửa hàng xe + cây xăng/trạm sạc nằm ngoài vùng cấm xe cuối tuần.
// Các điểm đứng ngoài lòng đường, cách nhau ≥ 40 m và đi bộ tới được từ Cổng Hàng Trống.
const lotCenter = (id: string) => {
  const { x, y } = hanoiLot(id);
  return [x, y] as const;
};

/** Lô dịch vụ gắn với footprint OSM. */
const frontage = (id: number, along = 0, out = 0) => {
  const h = HANOI_MAP.buildings.find((b) => b.id === id)!;
  const a = h.outline[h.front!]!, b = h.outline[h.front! + 1]!;
  const yaw = Math.atan2(b.y - a.y, a.x - b.x);
  return { front: { x: (a.x + b.x) / 2 + along * Math.cos(yaw) + out * Math.sin(yaw),
    y: (a.y + b.y) / 2 - along * Math.sin(yaw) + out * Math.cos(yaw) }, yaw };
};
const lotFront = (id: number, out: number) => {
  const { front } = frontage(id, 0, out);
  return [front.x, front.y] as const;
};

// Mốc đo lô đất độc lập với POI, để đổi bán kính cổng không kéo theo cả nhà.
const VET_FRONTAGE = { front: { x: 443.806, y: -152.436 }, yaw: 290 * Math.PI / 180 };
const VET_PORTAL_SETBACK = 1.2;
// Lệch về dải 916/917 đã ẩn trên bản đồ, giữ ngoài đa giác ngõ đang đi được.
const CULTURE_HALL_FRONTAGE = frontage(NHA_VAN_HOA_LOT_ID, 5, 0.35);
const cultureHallForecourt = setback(CULTURE_HALL_FRONTAGE, 1.25).front;

/** Tâm đáy GLB trên khoảng lùi mặt phố Tràng Thi. Trục +Z hướng ra phố. */
export const QUAN_AN_VAT_FRAME = { x: 26.34, y: 252.84, deg: 163.15 } as const;
const diUtYaw = (QUAN_AN_VAT_FRAME.deg * Math.PI) / 180;

export const serviceLots = {
  // Dùng hằng ngày — phía Tây (Hàng Trống – Nhà Thờ – Tràng Thi), gần Cổng Hàng Trống
  tiem_tien_loi: [-102, 123],
  tra_da_ba_tu: [-141, 98],
  nha_van_hoa: [cultureHallForecourt.x, cultureHallForecourt.y],
  van_phong_phuong: lotFront(VAN_PHONG_PHUONG_LOT_ID, 1.4),
  // Phố cổ Bắc (Chợ Trời Hàng Đào, Tiệm may Hàng Gai) · Cửa hàng xe Hai Bà Trưng (cạnh Cổng Nam) · Thú y Lý Thái Tổ
  cho_troi: lotFront(CHO_TROI_LOT_ID, -1.62),
  tiem_xe_dap: lotFront(BIKE_SHOP_LOT_ID, 1.2),
  showroom_oto: [-41.6, 360.6],
  tiem_may: lotFront(TIEM_MAY_LOT_ID, -0.65),
  thu_y: [
    VET_FRONTAGE.front.x + Math.sin(VET_FRONTAGE.yaw) * VET_PORTAL_SETBACK,
    VET_FRONTAGE.front.y + Math.cos(VET_FRONTAGE.yaw) * VET_PORTAL_SETBACK,
  ],
  // Điểm đứng sát mép nước, cầu câu và bến tàu chìa ra hồ.
  khu_cau_ca: [49.5, -33.7],
  [FISHING_CONFIG.eastPoi]: [265, -34.81],
  ben_tau: [54.8, 61.9],
  // Cung Giải Trí ở lô phía Đông khu Cung Thiếu nhi, chừa trục tượng đài trong vườn hoa.
  khu_tro_choi: [469, 6],
  cong_vien: [171.7, 283],
  quang_truong: [60, -410],
  quan_an_vat: [
    QUAN_AN_VAT_FRAME.x + Math.sin(diUtYaw) * 2.65,
    QUAN_AN_VAT_FRAME.y + Math.cos(diUtYaw) * 2.65,
  ],
  tiem_goi_dau: lotFront(SALON_LOT_ID, 0.9),
  cay_xang_1: lotCenter("cay_xang_1"),
  cay_xang_2: lotCenter("cay_xang_2"),
  cay_xang_3: lotCenter("cay_xang_3"),
  tram_sac_1: lotCenter("tram_sac_1"),
  tram_sac_2: lotCenter("tram_sac_2"),
  tram_sac_3: lotCenter("tram_sac_3"),
} as const satisfies Partial<Record<string, readonly [number, number]>>;

const STREET_ACCESS_SEGMENTS = [
  ...Object.values(serviceLots).map(([x, y]) => [{ x, y }, { x, y }] as const),
  ...[...Object.values(hanoiAccess.rearFronts), ...Object.values(hanoiAccess.fronts)]
    .flatMap((entry) => entry?.approach.slice(1).map((point, index) =>
      [entry.approach[index]!, point] as const) ?? []),
];
export function planStreetLife(sidewalkY: number, map = HANOI_MAP) {
  return planStreetLifeForMap(sidewalkY, map, [
    ...STREET_ACCESS_SEGMENTS,
    ...(map.lots ?? []).map(({ entrance }) => [entrance, entrance] as const),
    ...(map.lots ?? []).filter(({ id }) => id in FUEL_STATIONS).map((lot) => {
      const { from, to } = stationDriveway(lot);
      return [from, to, STATION_DRIVEWAY_WIDTH / 2 + HANOI_STREET_POST.utility.radius] as const;
    }),
  ]);
}

/** Mặt tiền +Z. Mẫu cũ lấy `deg` và `gap` từ điểm NPC. `gap` âm cho phép bến tàu chìa ra hồ. */
export const GAME_HALL_BUILDING = {
  code: "khu_tro_choi", w: 22, d: 11, base: "sidewalk",
  placement: { front: { x: 467.32, y: 3.37 }, yaw: Math.atan2(108.06, -32.52) },
} as const;

type BuildingFrontage = ReturnType<typeof frontage>;

interface NpcExterior {
  code: keyof typeof serviceLots;
  lotId?: number;
  w: number;
  d: number;
  h: number;
  base: keyof typeof HANOI_SURFACE;
  placement: BuildingFrontage;
  /** Khoảng lùi từ mép mô hình đến thân nhà hoặc quầy. */
  inset: number;
  doorWidth?: number;
  passageDepth?: number;
  walkIn?: HanoiConvenienceStoreDef;
  /** Mép trái/phải phía sau của lô Chợ Trời, thu lại theo ranh lô OSM. */
  rear?: readonly [number, number];
  /** Tọa độ theo mặt tiền: [trái, phải, lùi trước, lùi sau]. */
  fixtures?: readonly (readonly [number, number, number, number])[];
  /** [chiều rộng, lùi trước, cao mặt bậc]; tất cả kết thúc ở inset. */
  steps?: readonly (readonly [number, number, number])[];
}

function setback({ front, yaw }: BuildingFrontage, depth: number): BuildingFrontage {
  return { front: { x: front.x - Math.sin(yaw) * depth, y: front.y - Math.cos(yaw) * depth }, yaw };
}

const hangTrongStore = CONVENIENCE_STORES[0];
const CULTURE_HALL_EXTERIOR: NpcExterior = {
  code: "nha_van_hoa", lotId: NHA_VAN_HOA_LOT_ID, w: 15, d: 18, h: 12.8, base: "ground", inset: 3.45,
  doorWidth: 3, passageDepth: 2.1,
  placement: CULTURE_HALL_FRONTAGE, steps: [[5.3, 2.78, 0.55], [6.1, 2.50, 0.36], [6.9, 2.22, 0.18]],
  fixtures: [[-3.19, -2.63, 2.54, 3.10], [2.63, 3.19, 2.54, 3.10], [-6.55, -5.15, .68, 1.68], [5.15, 6.55, .68, 1.68]],
};

function npcStairHeight({ x, y }: Point) {
  const { placement: { front, yaw }, doorWidth, inset, passageDepth, base, steps } = CULTURE_HALL_EXTERIOR;
  const dx = x - front.x, dy = y - front.y;
  const reach = inset + (passageDepth ?? 0) + .4;
  if (Math.abs(dx) > reach || Math.abs(dy) > reach) return;
  const width = Math.abs(dx * Math.cos(yaw) - dy * Math.sin(yaw));
  const depth = -dx * Math.sin(yaw) - dy * Math.cos(yaw);
  const landing = steps?.[0];
  if (landing && doorWidth && passageDepth && width <= doorWidth / 2 && depth > inset && depth <= inset + passageDepth) {
    return HANOI_SURFACE[base] + landing[2];
  }
  const step = steps?.find(([w, f]) => width <= w / 2 && depth >= f && depth <= inset);
  return step ? HANOI_SURFACE[base] + step[2] : undefined;
}

export const NPC_EXTERIORS: readonly NpcExterior[] = [
  { code: "thu_y", w: 17, d: 12, h: 5.7, base: "ground", inset: 0.8, doorWidth: 2.35,
    placement: VET_FRONTAGE, fixtures: [[-1.87, -1.49, 0.08, 0.46], [1.49, 1.87, 0.08, 0.46]] },
  { code: "tiem_may", lotId: TIEM_MAY_LOT_ID, w: 7.06, d: 4.43, h: 8.2, base: "ground", inset: 0.78, doorWidth: 2.42,
    placement: setback(frontage(TIEM_MAY_LOT_ID), 0.02) },
  { code: "cho_troi", lotId: CHO_TROI_LOT_ID, w: 5.84, d: 6.1, h: 5.4, base: "ground", inset: 0.62, rear: [-1.27, 1.71],
    placement: setback(frontage(CHO_TROI_LOT_ID), .03), doorWidth: 2.75, passageDepth: 2.3,
    fixtures: [[-2.65, -2.17, .23, .65], [2.17, 2.63, .23, .65]] },
  CULTURE_HALL_EXTERIOR,
  { code: "quan_an_vat", w: 9.35, d: 4.28, h: 4.5, base: "ground", inset: 3.9,
    placement: setback({ front: QUAN_AN_VAT_FRAME, yaw: diUtYaw }, -1.8),
    fixtures: [[-4.55, -3.1, 0.48, 3.92], [3.1, 4.55, 0.48, 3.92]] },
  { code: "tiem_tien_loi", w: 7.1, d: 5, h: 4.2, base: "footway", inset: 0.85,
    placement: setback({ front: hangTrongStore, yaw: hangTrongStore.rotY }, -2.85), walkIn: hangTrongStore,
    fixtures: [[-3.55, -3.12, 1.66, 5], [3.12, 3.55, 1.04, 5], [-3.55, 3.55, 4.89, 5]] },
  { code: "tiem_goi_dau", lotId: SALON_LOT_ID, w: 4.63, d: 14.2, h: 7, base: "ground", inset: 0.55, doorWidth: 2.42,
    placement: setback(frontage(SALON_LOT_ID), 0.02), fixtures: [[1.65, 2.1, 0.12, 0.56]] },
  { code: "tiem_xe_dap", lotId: BIKE_SHOP_LOT_ID, w: 5.3, d: 12.45, h: 7.4, base: "ground", inset: 2.15,
    placement: setback(frontage(BIKE_SHOP_LOT_ID), 0.02),
    fixtures: [[-2.56, -0.82, 0.38, 2.15], [1.12, 2.56, 0.42, 2.15]] },
];

const FISHING_HUT = { code: FISHING_CONFIG.poi, w: 3.7, d: 3.5, base: "water", placement: {
  front: lakeDockFront(LAKE_BOARDWALK_DOCKS.west), yaw: LAKE_BOARDWALK_DOCKS.west.yaw,
} } as const;
const EAST_FISHING_HUT = { code: FISHING_CONFIG.eastPoi, w: 5.2, d: 3.5, base: "water", placement: {
  front: lakeDockFront(LAKE_BOARDWALK_DOCKS.east), yaw: LAKE_BOARDWALK_DOCKS.east.yaw,
} } as const;
export const SERVICE_BUILDINGS = [
  { code: "tra_da_ba_tu", deg: 16, gap: 1.8, w: 5.8, d: 4.2, base: "sidewalk" },
  GAME_HALL_BUILDING,
  FISHING_HUT,
  EAST_FISHING_HUT,
  { code: "ben_tau", deg: 105, gap: -7.7, w: 3.4, d: 6.2, base: "water" },
  // sân lát trước mặt kính sâu ~3 m: điểm đứng Anh Khoa ở mép sân
  // mẫu img2threejs 10,8 × 8 kéo rộng 3,2 × sâu 1,5 (client: SCALE trong ServiceBuildings); deg vuông góc phố Hai Bà Trưng
  { code: "showroom_oto", deg: 342.8, gap: 3.2, w: 24, d: 11, base: "sidewalk" },
  ...NPC_EXTERIORS,
] as const;

/** Gốc mặt tiền (giữa chân), góc quay quanh trục đứng (hệ client: +Z cục bộ = mặt tiền) và đa giác chân nhà. */
export function serviceBuildingFrame(b: (typeof SERVICE_BUILDINGS)[number]) {
  const [lx, ly] = serviceLots[b.code];
  const yaw = "placement" in b ? b.placement.yaw : (b.deg * Math.PI) / 180;
  const fx = Math.sin(yaw), fy = Math.cos(yaw);
  const front = "placement" in b
    ? b.placement.front
    : { x: lx - fx * b.gap, y: ly - fy * b.gap };
  const at = (u: number, v: number) => ({ x: front.x - fx * v + fy * u, y: front.y - fy * v - fx * u });
  const [rearLeft, rearRight] = ("rear" in b && b.rear) || [-b.w / 2, b.w / 2];
  return {
    front,
    yaw,
    at,
    outline: [at(-b.w / 2, 0), at(b.w / 2, 0), at(rearRight, b.d), at(rearLeft, b.d), at(-b.w / 2, 0)],
  };
}

// Local footprint matches the deck and ramp in build-npc-houses.py.
const FISHING_DECK = { halfWidth: 5.2, depth: 5.9, wingFront: 2.25, spineWidth: 1.15, top: LAKE_BOARDWALK_TOP, rampHalfWidth: 0.95, rampLength: 1.7 };
const fishingFrame = serviceBuildingFrame(FISHING_HUT);
const eastFishingFrame = serviceBuildingFrame(EAST_FISHING_HUT);
const LAKE_FISHING_MIDPOINT_X = (fishingFrame.front.x + eastFishingFrame.front.x) / 2;
const EAST_FISHING_DECK = { ...FISHING_DECK, halfWidth: 2.6, depth: 4.65, wingFront: 0 };
const FISHING_SEATS = [-4.15, -2.95, -1.75, 1.75, 2.95, 4.15];
const EAST_FISHING_SEATS = [-1.77, -0.59, 0.59, 1.77];
export const HANOI_FISHING_ACCESS = {
  keeper: fishingFrame.at(-2.64, 3.05),
  stations: FISHING_SEATS.map((u) => fishingFrame.at(u, 4.34)),
  standingSpots: [-1.4, 0, 2.25, 4.3].map((u) => fishingFrame.at(u, 3.05)),
  range: 0.85,
};
export const HANOI_EAST_FISHING_ACCESS = {
  entry: eastFishingFrame.at(0, 0.82),
  arrival: eastFishingFrame.at(0, -2.1),
  stations: EAST_FISHING_SEATS.map((u) => eastFishingFrame.at(u, 3.22)),
  range: 0.85,
};

export function isOnHanoiLakeDeck(point: Point) {
  return (fishingDeckHeight(point) ?? lakeBoardwalkHeight(point)) !== undefined;
}

function fishingBoardwalkLink(point: Point): Point[] {
  if (fishingDeckHeight(point) === undefined) return [];
  const frame = point.x < LAKE_FISHING_MIDPOINT_X ? fishingFrame : eastFishingFrame;
  return [frame.at(0, 3.05), frame.at(0, -2.1)];
}

export function hanoiLakeDeckRoute(from: Point, to: Point, walk: Parameters<typeof routeLakeBoardwalk>[2]) {
  return routeLakeBoardwalk(from, to, walk, isOnHanoiLakeDeck, fishingBoardwalkLink);
}

export function isOnFishingPlatform(point: Point, code: string) {
  if (code !== FISHING_CONFIG.poi && code !== FISHING_CONFIG.eastPoi) return false;
  const east = code === FISHING_CONFIG.eastPoi;
  const frame = east ? eastFishingFrame : fishingFrame;
  const deck = east ? EAST_FISHING_DECK : FISHING_DECK;
  const dx = point.x - frame.front.x, dy = point.y - frame.front.y;
  const u = dx * Math.cos(frame.yaw) - dy * Math.sin(frame.yaw);
  const v = -dx * Math.sin(frame.yaw) - dy * Math.cos(frame.yaw);
  return v >= (east ? 0.5 : deck.wingFront) && v <= deck.depth && Math.abs(u) <= deck.halfWidth;
}

function fishingDeckHeight(point: Point): number | undefined {
  const frame = point.x < LAKE_FISHING_MIDPOINT_X ? fishingFrame : eastFishingFrame;
  const deck = frame === fishingFrame ? FISHING_DECK : EAST_FISHING_DECK;
  const dx = point.x - frame.front.x, dy = point.y - frame.front.y;
  const u = dx * Math.cos(frame.yaw) - dy * Math.sin(frame.yaw);
  const v = -dx * Math.sin(frame.yaw) - dy * Math.cos(frame.yaw);
  const { halfWidth, depth, wingFront, spineWidth, top, rampHalfWidth, rampLength } = deck;
  if (Math.abs(u) <= (v < wingFront ? spineWidth : halfWidth) && v >= 0 && v <= depth) return top;
  if (Math.abs(u) <= rampHalfWidth && v >= -rampLength && v < 0) return top;
  return undefined;
}

const FISHING_FIXTURES = [
  [-5.04, -3.26, 2.56, 3.8],
  [-1.15, -1.01, 0, 2.25], [1.01, 1.15, 0, 2.25],
  [-5.2, -1.15, 2.25, 2.39], [1.15, 5.2, 2.25, 2.39],
  [-5.2, -5.06, 2.25, 5.9], [5.06, 5.2, 2.25, 5.9], [-5.2, 5.2, 5.76, 5.9],
  ...FISHING_SEATS.map((u) => [u - 0.23, u + 0.23, 4.93, 5.43] as const),
  ...FISHING_SEATS.map((u) => [u + 0.32, u + 0.61, 5.02, 5.31] as const),
] as const;
const FISHING_CONNECTOR_RAILS = [[-0.95, -0.87, -1.48, 0], [0.87, 0.95, -1.48, 0]] as const;
const EAST_FISHING_FIXTURES = [
  [-2.6, -2.46, 0, 4.65], [2.46, 2.6, 0, 4.65], [-2.6, 2.6, 4.51, 4.65],
  [-2.6, -0.95, 0, 0.14], [0.95, 2.6, 0, 0.14],
  ...[-1.2, 1.2].flatMap((u) => [0.5, 2.21].map((v) => [u - 0.08, u + 0.08, v - 0.08, v + 0.08] as const)),
  ...EAST_FISHING_SEATS.map((u) => [u - 0.23, u + 0.23, 3.78, 4.24] as const),
  ...EAST_FISHING_SEATS.map((u) => [u + 0.3, u + 0.57, 3.91, 4.19] as const),
] as const;

export const SERVICE_BUILDING_OBSTACLES: Polygon[] = SERVICE_BUILDINGS.flatMap((b, i) => {
  const { outline, at } = serviceBuildingFrame(b);
  if (b === FISHING_HUT || b === EAST_FISHING_HUT)
    return [...(b === FISHING_HUT ? FISHING_FIXTURES : EAST_FISHING_FIXTURES), ...FISHING_CONNECTOR_RAILS].map(([left, right, front, back], n) => ({
      id: -220000 - i * 40 - n,
      outline: [at(left, front), at(right, front), at(right, back), at(left, back), at(left, front)],
    }));
  if (!("inset" in b)) return [{ id: -400 - i, outline, height: 3.7 }];
  const hw = b.w / 2;
  const [rearLeft, rearRight] = b.rear ?? [-hw, hw];
  const leftAt = (v: number) => -hw + (rearLeft + hw) * v / b.d;
  const rightAt = (v: number) => hw + (rearRight - hw) * v / b.d;
  const fixtures = b.fixtures ?? [];
  const blocks: Polygon[] = fixtures.map(([l, r, f, back], j) => ({
    id: -700 - i * 10 - j,
    outline: [at(l, f), at(r, f), at(r, back), at(l, back), at(l, f)],
  }));
  // Tiệm Cô Mai đã có tường và cửa động. Chỉ thêm va chạm cho phần ốp mở rộng.
  if (b.walkIn) return blocks;
  const door = (b.doorWidth ?? 0) / 2;
  const backOfDoor = Math.min(b.d, b.inset + (b.passageDepth ?? 0.9));
  if (door) {
    const f = b.inset, d = backOfDoor;
    for (const edge of [leftAt, rightAt]) {
      const jamb = Math.sign(edge(f)) * door;
      const first = at(edge(f), f);
      blocks.push({ id: -700 - i * 10 - blocks.length,
        outline: [first, at(jamb, f), at(jamb, d), at(edge(d), d), first] });
    }
  }
  const f = door ? backOfDoor : b.inset;
  blocks.push({
    id: -700 - i * 10 - blocks.length,
    outline: [at(leftAt(f), f), at(rightAt(f), f), at(rearRight, b.d), at(rearLeft, b.d), at(leftAt(f), f)],
    height: b.h,
  });
  return blocks;
});

export const HANOI_PARK_LANDMARKS = {
  tuong_duc_me: { x: -171.5, y: -72.9, rotY: 1.9 },
  tuong_dai_ly_thai_to: { x: 364, y: 85, rotY: -Math.PI / 2 },
  nha_bat_giac: { x: 388, y: 85, rotY: 0 },
  thap_hoa_phong: { x: 240, y: 213, rotY: 0.15 },
  dai_vua_le: { x: -4.3, y: -89.6, rotY: Math.PI / 2 },
  cam_tu_quan: { x: 285, y: -313.4, rotY: -Math.PI / 2 },
} as const;

// Meters in build-cong-chao.py. Only X scales to fit each boulevard.
export const HANOI_WELCOME_ARCH = {
  pierOffset: 8,
  pierHalfWidth: 0.4,
  pierHalfDepth: 0.63,
  beamBottom: 5.55,
} as const;

export const HANOI_WELCOME_ARCHES = [
  { street: "Phố Đinh Tiên Hoàng", x: 133.59, y: -393.88, rotY: -1.6999, span: 20.35,
    subtitle: "PHỐ ĐINH TIÊN HOÀNG · CỬA NGÕ HỒ HOÀN KIẾM" },
  { street: "Phố Lê Thái Tổ", x: 46.42, y: 151.04, rotY: 0.24381, span: 22.6,
    subtitle: "PHỐ LÊ THÁI TỔ · BỜ TÂY HỒ HOÀN KIẾM" },
  { street: "Phố Tràng Tiền", x: 171.58, y: 288.23, rotY: 1.26558, span: 11.7,
    subtitle: "PHỐ TRÀNG TIỀN · PHỐ VĂN HÓA & THƯƠNG MẠI" },
  { street: "Phố Đinh Tiên Hoàng", x: 258.16, y: 158.76, rotY: 2.98619, span: 11.56,
    subtitle: "PHỐ ĐINH TIÊN HOÀNG · KHÔNG GIAN VĂN HÓA HỒ GƯƠM" },
  { street: "Phố Lý Thái Tổ", x: 417.12, y: -209.35, rotY: 0.3254, span: 10.24,
    subtitle: "PHỐ LÝ THÁI TỔ · VƯỜN HOA & QUẢNG TRƯỜNG" },
  { street: "Phố Hàng Bài", x: 218.41, y: 371.51, rotY: 2.92743, span: 11.56,
    subtitle: "PHỐ HÀNG BÀI · QUẬN HOÀN KIẾM" },
] as const;

export const HANOI_WELCOME_ARCH_PIERS = HANOI_WELCOME_ARCHES.map((arch, index) => {
  const { pierHalfWidth, pierHalfDepth, pierOffset } = HANOI_WELCOME_ARCH;
  const scale = arch.span / (2 * pierOffset);
  return [-pierOffset, pierOffset].map((x, side): Polygon =>
    landmarkRectangle(arch, -430 - index * 2 - side, [
      (x - pierHalfWidth) * scale, -pierHalfDepth,
      (x + pierHalfWidth) * scale, pierHalfDepth,
    ]),
  );
});

function parkLandmarkObstacle(
  name: keyof typeof HANOI_PARK_LANDMARKS,
  id: number,
  points: readonly (readonly [number, number])[],
): Polygon {
  const { x, y, rotY } = HANOI_PARK_LANDMARKS[name];
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const outline = points.map(([u, v]) => ({
    x: x + u * cos + v * sin,
    y: y - u * sin + v * cos,
  }));
  return { id, outline: [...outline, outline[0]!] };
}

function parkLandmarkBase(
  name: keyof typeof HANOI_PARK_LANDMARKS,
  id: number,
  radius: number,
  sides: number,
  phase: number,
): Polygon {
  return parkLandmarkObstacle(name, id, Array.from({ length: sides }, (_, i) => {
    const angle = phase + (i * 2 * Math.PI) / sides;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  }));
}

// Các đế GLB trong công viên nằm ngoài footprint nhà trong snapshot OSM.
const PARK_LANDMARK_OBSTACLES = [
  parkLandmarkBase("tuong_duc_me", -420, 2.66, 32, 0),
  parkLandmarkBase("tuong_dai_ly_thai_to", -421, 7.6, 8, Math.PI / 8),
  parkLandmarkBase("nha_bat_giac", -422, 6.75, 8, Math.PI / 8),
  parkLandmarkBase("thap_hoa_phong", -423, Math.hypot(3.3, 3.3), 4, Math.PI / 4),
  parkLandmarkBase("dai_vua_le", -424, 7, 8, Math.PI / 8),
  parkLandmarkObstacle("nha_bat_giac", -425, [[-2.02, 5.8], [2.02, 5.8], [2.02, 8.7], [-2.02, 8.7]]),
  parkLandmarkObstacle("tuong_dai_ly_thai_to", -426, [[-7.8, -1.65], [7.8, -1.65], [7.8, 1.65], [-7.8, 1.65]]),
  parkLandmarkObstacle("tuong_dai_ly_thai_to", -427, [[-1.65, -7.8], [1.65, -7.8], [1.65, 7.8], [-1.65, 7.8]]),
  parkLandmarkObstacle("dai_vua_le", -428, [[-1.5, -7.2], [1.5, -7.2], [1.5, 7.2], [-1.5, 7.2]]),
  parkLandmarkObstacle("cam_tu_quan", -429, [[-6, -3.5], [6, -3.5], [6, 3.5], [-6, 3.5]]),
];

// Bounds of solid pieces sampled from the placed GLBs at pedestrian height.
const LANDMARK_COLLISION: {
  pose: { x: number; y: number; rotY: number };
  rectangles: [number, number, number, number][];
}[] = [
  { pose: HANOI_LANDMARK_POSE.dinhTranBa, rectangles: [
    [-3.61, -3.42, -3.44, 3.42], [3.44, -3.42, 3.61, 3.42],
    [-3.52, -3.48, -1.43, -3.32], [1.43, -3.48, 3.52, -3.32],
    [-3.52, 3.32, -1.43, 3.48], [1.43, 3.32, 3.52, 3.48],
    ...[-1, 1].flatMap((s) => [-1, 1].flatMap((t): [number, number, number, number][] => ([
      [s * 1.33 - 0.30, t * 3.05 - 0.30, s * 1.33 + 0.30, t * 3.05 + 0.30],
      [s * 2.62 - 0.30, t * 2.53 - 0.30, s * 2.62 + 0.30, t * 2.53 + 0.30],
      [s * 3.23 - 0.31, t * 1.27 - 0.30, s * 3.23 + 0.31, t * 1.27 + 0.30],
    ]))),
  ] },
  { pose: HANOI_LANDMARK_POSE.kemTrangTien, rectangles: [[-6.06, -5.06, 6.06, 5.06]] },
  { pose: HANOI_LANDMARK_POSE.denBaKieu, rectangles: [
    [-5.12, -5.70, 5.12, 0.54], [-5.91, -6.45, -5.64, 5.75],
    [5.64, -6.45, 5.91, 5.75], [-5.55, -6.91, 5.55, -6.66],
    [-4.88, 5.36, -4.20, 6.07], [-1.88, 5.36, -1.20, 6.07],
    [1.20, 5.36, 1.88, 6.07], [4.20, 5.36, 4.88, 6.07],
    [-4.20, 5.65, -1.88, 5.85], [1.88, 5.65, 4.20, 5.85],
    [-0.30, 2.62, 0.30, 3.22],
  ] },
  { pose: { ...NGOC_SON, rotY: 0 }, rectangles: [
    [-8.60, -8.73, 8.47, 8.72],
    [-4.56, 8.72, 4.27, 9.56],
  ] },
  { pose: DAC_NGUYET_LAU, rectangles: [
    // Vách vòm, chân trụ và tường cánh theo build-dac-nguyet-lau.py sau khi scale GLB.
    [-2.56, -1.04, -1.17, 1.04], [1.17, -1.04, 2.56, 1.04],
    [-2.93, 0.70, -2.03, 1.47], [2.03, 0.70, 2.93, 1.47],
    [-4.20, -0.79, -2.48, 1.04], [2.48, -0.79, 4.20, 1.04],
  ] },
];
function landmarkRectangle(
  pose: { x: number; y: number; rotY: number },
  id: number,
  [left, back, right, front]: readonly [number, number, number, number],
): Polygon {
  const cos = Math.cos(pose.rotY);
  const sin = Math.sin(pose.rotY);
  return {
    id,
    outline: ([[left, back], [right, back], [right, front], [left, front], [left, back]] as const)
      .map(([x, z]) => ({ x: pose.x + x * cos + z * sin, y: pose.y - x * sin + z * cos })),
  };
}
const ADJUSTED_LANDMARK_OBSTACLES = LANDMARK_COLLISION.flatMap(({ pose, rectangles }, group) =>
  rectangles.map((bounds, index) => landmarkRectangle(pose, -11200 - group * 100 - index, bounds)),
);
const REPLACED_COLLISION_IDS = new Set([
  DEN_BA_KIEU_BUILDING_ID,
  DEN_NGOC_SON_BUILDING_ID,
  DINH_NAM_HUONG_BUILDING_ID,
  DINH_TRAN_BA_BUILDING_ID,
  ...NPC_EXTERIORS.flatMap(({ lotId }) => lotId === undefined ? [] : [lotId]),
]);
const THE_HUC_DECK_BUILDING_ID = 0;

export function createHanoiMapWalk(map: HanoiMap) {
  const { poles, lamps } = planStreetLife(HANOI_SURFACE.sidewalk, map);
  const posts = [
    { placements: poles, ...HANOI_STREET_POST.utility },
    { placements: lamps, ...HANOI_STREET_POST.lamp },
  ].flatMap(({ placements, radius, sides }, group) =>
    placements.map(({ x, z, yaw }, index): Polygon => {
      const outline = Array.from({ length: sides }, (_, side) => {
        const angle = yaw + side * Math.PI * 2 / sides;
        return { x: x + radius * Math.sin(angle), y: z + radius * Math.cos(angle) };
      });
      return { id: -200000 - index * 2 - group, outline: [...outline, outline[0]!] };
    }),
  );
  const alleyNames = new Set(map.roads.flatMap(({ kind, name }) =>
    name && (kind === "ngo" || kind === "ngach") ? [name] : []));
  const recessed = new Set(proceduralBuildings(map.buildings)
    .filter((house) => isOpenShop(house) && !hasSimpleFacade(house, alleyNames)));
  const buildings = map.buildings
    // The bridge deck is a walkable surface. Its railings are separate polygons.
    .filter(({ id, glb }) => !REPLACED_COLLISION_IDS.has(id) && !(glb && id === THE_HUC_DECK_BUILDING_ID))
    .map((house) => recessed.has(house) ? { ...house, outline: groundFloorOutline(house) } : house);
  const hasBoardwalk = map.cityId === HANOI_MAP.cityId;
  const walk = createHanoiWalk([
    ...buildings,
    ...(map.lots ?? []).flatMap((lot, i) => stationSolidParts(lot).map(({ x, z, width, depth }, j) =>
      courtRect(lot, -210000 - i * 100 - j, x, z, width, depth))),
    ...DINH_NAM_HUONG_OBSTACLES,
    ...ADJUSTED_LANDMARK_OBSTACLES,
    ...posts,
    ...COURT_OBSTACLES,
    ...STORE_WALL_OBSTACLES,
    ...TREE_OBSTACLES,
    ...THAP_BUT_OBSTACLES,
    ...SERVICE_BUILDING_OBSTACLES,
    ...(hasBoardwalk ? LAKE_BOARDWALK_RAILS : []),
    ...PARK_LANDMARK_OBSTACLES,
    ...(map.cityId === HANOI_MAP.cityId ? HANOI_WELCOME_ARCH_PIERS.flat() : []),
    ...perimeterWalls(map.bounds).map(({ obstacle }) => obstacle),
  ], map.water, map.plots, hanoiPerimeterBounds(map.bounds),
  hasBoardwalk ? isOnHanoiLakeDeck : undefined);
  if (!hasBoardwalk) return walk;
  const route: typeof walk.route = (from, to, allowed, margin) => {
    if (!allowed && margin === undefined && !walk.clear(from, to)) {
      const aroundLake = hanoiLakeDeckRoute(from, to, walk);
      if (aroundLake.length) return aroundLake;
    }
    return walk.route(from, to, allowed, margin);
  };
  return { ...walk, route };
}
