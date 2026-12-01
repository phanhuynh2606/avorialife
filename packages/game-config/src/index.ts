import { VEHICLES } from "./world";
import { PETS_CONFIG } from "./pets";
import { CHARACTERS_CONFIG } from "./characters";
import type { EnergyConfig, GameplayConfig } from "./config";
import { parseConfigPayload } from "./config";
import {
  DAILY_QUEST_POOL,
  DAILY_QUESTS_PER_DAY,
  STORY_QUESTS,
  TUTORIAL_QUESTS,
} from "./quest";
import { LIVESTOCK_CONFIG } from "./livestock";
import { CARE_CONFIG } from "./care";
import { FOOD_CONFIG } from "./food";
import { NEEDS_CONFIG } from "./needs";
import { COOKING_CONFIG } from "./cooking";
import { ORDERS_CONFIG } from "./orders";
import { CHAT_CONFIG } from "./chat";
import { MINIGAME_CONFIG } from "./minigame";
import { SIDE_TITLES } from "./side-quests";
import { EVENT_DEFINITIONS, OPENING_TITLE } from "./events";

export * from "./events";

export const MAX_LEVEL_CAP = 50;

/**
 * EXP cần để lên cấp kế tiếp (ADR-025): tuyến tính Lv 1–9 cho tân thủ lên nhanh, sau đó 100 × L^1.7.
 */
export function getRequiredXpForLevel(level: number): number {
  return level <= 9 ? level * 100 : Math.round(100 * level ** 1.7);
}

export interface LevelMilestone {
  level: number;
  xpRequired: number;
  unlockedPlotCount: number;
  unlockedFeatures: string[];
}

/**
 * Khởi tạo bảng mốc mở khóa 50 cấp đồng bộ 100% với công thức getRequiredXpForLevel.
 */
function buildMilestones(): LevelMilestone[] {
  const milestones: LevelMilestone[] = [];
  for (let lvl = 1; lvl <= MAX_LEVEL_CAP; lvl++) {
    // Sức chứa ô đất cơ bản: Cấp 1 mở 6 ô, mở rộng dần theo từng mốc đến tối đa 48 ô tại Cấp 20
    let plots = 6;
    if (lvl >= 20) plots = 48;
    else if (lvl >= 19) plots = 44;
    else if (lvl >= 18) plots = 40;
    else if (lvl >= 17) plots = 36;
    else if (lvl >= 15) plots = 32;
    else if (lvl >= 14) plots = 28;
    else if (lvl >= 12) plots = 24;
    else if (lvl >= 10) plots = 20;
    else if (lvl >= 9) plots = 16;
    else if (lvl >= 7) plots = 12;
    else if (lvl >= 5) plots = 10;
    else if (lvl >= 3) plots = 8;

    // Mở khóa Lv 1–20 theo bảng cấp v0.3 (PD-08, trang 28.1); Lv 21+ giữ bản cũ chờ thiết kế P2
    const features: string[] = [];
    if (lvl === 1)
      features.push("house_tier1", "phone", "plot_care", "tea_stall");
    if (lvl === 2) features.push("fertilizer_basic");
    if (lvl === 3) features.push("order_board");
    if (lvl === 4) features.push("visit_help_farm", "friends", "gifts");
    if (lvl === 5) features.push("starfruit_tree", "batch_actions", "bicycle");
    if (lvl === 6) features.push("tailor_shop");
    if (lvl === 7) features.push("chicken_duck_coop_tier1");
    if (lvl === 8) features.push("flea_market_4_stalls");
    if (lvl === 9) features.push("guard_dog_tier1");
    if (lvl === 10)
      features.push(
        "house_tier2",
        "home_chest_40",
        "chicken_coop_tier2",
        "fertilizer_premium",
        "part_time_job",
      );
    if (lvl === 11) features.push("steal_crops");
    if (lvl === 12) features.push("cow_barn_tier1");
    if (lvl === 13) features.push("park_bench_rest", "ben_sen_zone");
    if (lvl === 14) features.push("pig_pen_tier1", "cow_barn_tier2");
    if (lvl === 15)
      features.push(
        "house_tier3",
        "kitchen_2_stoves",
        "home_chest_60",
        "apple_tree",
        "flea_market_6_stalls",
      );
    if (lvl === 16) features.push("chicken_coop_tier3", "pig_pen_tier2");
    if (lvl === 17) features.push("fish_pond", "fishing");
    if (lvl === 18)
      features.push("vip_orders", "orange_tree", "cow_barn_tier3");
    if (lvl === 19) features.push("guard_dog_tier2");
    if (lvl === 20)
      features.push(
        "golden_tree",
        "pig_pen_tier3",
        "title_rich_farmer",
        "outfit_slot",
      );
    if (lvl === 22) features.push("bakery_pastry_shop");
    if (lvl === 24) features.push("cargo_ships_export");
    if (lvl === 25) features.push("cheese_dairy_factory");
    if (lvl === 26) features.push("greenhouse_secret_garden");
    if (lvl === 28) features.push("winery_juice_cellar");
    if (lvl === 30) features.push("marriage_couple_farm");
    if (lvl === 32) features.push("vip_kitchen_5star_restaurant");
    if (lvl === 35) features.push("guild_coop_farming");
    if (lvl === 38) features.push("train_freight_logistics");
    if (lvl === 40) features.push("automatic_sprinklers");
    if (lvl === 45) features.push("magic_scarecrow");
    if (lvl === 48) features.push("tibetan_mastiff_guard_dog");
    if (lvl === 50)
      features.push(
        "max_level_legend_title",
        "statue_in_plaza",
        "golden_tree_immortal",
      );

    milestones.push({
      level: lvl,
      xpRequired: getRequiredXpForLevel(lvl),
      unlockedPlotCount: Math.min(plots, 48),
      unlockedFeatures: features,
    });
  }
  return milestones;
}

