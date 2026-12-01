import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  formatPatchNotes,
  renderGuideMarkdown,
} from "../src";

describe("Published config presentation", () => {
  it.each([
    [
      "crops",
      { wheat: { name: "Lúa mì", seedCostXu: 5 } },
      { wheat: { name: "Lúa mì", seedCostXu: 7 } },
      "Cây trồng",
      "Lúa mì · Giá hạt (Xu)",
    ],
    [
      "livestock",
      { COW: { name: "Bò", cycleMinutes: 60 } },
      { COW: { name: "Bò", cycleMinutes: 30 } },
      "Chăn nuôi",
      "Bò · Chu kỳ (phút)",
    ],
    [
      "energy",
      { HARVEST_COST: 3 },
      { HARVEST_COST: 0 },
      "Thể lực",
      "Thể lực khi thu hoạch",
    ],
    [
      "vehicles",
      { car: { name: "Ô tô", priceGems: null } },
      { car: { name: "Ô tô", priceGems: 12 } },
      "Xe cộ",
      "Ô tô · Giá (Kim cương)",
    ],
    [
      "cooking",
      { recipes: { corn: { name: "Ngô nướng", energy: 5 } } },
      { recipes: { corn: { name: "Ngô nướng", energy: 8 } } },
      "Bếp nấu",
      "Ngô nướng · Thể lực",
    ],
    [
      "shop",
      { offers: { a: { name: "Suất A", isActive: false } } },
      { offers: { a: { name: "Suất A", isActive: true } } },
      "Cửa hàng",
      "Suất A · Đang bán",
    ],
  ] as const)(
    "uses Vietnamese group and field labels for %s",
    (domain, before, after, group, label) => {
      expect(formatPatchNotes(domain, before, after)).toContain(group);
      expect(formatPatchNotes(domain, before, after)).toContain(label);
      expect(formatPatchNotes(domain, before, after)).toContain(" → ");
    },
  );

  it("shows additions, removals and exact old/new numbers while ignoring identical entries", () => {
    const before = {
      "a.b": { name: "Giữ", seedCostXu: 0 },
      b: { name: "Bỏ" },
      c: { name: "Y nguyên" },
    };
    const after = {
      "a.b": { name: "Giữ", seedCostXu: 2 },
      d: { name: "Thêm" },
      c: { name: "Y nguyên" },
    };
    const notes = formatPatchNotes("crops", before, after);
    expect(notes).toContain("Giữ · Giá hạt (Xu): 0 → 2");
    expect(notes).toContain("Bỏ: Bỏ → Không có");
    expect(notes).toContain("Thêm: Không có → Thêm");
    expect(notes).not.toContain("Y nguyên");
    expect(formatPatchNotes("crops", before, before)).toContain(
      "Không có thay đổi",
    );
  });

  it("uses the supplied snapshot and escapes Markdown cells", () => {
    const config = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
    config.crops.seed_wheat!.name = "Lúa | mới\nVụ 2";
    config.crops.seed_wheat!.seedCostXu = 421;
    const markdown = renderGuideMarkdown({
      config,
      configVersion: "crops@12.vehicles@1",
    });
    for (const title of [
      "Cây ăn quả",
      "Xe cộ",
      "Nâng cấp nhà",
      "Phân bón",
      "Chăm sóc cây",
    ]) {
      expect(markdown).toContain(`## ${title}`);
    }
    expect(markdown).toContain("crops@12.vehicles@1");
    expect(markdown).toContain("Lúa \\| mới<br>Vụ 2");
    expect(markdown).toMatch(/Lúa .* \| 421 \|/);
  });
});
