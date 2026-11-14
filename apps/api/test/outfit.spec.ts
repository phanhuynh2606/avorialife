import { describe, expect, it } from "vitest";
import { AppearanceSchema, OutfitSchema } from "@avoria/contracts";
import { DEFAULT_OUTFIT, OUTFIT_CATALOG } from "@avoria/game-config";

describe("trang phục khởi đầu", () => {
  it("kiểm tra màu và kiểu theo Character", () => {
    expect(
      AppearanceSchema.safeParse({
        gender: "male",
        skin: "tan",
        hair: "short",
        hairColor: "#2a211d",
      }).success,
    ).toBe(false);
    expect(OutfitSchema.safeParse(DEFAULT_OUTFIT).success).toBe(true);
  });
  it("các món mặc định đều nằm trong danh mục miễn phí", () => {
    for (const [slot, part] of Object.entries(DEFAULT_OUTFIT)) {
      expect(
        OUTFIT_CATALOG.some(
          (item) =>
            item.slot === slot &&
            item.style === part.style &&
            item.colors.includes(part.color),
        ),
      ).toBe(true);
    }
  });
});
