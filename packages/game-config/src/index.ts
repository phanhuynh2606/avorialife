import { z } from "zod";

export const GameConfigSchema = z.object({
  version: z.string(),
  // Server-authoritative movement speed (units per second)
  playerBaseSpeed: z.number().positive(),
  // Starting farm plots confirmed in design
  startingPlotsCount: z.number().int().positive(),
  // Server tick rate in Hz (10-20 Hz baseline)
  serverTickRateHz: z.number().int().positive(),
});

export type GameConfig = z.infer<typeof GameConfigSchema>;

export const DEFAULT_GAME_CONFIG: GameConfig = {
  version: "1.0.0-foundation",
  playerBaseSpeed: 100,
  startingPlotsCount: 6,
  serverTickRateHz: 15,
};
