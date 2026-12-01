import { z } from "zod";

export const MARRIAGE_RING = {
  SILVER: "ring_silver",
  GOLD: "ring_gold",
  DIAMOND: "ring_diamond",
} as const;

export const MARRIAGE_DAILY_QUEST = "couple_daily";
const positive = z.number().int().positive().max(2_147_483_647);
const nonnegative = z.number().int().nonnegative().max(2_147_483_647);
const ring = z.object({
  name: z.string().min(1),
  priceXu: positive,
  title: z.string().min(1),
});

export const MarriageConfigSchema = z.object({
  unlockLevel: positive,
  minIntimacy: positive,
  intimacyDailyCap: positive,
  intimacy: z.object({
    VISIT: positive,
    HELP: positive,
    HEART: positive,
    GIFT: positive,
  }),
  proposalExpireHours: positive.max(8_760),
  sharedChestSlots: positive.max(300),
  coupleCareEnergy: nonnegative,
  coupleXpBonusPct: nonnegative.max(100),
  heartRangeM: z.number().positive(),
  rings: z.object({
    [MARRIAGE_RING.SILVER]: ring,
    [MARRIAGE_RING.GOLD]: ring,
    [MARRIAGE_RING.DIAMOND]: ring,
  }),
  dailyQuest: z.object({
    target: positive,
    intimacy: positive,
    rewardXu: positive,
    rewardTickets: positive,
    baseXp: positive,
  }),
});

export const MARRIAGE_CONFIG: z.infer<typeof MarriageConfigSchema> = {
  unlockLevel: 30,
  minIntimacy: 100,
  intimacyDailyCap: 15,
  intimacy: { VISIT: 2, HELP: 3, HEART: 3, GIFT: 5 },
  proposalExpireHours: 72,
  sharedChestSlots: 30,
  coupleCareEnergy: 0,
  coupleXpBonusPct: 10,
  heartRangeM: 5,
  rings: {
    [MARRIAGE_RING.SILVER]: {
      name: "Nhẫn Bạc",
      priceXu: 15_000,
      title: "Phu thê Bạc",
    },
    [MARRIAGE_RING.GOLD]: {
      name: "Nhẫn Vàng",
      priceXu: 50_000,
      title: "Phu thê Vàng",
    },
    [MARRIAGE_RING.DIAMOND]: {
      name: "Nhẫn Kim Cương",
      priceXu: 150_000,
      title: "Phu thê Kim Cương",
    },
  },
  dailyQuest: {
    target: 6,
    intimacy: 20,
    rewardXu: 150,
    rewardTickets: 5,
    baseXp: 100,
  },
};
