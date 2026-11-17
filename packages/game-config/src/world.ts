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

export const WORLD_CONFIG = {
  width: 600,
  height: 160,
  // Tốc độ m/s (ADR-033); xe đạp mở Lv 6
  walkSpeed: 1.5,
  // Giữ Shift để chạy (trong vườn nhà; ngoài phố server còn kẹp theo walkSpeed)
  runSpeed: 3.2,
  bicycleSpeed: 4,
  bicycleMinLevel: 6,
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
  z2_ben_sen: { name: "Trung Tâm Bến Sen", bounds: { x: 300, y: 0, w: 300, h: 160 } },
};

/** Lần đầu ra phố và khi về từ nhà: đứng ngay trước Cổng Xóm Vườn. */
export const SPAWN_POINT: Point & { zoneId: ZoneId } = { zoneId: "z1_xom_cho", x: 200, y: 140 };

export interface PoiDef {
  code: string;
  name: string;
  zoneId: ZoneId;
  /** Tâm điểm tương tác; vùng tương tác là hình vuông `radius` quanh tâm. */
  at: Point;
  radius: number;
  minLevel: number;
  npc?: string;
  shopCode?: string;
  /** Điểm dùng hằng ngày: phải nằm trong dailyMaxDistance từ Cổng. */
  daily?: boolean;
  /** P2 = mới là cảnh, chưa tính vào luật khoảng cách. */
  phase?: 2;
}

export const POIS: PoiDef[] = [
  { code: "cong_xom_vuon", name: "Cổng Xóm Vườn", zoneId: "z1_xom_cho", at: { x: 200, y: 150 }, radius: 6, minLevel: 1, daily: true },
  { code: "tram_thu_mua", name: "Trạm Thu Mua", zoneId: "z1_xom_cho", at: { x: 230, y: 140 }, radius: 6, minLevel: 1, npc: "npc_anh_tin", daily: true },
  { code: "tiem_tien_loi", name: "Tiệm Tiện Lợi Cô Mai", zoneId: "z1_xom_cho", at: { x: 160, y: 135 }, radius: 5, minLevel: 1, npc: "npc_co_mai", daily: true },
  { code: "tra_da_ba_tu", name: "Quán Trà Đá Bà Tư", zoneId: "z1_xom_cho", at: { x: 90, y: 110 }, radius: 6, minLevel: 1, npc: "npc_ba_tu", daily: true },
  { code: "tiem_hat_giong", name: "Tiệm Hạt Giống Chú Sáu", zoneId: "z1_xom_cho", at: { x: 200, y: 65 }, radius: 6, minLevel: 1, npc: "npc_chu_sau", daily: true },
  { code: "cho_troi", name: "Chợ Trời Hoa Sữa", zoneId: "z1_xom_cho", at: { x: 110, y: 30 }, radius: 12, minLevel: 8, npc: "npc_bac_ba", daily: true },
  { code: "thu_y", name: "Phòng khám Thú Y", zoneId: "z1_xom_cho", at: { x: 40, y: 65 }, radius: 6, minLevel: 7, npc: "npc_bs_tam" },
  { code: "nha_van_hoa", name: "Nhà Văn Hóa Phường", zoneId: "z1_xom_cho", at: { x: 40, y: 25 }, radius: 8, minLevel: 1, npc: "npc_co_hoa" },
  { code: "quang_truong", name: "Quảng Trường Bến Sen", zoneId: "z2_ben_sen", at: { x: 520, y: 80 }, radius: 20, minLevel: 1 },
  { code: "tiem_may", name: "Tiệm May Chị Lan", zoneId: "z2_ben_sen", at: { x: 420, y: 25 }, radius: 6, minLevel: 6, npc: "npc_chi_lan" },
  { code: "tiem_xe_dap", name: "Tiệm Xe Đạp Chú Bảy", zoneId: "z2_ben_sen", at: { x: 500, y: 25 }, radius: 6, minLevel: 6, npc: "npc_chu_bay" },
  { code: "van_phong_phuong", name: "Văn phòng Phường", zoneId: "z2_ben_sen", at: { x: 570, y: 30 }, radius: 6, minLevel: 1 },
  { code: "khu_tro_choi", name: "Khu Trò Chơi", zoneId: "z2_ben_sen", at: { x: 420, y: 85 }, radius: 10, minLevel: 10, npc: "npc_anh_phuc" },
  { code: "quan_an_vat", name: "Quán Ăn Vặt", zoneId: "z2_ben_sen", at: { x: 575, y: 85 }, radius: 6, minLevel: 10, npc: "npc_di_ut" },
  { code: "cong_vien", name: "Công Viên Bến Sen", zoneId: "z2_ben_sen", at: { x: 420, y: 125 }, radius: 15, minLevel: 1 },
  { code: "khu_cau_ca", name: "Khu Câu Cá Bến Sen", zoneId: "z2_ben_sen", at: { x: 500, y: 150 }, radius: 15, minLevel: 17, npc: "npc_ong_nam" },
  { code: "ben_tau", name: "Bến Tàu", zoneId: "z2_ben_sen", at: { x: 580, y: 135 }, radius: 10, minLevel: 1, phase: 2 },
];