export const LEVEL_MILESTONES: LevelMilestone[] = buildMilestones();

export function getLevelMilestone(level: number): LevelMilestone {
  const index = Math.min(Math.max(1, level), MAX_LEVEL_CAP) - 1;
  return LEVEL_MILESTONES[index]!;
}

/**
 * Chi phí khai hoang ô đất mới: Giá Xu = plotIndex * 25, tiêu hao 5 Thể lực.
 */
export function calculatePlotUnlockCost(plotIndex: number): {
  goldCost: number;
  energyCost: number;
} {
  return {
    goldCost: Math.max(0, plotIndex * 25),
    energyCost: 5,
  };
}

/**
 * Tính toán cộng kinh nghiệm: EXP thừa khi chạm Lv 50 chuyển 1:1 sang Reputation.
 */
export function calculateXpGain(
  currentLevel: number,
  currentXp: bigint,
  earnedXp: number,
  maxLevelCap = MAX_LEVEL_CAP,
): { newLevel: number; newXp: bigint; reputationGained: number } {
  if (currentLevel >= maxLevelCap) {
    return {
      newLevel: maxLevelCap,
      newXp: currentXp,
      reputationGained: earnedXp,
    };
  }

  let level = currentLevel;
  let xp = currentXp + BigInt(earnedXp);

  while (level < maxLevelCap) {
    const requiredXp = BigInt(getRequiredXpForLevel(level));
    if (xp >= requiredXp) {
      xp -= requiredXp;
      level += 1;
    } else {
      break;
    }
  }

  let reputationGained = 0;
  if (level >= maxLevelCap && xp > 0n) {
    reputationGained = Number(xp);
    xp = 0n;
  }

  return { newLevel: level, newXp: xp, reputationGained };
}

// =============================================================
// Crop Balancing Definition (Kinh tế Nông sản)
// =============================================================
export interface CropConfig {
  code: string;
  name: string;
  productCode: string;
  unlockLevel: number;
  seedCostXu: number;
  growSeconds: number;
  harvestQuantity: number;
  sellXuPerUnit: number;
  xpReward: number;
}

