// Cảnh trong nhà (showroom…): toạ độ riêng của phòng, gốc góc trong-trái, x sang phải, y hướng ra cửa (= +z trong 3D).
// Realtime coi mỗi phòng là 1 vùng "in:<mã>"; presence vẫn ghi chỗ cửa ngoài phố để API kiểm "đứng gần" như cũ.
import type { MinigameCode } from "./minigame";
import { DRIVING_GROUND, DRIVING_LICENSE, DRIVING_LOBBY_WALLS, DRIVING_CHECK_IN, DRIVING_PRECINCTS, DRIVING_YARDS, DRIVING_LEGACY, drivingBIslandBlocks, drivingRampBlocks, DRIVING_FORMER_B, DRIVING_FORMER_B_ISLANDS, drivingCoursePrecinct, drivingFences, LICENSE_CENTER_POI } from "./driving-exam";
import { HANOI_VEHICLE_FOOTPRINTS } from "./hanoi-vehicle-collision";
import { DRIVING_LOBBY_FURNITURE, waitingBenchSolid, YARD_BENCHES } from "./driving-ground-layout";
import { HANG_HANH, HANG_HANH_NAME, HANG_HANH_SIZE, hangHanhPoint, hangHanhSolids } from "./hang-hanh";
import { findVault, PLAYER_COLLISION_RADIUS, type VaultObstacle } from "./player-vault";
import type { PetSpecies } from "./pets";
import { NPCS, POIS, POI_SERVICE, type Point, type Rect, type VehicleCode } from "./world";

export interface InteriorSlot {
  /** Mã mẫu xe (VEHICLES). */
  car: string;
  x: number;
  y: number;
  /** Góc quay quanh trục đứng (rad); 0 = đầu xe hướng ra cửa. */
  yaw: number;
  /** Bục xoay có đèn riêng (xe Cao cấp/Huyền thoại). */
  spin?: boolean;
  /** Bảng chuyển sang cạnh bên để chừa lối giữa hai bục. */
  sideStand?: boolean;
}

export interface InteriorZoneDef {
  name: string;
  /** Khung khu (thảm sàn + biển treo). */
  x: number;
  y: number;
  w: number;
  d: number;
  color: string;
}

interface InteriorBase {
  /** POI ngoài phố có cửa vào phòng này. */
  poi: string;
  name: string;
  w: number;
  d: number;
  /** Chỗ đứng khi vừa vào (sát cửa, quay vào trong). */
  spawn: Point;
  /** Vùng cửa ra: đứng trong bán kính r là ra phố. */
  door: Point & { r: number };
  /** Quầy lễ tân (NPC đứng sau): đứng gần bấm E mở bảng dịch vụ của POI. */
  counter: Point;
  /** Ảnh nền màn chờ khi vào khu vực này (đặt trong apps/web/public/images/). */
  loadingBg?: string;
  zones: InteriorZoneDef[];
  /** Vật cản (bục xe, bàn, quầy, sofa) để đi không xuyên. */
  solids: Rect[];
}

export interface ShowroomDef extends InteriorBase {
  kind: "showroom";
  /** Sân khấu xe Cao cấp ở cuối phòng (cao hơn sàn, không bước lên). */
  stage: Rect;
  slots: InteriorSlot[];
  sofas: Point[];
  table: Rect;
  plants: Point[];
}

export const SHOWROOM_FOOTPRINT = {
  platform: { w: 3, h: 5.4 },
  stand: { w: 1.35, h: 0.44 },
  rotatingRadius: 2.8,
  heroRadius: 3.13,
  plantRadius: 0.38,
  sofa: { w: 3.6, h: 1 },
};

export function showroomStand(slot: InteriorSlot, onStage: boolean) {
  const hero = slot.spin && !onStage;
  return slot.sideStand
    ? { x: 2.6, y: 1.65 }
    : { x: hero ? 2.45 : onStage ? 1.55 : 0, y: onStage ? 3.65 : 3.3 };
}

/** Bàn chơi trong Cung Giải Trí: đứng gần bấm E mở sảnh với trò của bàn chọn sẵn. */
export interface GameTable {
  game: MinigameCode;
  x: number;
  y: number;
  /** board: bàn vuông 2 ghế · round: bàn tròn nỉ 4 ghế · big: bàn Tỷ Phú 6 ghế */
  kind: "board" | "round" | "big";
}

export interface GameHallDef extends InteriorBase {
  kind: "game_hall";
  /** Bàn 3D, chỉ số trong mảng = slot của bàn minigame gắn chỗ. */
  tables: GameTable[];
  /** Sức chứa mỗi tầng; đầy thì người sau lên tầng khác giống hệt (đỡ vẽ quá nhiều nhân vật). */
  roomCapacity: number;
  /** Số tầng (khớp nhà nhìn ngoài phố); mọi tầng đầy thì báo kín chỗ. */
  floors: number;
  /** Cầu thang nối tiếp dọc tường: stairs[k] đi từ tầng k+1 lên tầng k+2 (tầng trên thấy nó là lỗ thang xuống). */
  stairs: Flight[];
}

