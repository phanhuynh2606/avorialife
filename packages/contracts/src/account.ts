import { z } from "zod";
import { GUILD_ROLE } from "./guild";

export const AccountOverviewQuerySchema = z.object({
  view: z.literal("identity").optional(),
});
export type AccountOverviewQuery = z.infer<typeof AccountOverviewQuerySchema>;

export const AccountIdentitySchema = z.object({
  displayName: z.string(),
  body: z.enum(["nam", "nu"]).nullable(),
});
export type AccountIdentity = z.infer<typeof AccountIdentitySchema>;

export const AccountOverviewSchema = AccountIdentitySchema.extend({
  username: z.string(),
  maskedEmail: z.string(),
  level: z.number().int().positive(),
  currentXp: z.string().regex(/^\d+$/),
  xpToNextLevel: z.number().int().nonnegative(),
  energy: z.number().int().nonnegative(),
  maxEnergy: z.number().int().nonnegative(),
  gold: z
    .string()
    .regex(/^-?\d+$/)
    .nullable(),
  gems: z.number().int().nullable(),
  houseLevel: z.number().int().positive().nullable(),
  plots: z.number().int().nonnegative(),
  activeTitleName: z.string().nullable(),
  activeVehicle: z.string().nullable(),
  vehicles: z.array(
    z.object({
      kind: z.string(),
      name: z.string(),
      fuelType: z.enum(["petrol", "electric"]).nullable(),
      fuelPercent: z.number().int().min(0).max(100).nullable(),
    }),
  ),
  pets: z.array(
    z.object({ id: z.string(), name: z.string(), species: z.string() }),
  ),
  barns: z.array(
    z.object({
      type: z.enum(["CHICKEN", "COW", "PIG", "FISH"]),
      count: z.number().int().nonnegative(),
    }),
  ),
  guild: z
    .object({
      name: z.string(),
      role: z.enum([GUILD_ROLE.LEADER, GUILD_ROLE.OFFICER, GUILD_ROLE.MEMBER]),
    })
    .nullable(),
  spouse: z.string().nullable(),
  friends: z.number().int().nonnegative(),
});
export type AccountOverview = z.infer<typeof AccountOverviewSchema>;
