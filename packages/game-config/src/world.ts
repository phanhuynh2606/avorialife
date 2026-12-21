import { buildRoadNetwork, type CityRoad } from "./road-network";
import { FISHING_CONFIG } from "./fishing";
import { upgradedVehicle, type VehicleUpgradeLevels } from "./vehicle-upgrades";
// Bản đồ P1 theo Notion 28.6 (greybox, ADR-033). Đơn vị mét, gốc (0,0) góc trên-trái Z1, y hướng xuống.
// Z1 [0,300] · Z2 [300,600]; Đường Hoa Sữa là đoạn đại lộ x 240..360 nằm vắt 2 zone, đổi zone ở x = 300 (± zoneSwitchMargin).

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Point {
  x: number;
  y: number;
}

export type ZoneId = "z1_xom_cho" | "z2_ben_sen";

/** Loại xe = cách vẽ/ngồi/bánh xe (client) và luật hết nhiên liệu; một loại có nhiều mẫu (VEHICLES). */
export const VEHICLE_KINDS = ["bicycle", "ebike", "motorbike", "car"] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];
/** Mã mẫu xe (khóa của VEHICLES, lưu ở player_vehicles.kind / players.active_vehicle). */
export type VehicleCode = string;

export interface VehicleDef {
  readonly paintPercent?: number;
  readonly paintFloor?: number;
  readonly seats: number;
  readonly kind: VehicleKind;
  readonly name: string;
  /** Hạng hiển thị ở cửa hàng. */
  readonly tier: "basic" | "mid" | "luxury" | "premium" | "legend";
  readonly unlockLevel: number;
  /** 0 = tặng miễn phí khi đạt cấp mở khóa. */
  readonly priceXu: number;
  /** Giá Kim cương; null = không bán bằng Kim cương. */
  readonly priceGems: number | null;
  /** Tốc độ tối đa ngoài phố (m/s). */
  readonly speed: number;
  /** Nguồn năng lượng: none = đạp chân, không tốn gì. */
  readonly energy: "none" | "electric" | "petrol";
  /** Quãng đường (m) đi được khi đầy bình/pin. */
  readonly rangeM: number;
  /** Xe điện: số giây sạc từ cạn tới đầy (sạc một phần thì tính theo tỉ lệ). */
  readonly chargeSeconds?: number;
  /** POI bán xe này (đứng gần mới mua được). */
  readonly soldAt: "tiem_xe_dap" | "showroom_oto";
}

export type FuelKind = "electric" | "petrol";

/** Cây xăng / trạm sạc rải khắp phố; vị trí thật nằm trong serviceLots của bản đồ Hà Nội. */
export const FUEL_STATIONS: Record<string, FuelKind> = {
  cay_xang_1: "petrol",
  cay_xang_2: "petrol",
  cay_xang_3: "petrol",
  tram_sac_1: "electric",
  tram_sac_2: "electric",
  tram_sac_3: "electric",
};

export const FUEL_CONFIG = {
  // Giá nạp: số mét chạy được cho mỗi 1 Xu (điện rẻ hơn xăng)
  metersPerXu: { petrol: 125, electric: 200 },
  // Sạc nhanh: trả 1 Xu cho mỗi chừng này giây sạc còn lại để xong ngay
  fastChargeSecondsPerXu: 15,
  // Gom quãng đã chạy rồi mới ghi DB một lần
  flushEveryM: 50,
  // Bình còn dưới tỉ lệ này thì HUD nháy cảnh báo
  lowRatio: 0.15,
  // Cứu hộ khi cạn xăng/pin giữa phố: đủ chạy về trạm gần nhất, mỗi ngày miễn phí vài lần rồi tính Xu
  rescue: { fuelM: 1500, freePerDay: 1, priceXu: 30 },
} as const;

// Khoảng từ gốc tới đuôi và chiều cao theo bounding box GLB (m).
export const CAR_BOUNDS: Readonly<Record<VehicleCode, { rear: number; height: number }>> = {
  car: { rear: 2, height: 1.62 },
  jeep: { rear: 1.94, height: 1.95 },
  sedan_ev: { rear: 2.5, height: 1.43 },
  muscle: { rear: 2.23, height: 1.27 },
  fullsize_suv: { rear: 2.31, height: 1.73 },
  suv: { rear: 2.35, height: 1.96 },
  sport: { rear: 2.05, height: 1.17 },
  supercar: { rear: 2.25, height: 1.1 },
  supercar_ev: { rear: 2.36, height: 1.27 },
  coupe: { rear: 2.3, height: 1.27 },
  classic: { rear: 1.95, height: 1.29 },
};

export const CAR_CAMERA = {
  clearance: 3.5,
  distancePerHeight: 1.85,
  targetHeightRatio: 0.8,
  polar: 1.3,
  minZoom: 0.8,
  maxZoom: 1.6,
  maxDistance: 40, // Gồm cả khoảng nhìn trước tăng theo tốc độ và màn hình dọc.
} as const;

export const TIRE_EFFECTS = {
  capacity: 384,
  skidSpeed: 9, // m/s
  brakeDeceleration: 10, // m/s², cao hơn mức thả ga
  steering: 0.7,
  remoteTurnRate: 0.32, // rad/s
  dustSpeed: 0.7,
  sampleDistance: 0.35,
  maxGap: 2,
  puffInterval: 0.065,
  markSeconds: 4,
  puffSeconds: 0.72,
} as const;

/** Cảm giác lái (phía client): leo vỉa hè phải chạy chậm, trên vỉa hè bị giới hạn tốc độ, chạy nhanh đánh lái ít đi. */
export const RIDE_HANDLING = {
  drift: {
    startSpeed: 4, fullSpeed: 12, maxSlip: 0.72, yawRate: 0.82,
    markSlip: 0.12, markSpeed: 3,
    engage: 10, release: 7, slide: 5, recover: 3.8,
    straightDrag: 4, turnDrag: 0.48, turnScale: 3,
  },
  // nhanh hơn 6 km/h thì bó vỉa chặn xe lại như tường
  curbClimbSpeed: 6 / 3.6,
  // tối đa 10 km/h khi đang trên vỉa hè/sân trước cổng
  sidewalkSpeed: 10 / 3.6,
  // mặt nền cao hơn mức này (m) tính là vỉa hè (lòng đường 0,04 m, vỉa hè 0,22 m)
  raisedAbove: 0.12,
  // tốc độ quay đầu xe giảm theo 1 / (1 + (v / steerFalloffSpeed)²), v tính m/s
  steerFalloffSpeed: 9,
  // Vận tốc xoay trần (rad/s) trước khi giảm theo tốc độ.
  turnRate: { car: 1.85, twoWheels: 2.45 },
} as const;

