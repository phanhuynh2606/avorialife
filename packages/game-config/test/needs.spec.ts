import { describe, expect, it } from "vitest";
import {
  NEEDS_CONFIG as C,
  applyMoodEvent,
  applyWork,
  hungerAfterFood,
  moodSupplyAt,
  moodXp,
  parseConfigPayload,
  ENERGY_CONFIG,
  type NeedsState,
} from "../src";

const now = new Date("2026-11-21T03:00:00Z");
const base: NeedsState = { hunger: 100, clean: 100, mood: 100, needsDay: null, moodDropToday: 0, moodGains: {} };

describe("nhu cầu No bụng / Tâm trạng", () => {
  it("chưa tới cấp mở thì làm việc không trừ", () => {
    const s = applyWork(base, 10, 1, C, now);
    expect([s.hunger, s.mood]).toEqual([100, 100]);
  });

  it("làm việc trừ theo Thể lực, không qua sàn, Tâm trạng có trần giảm/ngày", () => {
    let s = base;
    for (let i = 0; i < 100; i++) s = applyWork(s, 10, 10, C, now);
    expect(s.hunger).toBe(C.floor);
    expect(s.mood).toBe(C.max - C.mood.dailyDropCap);
    // sang ngày mới thì trần giảm tính lại
    const next = applyWork(s, 10, 10, C, new Date(now.getTime() + 86_400_000));
    expect(next.mood).toBeLessThan(s.mood);
  });

  it("nguồn vui giới hạn lượt/ngày và cấp mở", () => {
    const low = { ...base, mood: 30 };
    expect(applyMoodEvent(low, "cook", 10, C, now)).toBeNull();
    let s: NeedsState = low;
    for (let i = 0; i < C.mood.sources.seat_sit!.perDay; i++) s = applyMoodEvent(s, "seat_sit", 4, C, now)!;
    expect(s.mood).toBe(30 + C.mood.sources.seat_sit!.gain * C.mood.sources.seat_sit!.perDay);
    expect(applyMoodEvent(s, "seat_sit", 4, C, now)).toBeNull();
  });

  it("ăn cộng No bụng, Tâm trạng cao thưởng XP", () => {
    expect(hungerAfterFood(30, 20, 5, C)).toBe(50);
    expect(hungerAfterFood(30, 20, 1, C)).toBe(30);
    expect(moodXp(100, C.mood.happyFrom, 5, C)).toBe(100 + C.mood.xpBonusPct);
    expect(moodXp(100, C.mood.happyFrom - 1, 5, C)).toBe(100);
  });

  it("mọi cấp từ lúc mở Tâm trạng tới Lv 20 đều đủ nguồn bù mức giảm ngày", () => {
    for (let lv = C.mood.unlockLevel; lv <= 20; lv++)
      expect(moodSupplyAt(lv, C), `Lv ${lv}`).toBeGreaterThanOrEqual(C.mood.dailyDropCap);
  });

  it("config energy cũ chưa có needs vẫn đọc được", () => {
    const { needs: _n, ...old } = ENERGY_CONFIG;
    expect(parseConfigPayload("energy", old).needs).toEqual(C);
  });

  it("Sạch sẽ mở Lv 7, giảm theo việc làm; bẩn thì nguồn vui cộng nửa", () => {
    expect(applyWork(base, 10, 6, C, now).clean).toBe(100);
    let s = base;
    for (let i = 0; i < 100; i++) s = applyWork(s, 10, 7, C, now);
    expect(s.clean).toBe(C.floor);
    const gain = C.mood.sources.seat_sit!.gain;
    expect(applyMoodEvent({ ...s, mood: 30 }, "seat_sit", 7, C, now)!.mood).toBe(30 + Math.round(gain * C.clean.dirtyMoodFactor));
    expect(applyMoodEvent({ ...s, mood: 30, clean: 100 }, "seat_sit", 7, C, now)!.mood).toBe(30 + gain);
  });
});
