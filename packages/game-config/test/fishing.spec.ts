import { describe, it, expect } from "vitest";
import {
  COMMON_FISH_CODES, DEFAULT_GAMEPLAY_CONFIG, FISHING_CONFIG as F, FISHING_FIGHT,
  fishTrophy, guideTables, parseConfigPayload, POIS, rollCast, simulateFishingFight,
} from "../src/index";

describe("câu cá", () => {
  it("giữ liên tục làm đứt dây, nhả đúng nhịp thì kéo được cá", () => {
    expect(simulateFishingFight(1_200, [0]).tension).toBeGreaterThanOrEqual(F.fight.redTension);
    expect(simulateFishingFight(2_000, [0]).status).toBe(FISHING_FIGHT.SNAPPED);
    expect(simulateFishingFight(5_500, [0, 1_200, 2_000, 3_200, 4_000]).status).toBe(FISHING_FIGHT.LANDED);
    expect(simulateFishingFight(F.fight.durationMs, []).status).toBe(FISHING_FIGHT.EXPIRED);
  });

  it("hạng theo khoảng cân của từng loài và dùng tên vừa xuất bản", () => {
    const fishing = parseConfigPayload("fishing", {
      trophies: [{ name: "Thường", minSizeRatio: 0 }, { name: "Cúp vàng", minSizeRatio: 0.85 }],
    });
    expect(fishTrophy({ kg: [1, 3], weightKg: 2.69 }, fishing).name).toBe("Thường");
    expect(fishTrophy({ kg: [1, 3], weightKg: 2.7 }, fishing).name).toBe("Cúp vàng");
    expect(guideTables({ ...DEFAULT_GAMEPLAY_CONFIG, fishing }).find(({ id }) => id === "hang-co-ca")?.rows)
      .toContainEqual(["Cúp vàng", "85%"]);
    expect(() => parseConfigPayload("fishing", { trophies: [...fishing.trophies].reverse() })).toThrow("tăng dần");
  });
  it("tỉ lệ rác + cá thường + cá hiếm cộng đủ 100%", () => {
    const common = F.common.reduce((s, f) => s + f.chance, 0);
    expect(F.junkChance + common + 0.02).toBeCloseTo(1);
  });

  it("cùng castId cho cùng kết quả; giờ cắn trong khoảng; cá hiếm theo giờ VN", () => {
    const a = rollCast("abc", 18, F, 17);
    expect(rollCast("abc", 18, F, 17)).toEqual(a);
    const seen = new Set<string>();
    for (let i = 0; i < 5000; i++) {
      const r = rollCast(`cast-${i}`, 18, F, 17);
      expect(r.biteMs).toBeGreaterThanOrEqual(F.biteMinMs);
      expect(r.biteMs).toBeLessThanOrEqual(F.biteMaxMs);
      if (r.fish?.rare) seen.add(r.fish.code);
    }
    expect([...seen]).toEqual(["fish_koi_gam"]);
  });

  it("mở hai bờ ở cấp 4 và chia lượt cá hiếm cho cá thường đến hết cấp 16", () => {
    expect(POIS.filter(({ code }) => code === F.poi || code === F.eastPoi).map(({ minLevel }) => minLevel)).toEqual([4, 4]);
    for (let i = 0; i < 1_000; i++) {
      const id = `cast-${i}`;
      const low = rollCast(id, 18, F, 4);
      const high = rollCast(id, 18, F, 17);
      expect(rollCast(id, 18, F, 16)).toEqual(low);
      expect(low.biteMs).toBe(high.biteMs);
      expect(!low.fish).toBe(!high.fish);
      if (low.fish) expect(COMMON_FISH_CODES).toContain(low.fish.code);
    }
  });
});