export interface NpcDef {
  code: string;
  name: string;
  /** Lịch đứng theo giờ VN; không có `hours` = cả ngày tại POI đầu tiên. */
  schedule: { poi: string; from?: number; to?: number }[];
}

export const NPCS: NpcDef[] = [
  { code: "npc_ba_tu", name: "Bà Tư", schedule: [{ poi: "tra_da_ba_tu" }] },
  { code: "npc_chu_sau", name: "Chú Sáu", schedule: [{ poi: "tiem_hat_giong" }] },
  { code: "npc_anh_tin", name: "Anh Tín", schedule: [{ poi: "tram_thu_mua" }] },
  { code: "npc_co_mai", name: "Cô Mai", schedule: [{ poi: "tiem_tien_loi" }] },
  { code: "npc_bac_ba", name: "Bác Ba", schedule: [{ poi: "cho_troi" }] },
  { code: "npc_bs_tam", name: "Bác sĩ Tâm", schedule: [{ poi: "thu_y" }] },
  { code: "npc_co_hoa", name: "Cô Hòa", schedule: [{ poi: "nha_van_hoa", from: 6, to: 17 }, { poi: "quang_truong", from: 17, to: 24 }] },
  { code: "npc_chi_lan", name: "Chị Lan", schedule: [{ poi: "tiem_may" }] },
  { code: "npc_chu_bay", name: "Chú Bảy", schedule: [{ poi: "tiem_xe_dap" }] },
  { code: "npc_ong_nam", name: "Ông Năm", schedule: [{ poi: "khu_cau_ca", from: 5, to: 21 }] },
  { code: "npc_anh_phuc", name: "Anh Phúc", schedule: [{ poi: "khu_tro_choi" }] },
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

/** Trục đường chỉ để vẽ lòng đường (server không dùng): x/y/w/h là lòng đường, vỉa hè 3 m bao quanh. */
export const ROADS: Rect[] = [
  // Đại lộ Đông–Tây chạy suốt 2 zone; đoạn x 240..360 là Đường Hoa Sữa (2 hàng cây)
  { x: 0, y: 100, w: 600, h: 8 },
  // Phố phía Bắc (Nhà Văn Hóa, Chợ Trời, các tiệm Z2)
  { x: 0, y: 38, w: 600, h: 6 },
  // 3 phố cắt Bắc–Nam
  { x: 137, y: 44, w: 6, h: 106 },
  { x: 297, y: 44, w: 6, h: 56 },
  { x: 457, y: 44, w: 6, h: 106 },
  // Ngõ ra Cổng Xóm Vườn
  { x: 197, y: 108, w: 6, h: 46 },
];

/** Cắt một dải đất thành lô nhà dân rộng 10–16 m, chừa hẻm 2 m; dãy độ rộng cố định nên lần nào dựng cũng y hệt. */
function row(x0: number, x1: number, y: number, h: number, face: Facing): BuildingDef[] {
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
  // Nhà dân 2 bên đại lộ và phố Bắc (né 3 phố cắt, ngõ cổng và các khu mở: chợ, quảng trường, công viên, Hoa Sữa)
  ...row(8, 134, 86, 10, "s"),
  ...row(146, 236, 86, 10, "s"),
  ...row(8, 76, 114, 12, "n"),
  ...row(104, 134, 114, 12, "n"),
  ...row(146, 194, 114, 12, "n"),
  ...row(206, 236, 114, 12, "n"),
  ...row(60, 94, 8, 12, "s"),
  ...row(128, 236, 8, 12, "s"),
  ...row(366, 404, 8, 12, "s"),
  ...row(436, 456, 8, 12, "s"),
  ...row(466, 484, 8, 12, "s"),
  ...row(516, 550, 8, 12, "s"),
  ...row(366, 400, 50, 10, "n"),
  ...row(466, 496, 50, 10, "n"),
  ...row(466, 492, 114, 12, "n"),
  ...row(534, 560, 114, 12, "n"),
];

// Bến câu: cầu gỗ x 504..508 vươn ra sông nên sông chia 2 khúc, người chơi đi được ra đầu cầu
export const PIER: Rect = { x: 504, y: 152, w: 4, h: 8 };

const mk = POIS.find((p) => p.code === "cho_troi")!.at;
/** 9 lều sạp Chợ Trời (chừa khoảng trống trước cổng chợ tại POIS cho_troi). */
export const MARKET_STALLS: Point[] = Array.from({ length: 9 }, (_, i) => ({
  x: mk.x - 7 + (i % 3) * 7,
  y: mk.y - 13 + Math.floor(i / 3) * 5.5,
}));

const park = POIS.find((p) => p.code === "cong_vien")!.at;
/** 12 ghế đá vòng quanh Công Viên Bến Sen. */
export const PARK_BENCHES: { x: number; y: number; angle: number }[] = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  return { x: park.x + Math.cos(angle) * 12, y: park.y + Math.sin(angle) * 12, angle };
});

