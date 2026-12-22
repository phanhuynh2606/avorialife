import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  NOTORIETY_TIERS,
  formatPatchNotes,
  notorietyTier,
  parseStoredConfigPayload,
} from "../src";

describe("Tai tiếng và Tha thứ / Trả đũa trong config steal", () => {
  it.each([
    [0, 0, "Hiền lành"],
    [4, 0, "Hiền lành"],
    [5, 1, "Tinh nghịch"],
    [14, 1, "Tinh nghịch"],
    [15, 2, "Khét tiếng"],
    [99, 2, "Khét tiếng"],
  ])("%i điểm thuộc bậc %i (%s)", (score, index, name) => {
    expect(notorietyTier(score, NOTORIETY_TIERS)).toEqual({ index, name });
  });

  it("bậc tính theo ngưỡng đã publish, không cứng ở client", () => {
    const tiers = [
      { fromScore: 0, name: "Lành" },
      { fromScore: 3, name: "Khét" },
    ];
    expect(notorietyTier(2, tiers)).toEqual({ index: 0, name: "Lành" });
    expect(notorietyTier(3, tiers)).toEqual({ index: 1, name: "Khét" });
    expect(notorietyTier(0, [{ fromScore: 2, name: "Muộn" }])).toEqual({
      index: 0,
      name: "Muộn",
    });
  });

  it("bản steal đã publish trước UPG-06 (thiếu trường mới) vẫn đọc được với số mặc định", () => {
    const {
      forgiveXp,
      responseDays,
      retaliateFineMultiplier,
      quickHelpSeconds,
      notorietyPerSteal,
      notorietyPerHelp,
      notorietyTiers,
      ...legacy
    } = DEFAULT_GAMEPLAY_CONFIG.steal;
    expect(parseStoredConfigPayload("steal", legacy)).toEqual(
      DEFAULT_GAMEPLAY_CONFIG.steal,
    );
    expect(forgiveXp).toBe(10);
    expect(responseDays).toBe(3);
    expect(retaliateFineMultiplier).toBe(2);
    expect(quickHelpSeconds).toBe(8);
    expect([notorietyPerSteal, notorietyPerHelp]).toEqual([1, 1]);
    expect(notorietyTiers.map(({ name }) => name)).toEqual([
      "Hiền lành",
      "Tinh nghịch",
      "Khét tiếng",
    ]);
  });

  it("nhật ký config dùng nhãn tiếng Việt cho trường mới của steal", () => {
    const before = DEFAULT_GAMEPLAY_CONFIG.steal;
    const notes = formatPatchNotes("steal", before, {
      ...before,
      forgiveXp: 12,
      responseDays: 5,
      retaliateFineMultiplier: 3,
      notorietyTiers: [
        ...before.notorietyTiers,
        { fromScore: 30, name: "Tướng cướp" },
      ],
    });
    expect(notes).toContain("Vặt trộm và chó canh");
    expect(notes).toContain("XP thưởng khi tha thứ kẻ trộm: 10 → 12");
    expect(notes).toContain("Số ngày được chọn Tha thứ / Trả đũa: 3 → 5");
    expect(notes).toContain("Hệ số tiền phạt khi bị Trả đũa: 2 → 3");
    expect(notes).toContain("Tướng cướp");
  });
});
