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

export const CARE_CONFIG = {
  dryMultiplier: 1.25,
  pestChance: 0.25,
  weedChance: 0.25,
  minGrowSecondsForPests: 600,
  witherAfterSeconds: 86400,
  penaltyPerIssue: 1,
  // Thu/chăm/gieo cả vườn mở ở cấp này (PD-21)
  batchUnlockLevel: 5,
  fertilizers: {
    fert_basic: {
      code: "fert_basic",
      name: "Phân Bón Thường",
      unlockLevel: 2,
      priceXu: 20,
      reduction: 0.3,
    },
    fert_premium: {
      code: "fert_premium",
      name: "Phân Bón Hảo Hạng",
      unlockLevel: 10,
      priceXu: 50,
      reduction: 0.5,
    },
  } as Record<string, FertilizerSpec>,
};

export type CareConfig = typeof CARE_CONFIG;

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

/** Thời điểm chín khi vừa gieo: đất khô nên lâu hơn dryMultiplier lần. */
export function dryHarvestDue(
  plantedAt: Date,
  growSeconds: number,
  care: Pick<CareConfig, "dryMultiplier">,
): Date {
  return new Date(
    plantedAt.getTime() + growSeconds * care.dryMultiplier * 1000,
  );
}

/**
 * Tưới: bỏ phần chậm do đất khô. Trừ đúng phần khô (không đặt lại về planted_at + grow)
 * để phân bón đã bón trước đó không bị mất tác dụng.
 */
export function wateredHarvestDue(
  due: Date,
  growSeconds: number,
  now: Date,
  care: Pick<CareConfig, "dryMultiplier">,
): Date {
  const dryExtraMs = growSeconds * (care.dryMultiplier - 1) * 1000;
  return new Date(Math.max(now.getTime(), due.getTime() - dryExtraMs));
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
