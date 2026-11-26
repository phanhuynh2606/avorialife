import { describe, expect, it } from "vitest";
import { HANOI_MAP, ROAD_MARKING, planRoadMarkings } from "../src";
import { hanoiOneway, isPedestrianPath } from "../src/hanoi-roads";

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

  it("không kẻ vạch trên phố hẹp hai chiều hay lối đi bộ", () => {
    const narrow = HANOI_MAP.roads.filter((r) => (r.kind === "minor" && !hanoiOneway(r)) || isPedestrianPath(r.kind));
    expect(planRoadMarkings(narrow).dashes).toHaveLength(0);
  });

  it("phố một chiều có mũi tên chỉ chiều, không có vạch vàng tim đường", () => {
    const oneway = HANOI_MAP.roads.filter(hanoiOneway);
    const m = planRoadMarkings(oneway);
    expect(oneway.length).toBeGreaterThan(20);
    expect(m.dashes.some((ring) => ring.length === 3)).toBe(true);
    expect(m.yellow).toHaveLength(0);
  });

  it("thay mũi tên bằng tim đường hai chiều trên phố lớn đã bỏ hạn chế", () => {
    const twoWay = HANOI_MAP.roads.filter((r) => r.oneway && !hanoiOneway(r) && r.kind === "secondary");
    const marks = planRoadMarkings(twoWay);
    expect(marks.dashes.some((ring) => ring.length === 3)).toBe(false);
    expect(marks.yellow.length).toBeGreaterThan(0);
  });
});
