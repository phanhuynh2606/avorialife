import { bridgeFootHeight, THE_HUC } from "./hanoi-bridge";
import { HANOI_MAP, type HanoiMap } from "./hanoi-map";
import { hanoiPerimeterBounds, perimeterWalls } from "./hanoi-perimeter";
import { DEN_BA_KIEU_BUILDING_ID, DEN_NGOC_SON_BUILDING_ID, DINH_NAM_HUONG_BUILDING_ID, DINH_NAM_HUONG_OBSTACLES, DINH_TRAN_BA_BUILDING_ID, HANOI_LANDMARK_POSE, hanoiAccess, namHuongEntranceRise } from "./hanoi-planning";
import { HANOI_STREET_POST, planStreetLife as planStreetLifeForMap } from "./hanoi-street-life";
import { indexHanoiStreets } from "./hanoi-street-layout";
export { THE_HUC } from "./hanoi-bridge";
import { createHanoiWalk, type Point, type Polygon } from "./hanoi-walk";

/** Lô riêng sinh bởi scripts/hanoi-frontage.py (luôn sát vỉa hè, ngoài phố đi bộ, không đè nhà/đường). */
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

export function courtPoint(gate: HanoiGate, x: number, z: number): Point {
  const angle = (gate.angle * Math.PI) / 180;
  return {
    x: gate.x + x * Math.cos(angle) + z * Math.sin(angle),
    y: gate.y - x * Math.sin(angle) + z * Math.cos(angle),
  };
}

function courtRect(
  gate: HanoiGate,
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
      Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) <= l.w / 2 &&
      Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) <= l.d / 2
    );
  });
}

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
  const bridgeHeight = bridgeFootHeight({ x, y });
  if (bridgeHeight !== undefined) return bridgeHeight;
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

// Lô dịch vụ theo chất từng khu của bản đồ v2: dùng hằng ngày ở phía Tây gần cổng (ngoài phố đi bộ),
// Chợ Trời ở Hàng Đào, Tiệm may ở Hàng Gai (phố tơ lụa), Cửa hàng xe + cây xăng/trạm sạc nằm ngoài vùng cấm xe cuối tuần.
// Các điểm đứng ngoài lòng đường, cách nhau ≥ 40 m và đi bộ tới được từ Cổng Hàng Trống.
const lotCenter = (id: string) => {
  const { x, y } = hanoiLot(id);
  return [x, y] as const;
};

/** Lô nhà ống phố cổ Tây dựng tầng trệt thành Tiệm Gội Đầu (client đổi mẫu nhà theo id này). */
export const SALON_LOT_ID = 726;
/** Lô nhà ống mặt phố gần chỗ cũ (cách điểm dịch vụ khác ≥ 40 m): tầng trệt là Cửa Hàng Xe Chú Bảy (kiosk img2threejs), thay chòi đứng giữa vỉa hè. */
export const BIKE_SHOP_LOT_ID = 588;
/** Các lô phố thật được thay bằng nhà NPC / dịch vụ GLB PBR (giữ nguyên va chạm OSM của lô). */
export const TIEM_MAY_LOT_ID = 3246;
export const CHO_TROI_LOT_ID = 1950;
export const NHA_VAN_HOA_LOT_ID = 915;
export const VAN_PHONG_PHUONG_LOT_ID = 1400;
export const NPC_HOUSE_LOT_IDS = [
  TIEM_MAY_LOT_ID,
  CHO_TROI_LOT_ID,
  NHA_VAN_HOA_LOT_ID,
  VAN_PHONG_PHUONG_LOT_ID,
] as const;
// Điểm đứng trên vỉa hè trước mặt tiền lô, lùi ra phố `out` m
const lotFront = (id: number, out: number) => {
  const h = HANOI_MAP.buildings.find((b) => b.id === id)!;
  const a = h.outline[h.front!]!, b = h.outline[h.front! + 1]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return [(a.x + b.x) / 2 + ((b.y - a.y) / len) * out, (a.y + b.y) / 2 - ((b.x - a.x) / len) * out] as const;
};

