import { z } from "zod";

export const MAX_LEVEL_CAP = 50;

/**
 * Công thức tính lượng EXP cần để thăng cấp: XP = Level * 100
 */
export function getRequiredXpForLevel(level: number): number {
  return level * 100;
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
    // Sức chứa ô đất: bắt đầu 6 ô, mở rộng dần mỗi 2-4 cấp, tối đa 48 ô đất
    let plots = 6;
    if (lvl >= 20) plots = 48;
    else if (lvl >= 17) plots = 36 + (lvl - 17) * 4;
    else if (lvl >= 12) plots = 24 + (lvl - 12);
    else if (lvl >= 9) plots = 16 + (lvl - 9) * 2;
    else if (lvl >= 5) plots = 10 + (lvl - 5);
    else if (lvl >= 3) plots = 8;

    const features: string[] = [];
    if (lvl === 1) features.push("basic_farm", "city_walk", "inventory_50");
    if (lvl === 2) features.push("plot_care_water_bug_weed");
    if (lvl === 3) features.push("order_board");
    if (lvl === 5) features.push("starfruit_tree");
    if (lvl === 7) features.push("chicken_coop");
    if (lvl === 8) features.push("p2p_market");
    if (lvl === 9) features.push("guard_dog_tier1");
    if (lvl === 10) features.push("house_upgrade_tier2", "home_chest");
    if (lvl === 11) features.push("steal_crops");
    if (lvl === 12) features.push("cow_barn");
    if (lvl === 15) features.push("house_upgrade_tier3", "kitchen_cooking");
    if (lvl === 17) features.push("fishing_lake");
    if (lvl === 18) features.push("city_shipper_job");
    if (lvl === 20) features.push("max_farm_plots_48", "title_rich_farmer");
    if (lvl === 50) features.push("max_level_legend_title", "statue_in_plaza");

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
    xpReward: 80,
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
    xpReward: 150,
  },
};

export const ENERGY_CONFIG = {
  DEFAULT_MAX_ENERGY: 100,
  PLANT_SEED_COST: 2,
  CARE_PLOT_COST: 1,
  CARE_PLOT_XP: 2,
  HARVEST_COST: 2,
  NATURAL_RECOVER_MINUTES: 5,
  OVERNIGHT_HOURS: 6,
};

export const GameConfigSchema = z.object({
  version: z.string(),
  playerBaseSpeed: z.number().positive(),
  startingPlotsCount: z.number().int().positive(),
  serverTickRateHz: z.number().int().positive(),
});

export type GameConfig = z.infer<typeof GameConfigSchema>;

export const DEFAULT_GAME_CONFIG: GameConfig = {
  version: "1.2.0-unified-progression",
  playerBaseSpeed: 100,
  startingPlotsCount: 6,
  serverTickRateHz: 15,
};
