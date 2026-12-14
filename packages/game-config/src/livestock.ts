// =============================================================
// Chăn nuôi (Livestock) — số liệu theo trang 27 mục 3, 10.2 và Phụ lục H.1, L
// =============================================================

export type BarnType = "CHICKEN" | "COW" | "PIG" | "FISH";
/** Loài vật nuôi; vịt sống chung chuồng gà (ADR-032), cá sống ở ao (chuồng FISH). */
export type Species = BarnType | "DUCK";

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
  type: Species;
  /** Chuồng chứa loài này; bỏ trống = chuồng cùng tên. Loài ở nhờ (vịt) dùng máng và bậc của chuồng chủ. */
  barn?: BarnType;
  name: string;
  unlockLevel: number;
  animalCostXu: number;
  /** PRODUCE: đẻ trứng/cho sữa lặp lại; MEAT: nuôi 1 lứa rồi xuất chuồng. */
  kind: "PRODUCE" | "MEAT";
  cycleMinutes: number;
  feedPerCycle: number;
  xpPerCycle: number;
  product?: ItemSpec & { quantity: number };
  /** Heo, cá: bán nguyên con/cả mẻ hoặc xẻ thịt. */
  meat?: { wholeXu: number; cut: ItemSpec & { quantity: number } };
  /** PRODUCE: đủ số lứa này thì già, ngừng cho sản phẩm, chỉ còn Làm thịt (PO chốt 05/12/2026: mọi loài có vòng đời). */
  lifespanCycles?: number;
  /** PRODUCE: thịt nhận khi Làm thịt con đã già (~90% giá giống). */
  oldMeat?: ItemSpec & { quantity: number };
  feed?: FeedSpec;
  tiers?: BarnTier[];
}

export interface FeedSpec {
  code: string;
  name: string;
  bagPriceXu: number;
  portionsPerBag: number;
  /** Nông sản thay cho 1 phần thức ăn. */
  cropRecipe: Record<string, number>;
}

/** Config của loài chủ chuồng: luôn có máng và bậc chuồng. */
export type BarnConfig = LivestockConfig & {
  feed: FeedSpec;
  tiers: BarnTier[];
};
export type LivestockSet = Partial<Record<Species, LivestockConfig>>;

/** Chuồng mà loài sống trong đó. */
export const barnOf = (cfg: LivestockConfig): BarnType =>
  cfg.barn ?? (cfg.type as BarnType);

/** Config chủ chuồng (máng, bậc); undefined khi bản config chưa có loại chuồng này. */
export function barnConfig(all: LivestockSet, barn: BarnType) {
  return all[barn] as BarnConfig | undefined;
}