/** Tâm đáy GLB trên khoảng lùi mặt phố Tràng Thi. Trục +Z hướng ra phố. */
export const QUAN_AN_VAT_FRAME = { x: 26.34, y: 252.84, deg: 163.15 } as const;
const diUtYaw = (QUAN_AN_VAT_FRAME.deg * Math.PI) / 180;

export const serviceLots = {
  // Dùng hằng ngày — phía Tây (Hàng Trống – Nhà Thờ – Tràng Thi), gần Cổng Hàng Trống
  tiem_tien_loi: [-102, 123],
  tra_da_ba_tu: [-141, 98],
  nha_van_hoa: lotFront(NHA_VAN_HOA_LOT_ID, 1.4),
  van_phong_phuong: lotFront(VAN_PHONG_PHUONG_LOT_ID, 1.4),
  // Phố cổ Bắc (Chợ Trời Hàng Đào, Tiệm may Hàng Gai) · Cửa hàng xe Hai Bà Trưng (cạnh Cổng Nam) · Thú y Lý Thái Tổ
  cho_troi: lotFront(CHO_TROI_LOT_ID, 1.4),
  tiem_xe_dap: lotFront(BIKE_SHOP_LOT_ID, 1.2),
  // chỗ chòi tiệm xe cũ: mặt bằng rộng trước khối nhà lớn, hợp showroom
  // giữa khoảng trống ~52 m của dãy Hai Bà Trưng; điểm đứng cách tim phố 8,8 m (mặt tiền thẳng hàng nhà bên, 12 m)
  showroom_oto: [-41.6, 360.6],
  tiem_may: lotFront(TIEM_MAY_LOT_ID, 1.4),
  thu_y: [441.5, -150],
  // Bờ Tây Hồ Gươm (tách hẳn 2 đầu Bắc – Nam ~102 m)
  // điểm đứng NPC sát mép nước để cầu câu / bến tàu (SERVICE_BUILDINGS) chìa thẳng ra hồ
  khu_cau_ca: [49.5, -33.7],
  ben_tau: [54.8, 61.9],
  // Cung Giải Trí ở lô phía Đông khu Cung Thiếu nhi, chừa trục tượng đài trong vườn hoa.
  khu_tro_choi: [469, 6],
  cong_vien: [171.7, 283],
  quang_truong: [60, -410],
  quan_an_vat: [
    QUAN_AN_VAT_FRAME.x + Math.sin(diUtYaw) * 2.65,
    QUAN_AN_VAT_FRAME.y + Math.cos(diUtYaw) * 2.65,
  ],
  tiem_goi_dau: lotFront(SALON_LOT_ID, 1.6),
  // Cây xăng & trạm sạc rải khắp phố, luôn ngoài vùng phố đi bộ cuối tuần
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
  ]);
}

/**
 * Công trình dịch vụ dựng bằng img2threejs đặt ngoài phố sau điểm đứng NPC (serviceLots):
 * mặt tiền (+Z mô hình) quay theo hướng `deg` (0 = +y, 90 = +x), lùi `gap` m sau điểm NPC; nhà rộng `w`, sâu `d`.
 * `gap` âm: mặt tiền vượt qua điểm NPC (bến tàu: đầu cầu chìa ra hồ, ki-ốt cuối cầu sát bờ).
 * `base`: đặt trên vỉa hè hay mặt nước. Vị trí do dò tự động: chân nhà trên nền đi được, tránh lòng đường.
 */
export const GAME_HALL_BUILDING = {
  code: "khu_tro_choi", w: 22, d: 11, base: "sidewalk",
  placement: { front: { x: 467.32, y: 3.37 }, yaw: Math.atan2(108.06, -32.52) },
} as const;

