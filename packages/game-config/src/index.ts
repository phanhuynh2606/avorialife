import { DECOR_OFFERS } from "./decor";
import { WARDROBE_CONFIG } from "./wardrobe/config";
import { ACHIEVEMENTS, ACHIEVEMENT_DEFAULTS } from "./achievements";
export * from "./achievements";
import { SPIN_DEFAULT, GOLDEN_HAND } from "./lucky-spin";
export * from "./lucky-spin";
import { SHIPPER_TIER_STYLES } from "./shipper-progression";
import { MASTERY_TITLE } from "./crops";
import { CROPS_CONFIG, type CropConfig } from "./crops";
import { WEATHER_CONFIG, RAINBOW_TITLE } from "./weather";
import { VEHICLES, WORLD_CONFIG as WORLD_DEFAULTS } from "./world";
import { VEHICLE_UPGRADES_CONFIG } from "./vehicle-upgrades";
import { MARRIAGE_CONFIG } from "./marriage";
export * from "./vehicle-plates";
export { PARK_POI_CODE } from "./world";
import { PETS_CONFIG } from "./pets";
import { CHARACTERS_CONFIG } from "./characters";
import { TREE_AGE, NOTORIETY_TIERS, parseConfigPayload, type EnergyConfig, type GameplayConfig } from "./config";
import {
  DAILY_QUEST_POOL,
  DAILY_QUESTS_PER_DAY,
  STORY_QUESTS,
  TUTORIAL_QUESTS,
} from "./quest";
import { LIVESTOCK_CONFIG, type LivestockConfig, type Species } from "./livestock";
import { CARE_CONFIG, type CareConfig } from "./care";
import { FOOD_CONFIG } from "./food";
import { NEEDS_CONFIG } from "./needs";
import { CHEF_TITLE, COOKING_CONFIG } from "./cooking";
import { ORDERS_CONFIG } from "./orders";
import { SHIPPER_CONFIG } from "./shipper";
import { FISHING_CONFIG, FISHING_PUBLISHED, FISHING_SPECIES } from "./fishing";
import { DEFAULT_JOB_RULES, JOBS_CONFIG } from "./jobs";
import { CHAT_CONFIG } from "./chat";
import { GUILD_CONFIG } from "./guild";
import { REFERRAL_CONFIG } from "./referral";
import { MINIGAME_CONFIG } from "./minigame";
import { HANOI_EXPLORER_TITLE } from "./hanoi-discovery";
export { WALKING_STOPS, RING_STALL, walkingStopAt, ringPower, CITY_NAVIGATION_POIS, HANOI_DISCOVERIES, HANOI_DISCOVERY_GROUPS, HANOI_EXPLORER_STOPS, HANOI_EXPLORER_TITLE } from "./hanoi-discovery";
import { SIDE_TITLES } from "./side-quests";
import { EVENT_DEFINITIONS, OPENING_TITLE } from "./events";

export * from "./events";
export * from "./shipper";
export * from "./shipper-incidents";
export * from "./shipper-economy";
export * from "./driving-exam";
export * from "./distance-format";
export * from "./shipper-content";
export * from "./shipper-progression";
export * from "./crops";
export * from "./weather";
export * from "./audio";
export * from "./guild";
export * from "./referral";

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
    if (lvl === COOKING_CONFIG.unlockLevel) features.push("kitchen_1_stove");
    if (lvl === 3) features.push("order_board");
    if (lvl === JOBS_CONFIG.unlockLevel) features.push("part_time_cleanup");
    if (lvl === 4) features.push("visit_help_farm", "friends", "gifts");
    if (lvl === FISHING_CONFIG.unlockLevel) features.push("fishing_basic");
    if (lvl === 5) features.push("starfruit_tree", "batch_actions", "bicycle");
    if (lvl === SHIPPER_CONFIG.unlockLevel) features.push("shipper_bike");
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
    if (lvl === 13) features.push("park_bench_rest");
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
    if (lvl === 17) features.push("fish_pond");
    if (lvl === FISHING_CONFIG.rareUnlockLevel) features.push("fishing_rare");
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
 * Client ghi bản config nông trại đã publish đè lên số mặc định (như applyVehiclesConfig),
 * để bảng ô đất, chuồng, gieo hàng loạt hiện đúng số server tính.
 */
