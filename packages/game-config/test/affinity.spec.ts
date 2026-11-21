import { describe, it, expect } from "vitest";
import { affinityKey, affinityTier } from "../src/index";

describe("độ thân NPC", () => {
  it("mốc theo điểm", () => {
    expect(affinityTier(0)).toEqual({ tier: null, next: { min: 5, name: "Quen mặt" } });
    expect(affinityTier(15).tier).toBe("Thân quen");
    expect(affinityTier(30).tier).toBe("Thân thiết");
    expect(affinityTier(60)).toEqual({ tier: "Tri kỷ", next: null });
  });
  it("mã NPC phố khớp mã cốt truyện", () => {
    expect(affinityKey("npc_bs_tam")).toBe("bac_si_tam");
    expect(affinityKey("npc_ong_nam")).toBe("ong_nam");
  });
});