export const SERVICE_BUILDINGS = [
  { code: "tra_da_ba_tu", deg: 16, gap: 1.8, w: 5.8, d: 4.2, base: "sidewalk" },
  { code: "thu_y", deg: 270, gap: 1.5, w: 3.9, d: 3.6, base: "sidewalk" },
  GAME_HALL_BUILDING,
  { code: "khu_cau_ca", deg: 260, gap: 1.5, w: 3.7, d: 3.5, base: "water" },
  { code: "ben_tau", deg: 105, gap: -7.7, w: 3.4, d: 6.2, base: "water" },
  // sân lát trước mặt kính sâu ~3 m: điểm đứng Anh Khoa ở mép sân
  // mẫu img2threejs 10,8 × 8 kéo rộng 3,2 × sâu 1,5 (client: SCALE trong ServiceBuildings); deg vuông góc phố Hai Bà Trưng
  { code: "showroom_oto", deg: 342.8, gap: 3.2, w: 24, d: 11, base: "sidewalk" },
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
  return {
    front,
    yaw,
    outline: [at(-b.w / 2, 0), at(b.w / 2, 0), at(b.w / 2, b.d), at(-b.w / 2, b.d), at(-b.w / 2, 0)],
  };
}

export const SERVICE_BUILDING_OBSTACLES: Polygon[] = SERVICE_BUILDINGS.map((b, i) => ({
  id: -400 - i,
  outline: serviceBuildingFrame(b).outline,
  height: 3.7,
}));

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
]);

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
  return createHanoiWalk([
    ...map.buildings.filter(({ id }) => !REPLACED_COLLISION_IDS.has(id)),
    ...DINH_NAM_HUONG_OBSTACLES,
    ...ADJUSTED_LANDMARK_OBSTACLES,
    ...posts,
    ...COURT_OBSTACLES,
    ...STORE_WALL_OBSTACLES,
    ...TREE_OBSTACLES,
    ...THAP_BUT_OBSTACLES,
    ...SERVICE_BUILDING_OBSTACLES,
    ...PARK_LANDMARK_OBSTACLES,
    ...(map.cityId === HANOI_MAP.cityId ? HANOI_WELCOME_ARCH_PIERS.flat() : []),
    ...perimeterWalls(map.bounds).map(({ obstacle }) => obstacle),
  ], map.water, map.plots, hanoiPerimeterBounds(map.bounds));
}

export interface HanoiAmbientNpc {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly x: number;
  readonly y: number;
  readonly facing: number;
  readonly look: number;
  readonly patrol?: readonly [number, number];
}