// Giá/cấp/tốc độ chốt 2026-11-24 (Notion 27); Admin sửa qua config domain "vehicles". Hai mẫu siêu xe có tốc độ cao nhất.
// 4 mã đầu là mã cũ: giữ nguyên để xe người chơi đã mua không mất
export const VEHICLE_SHOP_POI = {
  CHU_BAY: "tiem_xe_dap",
  ANH_KHOA: "showroom_oto",
} as const;
const { CHU_BAY, ANH_KHOA } = VEHICLE_SHOP_POI;
export const LICENSE_CENTER_CODE = "trung_tam_sat_hach";
export const VEHICLES: Record<VehicleCode, VehicleDef> = {
  bicycle: { seats: 1, kind: "bicycle", tier: "basic", name: "Xe đạp", unlockLevel: 5, priceXu: 0, priceGems: null, speed: 6.5, energy: "none", rangeM: 0, soldAt: CHU_BAY },
  ebike: { seats: 1, kind: "ebike", tier: "mid", name: "Xe cub điện", unlockLevel: 10, priceXu: 5000, priceGems: 5, speed: 7.5, energy: "electric", rangeM: 3000, chargeSeconds: 90, soldAt: CHU_BAY },
  motorbike: { seats: 2, kind: "motorbike", tier: "luxury", name: "Xe cub cổ", unlockLevel: 12, priceXu: 20000, priceGems: 20, speed: 10, energy: "petrol", rangeM: 5000, soldAt: CHU_BAY },
  adventure: { seats: 2, kind: "motorbike", tier: "premium", name: "Xe phượt", unlockLevel: 20, priceXu: 50000, priceGems: 50, speed: 11, energy: "petrol", rangeM: 5500, soldAt: CHU_BAY },
  scooter_ev: { seats: 2, kind: "motorbike", tier: "premium", name: "Xe máy điện cao cấp", unlockLevel: 20, priceXu: 50000, priceGems: 50, speed: 13, energy: "electric", rangeM: 4000, chargeSeconds: 90, soldAt: CHU_BAY },
  // 21/12/2026: đồng bộ theo bảng xe Admin đang chạy (PO thấy ổn); Ô tô điện cao cấp hạ 19,4 → 16 bằng Siêu xe.
  car: { seats: 4, kind: "car", tier: "basic", name: "Ô tô Hatchback", unlockLevel: 25, priceXu: 60000, priceGems: 60, speed: 13, energy: "electric", rangeM: 4500, chargeSeconds: 180, soldAt: ANH_KHOA },
  jeep: { seats: 7, kind: "car", tier: "mid", name: "Xe Jeep", unlockLevel: 28, priceXu: 150000, priceGems: 150, speed: 13.5, energy: "petrol", rangeM: 6000, soldAt: ANH_KHOA },
  muscle: { seats: 2, kind: "car", tier: "mid", name: "Xe Muscle", unlockLevel: 30, priceXu: 200000, priceGems: 200, speed: 14, energy: "petrol", rangeM: 6500, soldAt: ANH_KHOA },
  fullsize_suv: { seats: 7, kind: "car", tier: "mid", name: "SUV cỡ lớn", unlockLevel: 30, priceXu: 230000, priceGems: 230, speed: 15, energy: "petrol", rangeM: 6800, soldAt: ANH_KHOA },
  sedan_ev: { seats: 4, kind: "car", tier: "luxury", name: "Sedan điện", unlockLevel: 33, priceXu: 300000, priceGems: 300, speed: 14.5, energy: "electric", rangeM: 5000, chargeSeconds: 180, soldAt: ANH_KHOA },
  suv: { seats: 7, kind: "car", tier: "luxury", name: "SUV vuông", unlockLevel: 35, priceXu: 400000, priceGems: 400, speed: 15, energy: "petrol", rangeM: 7000, soldAt: ANH_KHOA },
  sport: { seats: 2, kind: "car", tier: "premium", name: "Xe thể thao", unlockLevel: 38, priceXu: 500000, priceGems: 500, speed: 15.5, energy: "petrol", rangeM: 7250, soldAt: ANH_KHOA },
  supercar: { seats: 2, kind: "car", tier: "premium", name: "Siêu xe", unlockLevel: 40, priceXu: 700000, priceGems: 700, speed: 16, energy: "petrol", rangeM: 7500, soldAt: ANH_KHOA },
  supercar_ev: { seats: 2, kind: "car", tier: "premium", name: "Ô tô điện cao cấp", unlockLevel: 40, priceXu: 700000, priceGems: 700, speed: 16, energy: "electric", rangeM: 5300, chargeSeconds: 180, soldAt: ANH_KHOA },
  coupe: { seats: 4, kind: "car", tier: "premium", name: "Coupe bạc", unlockLevel: 43, priceXu: 1000000, priceGems: 1000, speed: 16.5, energy: "petrol", rangeM: 7800, soldAt: ANH_KHOA },
  // Huyền thoại: chỉ mua bằng Xu, không bán Kim cương
  classic: { seats: 2, kind: "car", tier: "legend", name: "Xe cổ 1936", unlockLevel: 45, priceXu: 2000000, priceGems: null, speed: 15, energy: "petrol", rangeM: 8000, soldAt: ANH_KHOA },
};

/** Danh mục trưng bày theo mẫu xe, độc lập với giá và hạng kinh tế do Admin chỉnh. */
export const CAR_SHOP_GROUPS: ReadonlyArray<{ label: string; codes: readonly VehicleCode[] }> = [
  { label: "Phổ thông", codes: ["car"] },
  { label: "Tầm trung", codes: ["jeep", "muscle", "fullsize_suv"] },
  { label: "Hạng sang", codes: ["sedan_ev", "suv"] },
  { label: "Thể thao", codes: ["sport", "supercar", "supercar_ev", "coupe"] },
  { label: "Huyền thoại", codes: ["classic"] },
];

const VEHICLE_TIER_LABEL = { basic: "Cơ bản", mid: "Trung bình", luxury: "Sang trọng", premium: "Cao cấp", legend: "Huyền thoại" };

export function vehicleCategoryLabel(code: VehicleCode, def: VehicleDef): string {
  return CAR_SHOP_GROUPS.find(group => group.codes.includes(code))?.label ?? VEHICLE_TIER_LABEL[def.tier];
}

/** Client nhận bản Admin đã publish (GET /v1/config) rồi ghi đè số mặc định; mã lạ không có hình nên bỏ qua. */
// shortcut: ghi đè module dùng chung thay vì truyền config qua mọi hàm xe; đổi khi cần nhiều bản config cùng lúc
export function applyVehiclesConfig(cfg: Record<VehicleCode, VehicleDef>) {
  for (const [code, def] of Object.entries(cfg)) if (VEHICLES[code]) VEHICLES[code] = def;
}

const defOf = (code: VehicleCode, table: Record<VehicleCode, VehicleDef>) => table[code] ?? VEHICLES.bicycle!;

/** Tốc độ trần khi đang ngồi xe: hết pin xe đạp điện vẫn đạp được, hết xăng/điện xe máy/ô tô thì dắt bộ. */
export function vehicleSpeed(code: VehicleCode, fuelM: number, table = VEHICLES, upgrades?: VehicleUpgradeLevels): number {
  const v = defOf(code, table);
  if (v.energy === "none" || fuelM > 0) return upgrades ? upgradedVehicle(v, upgrades).speed : v.speed;
  return v.kind === "ebike" ? defOf("bicycle", table).speed : WORLD_CONFIG.walkSpeed;
}

/** Giây phải chờ để sạc đầy từ mức hiện tại (xe xăng đổ ngay = 0, tối thiểu 5 giây). */
export function chargeSeconds(code: VehicleCode, fuelM: number, table = VEHICLES): number {
  const v = defOf(code, table);
  if (!v.chargeSeconds || !v.rangeM) return 0;
  const missing = Math.max(0, v.rangeM - fuelM) / v.rangeM;
  return Math.max(5, Math.ceil(v.chargeSeconds * missing));
}

/** Xu để sạc xong ngay khi còn `secondsLeft` giây. */
export const fastChargeCost = (secondsLeft: number) =>
  secondsLeft > 0 ? Math.ceil(secondsLeft / FUEL_CONFIG.fastChargeSecondsPerXu) : 0;

/** Xu cần để nạp đầy từ mức hiện tại. */
export function refuelCost(code: VehicleCode, fuelM: number, table = VEHICLES): number {
  const v = defOf(code, table);
  if (v.energy === "none") return 0;
  const missing = Math.max(0, v.rangeM - fuelM);
  return Math.ceil(missing / FUEL_CONFIG.metersPerXu[v.energy]);
}

