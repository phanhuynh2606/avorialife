import { expect, it } from "vitest";
import { BuyWardrobeSchema, OutfitSchema } from "../src";

it("không nhận món trùng, quá 16 món hay giá do client gửi", () => {
  const outfit = { body: "nu", items: ["tee"], colors: {} };
  expect(OutfitSchema.safeParse(outfit).success).toBe(true);
  for (const items of [
    ["tee", "tee"],
    Array.from({ length: 17 }, (_, i) => "tee-" + i),
  ])
    expect(OutfitSchema.safeParse({ ...outfit, items }).success).toBe(false);
  expect(OutfitSchema.safeParse({ ...outfit, playerId: "x" }).success).toBe(
    false,
  );
  expect(
    BuyWardrobeSchema.safeParse({ kind: "palette", code: "tee" }).success,
  ).toBe(false);
  expect(
    BuyWardrobeSchema.safeParse({ kind: "item", code: "tee", priceXu: 1 })
      .success,
  ).toBe(false);
});
