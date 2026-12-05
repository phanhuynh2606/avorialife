import { describe, expect, it } from "vitest";
import { DEFAULT_GAMEPLAY_CONFIG } from "../src";
import { loadingTips } from "../src/loading-tips";

const config = {
  ...DEFAULT_GAMEPLAY_CONFIG,
  cooking: { ...DEFAULT_GAMEPLAY_CONFIG.cooking, unlockLevel: 18 },
};

describe("nội dung màn tải", () => {
  it("thêm nhiệm vụ và người giao khi có dữ liệu", () => {
    expect(
      loadingTips({ task: { name: "Thu hoạch lần đầu", npc: "Bà Tư" } })[0],
    ).toBe("Việc đang làm · Bà Tư giao: Thu hoạch lần đầu");
    expect(loadingTips({}).some((tip) => tip.includes("Việc đang làm"))).toBe(
      false,
    );
  });

  it("chỉ giới thiệu bếp khi đến cấp mở theo config đã publish", () => {
    expect(
      loadingTips({ level: 17, config }).some((tip) =>
        tip.includes("Nấu món ở bếp củi"),
      ),
    ).toBe(false);
    expect(loadingTips({ level: 18, config })).toContain(
      "Mới mở ở Cấp 18 · Nấu món ở bếp củi cạnh nhà: ăn hồi sức, bán được giá hơn đồ sống",
    );
  });

  it.each([
    ["farm", "ô đất"],
    ["city", "Bản đồ"],
    ["interior", "lối ra"],
  ] as const)("chọn mẹo theo nơi đến (%s)", (place, hint) => {
    expect(loadingTips({ place, level: 1 })[0]).toContain(hint);
    expect(loadingTips({ place, level: 1 }).join(" ")).toContain("phố Hoa Sữa");
  });
});