/**
 * Một đoạn thang sát tường chạy dọc trục `axis`: chân thang `from` ở tầng dưới, đầu thang `to` cao hơn `rise` m (là sàn
 * tầng trên); bề ngang c0..c1 theo trục còn lại, `rail` là mép ngoài có lan can (mép kia là tường).
 */
export interface Flight {
  axis: "x" | "y";
  from: number;
  to: number;
  c0: number;
  c1: number;
  rail: number;
  rise: number;
}

/** Hình chữ nhật theo (dọc, ngang) của thang đổi ra toạ độ phòng. */
export function flightRect(f: Flight, a0: number, a1: number, b0: number, b1: number): Rect {
  const [lo, hi] = [Math.min(a0, a1), Math.max(a0, a1)];
  const [clo, chi] = [Math.min(b0, b1), Math.max(b0, b1)];
  return f.axis === "x" ? { x: lo, y: clo, w: hi - lo, h: chi - clo } : { x: clo, y: lo, w: chi - clo, h: hi - lo };
}

interface StreetDistrictDef extends InteriorBase {
  kind: "street_district";
}

export const NPC_SHOP_FIXTURE = {
  PET_PLAYGROUND: "pet_playground",
  EXAM_TABLE: "exam_table",
  PET_FOOD: "pet_food",
  MANNEQUINS: "mannequins",
  FABRIC: "fabric",
  FITTING_MIRROR: "fitting_mirror",
  STYLING_STATION: "styling_station",
  WASH_STATION: "wash_station",
  COSMETICS: "cosmetics",
  SOFA: "sofa",
  MARKET_STALL: "market_stall",
} as const;

export const MARKET_STOCK = {
  PRODUCE: "produce",
  FABRIC: "fabric",
  POTTERY: "pottery",
  BASKETS: "baskets",
} as const;

export interface NpcShopFixture extends Rect {
  kind: (typeof NPC_SHOP_FIXTURE)[keyof typeof NPC_SHOP_FIXTURE];
  stock?: (typeof MARKET_STOCK)[keyof typeof MARKET_STOCK];
}

interface NpcShopLayout {
  w: number;
  d: number;
  desk: Rect;
  fixtures: NpcShopFixture[];
  loadingBg?: string;
  pets?: readonly PetSpecies[];
  counterLabel?: string;
}

type ShopService = typeof POI_SERVICE.VET | typeof POI_SERVICE.TAILOR | typeof POI_SERVICE.SALON | typeof POI_SERVICE.MARKET;

export interface NpcShopDef extends InteriorBase, NpcShopLayout {
  kind: "npc_shop";
  service: ShopService;
  npc?: string;
  counterLabel: string;
}

export type InteriorDef = ShowroomDef | GameHallDef | StreetDistrictDef | NpcShopDef
  | (InteriorBase & { kind: typeof DRIVING_GROUND.kind; bounds: Rect; yard?: keyof typeof DRIVING_YARDS });

function npcShop(service: ShopService, layout: NpcShopLayout): NpcShopDef {
  const poi = POIS.find((p) => p.services?.includes(service));
  if (!poi) throw new Error(`Missing POI for interior service: ${service}`);
  const { w, d, desk, fixtures } = layout;
  const market = service === POI_SERVICE.MARKET;
  return {
    ...layout,
    kind: "npc_shop",
    service,
    poi: poi.code,
    name: poi.name,
    npc: poi.npc,
    counterLabel: layout.counterLabel ?? NPCS.find((npc) => npc.code === poi.npc)?.name ?? "Lễ tân",
    // Đứng đủ xa tường cửa để camera lùi được, nhân vật không choán màn hình dọc.
    spawn: { x: w / 2, y: d - 3.6 },
    door: { x: w / 2, y: d - 0.5, r: market ? 2.15 : 1.1 },
    counter: { x: desk.x + desk.w / 2, y: desk.y + desk.h / 2 },
    zones: [],
    solids: [desk, ...fixtures],
  };
}

const VET_ROOM = npcShop(POI_SERVICE.VET, {
  loadingBg: "/images/vet-clinic-loading-bg.webp",
  w: 20,
  d: 16,
  desk: { x: 1.6, y: 10.9, w: 4.2, h: 1.2 },
  pets: ["shiba", "tabby_cat", "corgi", "white_rabbit"],
  fixtures: [
    { kind: NPC_SHOP_FIXTURE.PET_PLAYGROUND, x: 9, y: 2, w: 8.8, h: 4.8 },
    { kind: NPC_SHOP_FIXTURE.EXAM_TABLE, x: 2.2, y: 4.1, w: 2.8, h: 1.5 },
    { kind: NPC_SHOP_FIXTURE.PET_FOOD, x: 1.4, y: 0.4, w: 4.6, h: 0.9 },
    { kind: NPC_SHOP_FIXTURE.SOFA, x: 15, y: 12, w: 3.6, h: 1.15 },
  ],
});