export const CROPS_CONFIG: Record<string, CropConfig> = {
  seed_wheat: {
    code: "seed_wheat",
    name: "Lúa Mì",
    productCode: "crop_wheat",
    unlockLevel: 1,
    seedCostXu: 5,
    growSeconds: 120,
    harvestQuantity: 2,
    sellXuPerUnit: 5,
    xpReward: 10,
  },
  seed_carrot: {
    code: "seed_carrot",
    name: "Cà Rốt",
    productCode: "crop_carrot",
    unlockLevel: 2,
    seedCostXu: 10,
    growSeconds: 300,
    harvestQuantity: 2,
    sellXuPerUnit: 10,
    xpReward: 25,
  },
  seed_corn: {
    code: "seed_corn",
    name: "Bắp Ngô",
    productCode: "crop_corn",
    unlockLevel: 3,
    seedCostXu: 15,
    growSeconds: 600,
    harvestQuantity: 3,
    sellXuPerUnit: 10,
    xpReward: 45,
  },
  seed_tomato: {
    code: "seed_tomato",
    name: "Cà Chua",
    productCode: "crop_tomato",
    unlockLevel: 4,
    seedCostXu: 25,
    growSeconds: 1200,
    harvestQuantity: 3,
    sellXuPerUnit: 18,
    xpReward: 60,
  },
  seed_strawberry: {
    code: "seed_strawberry",
    name: "Dâu Tây",
    productCode: "crop_strawberry",
    unlockLevel: 5,
    seedCostXu: 50,
    growSeconds: 2700,
    harvestQuantity: 4,
    sellXuPerUnit: 25,
    xpReward: 90,
  },
  // Cây Lv 6–20 (PD-10, trang 28.1): bán thô ≈ ×2 vốn, cây dài cho lúc offline
  seed_potato: {
    code: "seed_potato",
    name: "Khoai Tây",
    productCode: "crop_potato",
    unlockLevel: 6,
    seedCostXu: 30,
    growSeconds: 1800,
    harvestQuantity: 3,
    sellXuPerUnit: 20,
    xpReward: 75,
  },
  seed_watermelon: {
    code: "seed_watermelon",
    name: "Dưa Hấu",
    productCode: "crop_watermelon",
    unlockLevel: 8,
    seedCostXu: 60,
    growSeconds: 3600,
    harvestQuantity: 2,
    sellXuPerUnit: 60,
    xpReward: 110,
  },
  // Cây qua đêm: lãi mỗi lần trồng cao, Xu/giờ thấp hơn cây ngắn — cho người chơi bận (bài học review Avatar)
  seed_peanut: {
    code: "seed_peanut",
    name: "Đậu Phộng",
    productCode: "crop_peanut",
    unlockLevel: 9,
    seedCostXu: 160,
    growSeconds: 28800,
    harvestQuantity: 4,
    sellXuPerUnit: 80,
    xpReward: 240,
  },
  seed_sunflower: {
    code: "seed_sunflower",
    name: "Hướng Dương",
    productCode: "crop_sunflower",
    unlockLevel: 10,
    seedCostXu: 45,
    growSeconds: 5400,
    harvestQuantity: 3,
    sellXuPerUnit: 30,
    xpReward: 130,
  },
  seed_onion: {
    code: "seed_onion",
    name: "Hành Tây",
    productCode: "crop_onion",
    unlockLevel: 11,
    seedCostXu: 35,
    growSeconds: 2400,
    harvestQuantity: 4,
    sellXuPerUnit: 18,
    xpReward: 95,
  },
  // Cây qua đêm 12 giờ, cùng nguyên tắc Đậu Phộng
  seed_aloe: {
    code: "seed_aloe",
    name: "Nha Đam",
    productCode: "crop_aloe",
    unlockLevel: 12,
    seedCostXu: 240,
    growSeconds: 43200,
    harvestQuantity: 4,
    sellXuPerUnit: 120,
    xpReward: 320,
  },
  seed_pumpkin: {
    code: "seed_pumpkin",
    name: "Bí Đỏ",
    productCode: "crop_pumpkin",
    unlockLevel: 13,
    seedCostXu: 80,
    growSeconds: 7200,
    harvestQuantity: 2,
    sellXuPerUnit: 80,
    xpReward: 160,
  },
  seed_chili: {
    code: "seed_chili",
    name: "Ớt Cay",
    productCode: "crop_chili",
    unlockLevel: 14,
    seedCostXu: 40,
    growSeconds: 1800,
    harvestQuantity: 5,
    sellXuPerUnit: 16,
    xpReward: 90,
  },
  seed_sugarcane: {
    code: "seed_sugarcane",
    name: "Mía",
    productCode: "crop_sugarcane",
    unlockLevel: 16,
    seedCostXu: 100,
    growSeconds: 10800,
    harvestQuantity: 4,
    sellXuPerUnit: 50,
    xpReward: 210,
  },
  seed_rose: {
    code: "seed_rose",
    name: "Hoa Hồng",
    productCode: "crop_rose",
    unlockLevel: 19,
    seedCostXu: 150,
    growSeconds: 14400,
    harvestQuantity: 5,
    sellXuPerUnit: 60,
    xpReward: 260,
  },
};

