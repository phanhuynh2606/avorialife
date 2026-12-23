import { DECOR_OFFERS, DECOR_V2_ITEMS, DECOR_V3_ITEMS } from "./decor";
import { WardrobeSchema, WARDROBE_CONFIG } from "./wardrobe/config";
// =============================================================
// Config gameplay có version (ADR-026): số trong file này chỉ là bản mặc định để seed v1.
// Server đọc bản PUBLISHED trong bảng config_versions; Admin sửa số mà không cần deploy.
// =============================================================
import { AchievementSchema, ACHIEVEMENT_DEFAULTS } from "./achievements";
import { SpinSchema, SPIN_DEFAULT, SPIN_ITEM } from "./lucky-spin";
import { CROPS_CONFIG } from "./crops";
import { CARE_CONFIG } from "./care";
import { z } from "zod";
import { SeasonCodeSchema, WeatherConfigSchema, SEASONAL_CROPS } from "./weather";
import { GuildConfigSchema } from "./guild";
import { LegacyReferralConfigSchema, ReferralConfigSchema } from "./referral";
import { PetsSchema } from "./pets";
import { EventsSchema } from "./events";
import { MinigameSchema } from "./minigame";
import { MarriageConfigSchema } from "./marriage";
import { NEEDS_CONFIG } from "./needs";
import { CharactersSchema } from "./characters";
import { LIVESTOCK_CONFIG } from "./livestock";
import { COOKING_CONFIG } from "./cooking";
import { ShipperSchema } from "./shipper";
import { JobsConfigSchema } from "./jobs";
import { FishingPublishedSchema } from "./fishing";
import { VEHICLES, VEHICLE_KINDS, WORLD_CONFIG } from "./world";
import { VehicleUpgradesSchema } from "./vehicle-upgrades";
import {
  QUEST_EVENTS,
  STORY_QUESTS,
  WEEKLY_QUESTS,
  WEEKLY_REWARDS,
} from "./quest";

const int = z.number().int().nonnegative();
const pos = z.number().int().positive();

const CropSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  productCode: z.string().min(1),
  unlockLevel: pos,
  seedCostXu: int,
  growSeconds: pos,
  harvestQuantity: pos,
  sellXuPerUnit: int,
  xpReward: int,
  season: SeasonCodeSchema.optional(),
  family: z.string().trim().min(1).max(48).optional(),
}).transform(c => ({...c, family: c.family ?? CROPS_CONFIG[c.code]?.family ?? c.code}));

// Nhu cầu No bụng + Tâm trạng (28.6 mục 9b) nằm cùng domain energy: mọi chỗ trừ Thể lực đã có sẵn config này
const MoodSourceSchema = z.object({ unlockLevel: pos, gain: pos, perDay: pos });
const NeedsSchema = z.object({
  max: pos,
  floor: int,
  hunger: z.object({
    unlockLevel: pos,
    perEnergy: z.number().min(0),
    hungryBelow: int,
    slowRecoverFactor: z.number().min(1),
    perFoodPoint: z.number().min(0),
  }),
  mood: z.object({
    unlockLevel: pos,
    perEnergy: z.number().min(0),
    dailyDropCap: int,
    happyFrom: int,
    sadBelow: int.default(NEEDS_CONFIG.mood.sadBelow),
    xpBonusPct: int,
    sources: z.record(MoodSourceSchema),
  }),
  // Bản publish trước đợt 2 chưa có Sạch sẽ: thiếu thì lấy số khởi đầu
  clean: z
    .object({
      unlockLevel: pos,
      perEnergy: z.number().min(0),
      dirtyBelow: int,
      dirtyMoodFactor: z.number().min(0).max(1),
      salonPriceXu: int.default(NEEDS_CONFIG.clean.salonPriceXu),
    })
    .default(NEEDS_CONFIG.clean),
});

const EnergySchema = z.object({
  DEFAULT_MAX_ENERGY: pos,
  PLANT_SEED_COST: int,
  CARE_PLOT_COST: int,
  CARE_PLOT_XP: int,
  CLEAR_WITHERED_COST: int,
  HARVEST_COST: int,
  NATURAL_RECOVER_MINUTES: pos,
  OVERNIGHT_HOURS: pos,
  FILL_TROUGH_COST: int,
  // Bản config energy publish trước khi có nhu cầu vẫn đọc được: thiếu thì lấy số khởi đầu
  needs: NeedsSchema.default(NEEDS_CONFIG),
});