const TAILOR_ROOM = npcShop(POI_SERVICE.TAILOR, {
  loadingBg: "/images/tailor-shop-loading-bg.webp",
  w: 18,
  d: 14,
  desk: { x: 1.5, y: 8.9, w: 4, h: 1.2 },
  fixtures: [
    { kind: NPC_SHOP_FIXTURE.MANNEQUINS, x: 7.4, y: 2.2, w: 5.6, h: 2.8 },
    { kind: NPC_SHOP_FIXTURE.FABRIC, x: 1.4, y: 0.4, w: 4.5, h: 0.9 },
    { kind: NPC_SHOP_FIXTURE.FITTING_MIRROR, x: 14.6, y: 1.7, w: 2.3, h: 0.65 },
    { kind: NPC_SHOP_FIXTURE.SOFA, x: 13.4, y: 10.5, w: 3.5, h: 1.15 },
  ],
});

const SALON_ROOM = npcShop(POI_SERVICE.SALON, {
  loadingBg: "/images/hair-salon-loading-bg.webp",
  w: 16,
  d: 12,
  desk: { x: 1.4, y: 7.2, w: 3.6, h: 1.2 },
  counterLabel: "Chị Ngân",
  fixtures: [
    ...[1.4, 4, 6.6].map((x): NpcShopFixture => (
      { kind: NPC_SHOP_FIXTURE.STYLING_STATION, x, y: 1.1, w: 1.95, h: 2.25 }
    )),
    ...[10.2, 12.8].map((x): NpcShopFixture => (
      { kind: NPC_SHOP_FIXTURE.WASH_STATION, x, y: 2.7, w: 1.75, h: 2.55 }
    )),
    { kind: NPC_SHOP_FIXTURE.COSMETICS, x: 10, y: 0.4, w: 4.5, h: 0.9 },
    { kind: NPC_SHOP_FIXTURE.SOFA, x: 11.3, y: 8.8, w: 3.5, h: 1.15 },
  ],
});

const MARKET_ROOM = npcShop(POI_SERVICE.MARKET, {
  loadingBg: "/images/flea-market-loading-bg.webp",
  w: 24,
  d: 21,
  desk: { x: 3.9, y: 17.5, w: 4.8, h: 1.2 },
  fixtures: [4.2, 15].flatMap((x) =>
    [MARKET_STOCK.PRODUCE, MARKET_STOCK.FABRIC, MARKET_STOCK.POTTERY, MARKET_STOCK.BASKETS]
      .map((stock, row) => ({
        kind: NPC_SHOP_FIXTURE.MARKET_STALL,
        stock,
        x,
        y: 2 + row * 3.75,
        w: 4.8,
        h: 2.6,
      })),
  ),
});

const LEGEND = 7;
const SLOTS: InteriorSlot[] = [
  // Sân khấu Cao cấp cuối phòng. Coupe lệch trục cửa để không che dáng xe cổ.
  { car: "supercar_ev", x: 19.2, y: 5.5, yaw: 0, spin: true },
  { car: "sport", x: 13, y: 5.5, yaw: 0, spin: true },
  { car: "coupe", x: 25.3, y: 5.5, yaw: 0, spin: true },
  { car: "supercar", x: 31, y: 5.5, yaw: 0, spin: true },
  // Huyền thoại giữa phòng dưới đèn rọi
  { car: "classic", x: 22, y: 16, yaw: 0, spin: true },
  // Phổ thông bên trái, xe chéo nhìn ra lối đi
  { car: "car", x: 6.5, y: 15.1, yaw: 0.6 },
  { car: "jeep", x: 4.8, y: 22.4, yaw: 0.6 },
  { car: "muscle", x: 10.8, y: 22.4, yaw: 0.6 },
  // Sang trọng bên phải
  { car: "fullsize_suv", x: 16.8, y: 22.4, yaw: 0.6 },
  { car: "suv", x: 38.2, y: 14.6, yaw: 0, sideStand: true },
  { car: "sedan_ev", x: 38.2, y: 21.9, yaw: 0, sideStand: true },
];
const W = 44;
const D = 30;
const COUNTER = { x: 8, y: 28.35 };
const STAGE = { x: 7, y: 1, w: 30, h: 9 };
const SOFAS = [{ x: 34.3, y: 26.9 }, { x: 39.8, y: 26.9 }];
const TABLE = { x: 36.15, y: 28.1, w: 1.8, h: 1 };
const PLANTS = [
  { x: 2, y: 28.5 }, { x: 42, y: 28.5 }, { x: 17.5, y: 28.5 },
  { x: 26.5, y: 28.5 }, { x: 2, y: 11 }, { x: 42, y: 11 },
];