export const ENERGY_CONFIG = {
  DEFAULT_MAX_ENERGY: 100,
  PLANT_SEED_COST: 2,
  CARE_PLOT_COST: 1,
  CARE_PLOT_XP: 2,
  CLEAR_WITHERED_COST: 1,
  HARVEST_COST: 2,
  NATURAL_RECOVER_MINUTES: 5,
  OVERNIGHT_HOURS: 6,
  FILL_TROUGH_COST: 1, // Đổ đầy máng: 1 Thể lực cho cả chuồng
  needs: NEEDS_CONFIG,
};

// Túi đồ (trang 27 mục 9): khởi đầu 30 ô, mỗi ô tối đa 99; nâng cấp +5 ô làm ở task 36
export const INVENTORY_CONFIG = {
  MAX_STACK: 99,
  BASE_SLOTS: 30,
  // Nâng túi +5 ô mỗi mốc, 30 → 50 (task 36)
  bagUpgrades: [
    { slots: 35, unlockLevel: 8, costXu: 500 },
    { slots: 40, unlockLevel: 10, costXu: 1500 },
    { slots: 45, unlockLevel: 13, costXu: 3000 },
    { slots: 50, unlockLevel: 16, costXu: 5000 },
  ],
};

// Trạng thái nhân vật mới (PD-13, trang 27 mục 8.2)
export const STARTING_STATE = {
  LEVEL: 1,
  ENERGY: 100,
  GOLD: 200, // PD-13: 200 Xu + 10 hạt Lúa Mì
  GEMS: 0,
  HOUSE_LEVEL: 1,
  PLOTS: 6,
  ITEMS: [
    {
      code: "seed_wheat",
      name: "Hạt giống Lúa Mì",
      type: "SEED",
      quantity: 10,
    },
  ],
};

// Đồ ăn Tiệm tiện lợi: ăn ngay tại quầy, giới hạn 3 bữa/ngày để Xu không đổi thành Thể lực vô hạn
export interface ShopMealConfig {
  code: string;
  name: string;
  priceXu: number;
  energy: number;
}

export const SHOP_MEALS: Record<string, ShopMealConfig> = {
  meal_yogurt: {
    code: "meal_yogurt",
    name: "Sữa Chua",
    priceXu: 15,
    energy: 20,
  },
  meal_sandwich: {
    code: "meal_sandwich",
    name: "Bánh Mì Kẹp",
    priceXu: 30,
    energy: 25,
  },
};

export const SHOP_MEALS_DAILY_LIMIT = 3;

// Ngồi nghỉ Trà Đá / Công Viên hồi Thể lực ×2 theo khối 10 phút, tối đa 60 phút/ngày (task 55)
export const REST_CONFIG = {
  teaPriceXu: 5,
  blockMinutes: 10,
  parkUnlockLevel: 13,
  multiplier: 2,
  maxMinutesPerDay: 60,
} as const;
import {
  GAME_DAY_OFFSET_MS,
  getGameDayStart,
  getGameWeekKey,
  getGameWeekStart,
} from "./game-day";
export { getGameDayStart, getGameWeekKey, getGameWeekStart };
export { HOUR_MS, DAY_MS, DAYS_PER_WEEK } from "./game-day";

