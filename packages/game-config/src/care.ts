// =============================================================
// Chăm sóc đất, héo, phân bón (PD-09, ADR-037) — số theo trang 28.1, chỉnh qua config domain "care"
// =============================================================

export interface FertilizerSpec {
  code: string;
  name: string;
  unlockLevel: number;
  priceXu: number;
  /** Phần thời gian còn lại bị cắt bớt (0,3 = giảm 30%). */
  reduction: number;
}

export const PREMIUM_FERTILIZER = {
  code: "fert_premium",
  name: "Phân Bón Hảo Hạng",
  unlockLevel: 10,
  priceXu: 50,
  reduction: 0.5,
} satisfies FertilizerSpec;

export const CARE_CONFIG = {
  rotationXpBonus: 0.12,
  masteryBronze: 50,
  masterySilver: 200,
  masteryGold: 600,
  masteryReduction: 0.05,
  dryMultiplier: 1.25,
  // Gieo xong đất ẩm sẵn; khô lại sau phần này của thời gian lớn (cây ngắn hơn minGrowSecondsForDry không bao giờ khô)
  dryAfterFraction: 0.5,
  minGrowSecondsForDry: 600,
  pestChance: 0.25,
  weedChance: 0.25,
  minGrowSecondsForPests: 600,
  witherAfterSeconds: 86400,
  penaltyPerIssue: 1,
  // Thu/chăm/gieo cả vườn mở ở cấp này (PD-21)
  batchUnlockLevel: 5,
  plotExpand: { xuPerIndex: 25, energy: 5 },
  fertilizers: {
    fert_basic: {
      code: "fert_basic",
      name: "Phân Bón Thường",
      unlockLevel: 2,
      priceXu: 20,
      reduction: 0.3,
    },
    [PREMIUM_FERTILIZER.code]: PREMIUM_FERTILIZER,
  } as Record<string, FertilizerSpec>,
};

export type CareConfig = typeof CARE_CONFIG;

/** Chi phí khai hoang theo plotIndex đếm từ 0 và cấu hình care.plotExpand. */
export function calculatePlotUnlockCost(
  plotIndex: number,
  cost: CareConfig["plotExpand"] = CARE_CONFIG.plotExpand,
): { goldCost: number; energyCost: number } {
  return {
    goldCost: Math.max(0, plotIndex * cost.xuPerIndex),
    energyCost: cost.energy,
  };
}

// FNV-1a 32 bit → [0, 1): cùng ô + cùng lúc gieo luôn ra cùng kết quả, server tính lại được
export function hashUnit(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h / 2 ** 32;
}

/** Sâu/cỏ quyết định lúc gieo, chỉ với cây lớn ≥ minGrowSecondsForPests. */
export function rollPlotIssues(
  plotId: string,
  plantedAt: Date,
  growSeconds: number,
  care: Pick<
    CareConfig,
    "pestChance" | "weedChance" | "minGrowSecondsForPests"
  >,
): { hasBug: boolean; hasWeed: boolean } {
  if (growSeconds < care.minGrowSecondsForPests)
    return { hasBug: false, hasWeed: false };
  const seed = `${plotId}:${plantedAt.getTime()}`;
  return {
    hasBug: hashUnit(`${seed}:pest`) < care.pestChance,
    hasWeed: hashUnit(`${seed}:weed`) < care.weedChance,
  };
}

type DryCare = Pick<CareConfig, "dryMultiplier" | "dryAfterFraction" | "minGrowSecondsForDry">;

/** Lúc đất khô lại (null = cây ngắn, không bao giờ khô). */
export function dryAt(plantedAt: Date, growSeconds: number, care: DryCare): Date | null {
  if (growSeconds < care.minGrowSecondsForDry) return null;
  return new Date(plantedAt.getTime() + growSeconds * care.dryAfterFraction * 1000);
}

/** Đất đang khô cần tưới: đã qua mốc khô mà chưa tưới lại. */
export function isDry(
  plot: { plantedAt: Date | null; hasWater: boolean },
  growSeconds: number,
  now: Date,
  care: DryCare,
): boolean {
  if (plot.hasWater || !plot.plantedAt) return false;
  const at = dryAt(plot.plantedAt, growSeconds, care);
  return !!at && now.getTime() >= at.getTime();
}

/** Thời điểm chín lúc gieo, giả định không tưới lại: nửa đầu đúng tốc độ, phần sau khi khô chậm dryMultiplier lần. */
export function dryHarvestDue(plantedAt: Date, growSeconds: number, care: DryCare): Date {
  const f = growSeconds < care.minGrowSecondsForDry ? 1 : care.dryAfterFraction;
  return new Date(plantedAt.getTime() + growSeconds * (f + (1 - f) * care.dryMultiplier) * 1000);
}

/** Tưới lúc đất khô: phần thời gian còn lại nhanh lại đúng tốc độ (chia dryMultiplier), giữ tác dụng phân đã bón. */
export function wateredHarvestDue(due: Date, now: Date, care: Pick<CareConfig, "dryMultiplier">): Date {
  const left = Math.max(0, due.getTime() - now.getTime());
  return new Date(now.getTime() + left / care.dryMultiplier);
}

/** Bón phân: cắt `reduction` phần thời gian còn lại. */
export function fertilizedHarvestDue(
  due: Date,
  now: Date,
  reduction: number,
): Date {
  const remaining = Math.max(0, due.getTime() - now.getTime());
  return new Date(now.getTime() + remaining * (1 - reduction));
}

/** Chín quá witherAfterSeconds mà chưa thu thì héo (tính lazy khi đọc). */
export function isWithered(
  due: Date,
  now: Date,
  care: Pick<CareConfig, "witherAfterSeconds">,
): boolean {
  return now.getTime() >= due.getTime() + care.witherAfterSeconds * 1000;
}

/** Sản lượng sau phạt sâu/cỏ còn lại lúc thu, tối thiểu 1. */
export function harvestYield(
  base: number,
  issues: { hasBug: boolean; hasWeed: boolean },
  care: Pick<CareConfig, "penaltyPerIssue">,
): number {
  const count = Number(issues.hasBug) + Number(issues.hasWeed);
  return Math.max(1, base - count * care.penaltyPerIssue);
}

/** Tổng số đơn vị được trộm khỏi 1 ô/cây mỗi vụ (PD-05): sản lượng nhỏ thì 0, còn lại ≥ 1. */
export function stealCap(
  baseYield: number,
  steal: { ratio: number; minYieldExclusive: number },
): number {
  if (baseYield <= steal.minYieldExclusive) return 0;
  return Math.max(1, Math.floor(baseYield * steal.ratio));
}

/** Bậc Tai tiếng của một số điểm (UPG-06): bậc có fromScore lớn nhất mà không vượt điểm. */
export function notorietyTier(
  score: number,
  tiers: readonly { fromScore: number; name: string }[],
): { index: number; name: string } {
  let index = 0;
  tiers.forEach((tier, i) => {
    if (tier.fromScore <= score) index = i;
  });
  return { index, name: tiers[index]!.name };
}

export function cropMastery(count: number, care: CareConfig) {
  const targets = [care.masteryBronze, care.masterySilver, care.masteryGold];
  const tier = targets.filter(target => count >= target).length;
  return { tier, target: targets[tier] ?? care.masteryGold, multiplier: 1 - tier * care.masteryReduction };
}

export function rotationBonus(previous: string | null | undefined, family: string | undefined, care: CareConfig) {
  return previous && family && previous !== family ? care.rotationXpBonus : 0;
}