// Danh sách bậc phải tăng dần: code lấy "mốc đầu tiên lớn hơn" / "mốc cuối đã đạt" theo thứ tự khai báo
const ascendingBy =
  <K extends string>(key: K) =>
  (list: Record<K, number>[], ctx: z.RefinementCtx) => {
    list.forEach((item, i) => {
      if (i > 0 && item[key] <= list[i - 1]![key])
        ctx.addIssue({
          code: "custom",
          path: [i, key],
          message: `${key} phải tăng dần`,
        });
    });
  };

const InventorySchema = z.object({
  MAX_STACK: pos,
  /** Sức chứa túi lúc tạo nhân vật (cột players.inventory_capacity mặc định cùng số). */
  BASE_SLOTS: pos,
  // Các mốc nâng túi, tăng dần theo slots; thiếu (bản config cũ) thì chưa nâng được
  bagUpgrades: z
    .array(z.object({ slots: pos, unlockLevel: pos, costXu: int }))
    .superRefine(ascendingBy("slots"))
    .default([]),
});

const ShopSchema = z.object({
  meals: z.record(
    z.object({
      code: z.string().min(1),
      name: z.string().min(1),
      priceXu: int,
      energy: pos,
    }),
  ),
  mealsDailyLimit: int,
  decorCatalogVersion: z.literal(3).default(3),
  // Suất bán thêm ngoài giá Xu của hạt/phân (ADR-030): đồ Lượng, đồ sự kiện có hạn, giới hạn lượt
  offers: z
    .record(
      z.object({
        id: z.string().min(1),
        itemCode: z.string().min(1),
        name: z.string().min(1),
        itemType: z.enum(["SEED", "MATERIAL", "FASHION", "TOOL", "FOOD"]),
        currency: z.enum(["GOLD", "GEMS"]),
        price: pos,
        unlockLevel: pos.default(1),
        eventCode: z.string().min(1).optional(),
        startsAt: z.string().datetime().optional(),
        endsAt: z.string().datetime().optional(),
        perPlayerLimit: pos.optional(),
        isActive: z.boolean().default(true),
      }),
    )
    .default({})
    .superRefine((offers, ctx) => {
      for (const [key, o] of Object.entries(offers)) {
        if (o.id !== key)
          ctx.addIssue({
            code: "custom",
            path: [key, "id"],
            message: "id phải trùng key",
          });
        if (o.startsAt && o.endsAt && o.endsAt <= o.startsAt)
          ctx.addIssue({
            code: "custom",
            path: [key, "endsAt"],
            message: "endsAt phải sau startsAt",
          });
      }
    }),
});

/** Suất trong shop.offers không được trùng mã hạt/phân: hai bên trùng id thì suất config không bao giờ mua được. */
export function findShopIdClashes(
  offers: Record<string, unknown>,
  crops: Record<string, unknown>,
  fertilizers: Record<string, unknown>,
): string[] {
  return Object.keys(offers).filter((id) => id in crops || id in fertilizers);
}

const QuestEventSchema = z.enum(QUEST_EVENTS);
const QuestDefSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  event: QuestEventSchema,
  // Sự kiện khác cũng đếm vào nhiệm vụ này (vd. d_market đếm cả mua lẫn bán)
  alsoEvents: z.array(QuestEventSchema).default([]),
  target: pos,
  /** Chỉ đếm sự kiện có chi tiết trùng (mã nông sản, loại chuồng, món, NPC…). */
  filter: z.string().min(1).optional(),
  rewardXu: int.optional(),
  rewardXp: int.optional(),
  minLevel: pos.default(1),
  group: z.string().min(1).optional(),
  enabled: z.boolean().default(true),
});

const StoryQuestSchema = z
  .object({
    code: z.string().min(1),
    name: z.string().min(1),
    level: pos,
    npc: z.string().min(1),
    objectives: z
      .array(
        z.object({
          event: QuestEventSchema,
          target: pos,
          filter: z.string().min(1).optional(),
          /** Chỉ đếm mỗi chi tiết 1 lần (vd. 3 món khác nhau). */
          distinct: z.boolean().optional(),
        }),
      )
      .default([]),
    deliver: z
      .array(z.object({ itemCode: z.string().min(1), quantity: pos }))
      .default([]),
    rewardXu: int,
    rewardXp: int,
    // Danh hiệu trao khi trả nhiệm vụ (vd. S20 → Phú Nông)
    title: z.string().min(1).optional(),
    // Cây ăn quả trao khi trả nhiệm vụ (vd. S20 → Cây Vàng)
    tree: z.string().min(1).optional(),
  })
  .refine((s) => s.objectives.length + s.deliver.length > 0, {
    message: "Nhiệm vụ cốt truyện cần ít nhất 1 mục tiêu hoặc 1 món giao",
  });

const RewardItemSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["MATERIAL", "SEED", "CROP", "FOOD"]),
  quantity: pos,
});
const WeeklyRewardsSchema = z.object({
  chest: z.array(RewardItemSchema),
  attendance: z.array(
    z.object({ points: pos, items: z.array(RewardItemSchema) }),
  ),
  restTicket: z.object({ code: z.string().min(1), max: pos }),
});

const QuestSchema = z
  .object({
    tutorial: z.array(QuestDefSchema),
    dailyPool: z.array(QuestDefSchema),
    dailyPerDay: pos,
    dailyQuestBaseXu: int.default(30),
    dailyQuestPerLevelXu: int.default(3),
    dailyBonusBaseXu: int,
    dailyBonusPerLevelXu: int,
    dailyRerollsPerDay: int.default(1),
    plotMilestoneXuPerPlot: int,
    // Theo thứ tự chuỗi: nhiệm vụ sau mở khi xong nhiệm vụ trước và đủ cấp
    story: z.array(StoryQuestSchema).default(STORY_QUESTS),
    weeklyPool: z.array(QuestDefSchema).default(WEEKLY_QUESTS),
    weeklyPerWeek: pos.default(3),
    weeklyRewards: WeeklyRewardsSchema.default(WEEKLY_REWARDS),
  })
  .refine((q) => q.dailyPerDay <= q.dailyPool.length, {
    message: "dailyPerDay không được lớn hơn số nhiệm vụ trong dailyPool",
  })
  .superRefine((q, ctx) => {
    const codes = [
      ...q.tutorial,
      ...q.dailyPool,
      ...q.story,
      ...q.weeklyPool,
    ].map((x) => x.code);
    const dup = codes.filter((c, i) => codes.indexOf(c) !== i);
    if (dup.length)
      ctx.addIssue({
        code: "custom",
        message: `Trùng mã nhiệm vụ: ${dup.join(", ")}`,
      });
    q.story.forEach((s, i) => {
      if (i > 0 && s.level < q.story[i - 1]!.level)
        ctx.addIssue({
          code: "custom",
          path: ["story", i, "level"],
          message: "Cấp cốt truyện không được giảm theo chuỗi",
        });
    });
  });

const ItemSpecSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  sellXu: int,
});

const BarnTypeEnum = z.enum(["CHICKEN", "COW", "PIG", "FISH"]);
const LivestockEntrySchema = z.object({
  type: z.enum(["CHICKEN", "DUCK", "COW", "PIG", "FISH"]),
  barn: BarnTypeEnum.optional(),
  name: z.string().min(1),
  unlockLevel: pos,
  animalCostXu: int,
  kind: z.enum(["PRODUCE", "MEAT"]),
  cycleMinutes: pos,
  feedPerCycle: pos,
  xpPerCycle: int,
  product: ItemSpecSchema.extend({ quantity: pos }).optional(),
  lifespanCycles: pos.optional(),
  oldMeat: ItemSpecSchema.extend({ quantity: pos }).optional(),
  meat: z
    .object({ wholeXu: int, cut: ItemSpecSchema.extend({ quantity: pos }) })
    .optional(),
  feed: z
    .object({
      code: z.string().min(1),
      name: z.string().min(1),
      bagPriceXu: int,
      portionsPerBag: pos,
      cropRecipe: z.record(pos),
    })
    .optional(),
  tiers: z
    .array(
      z.object({
        tier: pos,
        capacity: pos,
        unlockLevel: pos,
        costXu: int,
      }),
    )
    .min(1)
    .optional(),
}).transform((cfg) => {
  if (cfg.kind !== "PRODUCE") return cfg;
  const defaults = LIVESTOCK_CONFIG[cfg.type];
  return {
    ...cfg,
    lifespanCycles: cfg.lifespanCycles ?? defaults.lifespanCycles,
    oldMeat: cfg.oldMeat ?? defaults.oldMeat,
  };
});

