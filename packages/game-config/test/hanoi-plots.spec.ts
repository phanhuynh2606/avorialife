import { describe, expect, it } from "vitest";
import { HANOI_MAP, HANOI_WALK } from "../src";

describe("Hàng rào đất chờ", () => {
  it("để hở cổng và chặn điểm giữa tường", () => {
    const plots = HANOI_MAP.plots ?? [];
    expect(plots).toHaveLength(15);
    expect(plots.filter((plot) => plot.street === "Ngõ").length).toBeGreaterThanOrEqual(5);
    for (const district of new Set(plots.map((plot) => plot.district))) {
      const count = plots.filter((plot) => plot.district === district).length;
      expect(count).toBeGreaterThanOrEqual(2);
      expect(count).toBeLessThanOrEqual(6);
    }
    for (const plot of plots) {
      const a = plot.outline[plot.front]!, b = plot.outline[plot.front + 1]!;
      expect(Math.hypot(a.x - b.x, a.y - b.y), plot.id).toBeGreaterThanOrEqual(6);
      expect(plot.area, plot.id).toBeGreaterThanOrEqual(150);
      expect(plot.area, plot.id).toBeLessThanOrEqual(600);
      expect(HANOI_WALK.walkable({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), plot.id).toBe(true);
      const edge = (plot.front + 2) % (plot.outline.length - 1);
      const c = plot.outline[edge]!, d = plot.outline[edge + 1]!;
      expect(HANOI_WALK.walkable({ x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 }), plot.id).toBe(false);
    }
  });
});
