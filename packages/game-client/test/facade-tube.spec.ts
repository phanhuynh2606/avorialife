import { expect, it } from "vitest";
import { alleyFront, tubeHouseFacade } from "../src/hanoi/facade-tube";
import type { FacadeAdd } from "../src/hanoi/facade-french";

it("keeps alley thresholds inside the wall clearance and projecting roofs above pedestrians", () => {
  for (const variant of [0, 1, 2]) {
    const geometry = alleyFront(variant);
    const p = geometry.getAttribute("position");
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.max.z).toBeLessThanOrEqual(0.8);
    let depth = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 2.3) depth = Math.max(depth, p.getZ(i));
    expect(depth).toBeLessThan(0.36);
    geometry.dispose();
  }
});

function collect(
  width: number,
  height: number,
  stories: number | undefined,
  seed: number,
  detailed: boolean,
) {
  const boxes: Parameters<FacadeAdd>[] = [];
  tubeHouseFacade((...box) => boxes.push(box), {
    width,
    height,
    stories,
    wall: "#c0a383",
    trim: "#cabba5",
    hash: (salt) =>
      ((Math.imul(seed + salt * 7919, 2654435761) >>> 0) % 10000) / 10000,
    detailed,
  });
  return boxes;
}

it("places the entire width of every tube house box within its frontage", () => {
  for (const width of [1.88, 3, 4, 5]) {
    for (const [height, stories] of [
      [3.3, 1],
      [6.6, 2],
      [9.9, 3],
      [16.5, undefined],
    ] as const) {
      for (const seed of [1, 2, 3, 13]) {
        const simple = collect(width, height, stories, seed, false);
        const detailed = collect(width, height, stories, seed, true);
        expect(simple.length).toBeGreaterThan(0);
        expect(detailed.length).toBeGreaterThan(simple.length);
        for (const [x, y, z, w, h, d] of [...simple, ...detailed]) {
          expect([x, y, z, w, h, d].every(Number.isFinite)).toBe(true);
          expect(Math.min(w, h, d)).toBeGreaterThan(0);
          expect(Math.abs(x) + w / 2).toBeLessThanOrEqual(width / 2 + 1e-9);
        }
      }
    }
  }
});

it("keeps the shop recessed and adds tile courses to one- and two-storey houses", () => {
  for (const stories of [1, 2, 3]) {
    const height = stories * 3.3;
    const boxes = collect(4, height, stories, 1, false);
    expect(boxes.some(([, , z, , , , , slot]) => z < 0 && slot === "lit")).toBe(
      true,
    );
    expect(boxes.some(([, y]) => y > height)).toBe(stories <= 2);
  }
});

it("keeps hanging plants inside the 0.72 m balcony clearance", () => {
  const plants = Array.from({ length: 12 }, (_, seed) => collect(4, 15.75, 5, seed, true))
    .flat()
    .filter((box) => box[6] === "#759347");
  expect(plants.length).toBeGreaterThan(0);
  for (const [, , z, , , depth] of plants) expect(z + depth / 2).toBeLessThanOrEqual(0.72);
});