/** Cây bóng mát và cây Hoa Sữa có thân va chạm (1 nguồn cho cityBuildings và OBSTACLES). */
export const CITY_TREES: { x: number; y: number; hoaSua: boolean }[] = (() => {
  const list: { x: number; y: number; hoaSua: boolean }[] = [];
  for (let i = 0; i < 10; i++) list.push({ x: 372 + (i % 5) * 19, y: i < 5 ? 118 : 150, hoaSua: false });
  for (let i = 0; i < 6; i++) list.push({ x: i < 3 ? 497 : 543, y: 66 + (i % 3) * 14, hoaSua: false });
  for (let x = 244; x <= 356; x += 8) if (x < 294 || x > 306) for (const y of [97.6, 110.4]) list.push({ x, y, hoaSua: true });
  for (let x = 20; x < 590; x += 24)
    if ((x < 236 || x > 364) && Math.abs(x - 140) > 6 && Math.abs(x - 460) > 6 && Math.abs(x - 200) > 6)
      list.push({ x, y: 110.4, hoaSua: false });
  return list;
})();

/** Cột đèn đường dọc đại lộ và phố Bắc. */
export const STREET_LAMPS: { x: number; y: number; dir: 1 | -1 }[] = [
  ...Array.from({ length: 30 }, (_, i) => ({ x: 10 + i * 20, y: i % 2 ? 97.6 : 110.4, dir: (i % 2 ? 1 : -1) as 1 | -1 })),
  ...Array.from({ length: 20 }, (_, i) => ({ x: 25 + i * 30, y: 46.4, dir: -1 as const })),
];

const td = POIS.find((p) => p.code === "tra_da_ba_tu")!.at;

/** Đạo cụ nhỏ ngoài phố (lều chợ, ghế đá, quán trà đá, gốc cây, cột đèn). */
export const PROP_OBSTACLES: Rect[] = [
  ...MARKET_STALLS.map((s) => ({ x: s.x - 1.4, y: s.y - 1.1, w: 2.8, h: 2.2 })),
  ...PARK_BENCHES.map((b) => ({ x: b.x - 0.7, y: b.y - 0.7, w: 1.4, h: 1.4 })),
  { x: td.x + 2.8, y: td.y + 0.5, w: 2.4, h: 2.0 },
  ...CITY_TREES.map((t) => ({ x: t.x - 0.35, y: t.y - 0.35, w: 0.7, h: 0.7 })),
  ...STREET_LAMPS.map((l) => ({ x: l.x - 0.25, y: l.y - 0.25, w: 0.5, h: 0.5 })),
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

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const inside = (p: Point, r: Rect) =>
  p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

/** Zone chứa điểm; ngoài bản đồ trả null. */
export function zoneAt(p: Point): ZoneId | null {
  for (const [id, z] of Object.entries(ZONES)) if (inside(p, z.bounds)) return id as ZoneId;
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
    if (!isWalkable({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })) return false;
  }
  return true;
}

/** Đang đứng trong vùng tương tác của POI (server dùng để trả NOT_IN_RANGE). */
export function isNearPoi(p: Point, poiCode: string): boolean {
  const poi = POIS.find((x) => x.code === poiCode);
  return !!poi && Math.abs(p.x - poi.at.x) <= poi.radius && Math.abs(p.y - poi.at.y) <= poi.radius;
}