// Cung Giải Trí 40 × 30 m: Phòng Cờ trái, Sòng Bài phải, Sảnh Tỷ Phú giữa cuối, 2 góc trò vui hai bên.
// Trò bài đông (Tiến Lên, Tá Lả, Sâm) và Bầu Cua có 2 bàn mỗi phòng. Chỉ thêm bàn vào cuối mảng để slot cũ không đổi.
const HALL_TABLES: GameTable[] = [
  { game: "cotuong", x: 4.5, y: 14.5, kind: "board" },
  { game: "covua", x: 10.5, y: 14.5, kind: "board" },
  { game: "cothu", x: 4.5, y: 20.5, kind: "board" },
  { game: "caro", x: 10.5, y: 20.5, kind: "board" },
  { game: "tienlen", x: 28.5, y: 14.5, kind: "round" },
  { game: "tala", x: 35, y: 14.5, kind: "round" },
  { game: "sam", x: 28.5, y: 20.5, kind: "round" },
  { game: "typhu", x: 20, y: 5.5, kind: "big" },
  { game: "cangua", x: 4.5, y: 5, kind: "board" },
  { game: "oanquan", x: 9.5, y: 5, kind: "board" },
  { game: "bantau", x: 30.5, y: 5, kind: "board" },
  { game: "baucua", x: 35.5, y: 5, kind: "round" },
  { game: "tienlen", x: 35, y: 20.5, kind: "round" },
  // giữa sảnh, chừa lối 2 m ở x=20 từ cửa lên Sảnh Tỷ Phú
  { game: "tala", x: 17, y: 14.5, kind: "round" },
  { game: "sam", x: 23, y: 14.5, kind: "round" },
  { game: "baucua", x: 23, y: 20.5, kind: "round" },
];
// nửa cạnh vật cản tính cả ghế quanh bàn
const TABLE_R = { board: 1.6, round: 2, big: 3.2 } as const;
const HALL_COUNTER = { x: 8, y: 27 };
const HALL_SOFAS: Rect[] = [
  { x: 25.5, y: 26.5, w: 3.6, h: 1 },
  { x: 30, y: 26.5, w: 3.6, h: 1 },
];
/** Dây nhung chắn trước Sảnh Tỷ Phú (xoay 90° nên rộng 1,6 m theo X, sâu 0,32 m theo Z) và 4 chậu cọ góc phòng. */
export const HALL_VELVET_ROPE_XS = [14.6, 16.2, 22.2, 23.8] as const;
export const HALL_VELVET_ROPE_Y = 10.6;
export const HALL_PALMS: readonly (readonly [number, number])[] = [
  [2, 28.5],
  [16, 28.5],
  [2, 10.5],
  [38, 10.5],
];
const HALL_VELVET_ROPES: Rect[] = HALL_VELVET_ROPE_XS.map((x) => ({
  x: x - 0.8,
  y: HALL_VELVET_ROPE_Y - 0.16,
  w: 1.6,
  h: 0.32,
}));
const HALL_PALM_SOLIDS: Rect[] = HALL_PALMS.map(([x, y]) => ({
  x: x - 0.38,
  y: y - 0.38,
  w: 0.76,
  h: 0.76,
}));
// Cầu thang dựa tường phải, chân thang ở góc cạnh cửa (vào cửa là thấy): đoạn 1 lên tầng 2 (y 28 → 22.5), tới tầng 2
// là chiếu nghỉ phẳng 2 m (y 22.5 → 20.5, ngỏ phía trong phòng để bước vào) rồi đoạn 2 lên tầng 3 (y 20.5 → 13)
const HALL_STAIRS: Flight[] = [
  { axis: "y", from: 28, to: 22.5, c0: 38.2, c1: 40, rail: 38.2, rise: 3.5 },
  { axis: "y", from: 20.5, to: 13, c0: 38.2, c1: 40, rail: 38.2, rise: 3.5 },
];
// chừa chân thang lên rộng chừng này để bước vào cả từ bên hông
const STAIR_GAP = 0.4;
const STAIR_LANDING_DEPTH = 2.7;
const STAIR_LANDING_TRANSITION = 1.9;

const DRIVING_LOADING_BG = "/images/driving-loading-bg.webp";

