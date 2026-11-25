import { expect, it, vi } from "vitest";
import { cathedralFacade } from "../src/hanoi/facade-cathedral";

it.each([
  { width: 1.88, height: 6, seed: 0.2 },
  { width: 4.2, height: 9.8, seed: 0.1 },
  { width: 7.1, height: 12.8, seed: 0.6 },
  { width: 12, height: 16, seed: 0.9 },
])(
  "fits the $width m frontage and reduces distant detail",
  ({ width, height, seed }) => {
    const add = vi.fn<Parameters<typeof cathedralFacade>[0]>();
    const opts = {
      width,
      height,
      wall: "#e5c988",
      trim: "#b4ab99",
      hash: () => seed,
    };
    const counts = [];

    for (const detailed of [false, true]) {
      add.mockClear();
      cathedralFacade(add, { ...opts, detailed });
      const boxes = add.mock.calls;
      expect(boxes.length).toBeGreaterThan(0);
      expect(boxes.some(([, , , , , , , slot]) => slot === "lit")).toBe(true);
      for (const [x, y, , w, h, d] of boxes) {
        expect(Math.abs(x) + w / 2).toBeLessThanOrEqual(width / 2 + 1e-9);
        expect(y - h / 2).toBeGreaterThanOrEqual(-1e-9);
        expect(y + h / 2).toBeLessThanOrEqual(height + 1e-9);
        expect(Math.min(w, h, d)).toBeGreaterThan(0);
      }
      counts.push(boxes.length);
    }

    expect(counts[1]).toBeGreaterThan(counts[0]!);
  },
);
