import { describe, expect, it } from "vitest";
import {
  guildPeriods,
  guildHarvestShares,
  guildMarketFee,
  guildFarmXp,
} from "../src/guild";

describe("guild rules", () => {
  it("resets at midnight Vietnam time and handles ISO week years", () => {
    expect(guildPeriods(new Date("2026-01-04T16:59:59Z"))).toEqual({
      day: "2026-01-04",
      weekly: "2026-W01",
      monthly: "2026-01",
    });
    expect(guildPeriods(new Date("2026-01-04T17:00:00Z"))).toEqual({
      day: "2026-01-05",
      weekly: "2026-W02",
      monthly: "2026-01",
    });
    expect(guildPeriods(new Date("2021-01-01T00:00:00Z")).weekly).toBe(
      "2020-W53",
    );
  });

  it("conserves Xu, with deterministic remainder distribution", () => {
    expect(guildHarvestShares(9, 50, [])).toEqual({ fund: 9, shares: [] });
    expect(
      guildHarvestShares(9, 50, [
        { playerId: "b", points: 1 },
        { playerId: "a", points: 1 },
        { playerId: "c", points: 1 },
      ]),
    ).toEqual({
      fund: 4,
      shares: [
        { playerId: "a", xu: 2 },
        { playerId: "b", xu: 2 },
        { playerId: "c", xu: 1 },
      ],
    });
  });

  it("preserves fee rounding and never discounts below zero", () => {
    expect(guildMarketFee(101n, 0.05, 200)).toBe(4n);
    expect(guildMarketFee(101n, 0.01, 200)).toBe(0n);
    expect(guildMarketFee(100n, 0.05, 200)).toBe(3n);
    expect(guildFarmXp(100, 800)).toBe(8);
  });
});
