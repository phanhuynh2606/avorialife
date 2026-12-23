import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { COOKING_CONFIG, FISHING_CONFIG, LIVESTOCK_CONFIG } from "@avoria/game-config";
import { KitchenBody } from "../src/components/KitchenPanel";

it("names ingredients before the first harvest and prefers names from the server", () => {
  const fish = FISHING_CONFIG.common[0]!;
  const egg = LIVESTOCK_CONFIG.CHICKEN.product!;
  const html = renderToStaticMarkup(
    <KitchenBody
      data={{
        unlocked: true,
        unlockLevel: COOKING_CONFIG.unlockLevel,
        have: {},
        names: { [egg.code]: "Trứng từ máy chủ", crop_corn: "crop_corn" },
        stoves: [],
        recipes: Object.values(COOKING_CONFIG.recipes).map((recipe) => ({ ...recipe, unlocked: true })),
      }}
      now={0}
      busy={false}
      act={() => undefined}
    />,
  );
  expect(html).toContain("Trứng từ máy chủ");
  expect(html).toContain("Bắp Ngô");
  const text = html.replace(/<[^>]*>/g, " ");
  for (const recipe of Object.values(COOKING_CONFIG.recipes)) {
    for (const ingredient of recipe.ingredients) {
      for (const code of ingredient.codes) expect(text).not.toContain(code);
    }
  }
  expect(html).toContain(fish.name);
  expect(html).toContain(LIVESTOCK_CONFIG.COW.product!.name);
});