// Mỗi loại chuồng phải đúng key và có sản phẩm tương ứng với kind
const LivestockSchema = z
  .object({
    CHICKEN: LivestockEntrySchema,
    COW: LivestockEntrySchema,
    PIG: LivestockEntrySchema,
    // Loài thêm ở task 44: tùy chọn để bản config cũ trong DB vẫn đọc được
    DUCK: LivestockEntrySchema.optional(),
    FISH: LivestockEntrySchema.optional(),
  })
  .superRefine((all, ctx) => {
    for (const [key, cfg] of Object.entries(all)) {
      if (!cfg) continue;
      // Chủ chuồng giữ máng + bậc; loài ở nhờ phải trỏ tới chuồng có chủ
      const barn = cfg.barn ?? key;
      const owner = (all as Record<string, typeof cfg>)[barn];
      if (barn === key ? !cfg.feed || !cfg.tiers : !owner?.feed || owner.barn)
        ctx.addIssue({
          code: "custom",
          path: [key, "barn"],
          message:
            "chủ chuồng cần feed + tiers; loài ở nhờ phải trỏ tới chủ chuồng",
        });
      if (cfg.type !== key)
        ctx.addIssue({
          code: "custom",
          path: [key, "type"],
          message: "type phải trùng key",
        });
      if (cfg.kind === "PRODUCE" && !!cfg.lifespanCycles !== !!cfg.oldMeat)
        ctx.addIssue({
          code: "custom",
          path: [key, "oldMeat"],
          message: "Cần đủ số lứa và thịt nhận khi con vật già",
        });
      if (cfg.kind === "PRODUCE" && !cfg.product)
        ctx.addIssue({
          code: "custom",
          path: [key, "product"],
          message: "PRODUCE cần product",
        });
      if (cfg.kind === "MEAT" && !cfg.meat)
        ctx.addIssue({
          code: "custom",
          path: [key, "meat"],
          message: "MEAT cần meat",
        });
    }
  });

const unit = z.number().min(0).max(1);
const CareSchema = z.object({
  rotationXpBonus: unit.default(CARE_CONFIG.rotationXpBonus),
  masteryBronze: pos.default(CARE_CONFIG.masteryBronze),
  masterySilver: pos.default(CARE_CONFIG.masterySilver),
  masteryGold: pos.default(CARE_CONFIG.masteryGold),
  masteryReduction: z.number().min(0).max(0.05).default(CARE_CONFIG.masteryReduction),
  dryMultiplier: z.number().min(1),
  dryAfterFraction: unit.default(0.5),
  minGrowSecondsForDry: int.default(600),
  pestChance: unit,
  weedChance: unit,
  minGrowSecondsForPests: int,
  witherAfterSeconds: pos,
  penaltyPerIssue: int,
  // Bản care đã publish trước khi có trường này vẫn đọc được nhờ default
  batchUnlockLevel: pos.default(5),
  /** Khai hoang tốn plotIndex × xuPerIndex Xu và energy thể lực. plotIndex đếm từ 0. */
  plotExpand: z.object({ xuPerIndex: int, energy: int }).default({ xuPerIndex: 25, energy: 5 }),
  fertilizers: z
    .record(
      z.object({
        code: z.string().min(1),
        name: z.string().min(1),
        unlockLevel: pos,
        priceXu: int,
        reduction: z.number().gt(0).lt(1),
      }),
    )
    .superRefine((all, ctx) => {
      if (!all[SPIN_ITEM]) ctx.addIssue({ code: "custom", message: "Thiếu phân bón thường cho vòng quay" });
      for (const [key, f] of Object.entries(all)) {
        if (f.code !== key)
          ctx.addIssue({
            code: "custom",
            path: [key, "code"],
            message: "code phải trùng key",
          });
      }
    }),
});

const FoodSchema = z.object({
  dailyCap: pos,
  digestSecondsPerPoint: int,
  raw: z.record(pos),
});

// Nâng nhà (trang 27 mục 10.1, Phụ lục H): mỗi bậc là 1 lần xây theo thời gian thực
const HomeSchema = z.object({
  houseLevels: z
    .array(
      z.object({
        level: pos,
        unlockLevel: pos,
        costXu: int,
        buildMinutes: pos,
        chestSlots: int,
        /** Tính năng mở khi nhà đạt bậc này (vd. "chest", "kitchen"). */
        unlocks: z.array(z.string().min(1)),
      }),
    )
    .min(1)
    .superRefine(ascendingBy("level")),
});

