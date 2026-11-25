import { describe, expect, it } from "vitest";
import cityJson from "../public/maps/hanoi-preview.json";
import type { HanoiMap } from "@avoria/game-config";

// JSON bản đồ quá lớn nên TS không suy nổi kiểu phần tử (thành any): gán kiểu rõ
const city = cityJson as unknown as HanoiMap;
import {
  houseStyle,
  proceduralBuildings,
} from "../src/app/lab/hanoi/hanoi-houses";
import {
  COURT_OBSTACLES,
  COURT_PLANTERS,
  HANOI_GATES,
  HANOI_SERVICES,
  HANOI_STALLS,
  HANOI_SURFACE,
  STALL_Z,
  THE_HUC,
  TREE_OBSTACLES,
  courtPoint,
  gateCourt,
  gateSpawn,
  hanoiFootHeight,
} from "../src/app/lab/hanoi/hanoi-layout";
import {
  createHanoiWalk,
  HANOI_LAKE,
  HANOI_START,
} from "../src/app/lab/hanoi/hanoi-walk";

const walk = createHanoiWalk(city.buildings, city.water);
const layoutWalk = createHanoiWalk(
  [...city.buildings, ...COURT_OBSTACLES, ...TREE_OBSTACLES],
  city.water,
);

describe("Hanoi walking preview", () => {
  it("excludes landmark footprints from both procedural houses and their frontages", () => {
    // công trình trong lòng hồ (đảo Ngọc Sơn, Tháp Rùa, mặt cầu) do GLB vẽ: cờ glb, không dựng khối
    const visible = proceduralBuildings(city.buildings);
    expect(city.buildings.some((b) => "glb" in b && b.glb)).toBe(true);
    expect(visible.every((b) => !("glb" in b) && !b.hidden3d)).toBe(true);
    const front = city.buildings.find((b) => "front" in b)!;
    expect(visible).toContain(front);
  });
  it("leads from the starting street to the lake without crossing buildings or water", () => {
    expect(walk.clear(HANOI_START, HANOI_LAKE)).toBe(false);
    const route = walk.route(HANOI_START, HANOI_LAKE);
    expect(route[0]).toEqual(HANOI_START);
    expect(route.at(-1)).toEqual(HANOI_LAKE);
    expect(
      route.every((point, i) => i === 0 || walk.clear(route[i - 1]!, point)),
    ).toBe(true);
  });

  it("blocks the lake, walls and leaving the pilot area", () => {
    const inLake = { x: 49.5, y: 0 };
    expect(createHanoiWalk([]).walkable(inLake)).toBe(true);
    expect(walk.walkable(inLake)).toBe(false);
    // tâm một nhà ống mặt phố (hình chữ nhật lồi nên tâm chắc chắn nằm trong nhà)
    const big = city.buildings.find((b) => "front" in b)!;
    const wall = {
      x: big.outline.reduce((s, p) => s + p.x, 0) / big.outline.length,
      y: big.outline.reduce((s, p) => s + p.y, 0) / big.outline.length,
    };
    expect(walk.walkable(wall)).toBe(false);
    expect(walk.walkable({ x: -210, y: 0 })).toBe(false);
  });

  it.each(HANOI_GATES)(
    "connects $name to both starter stalls and Hồ Gươm",
    (gate) => {
      const spawn = gateSpawn(gate);
      expect(gateCourt(gate).outline.every(walk.walkable)).toBe(true);
      expect(hanoiFootHeight(spawn)).toBe(HANOI_SURFACE.court);
      expect(layoutWalk.clear(spawn, gate.entrance)).toBe(true);
      for (const planter of COURT_PLANTERS)
        expect(
          layoutWalk.walkable(courtPoint(gate, planter.x, planter.z)),
        ).toBe(false);
      for (const stall of HANOI_STALLS) {
        expect(layoutWalk.walkable(courtPoint(gate, stall.x, STALL_Z))).toBe(
          false,
        );
        expect(
          layoutWalk.clear(spawn, courtPoint(gate, stall.x, STALL_Z + 2.2)),
        ).toBe(true);
      }
      const route = layoutWalk.route(spawn, HANOI_LAKE);
      expect(route.at(-1)).toEqual(HANOI_LAKE);
      expect(
        route.every((point, i) => !i || layoutWalk.clear(route[i - 1]!, point)),
      ).toBe(true);
    },
  );

  it("keeps drawing layers separated and loads real blocks beyond the playable extract", () => {
    expect(HANOI_SURFACE.road).toBeLessThan(HANOI_SURFACE.entrance);
    expect(HANOI_SURFACE.entrance).toBeLessThan(HANOI_SURFACE.court);
    expect(HANOI_SURFACE.court).toBeLessThan(HANOI_SURFACE.guide);
    // v2: khung đã đủ rộng để chứa trọn Hồ Gươm (cả bờ Đông), không còn dải "context" bên ngoài
    const lake = city.water.reduce((a, b) => (a.outline.length > b.outline.length ? a : b));
    const xs = lake.outline.map((p) => p.x);
    expect(Math.max(...xs)).toBeLessThan(city.bounds.east - 150);
    expect(Math.min(...xs)).toBeGreaterThan(city.bounds.west + 150);
  });

  it.each(HANOI_SERVICES)("connects $name to the Hàng Trống gate", (lot) => {
    const from = gateSpawn(HANOI_GATES[0]);
    expect(layoutWalk.route(from, lot).at(-1)).toEqual(lot);
  });

  it("crosses Thê Húc to the island while blocking water beside the railing", () => {
    const bridge = city.roads.find((r) => r.name === "Cầu Thê Húc" && r.line.length === 2 && Math.abs(r.line[0]!.x - r.line[1]!.x) > 20)!;
    const approach = city.roads.find((r) => r.name === "Cầu Thê Húc" && r.line[0]!.x === THE_HUC.shore.x)!;
    expect(Math.hypot(bridge.line.at(-1)!.x - THE_HUC.island.x, bridge.line.at(-1)!.y - THE_HUC.island.y)).toBeLessThan(0.05);
    expect(approach.line.at(-1)).toEqual(bridge.line[0]);
    const from = gateSpawn(HANOI_GATES[1]);
    expect(layoutWalk.route(from, THE_HUC.viewpoint).at(-1)).toEqual(
      THE_HUC.viewpoint,
    );
    expect(layoutWalk.walkable({ x: 185, y: -280 })).toBe(true);
    expect(layoutWalk.walkable({ x: 185, y: -274 })).toBe(false);
    const islandExit = { x: 156, y: -283 };
    const crossing = layoutWalk.route(THE_HUC.viewpoint, islandExit);
    expect(crossing.at(-1)).toEqual(islandExit);
    expect(
      crossing.every(
        (point, i) => !i || layoutWalk.clear(crossing[i - 1]!, point),
      ),
    ).toBe(true);
  });

  it("follows the arched deck and preserves building collisions on the bridge", () => {
    const midpoint = {
      x: (THE_HUC.island.x + THE_HUC.shore.x) / 2,
      y: (THE_HUC.island.y + THE_HUC.shore.y) / 2,
    };
    expect(hanoiFootHeight(midpoint)).toBeCloseTo(1.435);
    expect(hanoiFootHeight(THE_HUC.shore)).toBeCloseTo(0.235);
    expect(hanoiFootHeight(THE_HUC.viewpoint)).toBe(HANOI_SURFACE.footway);
    for (let index = 0; index <= 100; index++) {
      const t = index / 100;
      expect(
        layoutWalk.walkable({
          x: THE_HUC.island.x + (THE_HUC.shore.x - THE_HUC.island.x) * t,
          y: THE_HUC.island.y + (THE_HUC.shore.y - THE_HUC.island.y) * t,
        }),
      ).toBe(true);
    }
    const blocked = createHanoiWalk(
      [
        {
          id: 999,
          outline: [
            { x: midpoint.x - 1, y: midpoint.y - 1 },
            { x: midpoint.x + 1, y: midpoint.y - 1 },
            { x: midpoint.x + 1, y: midpoint.y + 1 },
            { x: midpoint.x - 1, y: midpoint.y + 1 },
            { x: midpoint.x - 1, y: midpoint.y - 1 },
          ],
        },
      ],
      city.water,
    );
    expect(blocked.walkable(midpoint)).toBe(false);
    expect(createHanoiWalk(city.buildings).walkable(midpoint)).toBe(false);
  });

  it("lines each street with varied tube houses facing the road", () => {
    // dãy nhà ống trên một phố: nhiều sắc tường, nhiều chiều cao, mặt tiền (cạnh 0) dài 4–6,5 m
    // nhà lấp lõi khối (fill) cắt theo hình lô nên mặt tiền có thể ngắn; chỉ xét dãy nhà ống sinh theo mặt phố
    const street = city.buildings.filter((h) => "front" in h && !h.fill && h.street === "Phố Hàng Gai");
    expect(street.length).toBeGreaterThan(10);
    const styles = street.map((h) => houseStyle(h));
    expect(new Set(styles.map(({ wall }) => wall)).size).toBeGreaterThan(2);
    expect(new Set(styles.map(({ height }) => height)).size).toBeGreaterThan(2);
    for (const h of street) {
      const [a, b] = h.outline;
      const front = Math.hypot(b!.x - a!.x, b!.y - a!.y);
      expect(front).toBeGreaterThan(3.9);
      expect(front).toBeLessThan(6.6);
    }
  });
});
