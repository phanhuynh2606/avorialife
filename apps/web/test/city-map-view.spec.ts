import { describe, expect, it } from "vitest";
import { WORLD_CONFIG } from "@avoria/game-config";
import { computeViewBox } from "../src/components/city-map-view";
import { planHanoiStreetLabels } from "../src/lib/hanoi-map-labels";

describe("city map view", () => {
  it.each([226 / 132, 260 / 185, 0.6, 2.4])(
    "fits the entire world at overview zoom for aspect %s",
    (aspect) => {
      const view = computeViewBox(0, 0, 1, aspect);
      expect(view.x).toBeLessThanOrEqual(0);
      expect(view.y).toBeLessThanOrEqual(0);
      expect(view.x + view.vw).toBeGreaterThanOrEqual(WORLD_CONFIG.width);
      expect(view.y + view.vh).toBeGreaterThanOrEqual(WORLD_CONFIG.height);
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
    expect(planHanoiStreetLabels(roads, { ...nearby, right: 900 }, 6)).toEqual([]);
    expect(planHanoiStreetLabels(roads, nearby, 6)).toMatchObject([
      { name: named.name, font: 4.68, path: "M 0,10 L 70,10", alley: true },
    ]);
  });
});