// Bếp (task 24): công thức theo mã món; mỗi nguyên liệu là 1 nhóm mã thay thế được cho nhau
const CookingSchema = z.object({
  dishBronze: pos.default(COOKING_CONFIG.dishBronze),
  dishSilver: pos.default(COOKING_CONFIG.dishSilver),
  dishGold: pos.default(COOKING_CONFIG.dishGold),
  bronzeTimePct: pos.max(99).default(COOKING_CONFIG.bronzeTimePct),
  silverTimePct: pos.max(99).default(COOKING_CONFIG.silverTimePct),
  goldTimePct: pos.max(99).default(COOKING_CONFIG.goldTimePct),
  unlockLevel: pos.max(50),
  stovesByHouseTier: z.object({ 1: z.literal(1), 2: z.literal(1), 3: z.literal(2) }).strict(),
  recipes: z
    .record(
      z.object({
        code: z.string().min(1),
        name: z.string().min(1),
        unlockLevel: pos,
        ingredients: z
          .array(
            z.object({
              codes: z.array(z.string().min(1)).min(1),
              quantity: pos,
            }),
          )
          .min(1),
        cookSeconds: pos,
        // Không món nào hồi quá 30 Thể lực (trang 27 mục 4.1)
        energy: pos.max(30),
        sellXu: int,
        xp: int,
      }),
    )
    .superRefine((all, ctx) => {
      for (const [key, r] of Object.entries(all))
        if (r.code !== key)
          ctx.addIssue({
            code: "custom",
            path: [key, "code"],
            message: "code phải trùng key",
          });
    }),
});

// Bảng đơn hàng (task 34, 28.3 PD-25)
const OrderRewardSchema = z.object({
  xuMultiplier: z.number().min(1),
  xpBase: int,
  xpPerLevel: int,
});
// Phần thưởng giữ chân: Xu, đồ theo mã (hạt/phân), hoặc N hạt giống cao nhất đã mở theo cấp
const RewardSchema = z.object({
  xu: int.default(0),
  items: z
    .array(z.object({ code: z.string().min(1), quantity: pos }))
    .default([]),
  bestSeeds: int.default(0),
});

// Quà đăng nhập 7 ngày, hồi hương, sổ sưu tập, danh hiệu (PD-26/27/29)
const RetentionSchema = z.object({
  achievements: AchievementSchema.default(ACHIEVEMENT_DEFAULTS),
  luckySpin: SpinSchema.default(SPIN_DEFAULT),
  loginRewards: z.array(RewardSchema).length(7),
  comeback: z.object({
    shortMinDays: pos,
    longMinDays: pos,
    cooldownDays: pos,
    short: RewardSchema,
    long: RewardSchema,
    letter: z.string().min(1),
  }),
  titles: z
    .array(z.object({ code: z.string().min(1), name: z.string().min(1) }))
    .min(1),
  // count = 0 nghĩa là đủ cả trang
  collectionMilestones: z.array(
    z.object({
      page: z.enum(["crops", "livestock", "dishes"]),
      count: int,
      title: z.string().min(1),
    }),
  ),
});

// Xã hội (PD-28): bạn bè, giúp vườn, thả tim, tặng quà
const SocialSchema = z.object({
  unlockLevel: pos,
  maxFriends: pos,
  convoyMaxVehicles: z.number().int().min(2).max(WORLD_CONFIG.convoy.maxVehicles).default(WORLD_CONFIG.convoy.maxVehicles),
  helpXp: int,
  helpsPerDay: pos,
  helpsPerFarmPerDay: pos,
  heartsPerDay: pos,
  giftSendPerDay: pos,
  giftReceivePerDay: pos,
  giftMaxQuantity: pos,
});

// Chợ Trời (PD-14): giá theo bội số giá bán NPC; phí người bán trả khi bán được, bị đốt
const MarketSchema = z.object({
  unlockLevel: pos,
  stalls: z.array(z.object({ level: pos, count: pos })).min(1),
  maxQuantity: pos,
  listingHours: pos,
  floorRatio: z.number().positive(),
  ceilRatio: z.number().positive(),
  feeRatio: z.number().min(0).max(1),
  buysPerDay: pos,
  flagCeilTradesPerPair: pos,
  itemTypes: z.array(z.enum(["CROP", "FOOD", "MATERIAL"])).min(1),
  npc: z.object({
    itemsPerDay: pos,
    priceRatio: z.number().positive(),
    perPlayerPerItem: pos,
  }),
});

