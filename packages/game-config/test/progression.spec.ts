import { describe, it, expect } from "vitest";
import { calculateXpGain, getRequiredXpForLevel, MAX_LEVEL_CAP } from "../src/index";

describe("Progression & XP Calculation", () => {
  it("should match mathematical curve XP = level * 100", () => {
    expect(getRequiredXpForLevel(1)).toBe(100);
    expect(getRequiredXpForLevel(10)).toBe(1000);
    expect(getRequiredXpForLevel(50)).toBe(5000);
  });

  it("should level up smoothly from Lv 1 to Lv 2 with remaining XP", () => {
    const res = calculateXpGain(1, 0n, 150);
    expect(res.newLevel).toBe(2);
    expect(res.newXp).toBe(50n);
    expect(res.reputationGained).toBe(0);
  });

  it("should level up from Lv 19 to Lv 20 without losing XP or converting to reputation", () => {
    const res = calculateXpGain(19, 0n, 2000);
    expect(res.newLevel).toBe(20);
    expect(res.newXp).toBe(100n);
    expect(res.reputationGained).toBe(0);
  });

  it("should convert overflow XP to reputation when reaching MAX_LEVEL_CAP (50)", () => {
    const res = calculateXpGain(MAX_LEVEL_CAP, 0n, 500);
    expect(res.newLevel).toBe(MAX_LEVEL_CAP);
    expect(res.newXp).toBe(0n);
    expect(res.reputationGained).toBe(500);
  });
});
