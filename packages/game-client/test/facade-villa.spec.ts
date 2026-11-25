import { expect, it, vi } from "vitest";
import type { FacadeAdd } from "../src/hanoi/facade-french";
import { villaFacade } from "../src/hanoi/facade-villa";

function buildVilla(width: number, height: number, detailed: boolean) {
  const add = vi.fn<FacadeAdd>();
  villaFacade(add, {
    width,
    height,
    wall: "#d6a75a",
    trim: "#f4ecda",
    detailed,
    hash: (salt) => ((salt * 37) % 100) / 100,
  });
  return add.mock.calls;
}

it.each([
  [1.88, 4.6],
  [7.5, 8.2],
  [15, 9.4],
  [21, 11.8],
  [60, 24],
])(
  "fits boxes inside the %sm frontage in both detail modes",
  (width, height) => {
    const simple = buildVilla(width, height, false);
    const detailed = buildVilla(width, height, true);

    expect(simple.length).toBeGreaterThan(0);
    expect(detailed.length).toBeGreaterThan(simple.length);
    for (const boxes of [simple, detailed]) {
      for (const [x, y, z, w, h, d] of boxes) {
        expect([x, y, z, w, h, d].every(Number.isFinite)).toBe(true);
        expect(Math.min(w, h, d)).toBeGreaterThan(0);
        expect(Math.abs(x) + w / 2).toBeLessThanOrEqual(width / 2 + 1e-9);
        expect(z + d / 2).toBeLessThanOrEqual(0.75);
      }
    }
  },
);

it.each([
  [8.2, 2],
  [11.8, 3],
])("uses %sm of wall for %i storeys of window openings", (height, storeys) => {
  const rightBayWindows = buildVilla(9, height, false).filter(
    ([x, , , , , , , slot]) => x > 0 && (slot === "glass" || slot === "lit"),
  );
  expect(rightBayWindows).toHaveLength(storeys);
});
