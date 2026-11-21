import { describe, it, expect } from "vitest";
import { DIG_CONFIG, LETTERS } from "../src/side-quests";
import { AFFINITY_CONFIG, COOKING_CONFIG, CROPS_CONFIG, QUEST_EVENTS, SIDE_QUESTS, SIDE_TITLES, DEFAULT_GAMEPLAY_CONFIG } from "../src/index";

describe("nhiệm vụ riêng NPC", () => {
  const items = new Set([...Object.values(CROPS_CONFIG).map((c) => c.productCode), ...Object.keys(COOKING_CONFIG.recipes), ...DEFAULT_GAMEPLAY_CONFIG.trees.trees.map((t) => t.productCode)]);
  const tiers = AFFINITY_CONFIG.tiers.map((t) => t.min);
  it("mục tiêu, đồ giao, mốc thân và danh hiệu đều có thật", () => {
    const titles = new Set(DEFAULT_GAMEPLAY_CONFIG.retention.titles.map((t) => t.code));
    for (const q of SIDE_QUESTS) {
      for (const o of q.objectives) expect(QUEST_EVENTS, q.code).toContain(o.event);
      for (const d of q.deliver ?? []) expect(items.has(d.itemCode), `${q.code} ${d.itemCode}`).toBe(true);
      expect(tiers, q.code).toContain(q.minAffinity);
      if (q.reward.title) expect(titles.has(q.reward.title), q.code).toBe(true);
      expect(q.objectives.length + (q.deliver?.length ?? 0), q.code).toBeGreaterThan(0);
    }
    expect(SIDE_TITLES.length).toBe(7);
  });
  it("mỗi NPC: mốc thân không giảm dần theo bước, mã không trùng", () => {
    const codes = SIDE_QUESTS.map((q) => q.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const npc of new Set(SIDE_QUESTS.map((q) => q.npc))) {
      const mins = SIDE_QUESTS.filter((q) => q.npc === npc).map((q) => q.minAffinity);
      expect(mins).toEqual([...mins].sort((a, b) => a - b));
    }
  });
  it("đào gốc khế: 4 trang sổ đều có bước tặng, mỗi trang và sổ tay đều đọc được", () => {
    for (const code of DIG_CONFIG.pages) {
      expect(SIDE_QUESTS.some((q) => q.reward.items?.some((i) => i.code === code)), code).toBe(true);
      expect(LETTERS[code], code).toBeDefined();
    }
    expect(LETTERS[DIG_CONFIG.item.code]).toBeDefined();
    expect(SIDE_TITLES.some((t) => t.code === DIG_CONFIG.title)).toBe(true);
  });
});