export const WORLD_CONFIG = {
  width: 600,
  height: 160,
  // Tốc độ m/s (ADR-033); xe đạp tặng ở Lv 5, xe đạp điện/xe máy/ô tô mua tại cửa hàng
  convoy: { maxVehicles: 4 },
  pillion: { inviteMs: 30_000, cooldownMs: 2_000, rangeM: 5 },
  walkSpeed: 1.5,
  // Giữ Shift để chạy trong vườn và ngoài phố; realtime kiểm trần runSpeed khi đi bộ.
  runSpeed: 4.2,
  bicycleSpeed: VEHICLES.bicycle!.speed,
  bicycleMinLevel: VEHICLES.bicycle!.unlockLevel,
  // PD-03: điểm dùng hằng ngày ≤ 160 m từ Cổng, mọi POI P1 ≤ 400 m
  dailyMaxDistance: 160,
  poiMaxDistance: 400,
  // Bấm NPC trong phạm vi này mới mở thoại
  npcTalkRange: 3,
  // Lưu vị trí định kỳ khi đang ở phố (M16)
  checkpointIntervalSeconds: 60,
  // Ô AOI: chỉ gửi di chuyển cho người trong ô mình và 8 ô quanh
  aoiCellSize: 32,
  // Phải vượt ranh giới zone ít nhất bấy nhiêu mét mới chuyển (28.1), tránh nhảy qua lại khi đứng ngay mép
  zoneSwitchMargin: 2,
} as const;

export const ZONES: Record<ZoneId, { name: string; bounds: Rect }> = {
  z1_xom_cho: { name: "Xóm Chợ", bounds: { x: 0, y: 0, w: 300, h: 160 } },
  z2_ben_sen: {
    name: "Trung Tâm Bến Sen",
    bounds: { x: 300, y: 0, w: 300, h: 160 },
  },
};

/** Lần đầu ra phố và khi về từ nhà: đứng ngay trước Cổng Xóm Vườn. */
export const SPAWN_POINT: Point & { zoneId: ZoneId } = {
  zoneId: "z1_xom_cho",
  x: 200,
  y: 140,
};

export interface PoiDef {
  code: string;
  name: string;
  zoneId: ZoneId;
  /** Tâm điểm tương tác; vùng tương tác là hình vuông `radius` quanh tâm. */
  at: Point;
  radius: number;
  minLevel: number;
  npc?: string;
  /** Đơn giao hàng phải xuống xe và giao tại cửa. */
  shipperDoor?: { parking: Point };
  shopCode?: string;
  /** Điểm dùng hằng ngày: phải nằm trong dailyMaxDistance từ Cổng. */
  daily?: boolean;
  /** P2 = mới là cảnh, chưa tính vào luật khoảng cách. */
  phase?: 2;
  /** Dịch vụ mở khi tới điểm này; UI hiện theo dịch vụ, không so mã POI. */
  services?: PoiService[];
}

/**
 * Dịch vụ của 1 điểm phố. Bảng riêng (seed_shop, buy_produce, market, vet, minigame) mở thẳng khi điểm chỉ có 1 dịch vụ;
 * còn lại hiện chung trong bảng điểm phố.
 */
export const POI_SERVICE = {
  SEED_SHOP: "seed_shop",
  BUY_PRODUCE: "buy_produce",
  MARKET: "market",
  VET: "vet",
  MINIGAME: "minigame",
  MEALS: "meals",
  REST_TEA: "rest_tea",
  REST_BENCH: "rest_bench",
  QUEST_GIVER: "quest_giver",
  VEHICLE_SHOP: "vehicle_shop",
  FUEL: "fuel",
  FISHING: "fishing",
  SALON: "salon",
  TAILOR: "tailor",
  TICKET_SHOP: "ticket_shop",
  LICENSE_EXAM: "license_exam",
  PLAYER_SHOP: "player_shop",
  JOB_CENTER: "job_center",
  WARD_OFFICE: "ward_office",
} as const;
export type PoiService = (typeof POI_SERVICE)[keyof typeof POI_SERVICE];

export const PARK_POI_CODE = "cong_vien";
export const SEED_SHOP_POI = "tiem_hat_giong";
export const TEA_SHOP_POI = "tra_da_ba_tu";
export const SNACK_SHOP_POI = "quan_an_vat";
export const JOB_CENTER = "trung_tam_viec_lam";
const CAREER_OFFICER = "npc_chi_thu";
export const WARD_CONTACT_NPC = "npc_co_hoa";

