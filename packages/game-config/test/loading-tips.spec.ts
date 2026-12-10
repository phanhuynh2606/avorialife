import { describe, expect, it } from "vitest";
import { DEFAULT_GAMEPLAY_CONFIG } from "../src";
import { HANOI_LOADING_STORIES, loadingTips } from "../src/loading-tips";

const config = {
  ...DEFAULT_GAMEPLAY_CONFIG,
  cooking: { ...DEFAULT_GAMEPLAY_CONFIG.cooking, unlockLevel: 18 },
};

describe("nội dung màn tải", () => {
  it("xoay chuyện Hà Nội sau gợi ý ra phố và trước chuyện Hoa Sữa", () => {
    const city = loadingTips({ place: "city", cityStoryStart: 2, task: { name: "Đi chợ" } });
    expect(city[0]).toContain("Đi chợ");
    expect(city[1]).toContain("Bản đồ");
    expect(city.slice(2, 10)).toEqual([...HANOI_LOADING_STORIES.slice(2), ...HANOI_LOADING_STORIES.slice(0, 2)]);
    expect(city[10]).toContain("phố Hoa Sữa");
    for (const place of ["farm", "interior"] as const) {
      expect(loadingTips({ place }).some((tip) => HANOI_LOADING_STORIES.some((story) => story === tip))).toBe(false);
    }
  });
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