export function applyFarmConfig(cfg: {
  crops?: Record<string, CropConfig>;
  care?: Partial<CareConfig>;
  livestock?: Partial<Record<Species, LivestockConfig>>;
}) {
  if (cfg.crops) Object.assign(CROPS_CONFIG, cfg.crops);
  if (cfg.care) Object.assign(CARE_CONFIG, cfg.care);
  if (cfg.livestock) Object.assign(LIVESTOCK_CONFIG, cfg.livestock);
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

// Menu quán Trà Đá Bà Tư (UPG-08): mỗi món mở một lượt nghỉ như REST_CONFIG; `energy` là phần cộng ngay lúc gọi.
export const TEA_MENU = {
  tra_da: { code: "tra_da", name: "Trà đá", priceXu: 5, energy: 0 },
  tra_chanh: { code: "tra_chanh", name: "Trà chanh", priceXu: 10, energy: 3 },
  huong_duong: { code: "huong_duong", name: "Trà đá + hướng dương", priceXu: 15, energy: 6 },
} as const;
export type TeaMenuCode = keyof typeof TEA_MENU;
export type TeaMenuItem = (typeof TEA_MENU)[TeaMenuCode];

// Lời Bà Tư chào khách sau khi gọi món (ngắn để vừa thông báo HUD điện thoại); client chọn ngẫu nhiên 1 câu
export const TEA_GREETINGS = [
  "Ngồi đi cháu, trà mát đây!",
  "Trà vừa pha, uống cho đỡ nắng nè!",
  "Bà thưởng hướng dương, nhai cho vui nha!",
  "Ngồi đi con, uống xong thấy nhẹ người hà!",
] as const;

// Ngồi nghỉ Trà Đá / Công Viên hồi Thể lực ×2 theo khối 10 phút, tối đa 60 phút/ngày (task 55)
export const REST_CONFIG = {
  teaPriceXu: TEA_MENU.tra_da.priceXu,
  blockMinutes: 10,
  parkUnlockLevel: 13,
  multiplier: 2,
  maxMinutesPerDay: 60,
  // Gọi món khi có bạn bè (đã chấp nhận) hoặc vợ/chồng đang nghỉ ở cùng quán
  companionEnergy: 3,
} as const;
import {
  GAME_DAY_OFFSET_MS,
  getGameDayStart,
  getGameWeekKey,
  getGameWeekStart,
  getGameWeekWindow,
} from "./game-day";
export { GAME_DAY_OFFSET_MS, getGameDayStart, getGameWeekKey, getGameWeekStart, getGameWeekWindow };
export { HOUR_MS, DAY_MS, DAYS_PER_WEEK } from "./game-day";
export * from "./weekly-boards";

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
export * from "./crops";
export * from "./food";
export * from "./needs";
export * from "./cooking";
export * from "./orders";
export * from "./config";
export * from "./wallet";
export * from "./guide-tables";
export * from "./patch-notes";
export function questItemName(code: string): string {
  return Object.values(CROPS_CONFIG).find((crop) => crop.productCode === code)?.name ??
    DEFAULT_GAMEPLAY_CONFIG.trees.trees.find((tree) => tree.productCode === code)?.productName ??
    Object.values(COOKING_CONFIG.recipes).find((recipe) => recipe.code === code)?.name ??
    FISHING_SPECIES.find((fish) => fish.code === code)?.name ??
    Object.values(LIVESTOCK_CONFIG).flatMap((animal) => [animal.product, animal.meat?.cut, animal.oldMeat])
      .find((item) => item?.code === code)?.name ??
    code;
}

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

export { MARRIAGE_CONFIG, MARRIAGE_DAILY_QUEST, MARRIAGE_RING } from "./marriage";
export * from "./pets";

export const DEFAULT_GAMEPLAY_CONFIG: GameplayConfig = {
  marriage: MARRIAGE_CONFIG,
  events: EVENT_DEFINITIONS,
  crops: CROPS_CONFIG,
  weather: WEATHER_CONFIG,
  energy: ENERGY_CONFIG,
  inventory: INVENTORY_CONFIG,
  shop: {
    meals: SHOP_MEALS,
    mealsDailyLimit: SHOP_MEALS_DAILY_LIMIT,
    decorCatalogVersion: 3,
    offers: DECOR_OFFERS,
  },
  // Parse để điền mặc định (minLevel, enabled, deliver…) cho bản seed
  quest: parseConfigPayload("quest", {
    tutorial: TUTORIAL_QUESTS,
    dailyPool: DAILY_QUEST_POOL,
    dailyPerDay: DAILY_QUESTS_PER_DAY,
    dailyQuestBaseXu: 30,
    dailyQuestPerLevelXu: 3,
    dailyBonusBaseXu: 30,
    dailyBonusPerLevelXu: 3,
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
  shipper: SHIPPER_CONFIG,
  fishing: FISHING_PUBLISHED,
  jobs: DEFAULT_JOB_RULES,
  mail: { expireDays: 30, adminExpireDays: 90 },
  social: {
    unlockLevel: 4,
    maxFriends: 100,
    convoyMaxVehicles: WORLD_DEFAULTS.convoy.maxVehicles,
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
  guild: GUILD_CONFIG,
  referral: REFERRAL_CONFIG,
  // PD-10: Khế có sẵn từ Lv 5, Táo/Cam mua cây giống, Cây Vàng thưởng S20
  trees: {
    ...TREE_AGE,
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
    // Trộm có chiều sâu (UPG-06)
    forgiveXp: 10,
    responseDays: 3,
    retaliateFineMultiplier: 2,
    quickHelpSeconds: 8,
    notorietyPerSteal: 1,
    notorietyPerHelp: 1,
    notorietyTiers: NOTORIETY_TIERS,
    dog: {
      tiers: [
        { unlockLevel: 9, upgradeXu: 0, catchChance: 0.4 },
        { unlockLevel: 19, upgradeXu: 3000, catchChance: 0.6 },
      ],
    },
  },
  // shortcut: ngày 7 (Ba Lô Cói / Phiếu Nghỉ + Rương Tuần) chưa có vật phẩm, thêm qua Admin khi có EQUIP-001/WEEKLY-001
  retention: {
    achievements: ACHIEVEMENT_DEFAULTS,
    luckySpin: SPIN_DEFAULT,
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
      GOLDEN_HAND,
      ...SIDE_TITLES,
      RAINBOW_TITLE,
      HANOI_EXPLORER_TITLE,
      OPENING_TITLE,
    ],
    collectionMilestones: [
      { page: "crops", count: 5, title: "tay_cuoc_moi" },
      { page: "livestock", count: 0, title: "chu_trai" },
    ],
  },
  chat: parseConfigPayload("chat", CHAT_CONFIG),
  wardrobe: WARDROBE_CONFIG,
  characters: CHARACTERS_CONFIG,
  minigame: MINIGAME_CONFIG,
  // bản sao: client ghi đè VEHICLES bằng bản publish, mặc định seed phải giữ số gốc
  vehicles: JSON.parse(JSON.stringify(VEHICLES)) as typeof VEHICLES,
  vehicleUpgrades: VEHICLE_UPGRADES_CONFIG,
};
export * from "./world";
export * from "./vehicle-paint";
export * from "./vehicle-upgrades";
export * from "./hanoi-npc-dialogue";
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
export * from "./shop-income";
export * from "./fishing";
export * from "./affinity";
export * from "./side-quests";
export * from "./decor";
export * from "./room";

export * from "./characters";
export * from "./farm-npcs";
export * from "./tutorial";
export * from "./loading-tips";

export { HANOI_BASE_MAP, HANOI_MAP } from "./hanoi-map";
export type { HanoiLot, HanoiMap, HanoiPlot, HanoiPoi, HanoiPoint, HanoiPolygon } from "./hanoi-map";
export { DONG_KINH_SQUARE, FOUNTAIN_SCALE, hanoiAccess, HANOI_LANDMARK_POSE, NAM_HUONG_POSE, NAM_HUONG_VISITOR_ENTRY, VUA_LE_VISIT, planHanoiMap } from "./hanoi-planning";
export { perimeterWalls, planHanoiPerimeter } from "./hanoi-perimeter";
export * from "./hanoi-layout";
export * from "./hanoi-signals";
export {
  DAC_NGUYET_LAU,
  HANOI_PARK_LANDMARKS,
  HANOI_PAVILION,
  HANOI_WELCOME_ARCH,
  HANOI_WELCOME_ARCHES,
  HANOI_WELCOME_ARCH_PIERS,
  NGOC_SON,
} from "./hanoi-landmark-layout";
export { WARD_OFFICE_FRAME } from "./hanoi-poi-doors";
export { lakeBoardwalkHeight, LAKE_BOARDWALK_APPROACH, LAKE_BOARDWALK_ENTRY, LAKE_BOARDWALK_GATE, LAKE_BOARDWALK_PANELS, LAKE_BOARDWALK_TOP } from "./hanoi-lake-boardwalk";
export * from "./hanoi-house-footprints";
export { stationDriveway, stationRamp, stationSolidParts, STATION_DRIVEWAY_WIDTH } from "./hanoi-station-layout";
export * from "./hanoi-bridge";
export * from "./hanoi-roads";
export { planHanoiAmbientPaths, type HanoiAmbientPaths, type HanoiAmbientTrack } from "./hanoi-ambient-paths";
export { HANOI_STREET_POST, type HanoiStreetPlacement } from "./hanoi-street-life";
export * from "./hanoi-districts";
export * from "./player-presence";
export * from "./hanoi-road-names";
export { createHanoiWalk, HANOI_START, HANOI_LAKE } from "./hanoi-walk";
export { findVault, PLAYER_HEIGHT, PLAYER_COLLISION_RADIUS, PLOT_FENCE_HEIGHT, PLOT_FENCE_SIGN, type VaultObstacle, type VaultPlan, type VaultSupport } from "./player-vault";
export { findCityVault, isCityVaultLanding } from "./hanoi-world";
export { HANOI_VEHICLE_FOOTPRINTS, sweepVehicle, vehicleYawDelta, type VehiclePose } from "./hanoi-vehicle-collision";
export {
  WORLD_CONFIG,
  ZONES,
  SPAWN_POINT,
  POIS,
  CITY_MAP_POIS, SHOP_SITES,
  LY_THAI_TO_PARK,
  zoneAt,
  isWalkable,
  isPathWalkable,
  sweepHanoiVehicle,
  isNearPoi,
  isAtExactPoi,
  nearestCityPoi,
  cityPoiShortcut,
  inParkArea,
  parkAreaIndex,
  HANOI_PARK_AREAS,
  isCityPoiInteractive,
  poiLocations,
  poiDoorAreas,
  cityCurbStop,
  isOnRoad,
  findCityRoute,
  findCityNavigationRoute,
  hasReachedCityNavigationTarget,
  HANOI_ROAD_GRAPH,
  HANOI_OFFSET,
  HANOI_PORTALS,
  HANOI_SHOPS,
  HANOI_SERVICES,
  HANOI_WALK,
  HANOI_WALK_BOUNDS,
  toHanoiWorld,
  LAKE_RAINBOW_SPOT,
  fromHanoiWorld,
  hanoiWorldHeight,
} from "./hanoi-world";

export * from "./city-guide";
export * from "./ngoc-son-temple";

export { POIS as LEGACY_CITY_POIS } from "./world";
export { JOB_CENTER, POI_SERVICE, WARD_CONTACT_NPC, npcShiftAt, type PoiService } from "./world";

export * as LEGACY_CITY from "./world";
export { createHanoiRoadCut, indexHanoiStreets, planHanoiStreets, planRoadMarkings, streetStrip, SIDEWALK_WIDTH, ROAD_MARKING } from "./hanoi-street-layout";

export function titleDefinitions(titles: { code: string; name: string }[]) {
  const builtins = [GOLDEN_HAND, MASTERY_TITLE, CHEF_TITLE, RAINBOW_TITLE, HANOI_EXPLORER_TITLE, OPENING_TITLE,
    ...ACHIEVEMENTS.flatMap(({ title }) => title ? [title] : []),
    ...SHIPPER_TIER_STYLES.map(({ title }) => title)];
  return [...titles, ...builtins.filter(t => !titles.some(entry => entry.code === t.code))];
}
export * from "./wardrobe";
export * from "./ward-papers";