export const POIS: PoiDef[] = [
  {
    code: "cong_xom_vuon",
    name: "Cổng Xóm Vườn",
    zoneId: "z1_xom_cho",
    at: { x: 200, y: 150 },
    radius: 6,
    minLevel: 1,
    daily: true,
  },
  {
    code: "tram_thu_mua",
    services: [POI_SERVICE.BUY_PRODUCE],
    name: "Trạm Thu Mua",
    zoneId: "z1_xom_cho",
    at: { x: 230, y: 140 },
    radius: 6,
    minLevel: 1,
    npc: "npc_anh_tin",
    daily: true,
  },
  {
    code: "tiem_tien_loi",
    services: [POI_SERVICE.MEALS],
    name: "Tiệm Tiện Lợi Cô Mai",
    zoneId: "z1_xom_cho",
    at: { x: 160, y: 135 },
    radius: 5,
    minLevel: 1,
    npc: "npc_co_mai",
    daily: true,
  },
  {
    code: TEA_SHOP_POI,
    shipperDoor: { parking: { x: 82.06, y: 627.43 } },
    services: [POI_SERVICE.REST_TEA, POI_SERVICE.QUEST_GIVER],
    name: "Quán Trà Đá Bà Tư",
    zoneId: "z1_xom_cho",
    at: { x: 90, y: 110 },
    radius: 6,
    minLevel: 1,
    npc: "npc_ba_tu",
    daily: true,
  },
  {
    code: SEED_SHOP_POI,
    services: [POI_SERVICE.SEED_SHOP],
    name: "Tiệm Hạt Giống Chú Sáu",
    zoneId: "z1_xom_cho",
    at: { x: 200, y: 65 },
    radius: 6,
    minLevel: 1,
    npc: "npc_chu_sau",
    daily: true,
  },
  {
    code: "cho_troi",
    services: [POI_SERVICE.MARKET],
    name: "Chợ Trời Hoa Sữa",
    zoneId: "z1_xom_cho",
    at: { x: 110, y: 30 },
    radius: 12,
    minLevel: 8,
    npc: "npc_bac_ba",
    daily: true,
  },
  {
    code: "thu_y",
    services: [POI_SERVICE.VET],
    name: "Phòng khám Thú y",
    zoneId: "z1_xom_cho",
    at: { x: 40, y: 65 },
    radius: 6,
    minLevel: 7,
    npc: "npc_bs_tam",
  },
  {
    code: "nha_van_hoa",
    name: "Nhà Văn Hóa Phường",
    zoneId: "z1_xom_cho",
    at: { x: 40, y: 25 },
    radius: 8,
    minLevel: 1,
    npc: "npc_co_hoa",
  },
  {
    code: "quang_truong",
    name: "Quảng Trường Bến Sen",
    zoneId: "z2_ben_sen",
    at: { x: 520, y: 80 },
    radius: 20,
    minLevel: 1,
  },
  {
    code: LICENSE_CENTER_CODE,
    name: "Trung Tâm Sát Hạch Lái Xe",
    services: [POI_SERVICE.LICENSE_EXAM],
    zoneId: "z1_xom_cho",
    at: { x: 110, y: 145 },
    radius: 2,
    minLevel: 1,
  },
  {
    code: "tiem_may",
    services: [POI_SERVICE.TAILOR],
    name: "Tiệm May Chị Lan",
    zoneId: "z2_ben_sen",
    at: { x: 420, y: 25 },
    radius: 6,
    minLevel: 6,
    npc: "npc_chi_lan",
  },
  {
    code: "cay_xang_1",
    services: [POI_SERVICE.FUEL],
    name: "Cây Xăng Phố Cổ Tây",
    zoneId: "z1_xom_cho",
    at: { x: 0, y: 0 },
    radius: 5,
    minLevel: 10,
  },
  {
    code: "cay_xang_2",
    services: [POI_SERVICE.FUEL],
    name: "Cây Xăng Bắc Hồ",
    zoneId: "z1_xom_cho",
    at: { x: 0, y: 0 },
    radius: 5,
    minLevel: 10,
  },
  {
    code: "cay_xang_3",
    services: [POI_SERVICE.FUEL],
    name: "Cây Xăng Bờ Nam",
    zoneId: "z1_xom_cho",
    at: { x: 0, y: 0 },
    radius: 5,
    minLevel: 10,
  },
  {
    code: "tram_sac_1",
    services: [POI_SERVICE.FUEL],
    name: "Trạm Sạc Hàng Trống",
    zoneId: "z1_xom_cho",
    at: { x: 0, y: 0 },
    radius: 5,
    minLevel: 10,
  },
  {
    code: "tram_sac_2",
    services: [POI_SERVICE.FUEL],
    name: "Trạm Sạc Đông Bắc",
    zoneId: "z1_xom_cho",
    at: { x: 0, y: 0 },
    radius: 5,
    minLevel: 10,
  },
  {
    code: "tram_sac_3",
    services: [POI_SERVICE.FUEL],
    name: "Trạm Sạc Phố Nam",
    zoneId: "z1_xom_cho",
    at: { x: 0, y: 0 },
    radius: 5,
    minLevel: 10,
  },
  {
    code: CHU_BAY,
    services: [POI_SERVICE.VEHICLE_SHOP],
    name: "Cửa Hàng Xe Chú Bảy",
    zoneId: "z2_ben_sen",
    at: { x: 500, y: 25 },
    radius: 6,
    minLevel: 5,
    npc: "npc_chu_bay",
  },
  {
    // Ô tô tách khỏi tiệm xe nhà ống của Chú Bảy: bán ở showroom mặt tiền kính riêng
    code: ANH_KHOA,
    services: [POI_SERVICE.VEHICLE_SHOP],
    name: "Showroom Ô Tô Anh Khoa",
    zoneId: "z1_xom_cho",
    at: { x: 0, y: 0 },
    radius: 8,
    minLevel: 25,
    npc: "npc_anh_khoa",
  },
  {
    code: JOB_CENTER,
    services: [POI_SERVICE.JOB_CENTER],
    name: "Trung tâm Giới thiệu Việc làm",
    npc: CAREER_OFFICER,
    zoneId: "z1_xom_cho",
    at: { x: 0, y: 0 },
    radius: 4,
    minLevel: 1,
  },
  {
    code: "van_phong_phuong",
    services: [POI_SERVICE.WARD_OFFICE],
    name: "Văn phòng Phường",
    zoneId: "z2_ben_sen",
    at: { x: 570, y: 30 },
    radius: 6,
    minLevel: 1,
  },
  {
    code: "tiem_goi_dau",
    services: [POI_SERVICE.SALON],
    // Chị Ngân chưa có model đứng phố, dùng địa chỉ tiệm để ghim Chuyện riêng.
    npc: "npc_chi_ngan",
    name: "Tiệm Gội Đầu Chị Ngân",
    zoneId: "z1_xom_cho",
    at: { x: 0, y: 0 },
    radius: 6,
    minLevel: 7,
  },
  {
    code: "khu_tro_choi",
    services: [POI_SERVICE.MINIGAME, POI_SERVICE.TICKET_SHOP],
    name: "Cung Giải Trí",
    zoneId: "z2_ben_sen",
    at: { x: 420, y: 85 },
    radius: 10,
    minLevel: 1,
    npc: "npc_anh_phuc",
  },
  {
    code: SNACK_SHOP_POI,
    name: "Quán Ăn Vặt",
    zoneId: "z2_ben_sen",
    at: { x: 575, y: 85 },
    radius: 6,
    minLevel: 10,
    npc: "npc_di_ut",
  },
  {
    code: PARK_POI_CODE,
    services: [POI_SERVICE.REST_BENCH, POI_SERVICE.MINIGAME],
    name: "Công Viên Bến Sen",
    zoneId: "z2_ben_sen",
    at: { x: 420, y: 125 },
    radius: 15,
    minLevel: 1,
  },
  {
    code: FISHING_CONFIG.poi,
    services: [POI_SERVICE.FISHING],
    name: "Khu Câu Cá Bến Sen",
    zoneId: "z2_ben_sen",
    at: { x: 500, y: 150 },
    radius: 15,
    minLevel: FISHING_CONFIG.unlockLevel,
    npc: "npc_ong_nam",
  },
  {
    code: FISHING_CONFIG.eastPoi,
    services: [POI_SERVICE.FISHING],
    name: "Chòi Câu Bờ Đông",
    zoneId: "z2_ben_sen",
    at: { x: 555, y: 150 },
    radius: 10,
    minLevel: FISHING_CONFIG.unlockLevel,
  },
  {
    code: "ben_tau",
    name: "Bến Tàu",
    zoneId: "z2_ben_sen",
    at: { x: 580, y: 135 },
    radius: 10,
    minLevel: 1,
    phase: 2,
  },
];

export interface NpcDef {
  code: string;
  name: string;
  /** Lịch đứng theo giờ VN; không có `hours` = cả ngày tại POI đầu tiên. */
  schedule: { poi: string; from?: number; to?: number }[];
}

export const npcShiftAt = (npc: NpcDef, hour: number) =>
  npc.schedule.find((shift) => hour >= (shift.from ?? 0) && hour < (shift.to ?? 24));

export const NPCS: NpcDef[] = [
  { code: CAREER_OFFICER, name: "Chị Thu · Cán bộ việc làm", schedule: [{poi: JOB_CENTER}] },
  { code: "npc_ba_tu", name: "Bà Tư", schedule: [{ poi: "tra_da_ba_tu" }] },
  {
    code: "npc_chu_sau",
    name: "Chú Sáu",
    schedule: [{ poi: "tiem_hat_giong" }],
  },
  { code: "npc_anh_tin", name: "Anh Tín", schedule: [{ poi: "tram_thu_mua" }] },
  { code: "npc_co_mai", name: "Cô Mai", schedule: [{ poi: "tiem_tien_loi" }] },
  { code: "npc_bac_ba", name: "Bác Ba", schedule: [{ poi: "cho_troi" }] },
  { code: "npc_bs_tam", name: "Bác sĩ Tâm", schedule: [{ poi: "thu_y" }] },
  {
    code: WARD_CONTACT_NPC,
    name: "Cô Hòa",
    schedule: [
      { poi: "nha_van_hoa", from: 6, to: 17 },
      { poi: "quang_truong", from: 17, to: 24 },
    ],
  },
  { code: "npc_chi_lan", name: "Chị Lan", schedule: [{ poi: "tiem_may" }] },
  { code: "npc_chi_ngan", name: "Chị Ngân", schedule: [{ poi: "tiem_goi_dau" }] },
  { code: "npc_chu_bay", name: "Chú Bảy", schedule: [{ poi: "tiem_xe_dap" }] },
  { code: "npc_anh_khoa", name: "Anh Khoa", schedule: [{ poi: "showroom_oto" }] },
  {
    code: "npc_ong_nam",
    name: "Ông Năm",
    schedule: [{ poi: "khu_cau_ca", from: 5, to: 24 }],
  },
  {
    code: "npc_anh_phuc",
    name: "Anh Phúc",
    schedule: [{ poi: "khu_tro_choi" }],
  },
  { code: "npc_di_ut", name: "Dì Út", schedule: [{ poi: "quan_an_vat" }] },
];

