import { describe, expect, it } from "vitest";
import { HANOI_MAP, ROAD_MARKING, planRoadMarkings } from "../src";

describe("Vạch kẻ đường Hà Nội", () => {
  const { dashes, yellow, zebras } = planRoadMarkings(HANOI_MAP.roads);

  it("kẻ vạch vàng chia 2 chiều, vạch trắng mép và vạch qua đường ở giao lộ", () => {
    expect(yellow.length).toBeGreaterThan(300);
    expect(dashes.length).toBeGreaterThan(300);
    expect(zebras.length).toBeGreaterThan(40);
    for (const q of yellow.slice(0, 50)) {
      const len = Math.hypot(q[1]!.x - q[0]!.x, q[1]!.y - q[0]!.y);
      expect(len).toBeLessThanOrEqual(ROAD_MARKING.dash + 0.03);
    }
  });

  it("không kẻ vạch trên phố hẹp hay lối đi bộ", () => {
    const narrow = HANOI_MAP.roads.filter((r) => r.kind === "minor" || r.kind === "path");
    expect(planRoadMarkings(narrow).dashes).toHaveLength(0);
  });
});
