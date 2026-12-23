import { z } from "zod";
import { WORLD_CONFIG } from "./world";

// Làm thêm ngoài phố, Phiếu Giải Trí, Quầy Đổi Quà và mục tiêu tuần "Phố Sạch" (28.7, task 62).
// Không tốn Thể lực, không XP; trần ca và Xu/ngày cộng chung mọi việc; trần Phiếu Giải Trí dùng chung với mini-game (30/ngày).

export const JOB_CODES = ["cleanup", "paper", "stall", "pour", "snip", "repair", "papers"] as const;
export type JobCode = (typeof JOB_CODES)[number];

export const STALL_INGREDIENTS = [
  { code: "banh_mi", name: "Bánh mì" },
  { code: "pate", name: "Pa-tê" },
  { code: "bun", name: "Bún" },
  { code: "cha", name: "Chả nướng" },
  { code: "rau", name: "Rau thơm" },
  { code: "nuoc_cham", name: "Nước chấm" },
] as const;

export type StallIngredientCode = (typeof STALL_INGREDIENTS)[number]["code"];

export interface StallRecipeDef {
  readonly code: string;
  readonly name: string;
  readonly steps: readonly StallIngredientCode[];
}

export const STALL_RECIPES: readonly StallRecipeDef[] = [
  { code: "banh_mi_pate", name: "Bánh mì pa-tê", steps: ["banh_mi", "pate", "rau"] },
  { code: "banh_mi_cha", name: "Bánh mì chả", steps: ["banh_mi", "pate", "cha", "rau"] },
  { code: "bun_cha", name: "Bún chả", steps: ["bun", "cha", "rau", "nuoc_cham"] },
  { code: "bun_tron", name: "Bún trộn", steps: ["bun", "rau", "nuoc_cham"] },
  { code: "cha_cham", name: "Chả nướng chấm", steps: ["cha", "rau", "nuoc_cham"] },
] as const;

const FIRST_JOB_LEVEL = 3;
const OTHER_JOBS_LEVEL = 10;
const PAPER_DEADLINE = { walkSpeed: WORLD_CONFIG.walkSpeed, perStopSeconds: 3, slack: 1.2 };
const STALL_DIFFICULTY = { orderSecondsStart: 16, orderSecondsMin: 6, stepDown: 2, wrongPenaltySeconds: 2 };

export const RESTAURANT = "restaurant";
export const RETAIL = "retail";
export const RETAIL_POI = "tiem_tien_loi";
export const BARISTA = "barista";
const positive = z.number().int().positive().max(100000);
export const SHOP_CAPACITY = 36;
const business = z.object({
  ownerRank: positive.max(5).default(4),
  playersPerShop: positive.default(20),
  minShops: positive.max(SHOP_CAPACITY).default(4),
  maxShops: positive.max(SHOP_CAPACITY).default(SHOP_CAPACITY),
  shopRent: positive.default(800),
  renewalHours: positive.max(168).default(2),
  salesPct: positive.max(500).default(150),
  supplyPct: positive.max(100).default(25),
  salesTaxPct: positive.max(100).default(10),
  payrollPct: positive.max(200).default(100),
}).strict().refine(b => b.minShops <= b.maxShops &&
  b.salesPct * (100 - b.salesTaxPct) >= (b.supplyPct + b.payrollPct) * 100,
  "Số lô tối thiểu phải hợp lệ và doanh thu sau thuế phải đủ trả lương và nguyên liệu");