/** Hướng mặt tiền (cửa, biển hiệu) nhìn ra phía nào của bản đồ; y hướng xuống nên "s" = về phía sông. */
export type Facing = "n" | "s" | "e" | "w";
export interface BuildingDef {
  rect: Rect;
  face: Facing;
  /** Công trình của POI (nhà có biển tên riêng); bỏ trống = nhà dân nền. */
  poi?: string;
}

/** Phân khu cảnh quan; không tạo thêm dịch vụ hay luật gameplay. */
export interface CityDistrictDef {
  code: string;
  name: string;
  rect: Rect;
  labelAt: Point;
  character: "residential" | "market" | "commercial" | "riverside";
}

export const CITY_DISTRICTS: CityDistrictDef[] = [
  {
    code: "xom_dinh",
    name: "Xóm Nhà Văn Hóa",
    rect: { x: 0, y: 0, w: 90, h: 100 },
    labelAt: { x: 40, y: 33 },
    character: "residential",
  },
  {
    code: "khu_cho",
    name: "Khu Chợ Hoa Sữa",
    rect: { x: 90, y: 0, w: 56, h: 100 },
    labelAt: { x: 112, y: 35 },
    character: "market",
  },
  {
    code: "xom_hat_giong",
    name: "Xóm Hạt Giống",
    rect: { x: 146, y: 0, w: 98, h: 100 },
    labelAt: { x: 200, y: 61 },
    character: "residential",
  },
  {
    code: "xom_cong_vuon",
    name: "Xóm Cổng Vườn",
    rect: { x: 0, y: 108, w: 244, h: 52 },
    labelAt: { x: 160, y: 132 },
    character: "residential",
  },
  {
    code: "pho_hoa_sua",
    name: "Xóm Sân Chung",
    rect: { x: 244, y: 0, w: 116, h: 160 },
    labelAt: { x: 268, y: 76 },
    character: "residential",
  },
  {
    code: "pho_ben_sen",
    name: "Phố Thương Mại Bến Sen",
    rect: { x: 360, y: 0, w: 240, h: 100 },
    labelAt: { x: 442, y: 32 },
    character: "commercial",
  },
  {
    code: "xom_ven_song",
    name: "Xóm Ven Sông",
    rect: { x: 360, y: 108, w: 240, h: 48 },
    labelAt: { x: 530, y: 132 },
    character: "riverside",
  },
];

export interface CitySpaceDef {
  code: string;
  kind: "court" | "market" | "garden" | "promenade";
  rect: Rect;
}

/** Sân/lối công cộng có mục đích rõ ràng, dành riêng trước khi đặt nhà. */
export const CITY_SPACES: CitySpaceDef[] = [
  {
    code: "vuon_dau_xom",
    kind: "garden",
    rect: { x: 4, y: 138, w: 20, h: 16 },
  },
  {
    code: "san_xom_cong",
    kind: "court",
    rect: { x: 176, y: 130, w: 16, h: 22 },
  },
  {
    code: "vuon_xom_cong",
    kind: "garden",
    rect: { x: 178, y: 144, w: 10, h: 5 },
  },
  {
    code: "san_sau_hat_giong",
    kind: "court",
    rect: { x: 182, y: 46, w: 46, h: 8 },
  },
  {
    code: "san_vao_ben_cau",
    kind: "court",
    rect: { x: 496, y: 114, w: 18, h: 16 },
  },
  {
    code: "san_ben_cau",
    kind: "court",
    rect: { x: 496, y: 138, w: 22, h: 14 },
  },
  {
    code: "san_nha_van_hoa",
    kind: "court",
    rect: { x: 24, y: 20, w: 32, h: 15 },
  },
  { code: "san_cho", kind: "market", rect: { x: 96, y: 4, w: 28, h: 32 } },
  { code: "san_thu_y", kind: "court", rect: { x: 28, y: 62, w: 26, h: 8 } },
  {
    code: "san_hat_giong",
    kind: "court",
    rect: { x: 182, y: 60, w: 32, h: 10 },
  },
  { code: "san_tra_da", kind: "court", rect: { x: 76, y: 109, w: 28, h: 7 } },
  {
    code: "san_tien_loi",
    kind: "court",
    rect: { x: 148, y: 129, w: 24, h: 11 },
  },
  {
    code: "san_thu_mua",
    kind: "court",
    rect: { x: 208, y: 129, w: 36, h: 15 },
  },
  {
    code: "san_chung_tay",
    kind: "court",
    rect: { x: 258, y: 64, w: 20, h: 18 },
  },
  {
    code: "san_chung_dong",
    kind: "court",
    rect: { x: 322, y: 64, w: 20, h: 18 },
  },
  {
    code: "vuon_san_chung_tay",
    kind: "garden",
    rect: { x: 265, y: 68.8, w: 6, h: 3.5 },
  },
  {
    code: "vuon_san_chung_dong",
    kind: "garden",
    rect: { x: 329, y: 68.8, w: 6, h: 3.5 },
  },
  {
    code: "san_tiem_may",
    kind: "court",
    rect: { x: 406, y: 20, w: 28, h: 16 },
  },
  { code: "san_tiem_xe", kind: "court", rect: { x: 486, y: 20, w: 28, h: 16 } },
  { code: "san_phuong", kind: "court", rect: { x: 552, y: 24, w: 36, h: 12 } },
  {
    code: "san_khu_tro_choi",
    kind: "court",
    rect: { x: 402, y: 84, w: 36, h: 4 },
  },
  { code: "san_an_vat", kind: "court", rect: { x: 560, y: 80, w: 32, h: 14 } },
  {
    code: "san_truoc_quang_truong",
    kind: "court",
    rect: { x: 488, y: 48, w: 56, h: 12 },
  },
  {
    code: "loi_dao_ven_song",
    kind: "promenade",
    rect: { x: 360, y: 152, w: 240, h: 4 },
  },
];

export const CITY_PARK: Rect = { x: 394, y: 111, w: 54, h: 41 };

/** Ghế sân chung chỉ trang trí; không tạo thêm điểm nghỉ hồi Thể lực. */
export const COURTYARD_BENCHES: Point[] = [
  { x: 268, y: 74.5 },
  { x: 332, y: 74.5 },
  { x: 180, y: 139 },
];

/** Lòng đường dùng chung cho cảnh 3D, bản đồ 2D và ưu tiên A*; vỉa hè 3 m bao quanh. */
const eastWest = (
  y: number,
  start: number,
  end: number,
  width: number,
  markedCenter = false,
): CityRoad => ({
  from: { x: start, y },
  to: { x: end, y },
  width,
  sidewalk: 3,
  markedCenter,
});
const northSouth = (
  x: number,
  start: number,
  end: number,
  width: number,
): CityRoad => ({
  from: { x, y: start },
  to: { x, y: end },
  width,
  sidewalk: 3,
});

