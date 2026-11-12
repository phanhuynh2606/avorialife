// =============================================================
// Chăn nuôi (Livestock) — số liệu theo trang 27 mục 3, 10.2 và Phụ lục H.1, L
// =============================================================

export type BarnType = "CHICKEN" | "COW" | "PIG";

export interface ItemSpec {
  code: string;
  name: string;
  sellXu: number;
}

export interface BarnTier {
  tier: number;
  capacity: number;
  unlockLevel: number;
  costXu: number;
}

export interface LivestockConfig {
  type: BarnType;
  name: string;
  unlockLevel: number;
  animalCostXu: number;
  /** PRODUCE: đẻ trứng/cho sữa lặp lại; MEAT: nuôi 1 lứa rồi xuất chuồng. */
  kind: "PRODUCE" | "MEAT";
  cycleMinutes: number;
  feedPerCycle: number;
  xpPerCycle: number;
  product?: ItemSpec & { quantity: number };
  /** Heo: bán nguyên con hoặc xẻ thịt. */
  meat?: { wholeXu: number; cut: ItemSpec & { quantity: number } };
  feed: {
    code: string;
    name: string;
    bagPriceXu: number;
    portionsPerBag: number;
    /** Nông sản thay cho 1 phần thức ăn. */
    cropRecipe: Record<string, number>;
  };
  tiers: BarnTier[];
}

export const LIVESTOCK_CONFIG: Record<BarnType, LivestockConfig> = {
  CHICKEN: {
    type: "CHICKEN",
    name: "Gà",
    unlockLevel: 7,
    animalCostXu: 50,
    kind: "PRODUCE",
    cycleMinutes: 20,
    feedPerCycle: 1,
    xpPerCycle: 15,
    product: { code: "prod_egg", name: "Trứng Gà", sellXu: 15, quantity: 1 },
    feed: {
      code: "feed_chicken",
      name: "Cám Gà",
      bagPriceXu: 50,
      portionsPerBag: 10,
      cropRecipe: { crop_wheat: 1 },
    },
    tiers: [
      { tier: 1, capacity: 4, unlockLevel: 7, costXu: 300 },
      { tier: 2, capacity: 6, unlockLevel: 10, costXu: 800 },
      { tier: 3, capacity: 8, unlockLevel: 16, costXu: 1500 },
    ],
  },
  COW: {
    type: "COW",
    name: "Bò Sữa",
    unlockLevel: 12,
    animalCostXu: 200,
    kind: "PRODUCE",
    cycleMinutes: 40,
    feedPerCycle: 1,
    xpPerCycle: 35,
    product: { code: "prod_milk", name: "Sữa Tươi", sellXu: 35, quantity: 1 },
    feed: {
      code: "feed_cow",
      name: "Cỏ Khô",
      bagPriceXu: 150,
      portionsPerBag: 10,
      cropRecipe: { crop_wheat: 1, crop_corn: 1 },
    },
    tiers: [
      { tier: 1, capacity: 4, unlockLevel: 12, costXu: 1500 },
      { tier: 2, capacity: 6, unlockLevel: 14, costXu: 2500 },
      { tier: 3, capacity: 8, unlockLevel: 18, costXu: 4000 },
    ],
  },
  PIG: {
    type: "PIG",
    name: "Heo Thịt",
    unlockLevel: 14,
    animalCostXu: 120,
    kind: "MEAT",
    cycleMinutes: 90,
    feedPerCycle: 2,
    xpPerCycle: 70,
    meat: {
      wholeXu: 240,
      cut: { code: "meat_pork", name: "Thịt Ba Chỉ", sellXu: 85, quantity: 3 },
    },
    feed: {
      code: "feed_pig",
      name: "Cám Heo",
      bagPriceXu: 200,
      portionsPerBag: 10,
      cropRecipe: { crop_corn: 1, crop_carrot: 1 },
    },
    tiers: [
      { tier: 1, capacity: 4, unlockLevel: 14, costXu: 1200 },
      { tier: 2, capacity: 6, unlockLevel: 16, costXu: 2000 },
      { tier: 3, capacity: 8, unlockLevel: 20, costXu: 3500 },
    ],
  },
};

/** Máng chứa đủ 2 chu kỳ cho cả chuồng đầy. */
export function getTroughCapacity(cfg: LivestockConfig, tier: number): number {
  const capacity = cfg.tiers.find((t) => t.tier === tier)?.capacity ?? 0;
  return capacity * 2 * cfg.feedPerCycle;
}

/** Số chu kỳ chưa nhận tối đa: vật nuôi lấy sản phẩm tích 2 (offline), heo chỉ 1 lứa. */
export function getMaxPendingCycles(cfg: LivestockConfig): number {
  return cfg.kind === "PRODUCE" ? 2 : 1;
}

export interface AnimalState {
  id: string;
  cycleStartedAt: Date | null;
  pendingCycles: number;
  /** Version config livestock của chu kỳ đang chạy; null = bản ghi cũ trước khi có version. */
  configVersion: number | null;
}

/** Config hiện hành (cho chu kỳ mới) và config theo version (cho chu kỳ đang chạy). */
export interface LivestockConfigSet {
  version: number;
  current: LivestockConfig;
  byVersion: (version: number) => LivestockConfig;
}

/**
 * Quyết toán chuồng theo timestamp (không tick offline): chu kỳ xong theo thứ tự thời gian,
 * mỗi chu kỳ mới lấy thức ăn từ máng; hết máng hoặc đủ chu kỳ chờ nhận thì con vật dừng.
 * Chu kỳ đang chạy giữ thời lượng của version đã ghi; chu kỳ mới dùng version hiện hành.
 */
export function settleBarn(
  cfgs: LivestockConfigSet,
  feedPortions: number,
  animals: AnimalState[],
  now: Date,
): { feedPortions: number; animals: AnimalState[] } {
  const cfg = cfgs.current;
  const maxPending = getMaxPendingCycles(cfg);
  const state = animals.map((a) => ({ ...a }));
  const endOf = (a: AnimalState) =>
    a.cycleStartedAt!.getTime() +
    (a.configVersion == null || a.configVersion === cfgs.version
      ? cfg
      : cfgs.byVersion(a.configVersion)
    ).cycleMinutes *
      60 *
      1000;
  let portions = feedPortions;

  for (;;) {
    let next: (typeof state)[number] | undefined;
    for (const a of state) {
      if (!a.cycleStartedAt || endOf(a) > now.getTime()) continue;
      if (!next || endOf(a) < endOf(next)) next = a;
    }
    if (!next) break;
    const end = new Date(endOf(next));
    next.pendingCycles += 1;
    if (next.pendingCycles < maxPending && portions >= cfg.feedPerCycle) {
      portions -= cfg.feedPerCycle;
      next.cycleStartedAt = end;
      next.configVersion = cfgs.version;
    } else {
      next.cycleStartedAt = null;
    }
  }

  // Con đang đứng chờ chỉ chạy lại khi có thức ăn mới (đổ máng) hoặc vừa nhận sản phẩm, tức là "bây giờ"
  for (const a of state) {
    if (
      !a.cycleStartedAt &&
      a.pendingCycles < maxPending &&
      portions >= cfg.feedPerCycle
    ) {
      portions -= cfg.feedPerCycle;
      a.cycleStartedAt = now;
      a.configVersion = cfgs.version;
    }
  }
  return { feedPortions: portions, animals: state };
}
