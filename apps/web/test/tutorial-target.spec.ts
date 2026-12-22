import { expect, it } from "vitest";
import { tutorialTarget } from "../src/lib/tutorial-target";
import type { FarmState } from "../src/hooks/use-farm";

const growing = {
  status: "GROWING",
  cropKey: "seed_carrot",
  plotIndex: 0,
  plantedAt: null,
  harvestDueAt: null,
  hasBug: false,
  hasWeed: false,
  hasWater: true,
  fertilized: false,
} as const;
const farm: FarmState = { plots: [growing], items: [], trees: [], offset: 0 };

it("ưu tiên gặt cây chín hơn quà, giữ được ô số 0", () => {
  expect(tutorialTarget("tut_harvest", farm, true).action).toBe("gift");
  const ripe = { ...farm, plots: [{ ...growing, status: "READY" as const }] };
  expect(tutorialTarget("tut_harvest", ripe, true).plotIndex).toBe(0);
  expect(tutorialTarget(null, ripe, true)).toEqual({});
});

it("không bảo gieo lại khi đã trồng cà rốt và còn hạt", () => {
  const items = [
    { name: "Hạt Cà Rốt", code: "seed_carrot", type: "seed", quantity: 1 },
  ];
  const state = { ...farm, items };
  expect(tutorialTarget("tut_eat_city", state, false).action).toBe("city");
  const plots = [
    growing,
    {
      ...growing,
      plotIndex: 1,
      cropKey: "seed_wheat",
      status: "READY" as const,
    },
  ];
  expect(
    tutorialTarget("tut_eat_city", { ...state, plots }, false).plotIndex,
  ).toBe(1);
  items.push({
    name: "Cà Rốt",
    code: "crop_carrot",
    type: "crop",
    quantity: 1,
  });
  expect(tutorialTarget("tut_eat_city", state, true).action).toBe("eat");
});
