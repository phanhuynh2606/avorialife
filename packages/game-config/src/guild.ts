import { z } from "zod";

export const GUILD_BADGE = {
  GOLD: "gold",
  SILVER: "silver",
  BRONZE: "bronze",
} as const;
export const GUILD_CROP = {
  DIAMOND_RICE: "myth_diamond_rice",
  IMMORTAL_PEACH: "myth_immortal_peach",
  JADE_LOTUS: "myth_jade_lotus",
} as const;

const amount = z.number().int().min(0).max(1_000_000_000);
const positive = amount.min(1);
const level = z.object({
  upgradeCostXu: amount,
  memberLimit: z.number().int().min(1).max(30),
  plots: z.number().int().min(1).max(24),
  marketDiscountBps: z.number().int().min(0).max(10_000),
  farmXpBonusBps: z.number().int().min(0).max(10_000),
});
const crop = z.object({
  name: z.string().min(1).max(80),
  growthSeconds: positive,
  costXu: positive,
  harvestXu: positive,
  score: positive,
});
const weeklyReward = z.object({
  fundXu: positive,
  badge: z.enum([GUILD_BADGE.GOLD, GUILD_BADGE.SILVER, GUILD_BADGE.BRONZE]),
});
const monthlyReward = z.object({
  fundXu: positive,
  titleCode: z.string().regex(/^guild_[a-z0-9_]+$/),
  titleName: z.string().min(1).max(80),
});

export const KIOSK_SLOTS = [1, 2, 3, 4, 5, 6] as const;
export const KIOSK_CONFIG = {
  rentXu: 800,
  capXu: 13000,
  guestsPerHour: 2,
  kioskPricePercent: 130,
  taxPercent: 10,
  neighborPercent: 10,
  bonusCapPercent: 30,
  competitionPercent: 25,
};
const percent = z.number().int().min(0).max(100);
export const GuildConfigSchema = z.object({
  kiosk: z
    .object({
      rentXu: positive,
      capXu: positive,
      guestsPerHour: positive.max(60),
      kioskPricePercent: positive.max(500),
      taxPercent: percent,
      neighborPercent: percent,
      bonusCapPercent: percent,
      competitionPercent: percent,
    })
    .default(KIOSK_CONFIG),
  unlockLevel: z.number().int().min(1).max(50),
  createCostXu: positive,
  leaveCooldownHours: positive,
  donationLimitXu: positive,
  donationXuPerPoint: positive,
  careLimit: positive,
  careContributionPoints: positive,
  careScore: positive,
  fundHarvestPercent: z.number().int().min(0).max(100),
  levels: z
    .tuple([level, level, level, level, level])
    .superRefine((levels, ctx) => {
      for (const [index, entry] of levels.entries()) {
        const previous = levels[index - 1];
        if (
          previous &&
          (entry.plots < previous.plots ||
            entry.memberLimit < previous.memberLimit ||
            entry.upgradeCostXu === 0)
        ) {
          ctx.addIssue({
            code: "custom",
            path: [index],
            message: "Cấp cao hơn cần phí nâng cấp và không thể giảm sức chứa.",
          });
        }
      }
    }),
  crops: z.object({
    [GUILD_CROP.DIAMOND_RICE]: crop,
    [GUILD_CROP.IMMORTAL_PEACH]: crop,
    [GUILD_CROP.JADE_LOTUS]: crop,
  }),
  rewards: z.object({
    weekly: z.tuple([weeklyReward, weeklyReward, weeklyReward]),
    monthly: z.tuple([monthlyReward, monthlyReward, monthlyReward]),
  }),
});
export type GuildConfig = z.infer<typeof GuildConfigSchema>;
export const GUILD_CONFIG: GuildConfig = {
  kiosk: KIOSK_CONFIG,
  unlockLevel: 35,
  createCostXu: 50_000,
  leaveCooldownHours: 24,
  donationLimitXu: 20_000,
  donationXuPerPoint: 100,
  careLimit: 10,
  careContributionPoints: 10,
  careScore: 10,
  fundHarvestPercent: 50,
  levels: [
    {
      upgradeCostXu: 0,
      memberLimit: 10,
      plots: 6,
      marketDiscountBps: 0,
      farmXpBonusBps: 0,
    },
    {
      upgradeCostXu: 100_000,
      memberLimit: 15,
      plots: 10,
      marketDiscountBps: 50,
      farmXpBonusBps: 200,
    },
    {
      upgradeCostXu: 250_000,
      memberLimit: 20,
      plots: 14,
      marketDiscountBps: 100,
      farmXpBonusBps: 400,
    },
    {
      upgradeCostXu: 500_000,
      memberLimit: 25,
      plots: 18,
      marketDiscountBps: 150,
      farmXpBonusBps: 600,
    },
    {
      upgradeCostXu: 1_000_000,
      memberLimit: 30,
      plots: 24,
      marketDiscountBps: 200,
      farmXpBonusBps: 800,
    },
  ],
  crops: {
    [GUILD_CROP.DIAMOND_RICE]: {
      name: "Lúa Thần Kim Cương",
      growthSeconds: 14_400,
      costXu: 2_000,
      harvestXu: 4_500,
      score: 200,
    },
    [GUILD_CROP.IMMORTAL_PEACH]: {
      name: "Đào Tiên Cổ Thụ",
      growthSeconds: 28_800,
      costXu: 5_000,
      harvestXu: 11_000,
      score: 500,
    },
    [GUILD_CROP.JADE_LOTUS]: {
      name: "Sen Ngọc Hoàng",
      growthSeconds: 43_200,
      costXu: 10_000,
      harvestXu: 22_000,
      score: 1_100,
    },
  },
  rewards: {
    weekly: [
      { fundXu: 30_000, badge: GUILD_BADGE.GOLD },
      { fundXu: 20_000, badge: GUILD_BADGE.SILVER },
      { fundXu: 10_000, badge: GUILD_BADGE.BRONZE },
    ],
    monthly: [
      {
        fundXu: 100_000,
        titleCode: "guild_phu_nong_first",
        titleName: "HTX Phú Nông Đệ Nhất",
      },
      {
        fundXu: 60_000,
        titleCode: "guild_phu_nong_second",
        titleName: "HTX Phú Nông Đệ Nhị",
      },
      {
        fundXu: 30_000,
        titleCode: "guild_phu_nong_third",
        titleName: "HTX Phú Nông Đệ Tam",
      },
    ],
  },
};

export const GUILD_BADGE_NAMES = {
  [GUILD_BADGE.GOLD]: "Hợp Tác Xã Vàng",
  [GUILD_BADGE.SILVER]: "Hợp Tác Xã Bạc",
  [GUILD_BADGE.BRONZE]: "Hợp Tác Xã Đồng",
};
