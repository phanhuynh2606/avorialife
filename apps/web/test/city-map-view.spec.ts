import { describe, expect, it } from "vitest";
import { WORLD_CONFIG } from "@avoria/game-config";
import { computeViewBox } from "../src/components/city-map-view";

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
});
