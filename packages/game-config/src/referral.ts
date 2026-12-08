import { z } from "zod";

export const REFERRAL_CURRENCY = { GOLD: "GOLD", GEMS: "GEMS" } as const;
export const REFERRAL_CURRENCY_LABEL = {
  [REFERRAL_CURRENCY.GOLD]: "Xu",
  [REFERRAL_CURRENCY.GEMS]: "Lượng",
};

export const ReferralConfigSchema = z
  .object({
    enabled: z.boolean(),
    targetLevel: z.number().int().min(2).max(50),
    rewardCurrency: z.enum([REFERRAL_CURRENCY.GOLD, REFERRAL_CURRENCY.GEMS]),
    rewardAmount: z.number().int().positive().max(2_147_483_647),
    dailyClaimLimit: z.number().int().positive(),
  })
  .strict();

export type ReferralConfig = z.infer<typeof ReferralConfigSchema>;

// Các mức thưởng chỉ là đề xuất, chờ PO duyệt trước khi bật.
export const REFERRAL_CONFIG: ReferralConfig = {
  enabled: false,
  targetLevel: 10,
  rewardCurrency: REFERRAL_CURRENCY.GOLD,
  rewardAmount: 200,
  dailyClaimLimit: 3,
};