/** Số bữa đã mua trong ngày game hiện tại; sang ngày mới thì coi như 0. */
export function getShopMealsToday(
  mealsCount: number,
  resetAt: Date | null,
  now = new Date(),
): number {
  return resetAt && resetAt.getTime() === getGameDayStart(now).getTime()
    ? mealsCount
    : 0;
}

/** Khóa ngày game dạng YYYY-MM-DD theo giờ Việt Nam. */
export function getGameDayKey(now = new Date()): string {
  return new Date(getGameDayStart(now).getTime() + GAME_DAY_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

/** Mốc "Khai hoang đủ mốc": các trần ô > 6 theo bảng level, thưởng xuPerPlot × (mốc − 6). */
export function getPlotMilestones(
  xuPerPlot = 10,
): { code: string; plots: number; rewardXu: number }[] {
  return [
    ...new Set(
      LEVEL_MILESTONES.map((m) => m.unlockedPlotCount).filter((n) => n > 6),
    ),
  ].map((plots) => ({
    code: `plot_milestone_${plots}`,
    plots,
    rewardXu: xuPerPlot * (plots - 6),
  }));
}

export const PLOT_MILESTONES = getPlotMilestones();

/**
 * Thể lực hồi tự nhiên (+1 mỗi NATURAL_RECOVER_MINUTES, offline ≥ OVERNIGHT_HOURS thì đầy).
 * Khi có `restUntil`, phần thời gian giao với [restUntil − blockMinutes, restUntil] được nhân ×multiplier.
 * `anchor` là mốc tính tiếp: quy đổi phần đã tiêu về thời gian thực để chốt nhiều lần không bị nhân hai lần.
 */
export interface EnergyRecoveryBonus {
  from: Date;
  until: Date;
  rate: number;
}

export function calculateLazyEnergyRecovery(
  currentEnergy: number,
  maxEnergy: number,
  lastTimestamp: Date,
  now = new Date(),
  energy: Pick<
    EnergyConfig,
    "NATURAL_RECOVER_MINUTES" | "OVERNIGHT_HOURS"
  > = ENERGY_CONFIG,
  restUntil?: Date | null,
  rest: { blockMinutes: number; multiplier: number } = REST_CONFIG,
  bonuses: readonly EnergyRecoveryBonus[] = [],
): { newEnergy: number; recovered: number; anchor: Date } {
  const t0 = lastTimestamp.getTime();
  const tNow = now.getTime();
  const elapsedMs = tNow - t0;
  if (currentEnergy >= maxEnergy || elapsedMs <= 0) {
    return {
      newEnergy: currentEnergy,
      recovered: 0,
      anchor: currentEnergy >= maxEnergy ? now : lastTimestamp,
    };
  }

  if (elapsedMs >= energy.OVERNIGHT_HOURS * 3600 * 1000) {
    return {
      newEnergy: maxEnergy,
      recovered: maxEnergy - currentEnergy,
      anchor: now,
    };
  }

  const rEnd = restUntil ? restUntil.getTime() : t0;
  const rStart = restUntil ? rEnd - rest.blockMinutes * 60 * 1000 : t0;
  const periods = [
    { from: rStart, until: rEnd },
    ...bonuses.map(({ from, until }) => ({ from: from.getTime(), until: until.getTime() })),
  ];
  const edges = [t0, ...periods.flatMap(({ from, until }) => [from, until])
    .filter((edge) => edge > t0 && edge < tNow).sort((a, b) => a - b), tNow];
  const segments = edges.slice(0, -1).map((start, i) => {
    const end = edges[i + 1]!;
    const bonus = Math.max(0, ...bonuses.filter(({ from, until }) => from.getTime() <= start && start < until.getTime())
      .map(({ rate }) => rate));
    const rate = (start >= rStart && start < rEnd ? rest.multiplier : 1) * (1 + bonus);
    return { start, rate, effectiveMs: (end - start) * rate };
  });
  const effectiveMs = segments.reduce((total, segment) => total + segment.effectiveMs, 0);

  const intervalMs = energy.NATURAL_RECOVER_MINUTES * 60 * 1000;
  const recovered = Math.min(
    Math.floor(effectiveMs / intervalMs),
    maxEnergy - currentEnergy,
  );
  const newEnergy = currentEnergy + recovered;
  let anchorMs = t0;
  if (newEnergy >= maxEnergy) {
    anchorMs = tNow;
  } else {
    let rem = recovered * intervalMs;
    for (const segment of segments) {
      if (rem <= segment.effectiveMs) {
        anchorMs = segment.start + rem / segment.rate;
        break;
      }
      rem -= segment.effectiveMs;
    }
  }
  return {
    newEnergy,
    recovered,
    anchor: new Date(anchorMs),
  };
}

// Tốc độ đi bộ cơ sở (đơn vị/giây) server dùng để chặn di chuyển bất thường
export const PLAYER_BASE_SPEED = 100;
export * from "./livestock";
export * from "./care";
export * from "./food";
export * from "./needs";
export * from "./cooking";
export * from "./orders";
export * from "./config";
export * from "./quest";

// Bản mặc định để seed v1 vào config_versions; khai báo ở đây (không ở config.ts) để không import vòng
/** Số ô rương theo cấp nhà: lấy mốc cao nhất đã đạt; nhà cấp 1 chưa có rương. */
export function getChestSlots(
  home: { houseLevels: { level: number; chestSlots: number }[] },
  houseLevel: number,
): number {
  return (
    home.houseLevels.filter((l) => l.level <= houseLevel).at(-1)?.chestSlots ??
    0
  );
}

// Nhà cấp 1 lúc tạo nhân vật chưa có rương; các bậc dưới là lần nâng (task 35)
export const HOME_CONFIG = {
  houseLevels: [
    {
      level: 2,
      unlockLevel: 10,
      costXu: 2000,
      buildMinutes: 120,
      chestSlots: 40,
      unlocks: ["chest"],
    },
    {
      level: 3,
      unlockLevel: 15,
      costXu: 6000,
      buildMinutes: 360,
      chestSlots: 60,
      unlocks: ["kitchen"],
    },
  ],
};

export * from "./pets";

export const DEFAULT_GAMEPLAY_CONFIG: GameplayConfig = {
  events: EVENT_DEFINITIONS,
  crops: CROPS_CONFIG,
  energy: ENERGY_CONFIG,
  inventory: INVENTORY_CONFIG,
  shop: {
    meals: SHOP_MEALS,
    mealsDailyLimit: SHOP_MEALS_DAILY_LIMIT,
    offers: {},
  },
  // Parse để điền mặc định (minLevel, enabled, deliver…) cho bản seed
  quest: parseConfigPayload("quest", {
    tutorial: TUTORIAL_QUESTS,
    dailyPool: DAILY_QUEST_POOL,
    dailyPerDay: DAILY_QUESTS_PER_DAY,
    dailyQuestBaseXu: 10,
    dailyQuestPerLevelXu: 2,
    dailyBonusBaseXu: 10,
    dailyBonusPerLevelXu: 2,
    dailyRerollsPerDay: 1,
    plotMilestoneXuPerPlot: 10,
    story: STORY_QUESTS,
  }),
  livestock: LIVESTOCK_CONFIG,
  care: CARE_CONFIG,
  food: FOOD_CONFIG,
  home: HOME_CONFIG,
  cooking: COOKING_CONFIG,
  orders: ORDERS_CONFIG,
  mail: { expireDays: 30, adminExpireDays: 90 },
  social: {
    unlockLevel: 4,
    maxFriends: 100,
    helpXp: 5,
    helpsPerDay: 20,
    helpsPerFarmPerDay: 5,
    heartsPerDay: 10,
    giftSendPerDay: 5,
    giftReceivePerDay: 10,
    giftMaxQuantity: 5,
  },
  // PD-14: quầy 4 (Lv 8) → 6 (Lv 15); Quầy Bác Ba bán 5 món/ngày giá 1,5×
  market: {
    unlockLevel: 8,
    stalls: [
      { level: 8, count: 4 },
      { level: 15, count: 6 },
    ],
    maxQuantity: 99,
    listingHours: 48,
    floorRatio: 1,
    ceilRatio: 2,
    feeRatio: 0.05,
    buysPerDay: 50,
    flagCeilTradesPerPair: 5,
    itemTypes: ["CROP", "FOOD", "MATERIAL"],
    npc: { itemsPerDay: 5, priceRatio: 1.5, perPlayerPerItem: 5 },
  },
  // PD-10: Khế có sẵn từ Lv 5, Táo/Cam mua cây giống, Cây Vàng thưởng S20
  trees: {
    harvestEnergy: 2,
    trees: [
      {
        code: "tree_starfruit",
        name: "Cây Khế",
        productCode: "crop_starfruit",
        productName: "Khế",
        unlockLevel: 5,
        source: "default",
        saplingXu: 0,
        matureSeconds: 0,
        cycleSeconds: 4 * 3600,
        yield: 6,
        sellXuPerUnit: 15,
        xp: 30,
        tradeable: true,
        stealable: true,
      },
      {
        code: "tree_apple",
        name: "Cây Táo",
        productCode: "crop_apple",
        productName: "Táo",
        unlockLevel: 15,
        source: "buy",
        saplingXu: 1500,
        matureSeconds: 12 * 3600,
        cycleSeconds: 6 * 3600,
        yield: 6,
        sellXuPerUnit: 30,
        xp: 60,
        tradeable: true,
        stealable: true,
      },
      {
        code: "tree_orange",
        name: "Cây Cam",
        productCode: "crop_orange",
        productName: "Cam",
        unlockLevel: 18,
        source: "buy",
        saplingXu: 2500,
        matureSeconds: 12 * 3600,
        cycleSeconds: 8 * 3600,
        yield: 6,
        sellXuPerUnit: 45,
        xp: 80,
        tradeable: true,
        stealable: true,
      },
      {
        code: "tree_golden",
        name: "Cây Vàng",
        productCode: "crop_golden_fruit",
        productName: "Quả Vàng",
        unlockLevel: 20,
        source: "story",
        saplingXu: 0,
        matureSeconds: 0,
        cycleSeconds: 24 * 3600,
        yield: 1,
        sellXuPerUnit: 300,
        xp: 200,
        tradeable: false,
        stealable: false,
      },
    ],
  },
  pets: PETS_CONFIG,
  // PD-05: bậc 3 mở khi giá và cấp được duyệt rồi publish qua config steal.
  steal: {
    unlockLevel: 11,
    ratio: 0.2,
    minYieldExclusive: 2,
    energyCost: 1,
    perDay: 10,
    perFarmPerDay: 3,
    maxLossPerFarmPerDay: 10,
    caughtLockPerDay: 3,
    fineBase: 50,
    finePerLevel: 5,
    fineMax: 200,
    fineToOwnerRatio: 0.5,
    ownerXpPerCatch: 10,
    ownerXpCatchesPerDay: 5,
    dog: {
      tiers: [
        { unlockLevel: 9, upgradeXu: 0, catchChance: 0.4 },
        { unlockLevel: 19, upgradeXu: 3000, catchChance: 0.6 },
      ],
    },
  },
  // shortcut: ngày 7 (Ba Lô Cói / Phiếu Nghỉ + Rương Tuần) chưa có vật phẩm, thêm qua Admin khi có EQUIP-001/WEEKLY-001
  retention: {
    loginRewards: [
      { xu: 50, items: [], bestSeeds: 0 },
      { xu: 0, items: [{ code: "fert_basic", quantity: 5 }], bestSeeds: 0 },
      { xu: 100, items: [], bestSeeds: 0 },
      { xu: 0, items: [], bestSeeds: 10 },
      { xu: 100, items: [], bestSeeds: 0 },
      { xu: 0, items: [{ code: "fert_premium", quantity: 3 }], bestSeeds: 0 },
      { xu: 0, items: [], bestSeeds: 0 },
    ],
    comeback: {
      shortMinDays: 3,
      longMinDays: 7,
      cooldownDays: 14,
      short: {
        xu: 200,
        items: [{ code: "fert_basic", quantity: 5 }],
        bestSeeds: 0,
      },
      long: {
        xu: 500,
        items: [{ code: "fert_premium", quantity: 10 }],
        bestSeeds: 10,
      },
      letter:
        "Con đi đâu lâu dữ vậy? Con Mực nhớ con lắm. Vườn bà coi giùm rồi, về trồng lại đi con.",
    },
    titles: [
      { code: "tay_cuoc_moi", name: "Tay Cuốc Mới" },
      { code: "chu_trai", name: "Chủ Trại" },
      { code: "sat_ca_ben_sen", name: "Sát Cá Bến Sen" },
      { code: "phu_nong", name: "Phú Nông" },
      { code: "ky_thu_pho", name: "Kỳ Thủ Phố" },
      ...SIDE_TITLES,
      OPENING_TITLE,
    ],
    collectionMilestones: [
      { page: "crops", count: 5, title: "tay_cuoc_moi" },
      { page: "livestock", count: 0, title: "chu_trai" },
    ],
  },
  chat: parseConfigPayload("chat", CHAT_CONFIG),
  characters: CHARACTERS_CONFIG,
  minigame: MINIGAME_CONFIG,
  // bản sao: client ghi đè VEHICLES bằng bản publish, mặc định seed phải giữ số gốc
  vehicles: JSON.parse(JSON.stringify(VEHICLES)) as typeof VEHICLES,
};
export * from "./world";
export * from "./interiors";
export {
  HANG_HANH,
  HANG_HANH_ORIGIN,
  HANG_HANH_SHORE,
  buildCompactLayout,
  h01,
  isHangHanhShop,
  hangHanhPoint,
  hangHanhShopDepth,
  type PlotDef,
} from "./hang-hanh";
export * from "./chat";
export * from "./minigame";
export * from "./jobs";
export * from "./fishing";
export * from "./affinity";
export * from "./side-quests";
export * from "./decor";

export * from "./characters";
export * from "./farm-npcs";
export * from "./tutorial";

export * from "./hanoi-map";
export { hanoiAccess, NAM_HUONG_POSE, NAM_HUONG_VISITOR_ENTRY, VUA_LE_VISIT, planHanoiMap } from "./hanoi-planning";
export { perimeterWalls, planHanoiPerimeter } from "./hanoi-perimeter";
export * from "./hanoi-layout";
export * from "./hanoi-bridge";
export * from "./hanoi-roads";
export * from "./hanoi-districts";
export * from "./hanoi-road-names";
export { createHanoiWalk, HANOI_START, HANOI_LAKE } from "./hanoi-walk";
export {
  WORLD_CONFIG,
  ZONES,
  SPAWN_POINT,
  POIS,
  zoneAt,
  isWalkable,
  isPathWalkable,
  isNearPoi,
  isOnRoad,
  findCityRoute,
  HANOI_ROAD_GRAPH,
  HANOI_OFFSET,
  HANOI_PORTALS,
  HANOI_SHOPS,
  HANOI_SERVICES,
  HANOI_WALK,
  HANOI_WALK_BOUNDS,
  toHanoiWorld,
  fromHanoiWorld,
  hanoiWorldHeight,
  pushingInWalkingStreet,
  rideSpeedAt,
} from "./hanoi-world";

export { POIS as LEGACY_CITY_POIS } from "./world";
export { POI_SERVICE, type PoiService } from "./world";

export * as LEGACY_CITY from "./world";
export { indexHanoiStreets, planHanoiStreets, planRoadMarkings, streetStrip, SIDEWALK_WIDTH, ROAD_MARKING } from "./hanoi-street-layout";
export * from "./hanoi-walking-street";