// Vườn cây ăn quả (PD-10). source: default = có sẵn khi đủ cấp, buy = mua cây giống, story = thưởng cốt truyện
const TreeSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  productCode: z.string().min(1),
  productName: z.string().min(1),
  unlockLevel: pos,
  source: z.enum(["default", "buy", "story"]),
  saplingXu: int,
  matureSeconds: int,
  cycleSeconds: pos,
  yield: pos,
  sellXuPerUnit: int,
  xp: int,
  tradeable: z.boolean(),
  stealable: z.boolean(),
});
export const TREE_AGE = { wiltAt: 3, ancientAt: 5, reviveXu: 30, dailyLuck: 10 } as const;
const TreesSchema = z.object({
  wiltAt: pos.default(TREE_AGE.wiltAt),
  ancientAt: pos.default(TREE_AGE.ancientAt),
  reviveXu: pos.default(TREE_AGE.reviveXu),
  dailyLuck: pos.max(TREE_AGE.dailyLuck).default(TREE_AGE.dailyLuck),
  harvestEnergy: int,
  trees: z.array(TreeSchema).min(1),
}).refine(t => t.wiltAt < t.ancientAt, "Cây phải héo trước tuổi Cổ thụ");

// Bậc Tai tiếng (UPG-06): điểm của người chơi thuộc bậc có fromScore lớn nhất mà không vượt điểm
export const NOTORIETY_TIERS: { fromScore: number; name: string }[] = [
  { fromScore: 0, name: "Hiền lành" },
  { fromScore: 5, name: "Tinh nghịch" },
  { fromScore: 15, name: "Khét tiếng" },
];

// Vặt trộm & chó canh (PD-05)
const StealSchema = z.object({
  unlockLevel: pos,
  ratio: z.number().min(0).max(1),
  // Sản lượng ≤ mốc này thì không trộm được
  minYieldExclusive: int,
  energyCost: int,
  perDay: pos,
  perFarmPerDay: pos,
  maxLossPerFarmPerDay: pos,
  caughtLockPerDay: pos,
  fineBase: int,
  finePerLevel: int,
  fineMax: int,
  fineToOwnerRatio: z.number().min(0).max(1),
  ownerXpPerCatch: int,
  ownerXpCatchesPerDay: int,
  // Trộm có chiều sâu (UPG-06); có default để bản đã publish trước đây vẫn đọc được
  forgiveXp: int.default(10),
  responseDays: pos.default(3),
  retaliateFineMultiplier: pos.default(2),
  quickHelpSeconds: pos.default(8),
  notorietyPerSteal: int.default(1),
  notorietyPerHelp: int.default(1),
  notorietyTiers: z
    .array(z.object({ fromScore: int, name: z.string().min(1) }))
    .min(1)
    .default(NOTORIETY_TIERS),
  dog: z.object({
    tiers: z
      .array(
        z.object({
          unlockLevel: pos,
          upgradeXu: int,
          catchChance: z.number().min(0).max(1),
        }),
      )
      .min(1),
  }),
});

// Hộp thư (PD-15): số ngày giữ thư trước khi hết hạn
const MailSchema = z.object({
  expireDays: pos,
  adminExpireDays: pos,
});

// Chat & kiểm duyệt (ADR-042, R4): maxLength khóa theo giới hạn protocol 200 ký tự
const ChatSchema = z
  .object({
    maxLength: z.literal(200),
    minIntervalMs: pos.max(60_000),
    windowMs: pos.max(300_000),
    maxPerWindow: pos.max(100),
    emoteCooldownMs: pos.max(60_000),
    autoMuteReportThreshold: pos.min(2).max(20),
    autoMuteWindowMinutes: pos.max(1_440),
    autoMuteDurationMinutes: pos.max(1_440),
    logRetentionDays: pos.max(365),
    reportRetentionDays: pos.max(3_650),
  })
  .superRefine((c, ctx) => {
    if (c.windowMs < c.minIntervalMs) {
      ctx.addIssue({
        code: "custom",
        path: ["windowMs"],
        message: "windowMs phải >= minIntervalMs",
      });
    }
    if (c.reportRetentionDays < c.logRetentionDays) {
      ctx.addIssue({
        code: "custom",
        path: ["reportRetentionDays"],
        message: "reportRetentionDays phải >= logRetentionDays",
      });
    }
  });

const OrdersSchema = OrderRewardSchema.extend({
  unlockLevel: pos,
  perDay: pos,
  rerollsPerDay: int,
  qtyBase: pos,
  qtyLevelDivisor: pos,
  qtyMax: pos,
  twoItemsLevel: pos,
  vip: OrderRewardSchema.extend({ unlockLevel: pos, perDay: int }),
});

