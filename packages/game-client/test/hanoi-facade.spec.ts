import { expect, it } from "vitest";
import { facadeIsExposed, planHanoiFacade } from "../src/hanoi/hanoi-houses";

it("keeps real floor and bay proportions on both townhouses and taller blocks", () => {
  for (const height of [4.4, 6.5, 10.1, 28, 55]) {
    const plan = planHanoiFacade(height, 14, "shophouse");
    expect(plan.floorHeight).toBeGreaterThan(2.7);
    expect(plan.floorHeight).toBeLessThanOrEqual(4.4);
    expect(plan.bays * plan.bayWidth).toBe(14);
  }
});
it("does not decorate shared walls, but keeps the front of a terrace house exposed", () => {
  const house = {
    id: 1,
    outline: [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 8 },
      { x: 0, y: 8 },
      { x: 0, y: 0 },
    ],
  };
  const neighbor = {
    id: 2,
    outline: house.outline.map((p) => ({ x: p.x + 4, y: p.y })),
  };
  expect(facadeIsExposed(house, 1, [house, neighbor])).toBe(false);
  expect(facadeIsExposed(house, 0, [house, neighbor])).toBe(true);
});