// Người dân địa phương rải dọc vỉa hè, phố đi bộ và công viên (không đứng giữa lòng đường).
export const HANOI_AMBIENT_NPCS: readonly HanoiAmbientNpc[] = [
  // Tuyến phố mẫu Hàng Trống & ngõ nối ra bờ hồ
  { id: "dan_hang_trong_1", name: "Cô Hạnh", role: "Người dân Hàng Trống", x: -64, y: 116, facing: 1.2, look: 0, patrol: [6, -2.2] },
  { id: "dan_hang_trong_2", name: "Bác Minh", role: "Dạo phố cổ", x: -45, y: 109, facing: -1.8, look: 1, patrol: [-6, 2.2] },
  // Bờ Tây Hồ Gươm (phố đi bộ ven hồ)
  { id: "dan_bo_tay_1", name: "Ông Hòa", role: "Tập thể dục", x: 39, y: -23.7, facing: 0.1, look: 1 },
  { id: "dan_bo_tay_2", name: "Bạn Thảo", role: "Chụp ảnh Hồ Gươm", x: 45.8, y: -6, facing: 1.5, look: 0 },
  { id: "dan_bo_tay_3", name: "Chú Dũng", role: "Hóng gió hồ", x: 46, y: 28, facing: 1.4, look: 3, patrol: [2, 6] },
  { id: "dan_bo_tay_4", name: "Cô Nga", role: "Dạo bờ hồ", x: 51.5, y: 46, facing: -0.8, look: 2 },
  { id: "dan_dai_vua_le", name: "Bác Phúc", role: "Khách viếng Đài Vua Lê", x: 1, y: -82, facing: -2.5, look: 1, patrol: [-1, 4] },
  { id: "dan_bao_ha_noi_moi", name: "Chị Liên", role: "Đọc báo bên hồ", x: 41, y: 181, facing: -2.25, look: 2, patrol: [2, 0] },
  { id: "dan_nha_tho_lon", name: "Anh Vũ", role: "Khách tham quan Nhà Thờ Lớn", x: -153, y: -68, facing: -1.2, look: 3 },
  // Khu Cổng Bắc (vỉa hè)
  { id: "dan_cong_bac_1", name: "Anh Tuấn", role: "Cư dân phố Bắc", x: -66, y: -142, facing: 0.8, look: 3 },
  { id: "dan_cong_bac_2", name: "Anh Lâm", role: "Dạo phố", x: -53.57, y: -138.9, facing: 0.46, look: 0, patrol: [1.57, 3.13] },
  { id: "dan_dong_kinh_nghia_thuc", name: "Bạn My", role: "Dạo Quảng trường Đông Kinh Nghĩa Thục", x: 66, y: -409, facing: -2.8, look: 0, patrol: [3, 0] },
  // Khu vực Cầu Thê Húc & Đền Ngọc Sơn
  { id: "dan_ngoc_son_1", name: "Ông Thành", role: "Khách vãn cảnh", x: 216, y: -276, facing: -1.4, look: 1 },
  { id: "dan_ngoc_son_2", name: "Bạn Vy", role: "Du khách", x: 159, y: -283, facing: 1.5, look: 0 },
  // Cổng Đông Hồ: vỉa hè phố Ngô Quyền ở hai phía lối vào cổng.
  { id: "dan_cong_dong_1", name: "Chị Hương", role: "Cư dân Đông Hồ", x: 466.48, y: 235.76, facing: -0.3, look: 0 },
  { id: "dan_cong_dong_3", name: "Bạn Mai Anh", role: "Dạo phố Ngô Quyền", x: 477.55, y: 198.59, facing: -0.31, look: 2, patrol: [-1.06, 3.34] },
  // Bờ Đông Hồ Gươm và các công trình ven hồ.
  { id: "dan_cong_dong_2", name: "Anh Khoa", role: "Chạy bộ ven hồ", x: 212, y: 256, facing: -1.5, look: 3 },
  { id: "dan_buu_dien_km0", name: "Chú Bình", role: "Khách gửi thư tại Bưu điện", x: 264, y: 182, facing: 1.7, look: 1, patrol: [0, 4] },
  { id: "dan_vuon_hoa_ly_thai_to", name: "Cô Hương", role: "Dạo Vườn hoa Lý Thái Tổ", x: 373, y: 108, facing: -2.8, look: 2, patrol: [4, 0] },
  { id: "dan_trang_tien_plaza", name: "Bạn An", role: "Khách dạo phố Tràng Tiền", x: 245, y: 321, facing: 0.4, look: 0, patrol: [4, 0] },
  // Công viên & Quảng trường Bờ Nam
  { id: "dan_cong_vien_1", name: "Bác Sơn", role: "Ngồi ghế đá", x: 136, y: 245, facing: 0.6, look: 1 },
  { id: "dan_cong_vien_2", name: "Bạn Nam", role: "Khách vãn cảnh", x: 98, y: 250, facing: -0.5, look: 3 },
  // Khu Cổng Nam (vỉa hè)
  { id: "dan_cong_nam_1", name: "Cô Trang", role: "Cư dân phố Nam", x: -144.73, y: 331.17, facing: -1.87, look: 2 },
  { id: "dan_hang_trong_3", name: "Chị Lan", role: "Đi chợ sáng", x: -171.47, y: 336.61, facing: -1.87, look: 2, patrol: [-3.35, -1.02] },
];