const VehicleSchema = z
  .object({
    kind: z.enum(VEHICLE_KINDS),
    seats: pos.max(7),
    paintPercent: pos.max(100).optional(),
    paintFloor: pos.optional(),
    name: z.string().min(1).max(40),
    tier: z.enum(["basic", "mid", "luxury", "premium", "legend"]),
    unlockLevel: pos,
    priceXu: int,
    priceGems: int.nullable(),
    speed: z.number().positive(),
    energy: z.enum(["none", "electric", "petrol"]),
    rangeM: int,
    chargeSeconds: pos.optional(),
    soldAt: z.enum(["tiem_xe_dap", "showroom_oto"]),
  })
  .strict();
// Mã xe gắn với file mô hình và xe người chơi đã mua: Admin chỉ sửa số, không thêm/bớt mã
const VehiclesSchema = z.record(VehicleSchema).superRefine((all, ctx) => {
  for (const code of Object.keys(VEHICLES))
    if (!all[code]) ctx.addIssue({ code: "custom", path: [code], message: "không được xoá mẫu xe" });
  for (const [code, vehicle] of Object.entries(all)) {
    const kind = VEHICLES[code]?.kind;
    if (!kind) ctx.addIssue({ code: "custom", path: [code], message: "mẫu xe chưa có mô hình" });
    else if (vehicle.seats > (kind === "car" ? 7 : kind === "motorbike" ? 2 : 1))
      ctx.addIssue({ code: "custom", path: [code, "seats"], message: "quá số chỗ của loại xe" });
  }
});

export const CONFIG_SCHEMAS = {
  weather: WeatherConfigSchema,
  // Shop tra hạt theo key nhưng bỏ vào túi theo code: lệch nhau thì hạt mua về không gieo được
  crops: z.record(CropSchema).superRefine((all, ctx) => {
    for (const crop of SEASONAL_CROPS) {
      const defined = all[crop.code];
      if (defined && (defined.season !== crop.season || defined.productCode !== crop.productCode)) {
        ctx.addIssue({
          code: "custom",
          path: [crop.code],
          message: "Mùa và mã nông sản phải khớp với giống cây",
        });
      }
    }
    for (const [key, crop] of Object.entries(all)) {
      if (crop.code !== key)
        ctx.addIssue({
          code: "custom",
          path: [key, "code"],
          message: "code phải trùng key",
        });
    }
  }),
  energy: EnergySchema,
  inventory: InventorySchema,
  shop: ShopSchema,
  quest: QuestSchema,
  livestock: LivestockSchema,
  care: CareSchema.refine(c => c.masteryBronze < c.masterySilver && c.masterySilver < c.masteryGold, "Mốc Đồng, Bạc, Vàng phải tăng dần"),
  food: FoodSchema,
  home: HomeSchema,
  cooking: CookingSchema
    .refine(c => c.dishBronze < c.dishSilver && c.dishSilver < c.dishGold, "Mốc nhận món phải tăng dần")
    .refine(c => c.bronzeTimePct < c.silverTimePct && c.silverTimePct < c.goldTimePct, "Mức giảm thời gian nấu phải tăng dần"),
  orders: OrdersSchema,
  shipper: ShipperSchema,
  jobs: JobsConfigSchema,
  fishing: FishingPublishedSchema,
  mail: MailSchema,
  social: SocialSchema,
  referral: ReferralConfigSchema,
  marriage: MarriageConfigSchema,
  retention: RetentionSchema,
  steal: StealSchema,
  pets: PetsSchema,
  trees: TreesSchema,
  market: MarketSchema,
  guild: GuildConfigSchema,
  chat: ChatSchema,
  wardrobe: WardrobeSchema,
  characters: CharactersSchema,
  minigame: MinigameSchema,
  events: EventsSchema,
  vehicles: VehiclesSchema,
  vehicleUpgrades: VehicleUpgradesSchema,
};

export type ConfigDomain = keyof typeof CONFIG_SCHEMAS;
export const CONFIG_DOMAINS = Object.keys(CONFIG_SCHEMAS) as ConfigDomain[];
export type GameplayConfig = {
  [D in ConfigDomain]: z.infer<(typeof CONFIG_SCHEMAS)[D]>;
};
export type EnergyConfig = GameplayConfig["energy"];
export type InventoryConfig = GameplayConfig["inventory"];
export type ShopConfig = GameplayConfig["shop"];
export type QuestConfig = GameplayConfig["quest"];
export type ChatConfig = GameplayConfig["chat"];
export type MinigameConfig = GameplayConfig["minigame"];