export const AVORIA_ROAD_NETWORK = buildRoadNetwork(
  "avoria",
  [
    // Đại lộ Đông–Tây chạy suốt 2 zone; đoạn x 240..360 là Đường Hoa Sữa (2 hàng cây)
    eastWest(104, 0, 600, 8, true),
    // Phố phía Bắc (Nhà Văn Hóa, Chợ Trời, các tiệm Z2)
    eastWest(41, 0, 600, 6, true),
    // 3 phố cắt Bắc–Nam
    northSouth(140, 44, 150, 6),
    northSouth(300, 44, 100, 6),
    northSouth(460, 44, 150, 6),
    // Ngõ ra Cổng Xóm Vườn
    northSouth(200, 108, 154, 6),
    // Xóm Chợ: hẻm chữ T và ngõ gấp khúc, không chia đều thành ô bàn cờ.
    northSouth(64, 44, 100, 4),
    eastWest(60, 24, 66, 4),
    northSouth(112, 44, 82, 4),
    eastWest(80, 66, 140, 4),
    northSouth(172, 44, 100, 4),
    eastWest(56, 174, 238, 4),
    northSouth(236, 58, 104, 4),
    // Xóm trà đá: ngõ vòng về phố dọc, giữ sân trước tiệm và lối ra cổng.
    northSouth(24, 108, 138, 4),
    eastWest(136, 26, 140, 4),
    northSouth(114, 108, 134, 4),
    // Bến Sen: cụm ngã ba phía sau khu trò chơi và ngõ nhỏ cạnh công viên.
    northSouth(378, 44, 104, 4),
    eastWest(82, 380, 460, 4),
    northSouth(482, 44, 104, 4),
    northSouth(364, 108, 148, 4),
    // Xóm ven sông nối hai phố dọc; chừa sân quảng trường và bến câu.
    northSouth(552, 44, 138, 4),
    eastWest(136, 460, 550, 4),
    // Hai cụm nhà ôm sân chung; lối vào nằm giữa hai cánh nhà, không xuyên sân.
    eastWest(72, 278, 297, 4),
    eastWest(72, 303, 322, 4),
    northSouth(300, 10, 38, 6),
    // Xóm phía Nam Hoa Sữa nối với ngõ công viên, có hai lối ra trục chính.
    northSouth(262, 108, 134, 4),
    eastWest(132, 244, 362, 4),
    northSouth(312, 134, 156, 4),
  ],
  [{ x: 197.4, y: 100.5, w: 5.5, h: 7 }],
);

export const ROADS: Rect[] = AVORIA_ROAD_NETWORK.corridors.map(
  ({ bounds }) => bounds,
);

/** Cắt một dải đất thành lô nhà dân rộng 10–16 m, chừa hẻm 2 m; dãy độ rộng cố định nên lần nào dựng cũng y hệt. */
function row(
  x0: number,
  x1: number,
  y: number,
  h: number,
  face: Facing,
): BuildingDef[] {
  const widths = [12, 14, 10, 16, 11, 13, 15];
  const out: BuildingDef[] = [];
  for (let x = x0, i = Math.floor(x0) % widths.length; x < x1; i++) {
    const w = Math.min(widths[i % widths.length]!, x1 - x);
    if (w >= 6) out.push({ rect: { x, y, w, h }, face });
    x += w + 2;
  }
  return out;
}

// Mặt tiền POI quay ra chỗ đứng tương tác (`POIS.at`), nên `at` luôn nằm trên vỉa hè/sân trước nhà.
export const BUILDINGS: BuildingDef[] = [
  { poi: "nha_van_hoa", rect: { x: 28, y: 6, w: 24, h: 12 }, face: "s" },
  { poi: "thu_y", rect: { x: 30, y: 70, w: 20, h: 12 }, face: "n" },
  { poi: "tiem_hat_giong", rect: { x: 190, y: 70, w: 20, h: 12 }, face: "n" },
  { poi: "tra_da_ba_tu", rect: { x: 80, y: 116, w: 20, h: 12 }, face: "n" },
  { poi: "tiem_tien_loi", rect: { x: 150, y: 140, w: 20, h: 12 }, face: "n" },
  { poi: "tram_thu_mua", rect: { x: 220, y: 144, w: 22, h: 12 }, face: "n" },
  { poi: "tiem_may", rect: { x: 410, y: 6, w: 20, h: 12 }, face: "s" },
  { poi: "tiem_xe_dap", rect: { x: 490, y: 6, w: 20, h: 12 }, face: "s" },
  { poi: "van_phong_phuong", rect: { x: 556, y: 6, w: 28, h: 16 }, face: "s" },
  { poi: "khu_tro_choi", rect: { x: 405, y: 64, w: 30, h: 12 }, face: "s" },
  { poi: "quan_an_vat", rect: { x: 566, y: 66, w: 18, h: 12 }, face: "s" },
  { poi: "ben_tau", rect: { x: 586, y: 124, w: 10, h: 10 }, face: "w" },
  // Cụm quanh chợ: lô ngắn, sân lùi khác nhau, cửa quay ra ngõ thay vì dãy dài.
  ...row(60, 94, 8, 12, "s"),
  ...row(128, 164, 8, 12, "s"),
  ...row(182, 236, 12, 12, "s"),
  ...row(26, 54, 46, 8, "s"),
  { rect: { x: 70, y: 50, w: 10, h: 22 }, face: "w" },
  { rect: { x: 94, y: 50, w: 12, h: 22 }, face: "e" },
  ...row(70, 104, 86, 10, "n"),
  ...row(118, 132, 50, 12, "w"),
  ...row(8, 54, 86, 10, "s"),
  // Ngã ba tiệm hạt giống: hai nhánh lệch nhau, sân trước POI vẫn mở.
  { rect: { x: 148, y: 50, w: 16, h: 24 }, face: "e" },
  { rect: { x: 218, y: 64, w: 12, h: 18 }, face: "e" },
  ...row(148, 164, 84, 12, "s"),
  ...row(182, 226, 88, 8, "s"),
  // Xóm trà đá và cổng: sân nhỏ quanh ngõ chữ T, không bịt mặt tiền tiệm.
  { rect: { x: 6, y: 114, w: 12, h: 16 }, face: "e" },
  ...row(32, 72, 114, 12, "n"),
  ...row(32, 104, 144, 10, "n"),
  ...row(112, 134, 144, 10, "n"),
  { rect: { x: 120, y: 114, w: 12, h: 12 }, face: "w" },
  ...row(148, 190, 114, 12, "n"),
  ...row(208, 238, 114, 12, "n"),
  // Cụm phía Bắc Bến Sen giữ sân các tiệm, đường trục và quảng trường.
  ...row(366, 404, 8, 12, "s"),
  ...row(436, 456, 8, 12, "s"),
  ...row(466, 484, 8, 12, "s"),
  ...row(516, 550, 8, 12, "s"),
  { rect: { x: 360, y: 50, w: 12, h: 24 }, face: "e" },
  ...row(386, 400, 50, 12, "w"),
  ...row(386, 442, 88, 8, "n"),
  { rect: { x: 466, y: 50, w: 10, h: 26 }, face: "e" },
  // Xóm công viên: mặt tiền nhìn vào hẻm ven mép Tây, chừa vòng ghế đá.
  { rect: { x: 372, y: 116, w: 16, h: 12 }, face: "w" },
  { rect: { x: 374, y: 134, w: 14, h: 14 }, face: "w" },
  // Nhà quanh ngã ba ven sông, chừa lối từ công viên ra bến câu.
  ...row(470, 492, 114, 12, "s"),
  ...row(520, 544, 116, 10, "s"),
  ...row(466, 488, 144, 8, "n"),
  ...row(524, 544, 144, 8, "n"),
  { rect: { x: 560, y: 114, w: 12, h: 14 }, face: "w" },
  // Lấp các lô chưa quy hoạch bằng cụm có mặt tiền và sân riêng, không rải nhà ngẫu nhiên.
  { rect: { x: 6, y: 6, w: 14, h: 26 }, face: "e" },
  { rect: { x: 6, y: 46, w: 12, h: 28 }, face: "e" },
  ...row(148, 168, 28, 6, "s"),
  ...row(182, 236, 28, 6, "s"),
  // Xóm sân chung: cánh nhà hai bên, dãy trước/sau, cửa hẻm mở về phố dọc.
  ...row(244, 294, 8, 22, "s"),
  ...row(310, 354, 8, 22, "s"),
  { rect: { x: 244, y: 50, w: 10, h: 44 }, face: "e" },
  { rect: { x: 282, y: 50, w: 10, h: 16 }, face: "w" },
  { rect: { x: 282, y: 78, w: 10, h: 16 }, face: "w" },
  { rect: { x: 258, y: 50, w: 20, h: 10 }, face: "s" },
  { rect: { x: 258, y: 86, w: 20, h: 10 }, face: "n" },
  { rect: { x: 310, y: 50, w: 10, h: 16 }, face: "e" },
  { rect: { x: 310, y: 78, w: 10, h: 16 }, face: "e" },
  { rect: { x: 346, y: 50, w: 10, h: 44 }, face: "w" },
  { rect: { x: 322, y: 50, w: 20, h: 10 }, face: "s" },
  { rect: { x: 322, y: 86, w: 20, h: 10 }, face: "n" },
  // Hai dãy ngắn quanh ngõ phía Nam; giữ khe thoát ra đại lộ tại x=260.
  ...row(244, 256, 114, 12, "s"),
  ...row(270, 294, 114, 12, "s"),
  ...row(310, 354, 114, 12, "s"),
  ...row(248, 300, 140, 14, "n"),
  ...row(322, 354, 140, 14, "n"),
  // Các cạnh phố thương mại có nhà khép lô, chừa sân công trình và quảng trường.
  { rect: { x: 388, y: 66, w: 10, h: 10 }, face: "w" },
  { rect: { x: 440, y: 50, w: 10, h: 26 }, face: "e" },
  { rect: { x: 560, y: 48, w: 30, h: 12 }, face: "n" },
  ...row(560, 596, 142, 10, "n"),
];

