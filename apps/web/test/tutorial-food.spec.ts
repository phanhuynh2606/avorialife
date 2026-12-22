import { expect, it } from "vitest";
import { tutorialFoodStage, tutorialHarvestDue } from "../src/hooks/tutorial-food";

const carrot = { cropKey: "seed_carrot", status: "GROWING", harvestDueAt: new Date(1000).toISOString() } as const;
const wheat = { cropKey: "seed_wheat", status: "READY", harvestDueAt: null } as const;
const seeds = [{ code: carrot.cropKey, quantity: 1 }];

it("đợi cà rốt đã gieo dù còn hạt và có lúa chín", () => {
  const plots = [wheat, carrot];
  expect(tutorialFoodStage(seeds, plots)).toBe("wait");
  expect(tutorialHarvestDue(plots, 999, true)).toBe(false);
  expect(tutorialHarvestDue(plots, 1000, true)).toBe(true);
  expect(tutorialHarvestDue(plots, 1000, false)).toBe(false);
  expect(tutorialFoodStage(seeds, [{ ...carrot, status: "READY" }])).toBe("harvest");
});

it("chỉ gieo khi còn đất và ưu tiên đồ ăn trong túi", () => {
  expect(tutorialFoodStage(seeds, [wheat])).toBe("full");
  expect(tutorialFoodStage(seeds, [{ ...wheat, status: "EMPTY", cropKey: null }])).toBe("plant");
  expect(tutorialFoodStage([{ code: "crop_apple", quantity: 1 }], [wheat])).toBe("eat");
});
