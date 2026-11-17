import { describe, it, expect } from "vitest";
import {
  calculateXpGain,
  getRequiredXpForLevel,
  MAX_LEVEL_CAP,
  getLevelMilestone,
  calculateLazyEnergyRecovery,
  calculatePlotUnlockCost,
  getGameDayStart,
  getShopMealsToday,
  getGameDayKey,
  PLOT_MILESTONES,
} from "../src/index";

describe("Progression & XP Calculation", () => {
  it("should follow ADR-025 curve: L*100 until Lv 9, then round(100*L^1.7)", () => {
    expect(getRequiredXpForLevel(1)).toBe(100);
    expect(getRequiredXpForLevel(9)).toBe(900);
    expect(getRequiredXpForLevel(10)).toBe(5012);
    const total = (to: number) =>
      Array.from({ length: to - 1 }, (_, i) =>
        getRequiredXpForLevel(i + 1),
      ).reduce((a, b) => a + b, 0);
    expect(total(20)).toBe(100965);
    expect(total(50)).toBe(1381648);
  });

  it("should level up smoothly from Lv 1 to Lv 2 with remaining XP", () => {
    const res = calculateXpGain(1, 0n, 150);
    expect(res.newLevel).toBe(2);
    expect(res.newXp).toBe(50n);
    expect(res.reputationGained).toBe(0);
  });

  it("should level up from Lv 19 to Lv 20 without losing XP or converting to reputation", () => {
    const res = calculateXpGain(19, 0n, getRequiredXpForLevel(19) + 100);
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

  it("should return milestone data correctly including plot unlock counts", () => {
    const m1 = getLevelMilestone(1);
    expect(m1.unlockedPlotCount).toBe(6);

    const m10 = getLevelMilestone(10);
    expect(m10.unlockedPlotCount).toBe(20);

    const m20 = getLevelMilestone(20);
    expect(m20.unlockedPlotCount).toBe(48);

    const m50 = getLevelMilestone(50);
    expect(m50.unlockedPlotCount).toBe(48);
  });

  it("should calculate plot expansion cost accurately with plotIndex * 25 and 5 energy", () => {
    const cost6 = calculatePlotUnlockCost(6); // Ô thứ 7
    expect(cost6.goldCost).toBe(150);
    expect(cost6.energyCost).toBe(5);

    const cost7 = calculatePlotUnlockCost(7); // Ô thứ 8
    expect(cost7.goldCost).toBe(175);
    expect(cost7.energyCost).toBe(5);

    const cost47 = calculatePlotUnlockCost(47); // Ô thứ 48
    expect(cost47.goldCost).toBe(1175);
    expect(cost47.energyCost).toBe(5);
  });

  describe("calculateLazyEnergyRecovery", () => {
    it("should not recover if energy is already at max", () => {
      const past = new Date(Date.now() - 3600 * 1000);
      const res = calculateLazyEnergyRecovery(100, 100, past);
      expect(res.newEnergy).toBe(100);
      expect(res.recovered).toBe(0);
    });

    it("should recover 1 energy every 5 minutes", () => {
      const now = new Date(1700000000000);
      const past = new Date(1700000000000 - 15 * 60 * 1000); // 15 phút trước = +3 điểm
      const res = calculateLazyEnergyRecovery(50, 100, past, now);
      expect(res.newEnergy).toBe(53);
      expect(res.recovered).toBe(3);
    });

    it("should recover full 100% energy when offline >= 6 hours", () => {
      const now = new Date(1700000000000);
      const past = new Date(1700000000000 - 7 * 3600 * 1000); // 7 tiếng trước
      const res = calculateLazyEnergyRecovery(20, 100, past, now);
      expect(res.newEnergy).toBe(100);
      expect(res.recovered).toBe(80);
    });

    it("should not exceed maxEnergy", () => {
      const now = new Date(1700000000000);
      const past = new Date(1700000000000 - 20 * 60 * 1000); // 20 phút trước = +4 điểm
      const res = calculateLazyEnergyRecovery(98, 100, past, now);
      expect(res.newEnergy).toBe(100);
      expect(res.recovered).toBe(2);
    });

    it("hồi ×2 khi khoảng nghỉ nằm trọn trong đoạn đang tính", () => {
      const t0 = new Date(1700000000000);
      const restUntil = new Date(t0.getTime() + 15 * 60_000); // nghỉ [5', 15'] = 10'
      const now = new Date(t0.getTime() + 20 * 60_000); // tổng 20': 10' thường + 10' ×2 = 30' hiệu dụng = +6 điểm
      const res = calculateLazyEnergyRecovery(50, 100, t0, now, undefined, restUntil);
      expect(res.recovered).toBe(6);
    });

    it("hồi ×2 chỉ tính phần chồng khi khoảng nghỉ cắt ngang đoạn đang tính", () => {
      const t0 = new Date(1700000000000);
      const restUntil = new Date(t0.getTime() + 5 * 60_000); // nghỉ [t0-5', t0+5']: chỉ 5' sau t0 được ×2
      const now = new Date(t0.getTime() + 10 * 60_000); // 5' ×2 + 5' ×1 = 15' hiệu dụng = +3 điểm
      const res = calculateLazyEnergyRecovery(50, 100, t0, now, undefined, restUntil);
      expect(res.recovered).toBe(3);
    });

    it("chốt thể lực nhiều lần lúc đang nghỉ không nhân hai lần", () => {
      const t0 = new Date(1700000000000);
      const restUntil = new Date(t0.getTime() + 10 * 60_000); // nghỉ [t0, t0+10'] = tối đa +4 điểm (20' hiệu dụng)
      const mid = new Date(t0.getTime() + 3 * 60_000); // 3' ×2 = 6' → +1 điểm, dư 1' hiệu dụng
      const r1 = calculateLazyEnergyRecovery(50, 100, t0, mid, undefined, restUntil);
      expect(r1.recovered).toBe(1);
      const end = new Date(t0.getTime() + 10 * 60_000);
      const r2 = calculateLazyEnergyRecovery(r1.newEnergy, 100, r1.anchor, end, undefined, restUntil);
      expect(r1.recovered + r2.recovered).toBe(4);
    });
  });
});

describe("Shop meals daily limit (UTC+7 game day)", () => {
  it("game day starts at 00:00 Vietnam time", () => {
    // 2026-11-11 17:30 UTC = 2026-11-12 00:30 giờ VN → ngày game 12/11
    expect(
      getGameDayStart(new Date("2026-11-11T17:30:00Z")).toISOString(),
    ).toBe("2026-11-11T17:00:00.000Z");
    // 16:59 UTC vẫn là ngày 11/11 giờ VN
    expect(
      getGameDayStart(new Date("2026-11-11T16:59:00Z")).toISOString(),
    ).toBe("2026-11-10T17:00:00.000Z");
  });

  it("counts meals only within the same game day", () => {
    const now = new Date("2026-11-11T17:30:00Z");
    expect(getShopMealsToday(3, getGameDayStart(now), now)).toBe(3);
    expect(getShopMealsToday(3, new Date("2026-11-10T17:00:00Z"), now)).toBe(0);
    expect(getShopMealsToday(2, null, now)).toBe(0);
  });
});

describe("Quests config", () => {
  it("uses the Vietnam calendar day as the daily key", () => {
    expect(getGameDayKey(new Date("2026-11-11T17:30:00Z"))).toBe("2026-11-12");
    expect(getGameDayKey(new Date("2026-11-11T16:59:00Z"))).toBe("2026-11-11");
  });

  it("plot milestones reward 10 Xu x (plots - 6), from 8 to 48 plots", () => {
    expect(PLOT_MILESTONES.map((m) => m.plots)).toEqual([
      8, 10, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48,
    ]);
    expect(PLOT_MILESTONES.at(-1)).toMatchObject({
      code: "plot_milestone_48",
      rewardXu: 420,
    });
  });
});

describe("calculateLazyEnergyRecovery anchor", () => {
  it("keeps partial recovery progress by advancing the anchor only by whole points", () => {
    const t0 = new Date(1700000000000);
    const now = new Date(t0.getTime() + 12 * 60 * 1000); // 12 phút = +2 điểm, dư 2 phút
    const res = calculateLazyEnergyRecovery(50, 100, t0, now);
    expect(res.newEnergy).toBe(52);
    expect(res.anchor.getTime()).toBe(t0.getTime() + 10 * 60 * 1000);
  });
});
