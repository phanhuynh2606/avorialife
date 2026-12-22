import { paintCarCurbs } from "../src/interior/driving-course-lines";
import type { DrivingGroundPart } from "../src/interior/DrivingGroundBatch";
import { expect, it } from "vitest";
import { DRIVING_PRECINCTS } from "@avoria/game-config";
import {
  accentTrees,
  ENCLOSURE_OFFSET,
  enclosurePlan,
  type WallRun,
} from "../src/interior/driving-enclosure-plan";

type Area = (typeof DRIVING_PRECINCTS)[keyof typeof DRIVING_PRECINCTS];
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

function lines(area: Area) {
  return {
    x0: area.x - ENCLOSURE_OFFSET,
    x1: area.x + area.w + ENCLOSURE_OFFSET,
    z0: area.y - ENCLOSURE_OFFSET,
    z1: area.y + area.h + ENCLOSURE_OFFSET,
  };
}

/** Đoạn tường nằm trên một cạnh của hình chữ nhật bao và không thò ra ngoài. */
function onOutline(run: WallRun, area: Area) {
  const { x0, x1, z0, z1 } = lines(area);
  const from = (run.alongX ? run.x : run.z) - run.length / 2;
  const to = from + run.length;
  const low = run.alongX ? x0 : z0;
  const high = run.alongX ? x1 : z1;
  const onEdge = run.alongX
    ? near(run.z, z0) || near(run.z, z1)
    : near(run.x, x0) || near(run.x, x1);
  return run.length > 0 && onEdge && from >= low - 1e-6 && to <= high + 1e-6;
}

it("rings every precinct outside its fence and keeps both gates open", () => {
  for (const area of Object.values(DRIVING_PRECINCTS)) {
    const plan = enclosurePlan(area);
    const { x0, x1, z0, z1 } = lines(area);
    for (const run of plan.runs) expect(onOutline(run, area)).toBe(true);
    // bốn cạnh đều có tường
    expect(plan.runs.some((run) => near(run.z, z0) && run.alongX)).toBe(true);
    expect(plan.runs.some((run) => near(run.z, z1) && run.alongX)).toBe(true);
    expect(plan.runs.some((run) => near(run.x, x0) && !run.alongX)).toBe(true);
    expect(plan.runs.some((run) => near(run.x, x1) && !run.alongX)).toBe(true);
    // không đoạn nào chắn cổng ở cạnh nam
    for (const run of plan.runs) {
      if (!near(run.z, z1)) continue;
      const to = run.x + run.length / 2;
      const from = run.x - run.length / 2;
      expect(
        to <= area.gate.x - 5 + 1e-6 || from >= area.gate.x + 5 - 1e-6,
      ).toBe(true);
    }
    for (const [x, z] of [...plan.pillars, ...plan.posts])
      expect(
        x < area.x - 14 ||
          x > area.x + area.w + 14 ||
          z < area.y - 14 ||
          z > area.y + area.h + 14,
      ).toBe(true);
  }
});

it("plans the same sparse scene every time and keeps trees clear of the gate", () => {
  const b = DRIVING_PRECINCTS.B;
  const plan = enclosurePlan(b);
  expect(plan).toEqual(enclosurePlan(b));
  expect(plan.posts).toHaveLength(2);
  expect(enclosurePlan(DRIVING_PRECINCTS.reception).posts).toHaveLength(4);
  expect(plan.pillars.length).toBeGreaterThan(40);
  expect(plan.pillars.length).toBeLessThan(90);
  const trees = accentTrees(b);
  expect(trees).toEqual(accentTrees(b));
  expect(trees).toHaveLength(3);
  expect(accentTrees(DRIVING_PRECINCTS.reception)).toHaveLength(5);
  for (const [x, z] of trees) {
    expect(
      x < b.x - 7 || x > b.x + b.w + 7 || z < b.y - 7 || z > b.y + b.h + 7,
    ).toBe(true);
    const inGatePath = Math.abs(x - b.gate.x) < 3 && z > b.y + b.h;
    expect(inGatePath).toBe(false);
  }
});

it("keeps the B crossing open and follows the ramp on both sides", () => {
  const parts: DrivingGroundPart[] = [];
  paintCarCurbs(parts);
  expect(
    parts.some(
      ({ at: [x, , z] }) => Math.abs(x - 218) < 3 && Math.abs(z - 56) < 3,
    ),
  ).toBe(false);
  for (const side of [-1, 1]) {
    const ramp = parts.filter(
      ({ at: [x, , z] }) => x > 206 && x < 246 && z === 98 + side * 2.3,
    );
    expect(Math.max(...ramp.map(({ at }) => at[1]))).toBeCloseTo(1.58);
    expect(ramp.some(({ pitch }) => pitch && pitch > 0)).toBe(true);
    expect(ramp.some(({ pitch }) => pitch && pitch < 0)).toBe(true);
  }
});