// Bến câu: cầu gỗ x 504..508 vươn ra sông nên sông chia 2 khúc, người chơi đi được ra đầu cầu
export const PIER: Rect = { x: 504, y: 152, w: 4, h: 8 };

const mk = POIS.find((p) => p.code === "cho_troi")!.at;
/** 9 lều sạp Chợ Trời (chừa khoảng trống trước cổng chợ tại POIS cho_troi). */
export const MARKET_STALLS: Point[] = Array.from({ length: 9 }, (_, i) => ({
  x: mk.x - 7 + (i % 3) * 7,
  y: mk.y - 13 + Math.floor(i / 3) * 5.5,
}));

const park = POIS.find((p) => p.code === PARK_POI_CODE)!.at;
/** 12 ghế đá vòng quanh Công Viên Bến Sen. */
export const PARK_BENCHES: { x: number; y: number; angle: number }[] =
  Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2;
    return {
      x: park.x + Math.cos(angle) * 12,
      y: park.y + Math.sin(angle) * 12,
      angle,
    };
  });

/** Tạm ẩn cây phố theo yêu cầu PO; giữ layout gốc để thay model rồi bật lại. */
export const CITY_SCENERY = { treesEnabled: false };

/** Cây bóng mát và cây Hoa Sữa (giữ dữ liệu kể cả khi tạm ẩn). */
export const CITY_TREES: { x: number; y: number; hoaSua: boolean }[] = (() => {
  const list: { x: number; y: number; hoaSua: boolean }[] = [];
  for (let i = 0; i < 10; i++)
    list.push({ x: 372 + (i % 5) * 19, y: i < 5 ? 118 : 150, hoaSua: false });
  for (let i = 0; i < 6; i++)
    list.push({ x: i < 3 ? 497 : 543, y: 66 + (i % 3) * 14, hoaSua: false });
  for (let x = 244; x <= 356; x += 8)
    if (x < 294 || x > 306)
      for (const y of [97.6, 110.4]) list.push({ x, y, hoaSua: true });
  for (let x = 20; x < 590; x += 24)
    if (
      (x < 236 || x > 364) &&
      Math.abs(x - 140) > 6 &&
      Math.abs(x - 460) > 6 &&
      Math.abs(x - 200) > 6
    )
      list.push({ x, y: 110.4, hoaSua: false });
  return list;
})();

/** Cột đèn đường dọc đại lộ và phố Bắc. */
export const STREET_LAMPS: { x: number; y: number; dir: 1 | -1 }[] = [
  ...Array.from({ length: 30 }, (_, i) => ({
    x: 10 + i * 20,
    y: i % 2 ? 97.6 : 110.4,
    dir: (i % 2 ? 1 : -1) as 1 | -1,
  })),
  ...Array.from({ length: 20 }, (_, i) => ({
    x: 25 + i * 30,
    y: 46.4,
    dir: -1 as const,
  })),
];

const td = POIS.find((p) => p.code === "tra_da_ba_tu")!.at;

/** Đạo cụ nhỏ ngoài phố (lều chợ, ghế đá, quán trà đá, gốc cây, cột đèn). */
export const PROP_OBSTACLES: Rect[] = [
  ...COURTYARD_BENCHES.map((b) => ({
    x: b.x - 0.9,
    y: b.y - 0.3,
    w: 1.8,
    h: 0.6,
  })),
  ...MARKET_STALLS.map((s) => ({ x: s.x - 1.4, y: s.y - 1.1, w: 2.8, h: 2.2 })),
  ...PARK_BENCHES.map((b) => ({ x: b.x - 0.7, y: b.y - 0.7, w: 1.4, h: 1.4 })),
  { x: td.x + 2.8, y: td.y + 0.5, w: 2.4, h: 2.0 },
  ...(CITY_SCENERY.treesEnabled ? CITY_TREES : []).map((t) => ({
    x: t.x - 0.35,
    y: t.y - 0.35,
    w: 0.7,
    h: 0.7,
  })),
  ...STREET_LAMPS.map((l) => ({
    x: l.x - 0.25,
    y: l.y - 0.25,
    w: 0.5,
    h: 0.5,
  })),
];

/** Vật cản dùng chung client (va chạm, A*) và server (isPathWalkable). */
export const OBSTACLES: Rect[] = [
  // Sông Bến Sen dọc mép dưới Z2
  { x: 360, y: 156, w: PIER.x - 360, h: 4 },
  { x: PIER.x + PIER.w, y: 156, w: 600 - PIER.x - PIER.w, h: 4 },
  // Tường rào 2 bên Cổng Xóm Vườn (lòng cổng x 197..203)
  { x: 184, y: 154, w: 13, h: 6 },
  { x: 203, y: 154, w: 13, h: 6 },
  // Sân khấu Quảng Trường Bến Sen
  { x: 512, y: 56, w: 16, h: 5 },
  ...BUILDINGS.map((b) => b.rect),
  ...PROP_OBSTACLES,
];

export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);

const inside = (p: Point, r: Rect) =>
  p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

/** Zone chứa điểm; ngoài bản đồ trả null. */
export function zoneAt(p: Point): ZoneId | null {
  for (const [id, z] of Object.entries(ZONES))
    if (inside(p, z.bounds)) return id as ZoneId;
  return null;
}

/** Đứng được không: trong bản đồ và không trong vật cản. */
export function isWalkable(p: Point): boolean {
  return zoneAt(p) !== null && !OBSTACLES.some((o) => inside(p, o));
}

/** Kiểm tra đoạn đi có thông suốt không (lấy mẫu mỗi 0,25 m để không đi xuyên vật cản mỏng). */
export function isPathWalkable(from: Point, to: Point): boolean {
  const d = distance(from, to);
  const steps = Math.max(1, Math.ceil(d / 0.25));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (
      !isWalkable({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
      })
    )
      return false;
  }
  return true;
}

/** Đang đứng trong vùng tương tác của POI (server dùng để trả NOT_IN_RANGE). */
export function isNearPoi(p: Point, poiCode: string): boolean {
  const poi = POIS.find((x) => x.code === poiCode);
  return (
    !!poi &&
    Math.abs(p.x - poi.at.x) <= poi.radius &&
    Math.abs(p.y - poi.at.y) <= poi.radius
  );
}