export const LIVESTOCK_CONFIG: Record<Species, LivestockConfig> = {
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
    lifespanCycles: 6,
    oldMeat: { code: "meat_chicken", name: "Thịt Gà", sellXu: 45, quantity: 1 },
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
  DUCK: {
    type: "DUCK",
    barn: "CHICKEN",
    name: "Vịt",
    unlockLevel: 7,
    animalCostXu: 60,
    kind: "PRODUCE",
    cycleMinutes: 25,
    feedPerCycle: 1,
    xpPerCycle: 18,
    product: {
      code: "prod_duck_egg",
      name: "Trứng Vịt",
      sellXu: 18,
      quantity: 1,
    },
    lifespanCycles: 6,
    oldMeat: { code: "meat_duck", name: "Thịt Vịt", sellXu: 55, quantity: 1 },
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
    lifespanCycles: 8,
    oldMeat: { code: "meat_beef", name: "Thịt Bò", sellXu: 60, quantity: 3 },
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
  // Ao cá Lv 17 (trang 27 mục 3.1, H): nuôi theo mẻ như heo; số theo mô phỏng docs/handoff/gameplay/livestock-lifecycle-sim.md (PO chốt 05/12/2026)
  FISH: {
    type: "FISH",
    name: "Cá Đồng",
    unlockLevel: 17,
    animalCostXu: 80,
    kind: "MEAT",
    cycleMinutes: 120,
    feedPerCycle: 2,
    xpPerCycle: 90,
    meat: {
      wholeXu: 215,
      cut: { code: "prod_fish", name: "Cá Tươi", sellXu: 60, quantity: 4 },
    },
    feed: {
      code: "feed_fish",
      name: "Thính Cá",
      bagPriceXu: 100,
      portionsPerBag: 10,
      cropRecipe: { crop_corn: 1 },
    },
    tiers: [
      { tier: 1, capacity: 4, unlockLevel: 17, costXu: 2500 },
      { tier: 2, capacity: 6, unlockLevel: 18, costXu: 4000 },
      { tier: 3, capacity: 8, unlockLevel: 20, costXu: 6500 },
    ],
  },
};

/** Máng chứa đủ 2 chu kỳ cho cả chuồng đầy. */
export function getTroughCapacity(cfg: BarnConfig, tier: number): number {
  const capacity = cfg.tiers.find((t) => t.tier === tier)?.capacity ?? 0;
  return capacity * 2 * cfg.feedPerCycle;
}

/** Số chu kỳ chưa nhận tối đa: loài lấy sản phẩm tích 2 (offline), loài lấy thịt chỉ 1 lứa. */
export function getMaxPendingCycles(cfg: LivestockConfig): number {
  return cfg.kind === "PRODUCE" ? 2 : 1;
}

export interface AnimalState {
  id: string;
  species: Species;
  cycleStartedAt: Date | null;
  pendingCycles: number;
  cyclesDone: number;
  /** Version của chu kỳ đang chạy hoặc chạy gần nhất nếu đang chờ nhận. */
  configVersion: number | null;
  createdAt?: Date;
}

export function isOld(cfg: LivestockConfig, animal: Pick<AnimalState, "cyclesDone">): boolean {
  const lifespan = cfg.lifespanCycles ?? LIVESTOCK_CONFIG[cfg.type].lifespanCycles;
  return cfg.kind === "PRODUCE" && lifespan !== undefined && animal.cyclesDone >= lifespan;
}

/** Config hiện hành (cho chu kỳ mới) và config theo version (cho chu kỳ đang chạy), mọi loài. */
export interface LivestockConfigSet {
  version: number;
  current: LivestockSet;
  byVersion: (version: number) => LivestockSet;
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
  // Chuồng chung (gà + vịt): mỗi con chạy theo config loài của nó, cùng ăn 1 máng
  const cur = (a: AnimalState) => cfgs.current[a.species]!;
  const state = animals.map((a) => ({ ...a }));
  const endOf = (a: AnimalState) =>
    a.cycleStartedAt!.getTime() +
    (a.configVersion == null || a.configVersion === cfgs.version
      ? cur(a)
      : (cfgs.byVersion(a.configVersion)[a.species] ?? cur(a))
    ).cycleMinutes *
      60 *
      1000;
  let portions = feedPortions;
  const canEat = (a: AnimalState) =>
    !isOld(cur(a), a) &&
    a.pendingCycles < getMaxPendingCycles(cur(a)) &&
    portions >= cur(a).feedPerCycle;

  for (;;) {
    let next: (typeof state)[number] | undefined;
    for (const a of state) {
      if (!a.cycleStartedAt || endOf(a) > now.getTime()) continue;
      if (!next || endOf(a) < endOf(next)) next = a;
    }
    if (!next) break;
    const end = new Date(endOf(next));
    next.pendingCycles += 1;
    next.cyclesDone += 1;
    if (canEat(next)) {
      portions -= cur(next).feedPerCycle;
      next.cycleStartedAt = end;
      next.configVersion = cfgs.version;
    } else {
      next.cycleStartedAt = null;
    }
  }

  // Con đang đứng chờ chỉ chạy lại khi có thức ăn mới (đổ máng) hoặc vừa nhận sản phẩm, tức là "bây giờ"
  for (const a of state) {
    if (!a.cycleStartedAt && canEat(a)) {
      portions -= cur(a).feedPerCycle;
      a.cycleStartedAt = now;
      a.configVersion = cfgs.version;
    }
  }
  return { feedPortions: portions, animals: state };
}
