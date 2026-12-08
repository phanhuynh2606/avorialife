import { z } from "zod";

export const REFERRAL_CURRENCY = { GOLD: "GOLD", GEMS: "GEMS" } as const;
export const MAX_REFERRAL_MILESTONES = 5;
export const REFERRAL_CURRENCY_LABEL = {
  [REFERRAL_CURRENCY.GOLD]: "Xu",
  [REFERRAL_CURRENCY.GEMS]: "Lượng",
};

const levelSchema = z.number().int().min(2).max(50);
const currencySchema = z.enum([REFERRAL_CURRENCY.GOLD, REFERRAL_CURRENCY.GEMS]);
const amountSchema = z.number().int().positive().max(2_147_483_647);
const sharedFields = {
  enabled: z.boolean(),
  dailyClaimLimit: z.number().int().positive(),
};

const milestoneSchema = z
  .object({
    level: levelSchema,
    currency: currencySchema,
    amount: amountSchema,
  })
  .strict();

export const ReferralConfigSchema = z
  .object({
    ...sharedFields,
    milestones: z
      .array(milestoneSchema)
      .min(1)
      .max(MAX_REFERRAL_MILESTONES)
      .refine(
        (milestones) =>
          milestones.every(
            ({ level }, i) => i === 0 || level > milestones[i - 1]!.level,
          ),
        "Cấp của các mốc phải tăng dần",
      ),
  })
  .strict();

export const LegacyReferralConfigSchema = z
  .object({
    ...sharedFields,
    targetLevel: levelSchema,
    rewardCurrency: currencySchema,
    rewardAmount: amountSchema,
  })
  .strict()
  .transform(({ targetLevel, rewardCurrency, rewardAmount, ...rules }) => ({
    ...rules,
    milestones: [
      { level: targetLevel, currency: rewardCurrency, amount: rewardAmount },
    ],
  }));

export type ReferralConfig = z.infer<typeof ReferralConfigSchema>;

export const REFERRAL_CONFIG: ReferralConfig = {
  enabled: true,
  dailyClaimLimit: 3,
  milestones: [
    { level: 5, currency: REFERRAL_CURRENCY.GOLD, amount: 300 },
    { level: 15, currency: REFERRAL_CURRENCY.GOLD, amount: 2_000 },
  ],
};
