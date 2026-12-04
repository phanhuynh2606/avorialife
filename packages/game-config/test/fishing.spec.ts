import { describe, it, expect } from "vitest";
import { COMMON_FISH_CODES, FISHING_CONFIG as F, POIS, rollCast } from "../src/index";

describe("câu cá", () => {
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