export const CareerRules = z.object({
  business: business.default({}),
  diningInviteSeconds:positive.default(30),
  diningCooldownSeconds:positive.default(10),
  diningGraceSeconds:positive.default(30),
  kitchenPrepSeconds:positive.max(30).default(2),
  changeOrderRank:positive.max(5).default(3),
  kitchenSeconds:positive.max(30).default(4),
  restaurantTitles:z.array(z.string().trim().min(1).max(40)).length(5).default(["Học việc","Phục vụ","Phục vụ chính","Trưởng ca","Bậc thầy"]),
  retailPrices:z.tuple([positive,positive,positive]).default([12,8,10]),
  retailNotes:z.array(positive).min(2).max(8).refine(a=>a.includes(1)).default([20,10,5,2,1]),
  retailCash:positive.default(50),
  transferSeconds:positive.max(30).default(4),
  customerSeconds:positive.max(120).default(20),
  retailTitles:z.array(z.string().trim().min(1).max(40)).length(5).default(["Học việc","Thu ngân","Nhân viên chính","Trưởng ca","Bậc thầy"]),
  careerRanks: z.array(z.object({
    level: positive.max(50), points: z.number().int().nonnegative(), pay: positive,
    title: z.string().trim().min(1).max(32), drink: z.string().trim().min(1).max(40),
  }).strict()).length(5).refine(a => a.every((r,i) => i === 0 ? r.level === 1 && r.points === 0 :
    r.level > a[i-1]!.level && r.points > a[i-1]!.points && r.pay > a[i-1]!.pay)).default([
    {level:1,points:0,pay:52,title:"Học việc",drink:"Trà sữa"},
    {level:5,points:50,pay:57,title:"Thợ pha",drink:"Trà đào"},
    {level:8,points:300,pay:130,title:"Chuyên viên",drink:"Matcha"},
    {level:10,points:1200,pay:326,title:"Nghệ nhân",drink:"Cà phê sữa"},
    {level:12,points:3000,pay:370,title:"Bậc thầy",drink:"Trà trái cây phối vị"},
  ]),
  practiceSeconds: positive.min(60).max(3600).default(600),
  shiftSeconds: positive.min(60).max(900).default(240),
  breakSeconds: positive.max(600).default(60),
  cups: positive.max(10).default(5),
  pourMs: positive.min(2000).max(10000).default(4000),
  tolerancePct: positive.max(25).default(10),
  cupXp: positive.default(14),
  careerBonuses: z.array(z.object({ count: positive, xp: positive }).strict()).max(10)
    .default([{count:10,xp:50},{count:20,xp:100},{count:40,xp:200}]),
  careerRates: z.array(z.object({ from: positive, percent: positive.max(100) }).strict()).min(1).max(10)
    .refine(a => a.every((r,i) => i === 0 ? r.from === 1 : r.from > a[i-1]!.from && r.percent <= a[i-1]!.percent))
    .default([{from:1,percent:100},{from:11,percent:50},{from:31,percent:10}]),
}).strict().refine(r=>r.retailCash>=Math.max(...r.retailPrices)*3 &&
  r.retailCash<=Math.max(...r.retailNotes)*10 && r.retailNotes.every((n,i,a)=>!i||n<a[i-1]!),
  "Tiền khách đưa phải đủ mua 3 món, mệnh giá giảm dần").refine(r=>r.retailPrices.every(p=>p<=100)&&r.retailCash<=100,
  "Giá mô phỏng tối đa 100 Xu");