/** Điểm có nằm trên lòng đường (hoặc lề đường 1 m quanh ROADS) không. */
export const isOnRoad = (p: Point): boolean =>
  ROADS.some(
    (r) =>
      p.x >= r.x - 1 &&
      p.x <= r.x + r.w + 1 &&
      p.y >= r.y - 1 &&
      p.y <= r.y + r.h + 1,
  );

/** Tổng chiều dài đường gấp khúc (mét). */
export function routeLength(points: readonly Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++)
    len += distance(points[i - 1]!, points[i]!);
  return len;
}

const ROUTE_STEP = 4;
const ROUTE_COLS = Math.floor((WORLD_CONFIG.width - 1) / ROUTE_STEP) + 1;
const ROUTE_ROWS = Math.floor((WORLD_CONFIG.height - 1) / ROUTE_STEP) + 1;

/**
 * Tìm lộ trình bám theo mạng đường (`ROADS`) và né vật cản (`OBSTACLES`) bằng A* lưới 4 m.
 * Trả danh sách đỉnh từ `from` tới `to` (luôn gồm ít nhất `[from, to]`).
 */
export function findCityRoute(from: Point, to: Point): Point[] {
  if (distance(from, to) <= 2) return [from, to];

  const total = ROUTE_COLS * ROUTE_ROWS;
  const walkCache = new Int8Array(total); // 0 chưa tính, 1 đi được, -1 kẹt
  const cellWalkable = (gx: number, gy: number): boolean => {
    if (gx < 0 || gy < 0 || gx >= ROUTE_COLS || gy >= ROUTE_ROWS) return false;
    const idx = gy * ROUTE_COLS + gx;
    if (walkCache[idx] === 0)
      walkCache[idx] = isWalkable({ x: gx * ROUTE_STEP, y: gy * ROUTE_STEP })
        ? 1
        : -1;
    return walkCache[idx] === 1;
  };

  const snapToGrid = (p: Point): number => {
    const cx = Math.max(
      0,
      Math.min(ROUTE_COLS - 1, Math.round(p.x / ROUTE_STEP)),
    );
    const cy = Math.max(
      0,
      Math.min(ROUTE_ROWS - 1, Math.round(p.y / ROUTE_STEP)),
    );
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let r = 0; r <= 4; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const gx = cx + dx;
          const gy = cy + dy;
          if (!cellWalkable(gx, gy)) continue;
          const gp = { x: gx * ROUTE_STEP, y: gy * ROUTE_STEP };
          if (!isPathWalkable(p, gp)) continue;
          const d = distance(p, gp) + (isOnRoad(gp) ? 0 : 1.5);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = gy * ROUTE_COLS + gx;
          }
        }
      }
      if (bestIdx !== -1) return bestIdx;
    }
    return -1;
  };

  const start = snapToGrid(from);
  const goal = snapToGrid(to);
  if (start === -1 || goal === -1) return [from, to];
  if (start === goal) {
    const mid = {
      x: (start % ROUTE_COLS) * ROUTE_STEP,
      y: Math.floor(start / ROUTE_COLS) * ROUTE_STEP,
    };
    return isPathWalkable(from, to) ? [from, to] : [from, mid, to];
  }

  const gScore = new Float32Array(total).fill(Infinity);
  const parent = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const goalX = (goal % ROUTE_COLS) * ROUTE_STEP;
  const goalY = Math.floor(goal / ROUTE_COLS) * ROUTE_STEP;

  // Min-heap [fScore, nodeIdx]
  const heapF: number[] = [];
  const heapN: number[] = [];
  const push = (f: number, n: number) => {
    let i = heapN.length;
    heapF.push(f);
    heapN.push(n);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p]! <= f) break;
      heapF[i] = heapF[p]!;
      heapN[i] = heapN[p]!;
      i = p;
    }
    heapF[i] = f;
    heapN[i] = n;
  };
  const pop = (): number => {
    const top = heapN[0]!;
    const lastF = heapF.pop()!;
    const lastN = heapN.pop()!;
    if (heapN.length > 0) {
      let i = 0;
      const len = heapN.length;
      while (true) {
        let s = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < len && heapF[l]! < lastF) s = l;
        if (r < len && heapF[r]! < (s === i ? lastF : heapF[s]!)) s = r;
        if (s === i) break;
        heapF[i] = heapF[s]!;
        heapN[i] = heapN[s]!;
        i = s;
      }
      heapF[i] = lastF;
      heapN[i] = lastN;
    }
    return top;
  };

  gScore[start] = 0;
  push(
    Math.hypot(
      (start % ROUTE_COLS) * ROUTE_STEP - goalX,
      Math.floor(start / ROUTE_COLS) * ROUTE_STEP - goalY,
    ),
    start,
  );

  const dirs: readonly [number, number, number][] = [
    [1, 0, ROUTE_STEP],
    [-1, 0, ROUTE_STEP],
    [0, 1, ROUTE_STEP],
    [0, -1, ROUTE_STEP],
    [1, 1, ROUTE_STEP * Math.SQRT2],
    [1, -1, ROUTE_STEP * Math.SQRT2],
    [-1, 1, ROUTE_STEP * Math.SQRT2],
    [-1, -1, ROUTE_STEP * Math.SQRT2],
  ];

  while (heapN.length > 0) {
    const cur = pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;

    const cx = cur % ROUTE_COLS;
    const cy = Math.floor(cur / ROUTE_COLS);
    const curPt = { x: cx * ROUTE_STEP, y: cy * ROUTE_STEP };
    const curG = gScore[cur]!;

    for (const [dx, dy, baseStep] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!cellWalkable(nx, ny)) continue;
      if (
        dx !== 0 &&
        dy !== 0 &&
        (!cellWalkable(cx + dx, cy) || !cellWalkable(cx, cy + dy))
      )
        continue;
      const nextPt = { x: nx * ROUTE_STEP, y: ny * ROUTE_STEP };
      if (!isPathWalkable(curPt, nextPt)) continue;

      const midPt = {
        x: (curPt.x + nextPt.x) * 0.5,
        y: (curPt.y + nextPt.y) * 0.5,
      };
      const penalty =
        isOnRoad(curPt) && isOnRoad(midPt) && isOnRoad(nextPt) ? 1.0 : 3.2;
      const candG = curG + baseStep * penalty;
      const nIdx = ny * ROUTE_COLS + nx;
      if (candG < gScore[nIdx]!) {
        gScore[nIdx] = candG;
        parent[nIdx] = cur;
        push(candG + Math.hypot(nextPt.x - goalX, nextPt.y - goalY), nIdx);
      }
    }
  }

  if (parent[goal] === -1) return [from, to];

  const raw: Point[] = [];
  for (let c = goal; c !== -1; c = parent[c]!) {
    raw.push({
      x: (c % ROUTE_COLS) * ROUTE_STEP,
      y: Math.floor(c / ROUTE_COLS) * ROUTE_STEP,
    });
  }
  raw.reverse();

  // Gộp các đỉnh thẳng hàng và loại đoạn đầu/cuối thừa nếu đi thẳng được tới nút kế
  const pts: Point[] = [from, ...raw, to];
  const merged: Point[] = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = merged[merged.length - 1]!;
    const b = pts[i]!;
    const c = pts[i + 1]!;
    if (distance(a, b) < 0.25) continue;
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    if (Math.abs(cross) < 1e-4 && dot >= 0) continue;
    merged.push(b);
  }
  const end = pts[pts.length - 1]!;
  if (distance(merged[merged.length - 1]!, end) >= 0.25) merged.push(end);
  return merged.length >= 2 ? merged : [from, to];
}
