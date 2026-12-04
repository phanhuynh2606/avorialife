import { z } from "zod";

const code = z.string().min(1).max(80);
export const MarriageProposalSchema = z
  .object({
    partnerId: z.string().uuid(),
    ringCode: code,
  })
  .strict();
export const MarriageChestDepositSchema = z
  .object({
    itemCode: code,
    quantity: z.number().int().positive().max(2_147_483_647),
  })
  .strict();
export const MarriageChestWithdrawSchema = z
  .object({
    slotId: z.string().uuid(),
    quantity: MarriageChestDepositSchema.shape.quantity,
  })
  .strict();

const person = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
});
export const MarriageStateSchema = z.object({
  level: z.number(),
  pairs: z.array(
    person.extend({
      level: z.number(),
      intimacy: z.number(),
      available: z.boolean(),
    }),
  ),
  proposals: z.array(
    z.object({
      id: z.string().uuid(),
      partner: person,
      incoming: z.boolean(),
      ringCode: code,
      accepted: z.boolean(),
      expiresAt: z.string().datetime(),
    }),
  ),
  marriage: z
    .object({
      partner: person,
      ringCode: code,
      intimacy: z.number(),
      barnTypes: z.array(z.enum(["CHICKEN", "COW", "PIG", "FISH"])),
      daily: z.object({
        mine: z.number(),
        theirs: z.number(),
        rewarded: z.boolean(),
      }),
      chest: z.array(
        z.object({
          id: z.string().uuid(),
          itemCode: code,
          name: z.string(),
          quantity: z.number(),
          depositedBy: z.string(),
        }),
      ),
    })
    .nullable(),
  settings: z.object({
    unlockLevel: z.number(),
    minIntimacy: z.number(),
    sharedChestSlots: z.number(),
    rings: z.record(
      z.object({ name: z.string(), priceXu: z.number(), title: z.string() }),
    ),
    dailyTarget: z.number(),
    dailyReward: z.object({
      intimacy: z.number(),
      xu: z.number(),
      tickets: z.number(),
      xp: z.number(),
    }),
    coupleXpBonusPct: z.number(),
    coupleCareEnergy: z.number(),
  }),
});

export type MarriageState = z.infer<typeof MarriageStateSchema>;
export interface MarriageCommandResult {
  ok: true;
  proposalExpired?: true;
}
export type MarriageProposalInput = z.infer<typeof MarriageProposalSchema>;
export type MarriageChestDeposit = z.infer<typeof MarriageChestDepositSchema>;
export type MarriageChestWithdraw = z.infer<typeof MarriageChestWithdrawSchema>;

export const MarriageCelebrationSchema = z.object({
  marriageId: z.string().uuid(),
  nameA: z.string(),
  nameB: z.string(),
  ringCode: code,
});
export type MarriageCelebration = z.infer<typeof MarriageCelebrationSchema>;
export interface RealtimeMarriage {
  spouseId: string;
  spouseDisplayName: string;
  ringCode: string;
  ringTitle: string;
  heartRangeM: number;
}
export interface PlayerMarriageEvent {
  playerId: string;
  marriage: RealtimeMarriage | null;
}
export const MarriageZoneSignalSchema = z.object({
  playerIds: z.tuple([z.string(), z.string()]),
  celebration: MarriageCelebrationSchema.optional(),
});
export const MARRIAGE_ZONE_CHANNEL = "marriage:zone";
