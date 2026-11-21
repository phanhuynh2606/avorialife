import { describe, it, expect } from "vitest";
import { FISHING_CONFIG as F, rollCast } from "../src/index";

describe("câu cá", () => {
  it("tỉ lệ rác + cá thường + cá hiếm cộng đủ 100%", () => {
    const common = F.common.reduce((s, f) => s + f.chance, 0);
    expect(F.junkChance + common + 0.02).toBeCloseTo(1);
  });

  it("cùng castId cho cùng kết quả; giờ cắn trong khoảng; cá hiếm theo giờ VN", () => {
    const a = rollCast("abc", 18, F);
    expect(rollCast("abc", 18, F)).toEqual(a);
    const seen = new Set<string>();
    for (let i = 0; i < 5000; i++) {
      const r = rollCast(`cast-${i}`, 18, F);
      expect(r.biteMs).toBeGreaterThanOrEqual(F.biteMinMs);
      expect(r.biteMs).toBeLessThanOrEqual(F.biteMaxMs);
      if (r.fish?.rare) seen.add(r.fish.code);
    }
    expect([...seen]).toEqual(["fish_koi_gam"]);
  });
});
