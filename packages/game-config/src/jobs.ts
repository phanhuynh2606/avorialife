// Làm thêm ngoài phố, Phiếu Giải Trí, Quầy Đổi Quà và mục tiêu tuần "Phố Sạch" (28.7, task 62).
// Không tốn Thể lực, không XP; trần ca và Xu/ngày cộng chung mọi việc; trần Phiếu Giải Trí dùng chung với mini-game (30/ngày).

export const JOB_CODES = ["cleanup", "paper", "stall"] as const;
export type JobCode = (typeof JOB_CODES)[number];

export const STALL_INGREDIENTS = [
  { code: "banh_mi", name: "Bánh mì", icon: "🥖" },
  { code: "pate", name: "Pa-tê", icon: "🧈" },
  { code: "bun", name: "Bún", icon: "🍜" },
  { code: "cha", name: "Chả nướng", icon: "🍖" },
  { code: "rau", name: "Rau thơm", icon: "🥬" },
  { code: "nuoc_cham", name: "Nước chấm", icon: "🥣" },
] as const;

export type StallIngredientCode = (typeof STALL_INGREDIENTS)[number]["code"];

export interface StallRecipeDef {
  readonly code: string;
  readonly name: string;
  readonly icon: string;
  readonly steps: readonly StallIngredientCode[];
}

export const STALL_RECIPES: readonly StallRecipeDef[] = [
  { code: "banh_mi_pate", name: "Bánh mì pa-tê", icon: "🥖", steps: ["banh_mi", "pate", "rau"] },
  { code: "banh_mi_cha", name: "Bánh mì chả", icon: "🥪", steps: ["banh_mi", "pate", "cha", "rau"] },
  { code: "bun_cha", name: "Bún chả", icon: "🍜", steps: ["bun", "cha", "rau", "nuoc_cham"] },
  { code: "bun_tron", name: "Bún trộn", icon: "🥗", steps: ["bun", "rau", "nuoc_cham"] },
  { code: "cha_cham", name: "Chả nướng chấm", icon: "🍢", steps: ["cha", "rau", "nuoc_cham"] },
] as const;

const FIRST_JOB_LEVEL = 3;
const OTHER_JOBS_LEVEL = 10;

export const JOBS_CONFIG = {
  unlockLevel: FIRST_JOB_LEVEL,
  shiftsPerDay: 3,
  dailyXuCap: 240,
  /** Phiếu Giải Trí thưởng thêm mỗi ca làm thêm (cắt theo trần phiếu/ngày chung). */
  ticketPerShift: 10,
  /** Dọn rác: túi rác rải quanh tâm khu, đi ngang qua là nhặt; cộng +1 điểm Phố Sạch tuần. */
  cleanup: {
    name: "Dọn rác",
    unlockLevel: FIRST_JOB_LEVEL,
    bags: 15,
    xu: 40,
    timeLimitSec: 180,
    pickRadius: 1.6,
    // bán kính rải túi quanh tâm khu (m)
    spread: 22,
    // các khu dọn: tâm lấy theo POI ngoài phố
    areas: ["cong_vien", "quang_truong", "khu_cau_ca", "ben_tau"],
  },
  /** Phát báo: nhận ở Nhà Văn Hóa, giao lần lượt 8 điểm do server chọn; nhanh thì được nhiều Xu hơn. */
  paper: {
    name: "Phát báo",
    unlockLevel: OTHER_JOBS_LEVEL,
    poi: "nha_van_hoa",
    stops: 8,
    // chọn ngẫu nhiên trong ngần này POI gần Nhà Văn Hóa nhất để tuyến không quá xa
    pool: 14,
    xuMin: 40,
    xuMax: 80,
    stopRadius: 4,
    // tốc độ chuẩn (m/s, xe đạp) để tính giờ chuẩn; quá giờ chuẩn thì Xu giảm dần, quá limitRatio × chuẩn là hết ca
    parSpeed: 3.5,
    limitRatio: 2.5,
  },
  /** Phụ quán: Quán Ăn Vặt Dì Út — khách gọi món theo hình, bấm đúng thứ tự nguyên liệu trong 90 giây. */
  stall: {
    name: "Phụ quán",
    unlockLevel: OTHER_JOBS_LEVEL,
    poi: "quan_an_vat",
    timeLimitSec: 90,
    xuMin: 40,
    xuMax: 80,
    /** Hoàn thành đủ số đơn này trong 90 giây thì đạt mức Xu tối đa (80 Xu); tối thiểu 1 đơn mới tính hoàn thành ca. */
    targetOrders: 10,
  },
  /** Mục tiêu chung tuần "Phố Sạch": mỗi ca Dọn rác +1 điểm toàn server; đạt mốc thì người đã góp ≥1 ca nhận thưởng. */
  cleanStreet: {
    pointsPerShift: 1,
    weeklyGoal: 100,
    weeklyRewardTickets: 20,
  },
} as const;

export const JOB_LOCATIONS: Readonly<Record<JobCode, readonly string[]>> = {
  cleanup: JOBS_CONFIG.cleanup.areas,
  paper: [JOBS_CONFIG.paper.poi],
  stall: [JOBS_CONFIG.stall.poi],
};

export const jobAt = (poi: string): JobCode | null =>
  JOB_CODES.find((job) => JOB_LOCATIONS[job].includes(poi)) ?? null;

export type TicketShopItemDef =
  | { readonly code: string; readonly name: string; readonly priceTickets: number; readonly kind: "decor"; readonly decorCode: string }
  | { readonly code: string; readonly name: string; readonly priceTickets: number; readonly kind: "title"; readonly titleCode: string }
  | { readonly code: string; readonly name: string; readonly priceTickets: number; readonly kind: "emote"; readonly emoteCode: "triumph" };

/** Quầy Đổi Quà bằng Phiếu Giải Trí tại Khu Trò Chơi Anh Phúc (28.7, chốt 26/11/2026). */
export const TICKET_SHOP_POI = "khu_tro_choi" as const;

export const TICKET_SHOP_ITEMS: readonly TicketShopItemDef[] = [
  { code: "decor_ghe_cau_go", name: "Ghế Câu Gỗ", priceTickets: 60, kind: "decor", decorCode: "decor_ghe_cau_go" },
  { code: "decor_bo_am_tra", name: "Bộ Ấm Trà Đất", priceTickets: 70, kind: "decor", decorCode: "decor_bo_am_tra" },
  { code: "decor_chau_bo_ket", name: "Chậu Bồ Kết", priceTickets: 80, kind: "decor", decorCode: "decor_chau_bo_ket" },
  { code: "decor_den_long_giay", name: "Đèn Lồng Giấy", priceTickets: 90, kind: "decor", decorCode: "decor_den_long_giay" },
  { code: "decor_nha_go_cho", name: "Nhà Gỗ Cho Chó", priceTickets: 110, kind: "decor", decorCode: "decor_nha_go_cho" },
  { code: "decor_xe_phuong_hoang", name: "Xe Đạp Phượng Hoàng", priceTickets: 130, kind: "decor", decorCode: "decor_xe_phuong_hoang" },
  { code: "title_ky_thu_pho", name: 'Danh hiệu "Kỳ Thủ Phố"', priceTickets: 150, kind: "title", titleCode: "ky_thu_pho" },
  { code: "emote_triumph", name: 'Biểu cảm "Đắc thắng" 🏆', priceTickets: 200, kind: "emote", emoteCode: "triumph" },
] as const;