export type CareerRules = z.infer<typeof CareerRules>;
export function careerRankIndex(rules: CareerRules, level: number, points: number) {
  return rules.careerRanks.filter(rank => rank.level <= level && rank.points <= points).length - 1;
}
export const JobsConfigSchema = z.object({
  career: CareerRules.default({}),
  cleanupBagsByShift: z.array(z.number().int().min(1).max(15)).min(1).max(3)
    .refine((counts) => counts.every((count, i) => i === 0 || count >= counts[i - 1]!), "Số túi của ca sau phải bằng hoặc nhiều hơn ca trước")
    .default([6, 10, 15]),
  cleanupMapHints: z.number().int().min(0).max(3).default(3),
  paperDeadline: z.object({
    walkSpeed: z.number().min(0.5).max(5).default(PAPER_DEADLINE.walkSpeed),
    perStopSeconds: z.number().min(0).max(60).default(PAPER_DEADLINE.perStopSeconds),
    slack: z.number().min(1).max(3).default(PAPER_DEADLINE.slack),
  }).strict().default(PAPER_DEADLINE),
  stallDifficulty: z.object({
    orderSecondsStart: z.number().min(1).max(90).default(STALL_DIFFICULTY.orderSecondsStart),
    orderSecondsMin: z.number().min(1).max(90).default(STALL_DIFFICULTY.orderSecondsMin),
    stepDown: z.number().min(0).max(90).default(STALL_DIFFICULTY.stepDown),
    wrongPenaltySeconds: z.number().min(0).max(90).default(STALL_DIFFICULTY.wrongPenaltySeconds),
  }).strict().refine((d) => d.orderSecondsMin <= d.orderSecondsStart, "Thời gian tối thiểu phải nhỏ hơn hoặc bằng thời gian món đầu").default(STALL_DIFFICULTY),
}).strict();

export type JobsConfig = z.infer<typeof JobsConfigSchema>;
export const DEFAULT_JOB_RULES = JobsConfigSchema.parse({});

export function cleanupBagsForShift(completedShifts: number, config: JobsConfig) {
  const counts = config.cleanupBagsByShift;
  return counts[Math.min(completedShifts, counts.length - 1)]!;
}

const counterJob = (name: string, poi: string, timeLimitSec: number, sweepMs: number, hits = 1) =>
  z
    .object({
      name: z.string().min(1),
      poi: z.string().min(1),
      timeLimitSec: z.number().int().positive(),
      unlockLevel: z.number().int().positive(),
      xuMin: z.number().int().positive(),
      xuMax: z.number().int().positive(),
      targetOrders: z.number().int().min(2),
      sweepMs: z.number().int().nonnegative(),
      hits: z.number().int().positive(),
      margin: z.number().positive().max(0.2),
      toleranceMs: z.number().int().nonnegative(),
    })
    .strict()
    .refine((d) => d.xuMin <= d.xuMax)
    .parse({
      name,
      poi,
      timeLimitSec,
      unlockLevel: OTHER_JOBS_LEVEL,
      xuMin: 40,
      xuMax: 80,
      targetOrders: 10,
      sweepMs,
      hits,
      margin: 0.1,
      toleranceMs: 120,
    });

export function jobGauge(elapsed: number, sweepMs: number, bounce: boolean) {
  const progress = Math.max(0, elapsed) / sweepMs;
  return bounce ? 1 - Math.abs(1 - (progress % 2)) : progress;
}

export const JOBS_CONFIG = {
  pour: counterJob("Rót trà đá", "tra_da_ba_tu", 50, 3000),
  snip: counterJob("Gội đầu / cắt tóc", "tiem_goi_dau", 50, 1600, 3),
  repair: counterJob("Sửa xe đạp", "tiem_xe_dap", 60, 0),
  papers: counterJob("Duyệt hồ sơ phường", "van_phong_phuong", 90, 0),
  ...DEFAULT_JOB_RULES,
  unlockLevel: FIRST_JOB_LEVEL,
  shiftsPerDay: 3,
  dailyXuCap: 240,
  /** Phiếu Giải Trí thưởng thêm mỗi ca làm thêm (cắt theo trần phiếu/ngày chung). */
  ticketPerShift: 10,
  /** Dọn rác: túi rác rải quanh tâm khu, đi ngang qua là nhặt; cộng +1 điểm Phố Sạch tuần. */
  cleanup: {
    name: "Dọn rác",
    unlockLevel: FIRST_JOB_LEVEL,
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
    // Mốc tính thưởng theo tuyến cũ, độc lập với hạn giờ hoàn thành.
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
  pour: [JOBS_CONFIG.pour.poi],
  snip: [JOBS_CONFIG.snip.poi],
  repair: [JOBS_CONFIG.repair.poi],
  papers: [JOBS_CONFIG.papers.poi],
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