export const INTERIORS: Record<string, InteriorDef> = {
  [DRIVING_GROUND.code]: {
    ...DRIVING_GROUND,
    loadingBg: DRIVING_LOADING_BG,
    poi: LICENSE_CENTER_POI.code,
    spawn: DRIVING_GROUND.arrival,
    bounds: DRIVING_PRECINCTS.reception,
    counter: DRIVING_CHECK_IN,
    zones: [],
    solids: [...DRIVING_LOBBY_WALLS, ...DRIVING_LOBBY_FURNITURE, ...drivingFences(DRIVING_PRECINCTS.reception)],
  },
  [DRIVING_LEGACY.code]: {
    ...DRIVING_GROUND,
    ...DRIVING_LEGACY,
    loadingBg: DRIVING_LOADING_BG,
    poi: LICENSE_CENTER_POI.code,
    spawn: DRIVING_LEGACY.door,
    counter: DRIVING_LEGACY.door,
    zones: [],
    solids: [],
  },
  [DRIVING_FORMER_B.code]: {
    ...DRIVING_GROUND,
    ...DRIVING_FORMER_B,
    loadingBg: DRIVING_LOADING_BG,
    yard: DRIVING_LICENSE.B,
    bounds: DRIVING_PRECINCTS.B,
    poi: LICENSE_CENTER_POI.code,
    counter: DRIVING_FORMER_B.spawn,
    zones: [],
    solids: [...drivingFences(DRIVING_PRECINCTS.B), ...DRIVING_FORMER_B_ISLANDS, ...YARD_BENCHES.B.map(waitingBenchSolid)],
  },
  ...Object.fromEntries(Object.values(DRIVING_LICENSE).map((license) => {
    const yard = DRIVING_YARDS[license];
    const bounds = DRIVING_PRECINCTS[license];
    const def: InteriorDef = {
      ...DRIVING_GROUND, ...yard, yard: license, bounds,
      loadingBg: DRIVING_LOADING_BG,
      poi: LICENSE_CENTER_POI.code, counter: yard.spawn, zones: [],
      solids: [...drivingFences(bounds), ...YARD_BENCHES[license].map(waitingBenchSolid)],
    };
    return [yard.code, def];
  })),
  [HANG_HANH]: {
    kind: "street_district",
    loadingBg: "/images/city-loading-bg.webp",
    poi: HANG_HANH,
    name: HANG_HANH_NAME,
    ...HANG_HANH_SIZE,
    spawn: hangHanhPoint(0, -54),
    door: { ...hangHanhPoint(0, -56), r: 1.4 },
    counter: hangHanhPoint(0, -56),
    zones: [],
    solids: hangHanhSolids(),
  },
  showroom_oto: {
    kind: "showroom",
    poi: "showroom_oto",
    name: "Showroom Ô Tô Anh Khoa",
    w: W,
    d: D,
    spawn: { x: 22, y: 26.4 },
    door: { x: 22, y: 29.5, r: 1.1 },
    counter: COUNTER,
    loadingBg: "/images/showroom-loading-bg.webp",
    stage: STAGE,
    zones: [
      { name: "Thể thao", x: STAGE.x, y: STAGE.y, w: STAGE.w, d: STAGE.h, color: "#2a2d33" },
      { name: "Phổ thông", x: 2, y: 11, w: 9, d: 6, color: "#d8cfc0" },
      { name: "Tầm trung", x: 1.5, y: 19.65, w: 18.5, d: 5.5, color: "#d8cfc0" },
      { name: "Huyền thoại", x: 18.5, y: 12.5, w: LEGEND, d: LEGEND, color: "#7a1f24" },
      { name: "Hạng sang", x: 32, y: 11, w: 10.5, d: 13.5, color: "#c9b48a" },
    ],
    slots: SLOTS,
    sofas: SOFAS,
    table: TABLE,
    plants: PLANTS,
    solids: [
      STAGE,
      { x: COUNTER.x - 2.55, y: COUNTER.y - 0.65, w: 5.1, h: 1.3 },
      ...SOFAS.map(({ x, y }) => {
        const { w, h } = SHOWROOM_FOOTPRINT.sofa;
        return { x: x - w / 2, y: y - h / 2, w, h };
      }),
      TABLE,
    ],
  },
  khu_tro_choi: {
    kind: "game_hall",
    poi: "khu_tro_choi",
    name: "Cung Giải Trí",
    w: 40,
    d: 30,
    spawn: { x: 20, y: 26.4 },
    door: { x: 20, y: 29.5, r: 1.1 },
    counter: HALL_COUNTER,
    loadingBg: "/images/game-hall-loading-bg.webp",
    zones: [
      { name: "Góc Gia Đình", x: 1.5, y: 1.5, w: 11.5, d: 8, color: "#e7c98f" },
      { name: "Sảnh Tỷ Phú", x: 14, y: 1, w: 12, d: 9.5, color: "#7a1f24" },
      { name: "Góc Vui", x: 27, y: 1.5, w: 11.5, d: 8, color: "#3f6fa0" },
      { name: "Phòng Cờ", x: 1.5, y: 11.5, w: 13, d: 12.5, color: "#8a5a34" },
      { name: "Sòng Bài", x: 25.5, y: 11.5, w: 12.2, d: 12.5, color: "#1f5a3c" },
    ],
    tables: HALL_TABLES,
    roomCapacity: 40,
    floors: 3,
    stairs: HALL_STAIRS,
    solids: [
      ...HALL_TABLES.map((t) => {
        const r = TABLE_R[t.kind];
        return { x: t.x - r, y: t.y - r, w: r * 2, h: r * 2 };
      }),
      { x: HALL_COUNTER.x - 2.5, y: HALL_COUNTER.y - 0.6, w: 5, h: 1.2 },
      // góc chờ 2 sofa, dây nhung chắn Sảnh Tỷ Phú và 4 chậu cọ góc phòng
      ...HALL_SOFAS,
      ...HALL_VELVET_ROPES,
      ...HALL_PALM_SOLIDS,
    ],
  },
  [VET_ROOM.poi]: VET_ROOM,
  [TAILOR_ROOM.poi]: TAILOR_ROOM,
  [SALON_ROOM.poi]: SALON_ROOM,
  [MARKET_ROOM.poi]: MARKET_ROOM,
};