/** Đọc được cả snapshot cũ. Admin gửi đủ các trường hiện hành khi publish. */
export function parseStoredConfigPayload<D extends ConfigDomain>(domain: D, payload: unknown) {
  // Bổ sung cho snapshot cũ một lần, không khôi phục suất Admin đã xoá ở bản mới.
  if (domain === "shop" && payload && typeof payload === "object") {
    const version = "decorCatalogVersion" in payload ? payload.decorCatalogVersion : undefined;
    if (version === undefined || version === 1 || version === 2) {
      const shop = parseConfigPayload("shop", { ...payload, decorCatalogVersion: 3 });
      const fresh = version === 1 ? { ...DECOR_V2_ITEMS, ...DECOR_V3_ITEMS } : DECOR_V3_ITEMS;
      const additions = version === undefined
        ? DECOR_OFFERS
        : Object.fromEntries(Object.entries(DECOR_OFFERS).filter(([code]) => Object.hasOwn(fresh, code)));
      return parseConfigPayload(domain, { ...shop, offers: { ...additions, ...shop.offers } });
    }
  }
  if (domain === "shipper" && payload && typeof payload === "object" && "dailyXuCaps" in payload) {
    const { dailyXuCaps: _retired, ...shipper } = payload;
    return parseConfigPayload(domain, shipper);
  }
  if (domain === "referral") {
    const legacy = LegacyReferralConfigSchema.safeParse(payload);
    if (legacy.success) return parseConfigPayload(domain, legacy.data);
  }
  if (domain === "cooking" && payload && typeof payload === "object" && "stoves" in payload && !("stovesByHouseTier" in payload)) {
    const { unlockLevel, stovesByHouseTier } = COOKING_CONFIG;
    return parseConfigPayload(domain, { unlockLevel, stovesByHouseTier, ...payload });
  }
  if (domain === "vehicles" && payload && typeof payload === "object" && "suv" in payload) {
    const catalog = { scooter_ev: VEHICLES.scooter_ev, supercar_ev: VEHICLES.supercar_ev, fullsize_suv: VEHICLES.fullsize_suv, ...payload };
    return parseConfigPayload(domain, Object.fromEntries(Object.entries(catalog).map(([code, vehicle]) =>
      [code, vehicle && typeof vehicle === "object" ? { seats: VEHICLES[code]?.seats, ...vehicle } : vehicle],
    )));
  }
  // Bản đã phát hành trước khi có món mới vẫn đọc được: món thiếu lấy giá mặc định trong code.
  if (domain === "wardrobe" && payload && typeof payload === "object") {
    const saved = payload as Partial<typeof WARDROBE_CONFIG>;
    return parseConfigPayload(domain, {
      ...payload,
      items: { ...WARDROBE_CONFIG.items, ...saved.items },
      presets: { ...WARDROBE_CONFIG.presets, ...saved.presets },
    });
  }
  return parseConfigPayload(domain, payload);
}

/** Kiểm payload theo schema của domain; sai thì ném lỗi kèm đường dẫn trường hỏng. */
export function parseConfigPayload<D extends ConfigDomain>(
  domain: D,
  payload: unknown,
): GameplayConfig[D] {
  const res = CONFIG_SCHEMAS[domain].safeParse(payload);
  if (!res.success) {
    const issues = res.error.issues
      .map((i) => `${i.path.join(".") || "(gốc)"}: ${i.message}`)
      .join("; ");
    throw new Error(`Config ${domain} không hợp lệ — ${issues}`);
  }
  return res.data as GameplayConfig[D];
}

export interface VersionedConfig<D extends ConfigDomain> {
  version: number;
  data: GameplayConfig[D];
}

/**
 * Cổng đọc config cho domain/API. Không truyền `version` = bản đang PUBLISHED;
 * truyền version = đúng bản mà chu kỳ đang chạy đã ghi lại.
 */
export interface ConfigReader {
  get<D extends ConfigDomain>(
    domain: D,
    version?: number | null,
  ): Promise<VersionedConfig<D>>;
  /** Bản đã có hiệu lực tại thời điểm `at` (vd. đầu ngày game) — publish sau `at` không ảnh hưởng. */
  getAt<D extends ConfigDomain>(
    domain: D,
    at: Date,
  ): Promise<VersionedConfig<D>>;
}

/** Config cố định cho test: mọi version đều trả cùng bộ số. */
export function testConfigReader(
  config: GameplayConfig,
  version = 1,
): ConfigReader {
  return {
    get: async (domain, v) => ({ version: v ?? version, data: config[domain] }),
    getAt: async (domain) => ({ version, data: config[domain] }),
  };
}
