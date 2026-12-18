import { describe, expect, it } from "vitest";
import { HANOI_MAP, planHanoiMapStreets, type HanoiPoint } from "@avoria/game-config";
import { buildCityDetailPlan } from "../src/hanoi/city-detail-plan";

const inside = (p: HanoiPoint, ring: HanoiPoint[]) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};

describe("dải phân cách có cây thật", () => {
  const hedges = planHanoiMapStreets(HANOI_MAP).medianHedges;

  it("trồng cây thân gỗ trong bồn giữa đường, cách nhau đủ xa để tán không chạm", () => {
    const sau = buildCityDetailPlan().treeGroups.find((g) => g.kind === "sau")!;
    const median = sau.instances.filter(({ position: [x, , z] }) => hedges.some((r) => inside({ x, y: z }, r)));
    expect(median.length).toBeGreaterThan(5);
    for (const a of median)
      for (const b of median)
        if (a !== b) expect(Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2])).toBeGreaterThan(10);
  });

  it("bụi cây trồng tách lẻ trong bồn, cách nhau ít nhất 1,5 m", () => {
    const shrubs = buildCityDetailPlan().medianShrubs;
    expect(shrubs.length).toBeGreaterThan(50);
    for (const { position: [x, , z] } of shrubs) expect(hedges.some((r) => inside({ x, y: z }, r))).toBe(true);
    const gaps = shrubs.slice(1).map((s, i) => Math.hypot(s.position[0] - shrubs[i]!.position[0], s.position[2] - shrubs[i]!.position[2]));
    expect(Math.min(...gaps)).toBeGreaterThan(1.5);
  });
});
