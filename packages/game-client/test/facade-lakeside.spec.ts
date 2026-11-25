import { expect, it } from "vitest";
import { lakesideFacade, type FacadeAdd } from "../src/hanoi/facade-lakeside";

function collectBoxes(
  width: number,
  height: number,
  detailed: boolean,
  seed: number,
) {
  const boxes: Parameters<FacadeAdd>[] = [];
  lakesideFacade((...box) => boxes.push(box), {
    width,
    height,
    wall: "#e1d4ad",
    trim: "#f2e8d4",
    detailed,
    hash: (salt) => (Math.sin(seed + salt) + 1) / 2,
  });
  return boxes;
}

it("keeps every box within its frontage at both detail levels", () => {
  for (const [width, height] of [
    [1.88, 4.4],
    [4.5, 10],
    [8, 16],
    [24, 22],
  ] as const) {
    for (const seed of [0, 1, 4, 8]) {
      const near = collectBoxes(width, height, true, seed);
      const far = collectBoxes(width, height, false, seed);
      expect(far.length).toBeGreaterThan(0);
      expect(near.length).toBeGreaterThan(far.length);
      for (const [x, y, , w, h, d] of [...near, ...far]) {
        expect(Math.min(w, h, d)).toBeGreaterThan(0);
        expect(y - h / 2).toBeGreaterThanOrEqual(-1e-9);
        expect(Math.abs(x) + w / 2).toBeLessThanOrEqual(width / 2 + 1e-9);
      }
    }
  }
});

it("retains the shop windows, upper floors and terrace silhouettes at distance", () => {
  const height = 16;
  const boxes = collectBoxes(12, height, false, 4);
  expect(boxes.some(([, y, , , , , , slot]) => y < 3 && slot === "lit")).toBe(
    true,
  );
  expect(
    boxes.some(
      ([, y, , , , , , slot]) => y > 5 && (slot === "glass" || slot === "lit"),
    ),
  ).toBe(true);
  expect(boxes.some(([, y, z, w]) => y > height + 1 && z < 0 && w >= 2)).toBe(
    true,
  );
});
