import { readFileSync } from "node:fs";
import {
  HANG_HANH_SHORE,
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_WALK,
  THE_HUC,
  bridgeCoordinates,
  serviceLots,
  type HanoiPoint,
} from "@avoria/game-config";
import { describe, expect, it } from "vitest";
import { Vector3 } from "three/webgpu";
import { BENCH_FRONT } from "../src/avatar/constants";
import {
  CITY_PROPS,
  DONG_KINH_SQUARE,
} from "../src/hanoi/city-prop-placements";
import { hanoiBenchTreeObstacles } from "../src/hanoi/city-detail-plan";
import { benchCandidates, planHanoiProps } from "../src/hanoi/HanoiPropsLayer";
import {
  BENCH_CLEARANCE,
  BENCH_HALF_DEPTH,
  BENCH_HALF_WIDTH,
  BENCH_PAD,
  BENCH_RADIUS,
  benchFront,
  hitsBench,
  planStreetBenches,
  treeBenchObstacle,
  type BenchObstacle,
} from "../src/hanoi/hanoi-benches";
import {
  buildHangHanhEnvironment,
  HANG_HANH_BINS,
} from "../src/hanoi/hang-hanh/environment";
import { planSidewalkLife } from "../src/hanoi/sidewalk-life";
import { buildStreetProp, STONE_BENCH } from "../src/hanoi/street-props";
import { cityWalkable, solidFences, walkable } from "../src/player-walk";
import { GARDEN_BENCH_SEATS } from "../src/farm/surroundings-geometry";

const sidewalk = planSidewalkLife();
const props = planHanoiProps({
  trees: hanoiBenchTreeObstacles(),
  sidewalk,
}).props;
const benches = props[STONE_BENCH];
it("restores the same bench poses from the details worker as the fallback", () => {
  const surroundings = { trees: hanoiBenchTreeObstacles(), sidewalk };
  const planned = planStreetBenches(structuredClone(benchCandidates()), surroundings);
  const restored = planHanoiProps({ ...surroundings, benches: structuredClone(planned) });
  expect(restored.props[STONE_BENCH]).toEqual(benches);
});
const model = buildStreetProp(STONE_BENCH).solid;
model.computeBoundingBox();
const bounds = model.boundingBox!;

function inRing({ x, y }: HanoiPoint, ring: readonly HanoiPoint[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (
      a.y > y !== b.y > y &&
      x < a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y)
    )
      inside = !inside;
  }
  return inside;
}

function expectClearance(
  x: number,
  y: number,
  obstacles: readonly BenchObstacle[],
) {
  const clearance = Math.min(
    ...obstacles.map((o) => Math.hypot(x - o.x, y - o.y) - o.radius),
  );
  expect(clearance, `bench at ${x}, ${y}`).toBeGreaterThanOrEqual(
    BENCH_RADIUS + BENCH_CLEARANCE - 1e-8,
  );
}

