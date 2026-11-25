import { describe, expect, it } from "vitest";
import { HANOI_MAP, HANOI_ROAD_GRAPH } from "../src";

const len = (ps: { x: number; y: number }[]) => ps.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - ps[i]!.x, p.y - ps[i]!.y), 0);

describe("Chỉ đường theo chiều phố một chiều", () => {
  it("đồ thị có cạnh ngược chiều; lái xe ngược chiều phải đi vòng phố khác", () => {
    expect(HANOI_ROAD_GRAPH.adj.flat().some((e) => e.against)).toBe(true);
    let detours = 0;
    for (const road of HANOI_MAP.roads.filter((r) => r.oneway && r.kind !== "path" && r.line.length >= 2)) {
      const line = road.oneway === 1 ? road.line : [...road.line].reverse();
      // đi từ cuối về đầu tuyến = ngược chiều cho phép
      const from = line.at(-1)!, to = line[0]!;
      if (Math.hypot(to.x - from.x, to.y - from.y) < 20) continue;
      const walk = HANOI_ROAD_GRAPH.route(from, to, undefined, false);
      const drive = HANOI_ROAD_GRAPH.route(from, to, undefined, true);
      // không có đường vòng (sát mép bản đồ) thì rỗng; có thì phải dài hơn hẳn lối đi bộ thẳng
      if (drive.length > 1 && len(drive) > len(walk) * 1.5) detours++;
    }
    expect(detours).toBeGreaterThan(5);
  });
});
