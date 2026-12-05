import { describe, expect, it } from "vitest";
import { WORLD_CONFIG } from "@avoria/game-config";
import { advanceMapRotation, computeViewBox } from "../src/components/city-map-view";
import { planHanoiStreetLabels, prepareHanoiStreetLabels } from "../src/lib/hanoi-map-labels";

describe("city map view", () => {
  it("takes the short turn across ±180° in either direction", () => {
    const at = { x: 0, y: 0 };
    const next = { x: 1, y: 0 };
    expect(advanceMapRotation({ at, degrees: 178 }, next, -178 * Math.PI / 180).degrees).toBeCloseTo(182);
    expect(advanceMapRotation({ at, degrees: -178 }, next, 178 * Math.PI / 180).degrees).toBeCloseTo(-182);
  });

  it("filters heading noise and keeps accumulating small movements", () => {
    const initial = { at: { x: 0, y: 0 }, degrees: 0 };
    expect(advanceMapRotation(initial, initial.at, Math.PI)).toBe(initial);
    const jitter = advanceMapRotation(initial, { x: 0.05, y: 0 }, Math.PI);
    expect(jitter).toBe(initial);
    const moved = advanceMapRotation(jitter, { x: 0.3, y: 0 }, Math.PI / 180);
    expect(moved.degrees).toBe(0);
    expect(advanceMapRotation(moved, { x: 1, y: 0 }, Math.PI / 2).degrees).toBe(90);
  });

  it.each([226 / 132, 260 / 185, 0.6, 2.4])(
    "fits the entire world at overview zoom for aspect %s",
    (aspect) => {
      const view = computeViewBox(0, 0, 1, aspect);
      const { x, y } = WORLD_CONFIG.origin;
      expect(view.x).toBeLessThanOrEqual(x);
      expect(view.y).toBeLessThanOrEqual(y);
      expect(view.x + view.vw).toBeGreaterThanOrEqual(x + WORLD_CONFIG.width);
      expect(view.y + view.vh).toBeGreaterThanOrEqual(y + WORLD_CONFIG.height);
    },
  );

  it("labels named alleys only nearby, with small text and no competing label", () => {
    const named = { id: 1, kind: "ngo", name: "Ngõ 24 Hàng Bạc", line: [{ x: 0, y: 10 }, { x: 70, y: 10 }] };
    const roads = [
      named,
      { ...named, id: 2, name: "Ngõ 26 Hàng Bạc", line: [{ x: 0, y: 11 }, { x: 65, y: 11 }] },
      { ...named, id: 3, name: undefined },
    ];
    const nearby = { left: -20, right: 150, top: -20, bottom: 100 };
    const labels = prepareHanoiStreetLabels(roads, 6);
    expect(planHanoiStreetLabels(labels, { ...nearby, right: 900 })).toEqual([]);
    expect(planHanoiStreetLabels(labels, { ...nearby, left: 30 })).toEqual([]);
    expect(planHanoiStreetLabels(labels, nearby)).toMatchObject([
      { name: named.name, font: 4.68, path: "M 0,10 L 70,10", alley: true },
    ]);
  });
});