describe("Hanoi stone benches", () => {
  it("keeps the whole model on dry, walkable ground off Cầu Thê Húc", () => {
    const bridgeLength = bridgeCoordinates(THE_HUC.shore).along;
    const nearIsland = benches.filter(
      ({ elements }) =>
        Math.hypot(
          elements[12]! - THE_HUC.island.x,
          elements[14]! - THE_HUC.island.y,
        ) < 100,
    );
    expect(nearIsland.length).toBeGreaterThan(0);
    for (const bench of benches) {
      for (let u = 0; u <= 8; u++) {
        for (let v = 0; v <= 4; v++) {
          const point = new Vector3(
            bounds.min.x + ((bounds.max.x - bounds.min.x) * u) / 8,
            0,
            bounds.min.z + ((bounds.max.z - bounds.min.z) * v) / 4,
          ).applyMatrix4(bench);
          const p = { x: point.x, y: point.z };
          expect(
            HANOI_MAP.water.some(
              (water) =>
                inRing(p, water.outline) &&
                !(water.holes ?? []).some((ring) => inRing(p, ring)),
            ),
          ).toBe(false);
          expect(HANOI_WALK.walkable(p)).toBe(true);
          const { along, across } = bridgeCoordinates(p);
          expect(
            along >= -1.5 &&
              along <= bridgeLength + 1.5 &&
              Math.abs(across) <= 3.4,
          ).toBe(false);
        }
      }
    }
  });

  it("clears every rendered street and park tree, neighboring bench, and sidewalk prop", () => {
    const propsOnSidewalk = sidewalk.map(({ x, z, length, depth }) => ({
      x,
      y: z,
      radius: Math.hypot(length, depth) / 2,
    }));
    const seats = benches.map(({ elements }) => ({
      x: elements[12]!,
      y: elements[14]!,
      radius: BENCH_RADIUS,
    }));
    for (const seat of seats) {
      expectClearance(seat.x, seat.y, [
        ...hanoiBenchTreeObstacles(),
        ...propsOnSidewalk,
        ...seats.filter((other) => other !== seat),
      ]);
    }
  });

  it("uses the same unscaled bench model at the square and throughout the city", () => {
    expect(benches.length).toBeGreaterThan(20);
    expect(CITY_PROPS.map(({ name }) => name)).not.toContain("ghe_da");
    expect(CITY_PROPS.map(({ name }) => name)).not.toContain(
      "polyfork_promenade_bench",
    );
    expect(
      benches.filter(
        ({ elements }) =>
          Math.hypot(
            elements[12]! - DONG_KINH_SQUARE.x,
            elements[14]! - DONG_KINH_SQUARE.y,
          ) < 13,
      ).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      benches.some(
        ({ elements }) =>
          Math.hypot(
            elements[12]! - serviceLots.quang_truong[0],
            elements[14]! - serviceLots.quang_truong[1],
          ) < 8,
      ),
    ).toBe(true);
    expect(
      benches.some(
        ({ elements }) =>
          Math.hypot(
            elements[12]! - serviceLots.tra_da_ba_tu[0],
            elements[14]! - serviceLots.tra_da_ba_tu[1],
          ) < 38,
      ),
    ).toBe(true);
    for (const bench of benches)
      expect(
        new Vector3()
          .setFromMatrixScale(bench)
          .distanceTo(new Vector3(1, 1, 1)),
      ).toBeLessThan(1e-8);
  });

  it("uses the same model on the dry Hàng Hành promenade with clear tree bases", () => {
    const { propPlacements, treeGroups } = buildHangHanhEnvironment([]);
    const seats = propPlacements.filter(({ id }) => id === STONE_BENCH);
    const trees = treeGroups.flatMap(({ kind, instances }) =>
      instances.map((tree) => treeBenchObstacle(kind, tree)),
    );
    const bins = HANG_HANH_BINS.map(([x, , y]) => ({ x, y, radius: 0.4 }));
    expect(seats).toHaveLength(9);
    for (const {
      position: [x, , z],
    } of seats) {
      expect(z + BENCH_RADIUS).toBeLessThan(HANG_HANH_SHORE);
      expectClearance(x, z, [...trees, ...bins]);
    }
  });

  it("keeps the fountain GLB's carved stone inside the basin and clear of the bench ring", () => {
    const asset = readFileSync(
      new URL(
        "../../../apps/web/public/models/city/dong_kinh_nghia_thuc.glb",
        import.meta.url,
      ),
    );
    const manifest = JSON.parse(
      asset.toString("utf8", 20, 20 + asset.readUInt32LE(12)),
    ) as {
      nodes: { name: string; mesh: number }[];
      meshes: { primitives: { attributes: { POSITION: number } }[] }[];
      accessors: { min: number[]; max: number[] }[];
    };
    expect(manifest.nodes).toContainEqual(
      expect.objectContaining({
        name: "Aerated water",
        mesh: expect.any(Number),
      }),
    );
    const stone = manifest.nodes.find(
      ({ name }) => name === "Carved honey-grey stone",
    )!;
    for (const { attributes } of manifest.meshes[stone.mesh]!.primitives) {
      const { min, max } = manifest.accessors[attributes.POSITION]!;
      for (const extent of [min[0]!, min[2]!, max[0]!, max[2]!]) {
        expect(Math.abs(extent)).toBeLessThan(5.4);
      }
    }
  });
});

describe("bench body collision", () => {
  // mặt ghế quay về +X
  const seat = { x: 10, z: -4, yaw: Math.PI / 2 };

  it("blocks the seat box plus a small body margin, turned like the bench", () => {
    const seats = [seat];
    expect(hitsBench(seat.x, seat.z, seats)).toBe(true);
    // trong lề an toàn => chặn; ra ngoài lề => đi được
    expect(
      hitsBench(seat.x + BENCH_HALF_DEPTH + BENCH_PAD - 0.01, seat.z, seats),
    ).toBe(true);
    expect(
      hitsBench(seat.x, seat.z + BENCH_HALF_WIDTH + BENCH_PAD - 0.01, seats),
    ).toBe(true);
    expect(
      hitsBench(seat.x + BENCH_HALF_DEPTH + BENCH_PAD + 0.02, seat.z, seats),
    ).toBe(false);
    expect(
      hitsBench(seat.x, seat.z + BENCH_HALF_WIDTH + BENCH_PAD + 0.02, seats),
    ).toBe(false);
    expect(hitsBench(seat.x, seat.z, [])).toBe(false);
  });

  it("leaves a standing spot in front of the bench, just clear of the body margin", () => {
    const front = benchFront(seat);
    expect(front).toEqual({
      x: seat.x + BENCH_FRONT,
      z: seat.z,
      yaw: seat.yaw,
    });
    expect(hitsBench(front.x, front.z, [seat])).toBe(false);
    // Sát mép ghế nhất có thể: clip ngồi xuống lùi hông về đúng quãng này nên bàn chân không trượt
    expect(BENCH_FRONT).toBeGreaterThan(BENCH_HALF_DEPTH + BENCH_PAD);
    expect(BENCH_FRONT).toBeLessThan(BENCH_HALF_DEPTH + BENCH_PAD + 0.1);
  });

  it("keeps the sitting spot of both garden benches on the walkable lane", () => {
    for (const gardenSeat of GARDEN_BENCH_SEATS) {
      const front = benchFront(gardenSeat);
      expect(
        walkable(front.x, front.z, [], solidFences(1)),
        `garden bench ${gardenSeat.x}`,
      ).toBe(true);
    }
  });

  it("keeps the sitting spot of every city bench walkable", () => {
    // ghế dựng ở toạ độ bản đồ; chỗ ngồi lưu ở toạ độ thế giới (cộng HANOI_OFFSET) như người chơi
    const blocked = benches
      .map(({ elements }) => {
        const front = benchFront({
          x: elements[12]! + HANOI_OFFSET.x,
          z: elements[14]! + HANOI_OFFSET.y,
          yaw: Math.atan2(elements[8]!, elements[10]!),
        });
        return cityWalkable(front.x, front.z) ? null : front;
      })
      .filter((front) => front !== null);
    expect(blocked).toEqual([]);
  });
});
