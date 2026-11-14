// Bản đồ P1 theo Notion 28.6 (greybox, ADR-033). Đơn vị mét, gốc (0,0) góc trên-trái Z1, y hướng xuống.
// Z1 [0,240] · Đường Hoa Sữa [240,360] · Z2 [360,600]; ranh giới đổi zone ở giữa đường (x = 300).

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

/**
 * Vật cản greybox (khối nhà, sông). Ngoài phố đi tự do trừ các khối này và mép bản đồ.
 * ponytail: hình chữ nhật thô, thay bằng lớp va chạm Tiled khi có bản đồ vẽ thật (28.6 §8).
 */
export const OBSTACLES: Rect[] = [
  // Sông Bến Sen chạy dọc mép dưới Z2, chừa bãi câu
  { x: 360, y: 156, w: 240, h: 4 },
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

/** Đang đứng trong vùng tương tác của POI (server dùng để trả NOT_IN_RANGE). */
export function isNearPoi(p: Point, poiCode: string): boolean {
  const poi = POIS.find((x) => x.code === poiCode);
  return !!poi && Math.abs(p.x - poi.at.x) <= poi.radius && Math.abs(p.y - poi.at.y) <= poi.radius;
}