// Tầng 1 giữ mã "in:<mã>" như cũ; tầng n ≥ 2 là "in:<mã>#n"
export const interiorZone = (code: string, room = 1) => (room > 1 ? `in:${code}#${room}` : `in:${code}`);
export const drivingGroundZone = (playerId: string, code: string = DRIVING_LEGACY.code) =>
  `${interiorZone(code)}@${playerId}`;
export const isDrivingInterior = (code?: string | null) =>
  !!code && INTERIORS[code]?.kind === DRIVING_GROUND.kind;
export function interiorOfZone(zoneId: string | null | undefined): { code: string; room: number } | null {
  const privateRoom = zoneId?.match(/^in:([a-z0-9_]+)@[^:]+$/);
  if (privateRoom && isDrivingInterior(privateRoom[1]))
    return { code: privateRoom[1]!, room: 1 };
  // khớp nguyên mã vùng, không nhận phòng con AOI "in:<mã>:cx:cy"
  const m = zoneId?.match(/^in:([a-z0-9_]+)(?:#(\d+))?$/);
  return m ? { code: m[1]!, room: m[2] ? Number(m[2]) : 1 } : null;
}

/** Thang lên và lỗ thang xuống có ở tầng `room`. */
export function floorFlights(def: GameHallDef, room: number) {
  return { up: room < def.floors ? def.stairs[room - 1] : undefined, down: room > 1 ? def.stairs[room - 2] : undefined };
}

/** Điểm giữa bề ngang thang ở phần dọc t (0 = chân, 1 = đầu). */
export function flightPoint(f: Flight, t: number): Point {
  const a = f.from + (f.to - f.from) * t, c = (f.c0 + f.c1) / 2;
  return f.axis === "x" ? { x: a, y: c } : { x: c, y: a };
}

/** Chỗ đứng khi lên là qua ngưỡng chiếu tới, cùng cao độ với sàn tầng trên. */
export function floorArrival(def: GameHallDef, from: number, to: number): Point {
  if (to < from) return flightPoint(def.stairs[to - 1]!, 0);
  const f = def.stairs[to - 2]!;
  const length = Math.abs(f.to - f.from);
  return flightPoint(f, 1 + STAIR_LANDING_TRANSITION / length);
}

/** Vật cản cầu thang riêng từng tầng: lan can mép ngoài (chừa đầu ngang sàn) và tường chắn đầu cao / đáy lỗ thang. */
export function stairSolids(def: GameHallDef, room: number): Rect[] {
  const { up, down } = floorFlights(def, room);
  const out: Rect[] = [];
  const rail = (f: Flight, a0: number, a1: number) => out.push(flightRect(f, a0, a1, f.rail, f.rail + (f.rail === f.c0 ? -0.2 : 0.2)));
  const end = (f: Flight, at: number, dir: number) => out.push(flightRect(f, at, at + dir * 1.4, f.c0 - 0.2, f.c1));
  if (up) {
    const s = Math.sign(up.to - up.from);
    const landingEnd = up.to + s * STAIR_LANDING_DEPTH;
    rail(up, up.from + s * STAIR_GAP, landingEnd);
    end(up, landingEnd, s);
  }
  if (down) {
    const s = Math.sign(down.to - down.from);
    rail(down, down.from, down.to);
    end(down, down.from, -s);
  }
  return out;
}

/** Thân người bán kính r đứng được ở p: trong phòng (chừa tường) và không chạm vật cản (cả cầu thang của tầng `room`). */
export function interiorWalkable(code: string, p: Point, r = 0.3, room = 1): boolean {
  const def = INTERIORS[code];
  if (!def) return false;
  const { x, y, w, h } = def.kind === DRIVING_GROUND.kind
    ? def.bounds
    : { x: 0, y: 0, w: def.w, h: def.d };
  if (p.x < x + r || p.y < y + r || p.x > x + w - r || p.y > y + h - r) return false;
  if (code === DRIVING_YARDS.B.code && drivingBIslandBlocks(p, r)) return false;
  if (def.kind === "showroom") return showroomWalkable(def, p, r);
  const solids = def.kind === "game_hall" ? [...def.solids, ...stairSolids(def, room)] : def.solids;
  return !solids.some((s) => p.x > s.x - r && p.x < s.x + s.w + r && p.y > s.y - r && p.y < s.y + s.h + r);
}

export function drivingGroundWalkable(p: Point, vehicle: VehicleCode, code?: string): boolean {
  const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[vehicle]!;
  const yard = drivingCoursePrecinct(p);
  const room = code ?? (yard ? DRIVING_YARDS[yard].code : DRIVING_LEGACY.code);
  const r = Math.hypot(half, Math.max(rear, front));
  return !(room === DRIVING_YARDS.B.code && drivingRampBlocks(p, r)) && interiorWalkable(room, p, r);
}

function showroomWalkable(def: ShowroomDef, p: Point, r: number): boolean {
  const { platform, stand, plantRadius, rotatingRadius, heroRadius } = SHOWROOM_FOOTPRINT;
  const touchesBox = (x: number, y: number, w: number, h: number) => {
    const dx = Math.max(0, Math.abs(x) - w / 2);
    const dy = Math.max(0, Math.abs(y) - h / 2);
    return Math.hypot(dx, dy) < r || (Math.abs(x) < w / 2 && Math.abs(y) < h / 2);
  };
  if (def.solids.some(({ x, y, w, h }) => touchesBox(p.x - x - w / 2, p.y - y - h / 2, w, h)))
    return false;
  if (def.plants.some(({ x, y }) => Math.hypot(p.x - x, p.y - y) < plantRadius + r))
    return false;
  return !def.slots.some((slot) => {
    const x = p.x - slot.x;
    const y = p.y - slot.y;
    const yaw = slot.spin ? 0 : slot.yaw;
    const localX = x * Math.cos(yaw) - y * Math.sin(yaw);
    const localY = x * Math.sin(yaw) + y * Math.cos(yaw);
    const onStage = slot.y < def.stage.y + def.stage.h;
    const board = showroomStand(slot, onStage);
    if (touchesBox(localX - board.x, localY - board.y, stand.w, stand.h)) return true;
    if (slot.spin) {
      const radius = onStage ? rotatingRadius : heroRadius;
      return Math.hypot(x, y) < radius + r;
    }
    return touchesBox(localX, localY, platform.w, platform.h);
  });
}

/** Phần đã đi trên thang (0 ở chân → 1 ở đầu); null = không đứng trên thang. */
export function onFlight(f: Flight, p: Point): number | null {
  const [a, c] = f.axis === "x" ? [p.x, p.y] : [p.y, p.x];
  if (c < f.c0 || c > f.c1) return null;
  const t = (a - f.from) / (f.to - f.from);
  return t >= 0 && t <= 1 ? t : null;
}

function landingDistance(f: Flight, p: Point): number | null {
  const [a, c] = f.axis === "x" ? [p.x, p.y] : [p.y, p.x];
  const distance = (a - f.to) * Math.sign(f.to - f.from);
  return c >= f.c0 && c <= f.c1 && distance >= 0 && distance <= STAIR_LANDING_DEPTH ? distance : null;
}

export function hallStairDirection(def: GameHallDef, room: number, p: Point): -1 | 0 | 1 {
  const { up, down } = floorFlights(def, room);
  const landing = up ? landingDistance(up, p) : null;
  if (landing !== null && landing >= STAIR_LANDING_TRANSITION - 0.0001) return 1;
  const descent = down ? onFlight(down, p) : null;
  return descent !== null && descent < 0.08 ? -1 : 0;
}

/** Độ cao sàn ở tầng `room`: lên thang cao dần tới +rise, lỗ thang xuống sâu dần từ 0 (đầu) tới -rise (chân); còn lại 0. */
export function hallFloorHeight(def: GameHallDef, room: number, p: Point): number {
  const { up, down } = floorFlights(def, room);
  const tu = up ? onFlight(up, p) : null;
  if (tu !== null) return tu * up!.rise;
  if (up && landingDistance(up, p) !== null) return up.rise;
  const td = down ? onFlight(down, p) : null;
  return td !== null ? -(1 - td) * down!.rise : 0;
}

export const nearInteriorDoor = (code: string, p: Point) => {
  const d = INTERIORS[code]?.door;
  return !!d && Math.hypot(p.x - d.x, p.y - d.y) <= d.r;
};

interface InteriorVaultRect extends VaultObstacle {
  rect: Rect;
}

const rectOutline = ({ x, y, w, h }: Rect): Point[] => [
  { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y },
];
const hitsRect = (p: Point, s: Rect, r: number) =>
  p.x > s.x - r && p.x < s.x + s.w + r && p.y > s.y - r && p.y < s.y + s.h + r;

const NPC_VAULT_HEIGHT: Partial<Record<NpcShopFixture["kind"], number>> = {
  [NPC_SHOP_FIXTURE.SOFA]: 0.9,
  [NPC_SHOP_FIXTURE.EXAM_TABLE]: 1.1,
  [NPC_SHOP_FIXTURE.PET_PLAYGROUND]: 0.8,
};

/** Tìm đường nhảy/lộn nhào qua đồ thấp (sofa, bàn, dây nhung…) trong phòng; trường thi và tường/quầy cao luôn chặn. */
export function findInteriorVault(code: string, from: Point, forward: Point, room = 1) {
  const def = INTERIORS[code];
  if (!def || def.kind === DRIVING_GROUND.kind || def.kind === "street_district") return null;
  const r = PLAYER_COLLISION_RADIUS;
  const inBounds = (p: Point) => p.x >= r && p.y >= r && p.x <= def.w - r && p.y <= def.d - r;
  const asVault = (rect: Rect, height: number): InteriorVaultRect => ({ rect, height, outline: rectOutline(rect) });

  if (def.kind === "showroom") {
    const { platform, stand, plantRadius, rotatingRadius, heroRadius } = SHOWROOM_FOOTPRINT;
    const touchesBox = (x: number, y: number, w: number, h: number) => {
      const dx = Math.max(0, Math.abs(x) - w / 2);
      const dy = Math.max(0, Math.abs(y) - h / 2);
      return Math.hypot(dx, dy) < r || (Math.abs(x) < w / 2 && Math.abs(y) < h / 2);
    };
    const low: InteriorVaultRect[] = [
      ...def.sofas.map(({ x, y }) => {
        const { w, h } = SHOWROOM_FOOTPRINT.sofa;
        return asVault({ x: x - w / 2, y: y - h / 2, w, h }, 0.9);
      }),
      asVault(def.table, 0.5),
    ];
    const tall = def.solids.filter((s) => s === def.stage || s.y === COUNTER.y - 0.65);
    return findVault(from, forward, (p) => {
      if (!inBounds(p)) return false;
      if (tall.some(({ x, y, w, h }) => touchesBox(p.x - x - w / 2, p.y - y - h / 2, w, h))) return false;
      if (def.plants.some(({ x, y }) => Math.hypot(p.x - x, p.y - y) < plantRadius + r)) return false;
      for (const slot of def.slots) {
        const x = p.x - slot.x, y = p.y - slot.y;
        const yaw = slot.spin ? 0 : slot.yaw;
        const localX = x * Math.cos(yaw) - y * Math.sin(yaw);
        const localY = x * Math.sin(yaw) + y * Math.cos(yaw);
        const onStage = slot.y < def.stage.y + def.stage.h;
        const board = showroomStand(slot, onStage);
        if (touchesBox(localX - board.x, localY - board.y, stand.w, stand.h)) return false;
        if (slot.spin ? Math.hypot(x, y) < (onStage ? rotatingRadius : heroRadius) + r : touchesBox(localX, localY, platform.w, platform.h))
          return false;
      }
      const hits = low.filter(({ rect }) => touchesBox(p.x - rect.x - rect.w / 2, p.y - rect.y - rect.h / 2, rect.w, rect.h));
      return hits.length > 1 ? false : hits[0];
    });
  }

  let tall: Rect[];
  let low: InteriorVaultRect[];
  if (def.kind === "game_hall") {
    tall = [
      { x: HALL_COUNTER.x - 2.5, y: HALL_COUNTER.y - 0.6, w: 5, h: 1.2 },
      ...HALL_PALM_SOLIDS,
      ...stairSolids(def, room),
    ];
    low = [
      ...HALL_SOFAS.map((rect) => asVault(rect, 0.9)),
      ...HALL_VELVET_ROPES.map((rect) => asVault(rect, 0.95)),
      ...def.tables.map((t) => {
        const half = TABLE_R[t.kind];
        return asVault({ x: t.x - half, y: t.y - half, w: half * 2, h: half * 2 }, 0.78);
      }),
    ];
  } else {
    tall = [def.desk, ...def.fixtures.filter((f) => !(f.kind in NPC_VAULT_HEIGHT))];
    low = def.fixtures.flatMap((f) => {
      const h = NPC_VAULT_HEIGHT[f.kind];
      return h !== undefined ? [asVault(f, h)] : [];
    });
  }
  return findVault(from, forward, (p) => {
    if (!inBounds(p) || tall.some((s) => hitsRect(p, s, r))) return false;
    const hits = low.filter(({ rect }) => hitsRect(p, rect, r));
    return hits.length > 1 ? false : hits[0];
  });
}
