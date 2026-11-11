import { z } from "zod";

// =============================================================
// Progression Curve & Milestones Configuration (Level 1 -> 20)
// =============================================================
export interface LevelMilestone {
  level: number;
  xpRequired: number; // XP tích lũy để lên cấp này từ cấp trước
  unlockedPlotCount: number; // Tổng số ô đất được sở hữu tại cấp này
  unlockedFeatures: string[];
}

export const LEVEL_MILESTONES: LevelMilestone[] = [
  { level: 1, xpRequired: 0, unlockedPlotCount: 6, unlockedFeatures: ["basic_farm", "city_walk", "inventory_50"] },
  { level: 2, xpRequired: 100, unlockedPlotCount: 6, unlockedFeatures: ["plot_care_water_bug_weed"] },
  { level: 3, xpRequired: 200, unlockedPlotCount: 8, unlockedFeatures: ["order_board"] },
  { level: 4, xpRequired: 300, unlockedPlotCount: 8, unlockedFeatures: ["visit_friend_farm"] },
  { level: 5, xpRequired: 400, unlockedPlotCount: 10, unlockedFeatures: ["starfruit_tree"] },
  { level: 6, xpRequired: 500, unlockedPlotCount: 10, unlockedFeatures: ["fashion_shop"] },
  { level: 7, xpRequired: 600, unlockedPlotCount: 12, unlockedFeatures: ["chicken_coop"] },
  { level: 8, xpRequired: 700, unlockedPlotCount: 12, unlockedFeatures: ["p2p_market"] },
  { level: 9, xpRequired: 800, unlockedPlotCount: 16, unlockedFeatures: ["guard_dog_tier1"] },
  { level: 10, xpRequired: 1000, unlockedPlotCount: 20, unlockedFeatures: ["house_upgrade_tier2", "home_chest"] },
  { level: 11, xpRequired: 1200, unlockedPlotCount: 20, unlockedFeatures: ["steal_crops"] },
  { level: 12, xpRequired: 1400, unlockedPlotCount: 24, unlockedFeatures: ["cow_barn"] },
  { level: 13, xpRequired: 1600, unlockedPlotCount: 24, unlockedFeatures: ["park_harbor"] },
  { level: 14, xpRequired: 1800, unlockedPlotCount: 28, unlockedFeatures: ["boat_cargo"] },
  { level: 15, xpRequired: 2000, unlockedPlotCount: 32, unlockedFeatures: ["house_upgrade_tier3", "kitchen_cooking"] },
  { level: 16, xpRequired: 2500, unlockedPlotCount: 32, unlockedFeatures: ["upgrade_animal_capacity"] },
  { level: 17, xpRequired: 3000, unlockedPlotCount: 36, unlockedFeatures: ["fishing_lake"] },
  { level: 18, xpRequired: 3500, unlockedPlotCount: 40, unlockedFeatures: ["city_shipper_job"] },
  { level: 19, xpRequired: 4000, unlockedPlotCount: 44, unlockedFeatures: ["guard_dog_tier2"] },
  { level: 20, xpRequired: 5000, unlockedPlotCount: 48, unlockedFeatures: ["max_farm_plots_48", "title_rich_farmer"] },
];

export const MAX_LEVEL_CAP_P1 = 20;
export const MAX_LEVEL_CAP_P2 = 50;

/**
 * Tính toán cộng kinh nghiệm và xử lý Soft Cap (Tràn EXP chuyển thành Danh vọng).
 * Khi đạt cấp tối đa, EXP nhận thêm tự động quy đổi 1:1 sang Reputation.
 */
export function calculateXpGain(
  currentLevel: number,
  currentXp: bigint,
  earnedXp: number,
  maxLevelCap = MAX_LEVEL_CAP_P1,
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
    const requiredXp = BigInt(level * 100);
    if (xp >= requiredXp) {
      xp -= requiredXp;
      level += 1;
    } else {
      break;
    }
  }

  // Nếu vừa chạm trần cấp độ mà vẫn còn dư XP thì chuyển phần dư thành Reputation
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
    unlockLevel: 1,
    seedCostXu: 5,
    growSeconds: 120, // 2 phút
    harvestQuantity: 2,
    sellXuPerUnit: 5,
    xpReward: 10,
  },
  seed_carrot: {
    code: "seed_carrot",
    name: "Cà Rốt",
    unlockLevel: 2,
    seedCostXu: 10,
    growSeconds: 300, // 5 phút
    harvestQuantity: 2,
    sellXuPerUnit: 10,
    xpReward: 25,
  },
  seed_corn: {
    code: "seed_corn",
    name: "Bắp Ngô",
    unlockLevel: 3,
    seedCostXu: 15,
    growSeconds: 600, // 10 phút
    harvestQuantity: 3,
    sellXuPerUnit: 10,
    xpReward: 45,
  },
  seed_tomato: {
    code: "seed_tomato",
    name: "Cà Chua",
    unlockLevel: 4,
    seedCostXu: 25,
    growSeconds: 1200, // 20 phút
    harvestQuantity: 3,
    sellXuPerUnit: 18,
    xpReward: 80,
  },
  seed_strawberry: {
    code: "seed_strawberry",
    name: "Dâu Tây",
    unlockLevel: 5,
    seedCostXu: 50,
    growSeconds: 2700, // 45 phút
    harvestQuantity: 4,
    sellXuPerUnit: 25,
    xpReward: 150,
  },
};

// =============================================================
// Vitality & Energy Balancing
// =============================================================
export const ENERGY_CONFIG = {
  DEFAULT_MAX_ENERGY: 100,
  PLANT_SEED_COST: 2,
  CARE_PLOT_COST: 1,
  CARE_PLOT_XP: 2,
  HARVEST_COST: 2,
  NATURAL_RECOVER_MINUTES: 5, // Hồi +1 energy mỗi 5 phút
  OVERNIGHT_HOURS: 6, // Offline > 6 tiếng hồi đầy 100
};

// =============================================================
// Core Game Server Config Schema
// =============================================================
export const GameConfigSchema = z.object({
  version: z.string(),
  playerBaseSpeed: z.number().positive(),
  startingPlotsCount: z.number().int().positive(),
  serverTickRateHz: z.number().int().positive(),
});

export type GameConfig = z.infer<typeof GameConfigSchema>;

export const DEFAULT_GAME_CONFIG: GameConfig = {
  version: "1.1.0-progression",
  playerBaseSpeed: 100,
  startingPlotsCount: 6,
  serverTickRateHz: 15,
};
