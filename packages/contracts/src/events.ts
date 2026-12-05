import { z } from "zod";

const code = z.string().regex(/^[a-z0-9_]{1,64}$/);
const offerId = z.string().regex(/^[a-z0-9_:.-]{1,160}$/);
const integer = z.number().int().min(0);
const date = z.string().datetime();
const bigint = z.string().regex(/^\d+$/);

export const EventScheduleIdSchema = z.string().uuid();
export const EventClaimRequestSchema = z.strictObject({ questCode: code });
export const EventContributeRequestSchema = z.strictObject({
  itemCode: code,
  quantity: z.number().int().positive().max(2_147_483_647),
});
export const EventRedeemRequestSchema = z.strictObject({ offerId });

export type EventClaimRequest = z.infer<typeof EventClaimRequestSchema>;
export type EventContributeRequest = z.infer<
  typeof EventContributeRequestSchema
>;
export type EventRedeemRequest = z.infer<typeof EventRedeemRequestSchema>;

export const EventClaimResponseSchema = z.object({
  questCode: code,
  periodKey: z.string(),
  tickets: integer,
  balance: integer,
});
export const EventContributeResponseSchema = z.object({
  contributed: integer,
  contributedToday: integer,
  totalContributed: integer,
  currentValue: bigint,
});
export const EventRedeemResponseSchema = z.object({
  offerId,
  itemCode: code,
  quantity: integer,
  price: integer,
  balance: integer,
});
export const ActiveEventsResponseSchema = z.object({
  schedules: z.array(
    z.object({
      id: EventScheduleIdSchema,
      eventCode: code,
      name: z.string(),
      minimumLevel: z.number().int().positive().optional(),
      canParticipate: z.boolean().optional(),
      status: z.enum(["LIVE", "ENDED"]),
      startsAt: date,
      endsAt: date,
      claimEndsAt: date,
      enabledComponents: z.object({
        quests: z.boolean(),
        shop: z.boolean(),
        communityGoal: z.boolean(),
        minigame: z.boolean(),
        cityDecor: z.boolean(),
        loginBonus: z.boolean(),
      }),
      currency: z.object({
        code,
        name: z.string(),
        balance: integer,
        convertRateXu: integer,
        convertCapXu: integer,
      }),
      quests: z.array(
        z.object({
          code,
          name: z.string(),
          periodKey: z.string(),
          target: integer,
          progress: integer,
          tickets: integer,
          claimed: z.boolean(),
          claimable: z.boolean(),
        }),
      ),
      communityGoal: z
        .object({
          name: z.string(),
          metricCode: code,
          currentValue: bigint,
          maxPerDay: integer,
          minContribution: integer,
          contributedToday: integer,
          totalContributed: integer,
          milestones: z.array(
            z.object({
              target: integer,
              reward: z.string(),
              reached: z.boolean(),
              sentAt: date.nullable(),
            }),
          ),
        })
        .nullable(),
      offers: z.array(
        z.object({
          id: offerId,
          itemCode: code,
          name: z.string(),
          quantity: integer,
          price: integer,
          perPlayerLimit: integer.nullable(),
          bought: integer,
        }),
      ),
    }),
  ),
});
export type ActiveEventsResponse = z.infer<typeof ActiveEventsResponseSchema>;
