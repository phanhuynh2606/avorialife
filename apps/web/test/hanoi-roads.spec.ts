import { describe, expect, it } from "vitest";
import cityJson from "../public/maps/hanoi-preview.json";
import {
  COURT_OBSTACLES,
  createHanoiWalk,
  indexHanoiStreets,
  TREE_OBSTACLES,
  type HanoiMap,
  type HanoiPoint,
} from "@avoria/game-config";
import {
  createPreviewWalk,
  hanoiAccess,
  perimeterWalls,
  planHanoiPreview,
} from "../src/app/lab/hanoi/hanoi-planning";

// JSON bản đồ quá lớn nên TS không suy nổi kiểu phần tử (thành any): gán kiểu rõ
const city = cityJson as unknown as HanoiMap;
import { isPedestrianPath, roadWidth } from "../src/app/lab/hanoi/hanoi-roads";

function distanceToRoad(point: HanoiPoint, line: HanoiPoint[]) {
  return Math.min(
    ...line.slice(1).map((b, i) => {
      const a = line[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((point.x - a.x) * dx + (point.y - a.y) * dy) /
            (dx * dx + dy * dy || 1),
        ),
      );
      return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
    }),
  );
}

describe("Hanoi road surfaces", () => {
  it("connects Ngõ 27 Cầu Gỗ through to the northern ring without a blocked alley", () => {
    const planned = planHanoiPreview(city);
    const alley = planned.roads.find(({ id }) => id === 770)!;
    const street = planned.roads.find(({ id }) => id === 627)!;
    const ring = planned.roads.find(({ id }) => id === -20001)!;
    expect(distanceToRoad(alley.line[0]!, street.line)).toBeLessThan(0.1);
    expect(distanceToRoad(alley.line.at(-1)!, ring.line)).toBeLessThan(0.01);
    const walk = createHanoiWalk(planned.buildings, planned.water, planned.plots, planned.bounds);
    for (let i = 1; i < alley.line.length; i++) {
      expect(walk.clear(alley.line[i - 1]!, alley.line[i]!)).toBe(true);
    }
  });

  it("opens the Hàng Thùng courtyard to the existing alley and two streets", () => {
    const planned = planHanoiPreview(city);
    const through = planned.roads.find(({ id }) => id === -26000)!;
    const branch = planned.roads.find(({ id }) => id === -26001)!;
    const oldAlley = planned.roads.find(({ id }) => id === -23011)!;
    const walk = createHanoiWalk(planned.buildings, planned.water, planned.plots, planned.bounds);
    expect(distanceToRoad(through.line[0]!, oldAlley.line)).toBeLessThan(0.01);
    expect(distanceToRoad(through.line.at(-1)!, planned.roads.find(({ id }) => id === 625)!.line)).toBeLessThan(0.1);
    expect(distanceToRoad(branch.line[0]!, through.line)).toBeLessThan(0.01);
    expect(distanceToRoad(branch.line.at(-1)!, planned.roads.find(({ id }) => id === 614)!.line)).toBeLessThan(0.1);
    for (const road of [through, branch]) {
      for (let i = 1; i < road.line.length; i++) {
        expect(walk.clear(road.line[i - 1]!, road.line[i]!)).toBe(true);
      }
    }
  });

  it("keeps the new Lê Lai alley houses reachable and the alley open", () => {
    const planned = planHanoiPreview(city);
    const alley = planned.roads.find(({ id }) => id === -23016)!;
    const houses = planned.buildings.filter(({ id }) => id <= -25000 && id > -25008);
    const walk = createHanoiWalk(planned.buildings, planned.water, planned.plots, planned.bounds);
    expect(houses).toHaveLength(8);
    for (const house of houses) {
      const [a, b] = house.outline;
      const middle = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
      const start = alley.line[2]!, end = alley.line[3]!;
      const dx = end.x - start.x, dy = end.y - start.y;
      const t = ((middle.x - start.x) * dx + (middle.y - start.y) * dy) / (dx * dx + dy * dy);
      const target = { x: start.x + t * dx, y: start.y + t * dy };
      const distance = Math.hypot(target.x - middle.x, target.y - middle.y);
      const entrance = { x: middle.x + (target.x - middle.x) * 0.7 / distance, y: middle.y + (target.y - middle.y) * 0.7 / distance };
      expect(walk.clear(entrance, target)).toBe(true);
    }
    for (let i = 1; i < alley.line.length; i++) {
      expect(walk.clear(alley.line[i - 1]!, alley.line[i]!)).toBe(true);
    }
  });

  it("connects the monument courtyard alley to both streets without crossing houses", () => {
    const planned = planHanoiPreview(city);
    expect(planned.roads.some(({ id }) => id === 749)).toBe(false);
    const alley = planned.roads.find(({ id }) => id === 748)!;
    expect(distanceToRoad(alley.line[0]!, planned.roads.find(({ id }) => id === 669)!.line)).toBeLessThan(0.2);
    expect(distanceToRoad(alley.line.at(-1)!, planned.roads.find(({ id }) => id === 602)!.line)).toBeLessThan(0.1);
    const walk = createHanoiWalk(planned.buildings, planned.water, planned.plots, planned.bounds);
    for (let i = 1; i < alley.line.length; i++) {
      expect(walk.clear(alley.line[i - 1]!, alley.line[i]!)).toBe(true);
    }
    const houses = planned.buildings.filter(({ id }) => id <= -25100 && id > -25107);
    expect(houses).toHaveLength(7);
    for (const house of houses) {
      const [a, b] = house.outline;
      const middle = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
      const candidates = alley.line.slice(1).map((end, i) => {
        const start = alley.line[i]!, dx = end.x - start.x, dy = end.y - start.y;
        const t = Math.max(0, Math.min(1, ((middle.x - start.x) * dx + (middle.y - start.y) * dy) / (dx * dx + dy * dy)));
        const point = { x: start.x + t * dx, y: start.y + t * dy };
        return { point, distance: Math.hypot(point.x - middle.x, point.y - middle.y) };
      }).sort((a, b) => a.distance - b.distance);
      const { point, distance } = candidates[0]!;
      const entrance = { x: middle.x + (point.x - middle.x) * 0.7 / distance, y: middle.y + (point.y - middle.y) * 0.7 / distance };
      expect(walk.clear(entrance, point)).toBe(true);
    }
  });

  it("keeps the snapshot walking network out of the asphalt surface", () => {
    // số đoạn đổi theo mỗi lần import OSM: chỉ kiểm cả hai loại đều có và lối đi bộ luôn rộng 1,8 m
    const paths = city.roads.filter((road) => isPedestrianPath(road.kind));
    expect(paths.length).toBeGreaterThan(100);
    expect(paths.some(({ kind }) => kind === "ngo")).toBe(true);
    expect(paths.some(({ kind }) => kind === "ngach")).toBe(true);
    for (const { kind } of paths) {
      expect(roadWidth(kind)).toBe(
        kind === "ngo" ? 3 : kind === "ngach" ? 2 : 1.8,
      );
    }
    expect(
      city.roads.filter((road) => !isPedestrianPath(road.kind)).length,
    ).toBeGreaterThan(50);
  });

  it.each(["footway", "steps", "cycleway"])(
    "recognizes imported %s paths",
    (kind) => {
      expect(isPedestrianPath(kind)).toBe(true);
    },
  );

  it.each(["secondary", "tertiary", "minor", "service"])(
    "keeps %s as a vehicle road",
    (kind) => {
      expect(isPedestrianPath(kind)).toBe(false);
      expect(roadWidth(kind)).toBeGreaterThan(1.8);
    },
  );

  it("connects the four sides of the ring to the city streets", () => {
    const planned = planHanoiPreview(city);
    const ring = planned.roads.find(({ id }) => id === -20001)!;
    const walls = perimeterWalls(planned.bounds);
    const walk = createHanoiWalk(
      [...planned.buildings, ...walls.map(({ obstacle }) => obstacle)],
      planned.water,
      planned.plots,
      planned.bounds,
    );
    const surface = indexHanoiStreets(planned.roads);
    expect(ring.line.at(-1)).toEqual(ring.line[0]);
    for (const [index, to] of ring.line.slice(1).entries()) {
      const from = ring.line[index]!;
      expect(walk.clear(from, to)).toBe(true);
      expect(surface({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 })).toBe(
        "road",
      );
      const connected = planned.roads.some(
        (road) =>
          road.id !== ring.id &&
          !isPedestrianPath(road.kind) &&
          [road.line[0], road.line.at(-1)].some(
            (p) =>
              p &&
              (from.x === to.x
                ? p.x === from.x &&
                  p.y > Math.min(from.y, to.y) &&
                  p.y < Math.max(from.y, to.y)
                : p.y === from.y &&
                  p.x > Math.min(from.x, to.x) &&
                  p.x < Math.max(from.x, to.x)),
          ),
      );
      expect(connected).toBe(true);
    }
    expect(walls).toHaveLength(4);
    for (const { center, yaw } of walls) {
      const x = Math.sin(yaw);
      const y = Math.cos(yaw);
      const inside = { x: center.x + x, y: center.y + y };
      const outside = { x: center.x - x, y: center.y - y };
      expect(walk.walkable(inside)).toBe(true);
      expect(walk.walkable(outside)).toBe(true);
      expect(walk.clear(inside, outside)).toBe(false);
    }
  });

  it("opens Ngõ 7 Tràng Thi into the block and connects its side lane", () => {
    const planned = planHanoiPreview(city);
    const walk = createHanoiWalk(
      planned.buildings,
      planned.water,
      planned.plots,
      planned.bounds,
    );
    const branch = planned.roads.find(({ id }) => id === -20004)!;
    const alleys = planned.roads.filter(({ id }) =>
      [766, 767, 768, 787, branch.id].includes(id),
    );
    expect(alleys).toHaveLength(5);
    expect(alleys.find(({ id }) => id === 766)?.line).toContainEqual(
      branch.line[0],
    );
    for (const { id, line } of alleys) {
      for (const [index, point] of line.slice(1).entries()) {
        expect(
          walk.clear(line[index]!, point),
          `alley ${id}, segment ${index}`,
        ).toBe(true);
      }
    }
    const connectedHouse = planned.buildings.find(({ id }) => id === 1315);
    expect(connectedHouse).toMatchObject({ inner: false });
    expect(planned.buildings.some(({ id }) => id === 1328)).toBe(false);
  });

  it("gives every retained infill house a walkable approach and opens the planned lanes", () => {
    const planned = planHanoiPreview(city);
    const walk = createPreviewWalk(planned);
    const newLanes = planned.roads.filter(({ id }) => id <= -21000 && id > -27000);
    expect(newLanes.length).toBeGreaterThan(20);
    const courtLanes = newLanes.filter(({ id }) => id <= -23000);
    expect(courtLanes.length).toBeGreaterThan(10);
    expect(new Set(courtLanes.map(({ kind }) => kind))).toEqual(
      new Set(["ngo", "ngach"]),
    );
    const courtPoints = courtLanes.flatMap(({ line }) => line.slice(1, -1));
    expect(courtPoints.some(({ x }) => x > 330)).toBe(true);
    expect(courtPoints.some(({ x }) => x < -125)).toBe(true);
    expect(courtPoints.some(({ y }) => y < -400)).toBe(true);
    expect(courtPoints.some(({ y }) => y > 270)).toBe(true);
    expect(hanoiAccess.networkHouses.length).toBeGreaterThan(40);
    for (const { id, line } of newLanes) {
      const connections = planned.roads.filter((road) => road.id !== id);
      for (const endpoint of [line[0]!, line.at(-1)!]) {
        expect(
          connections.some(
            ({ line }) => distanceToRoad(endpoint, line) <= 0.07,
          ),
          `connection at ${id} (${endpoint.x}, ${endpoint.y})`,
        ).toBe(true);
      }
      for (const [i, end] of line.slice(1).entries()) {
        expect(walk.clear(line[i]!, end), `lane ${id}, segment ${i}`).toBe(
          true,
        );
      }
    }
    expect(newLanes.some(({ line }) => line.length >= 4)).toBe(true);
    expect(
      newLanes.some(({ id, line }) =>
        newLanes.some((other) => {
          const junction = line.at(-1)!;
          return (
            other.id !== id &&
            distanceToRoad(junction, other.line) < 0.07 &&
            [other.line[0]!, other.line.at(-1)!].every(
              (end) => Math.hypot(junction.x - end.x, junction.y - end.y) > 3,
            )
          );
        }),
      ),
    ).toBe(true);
    for (const road of planned.roads.filter(({ kind }) => isPedestrianPath(kind))) {
      for (const [i, end] of road.line.slice(1).entries()) {
        expect(walk.clear(road.line[i]!, end), `pedestrian route ${road.id}:${i}`).toBe(true);
      }
    }
    for (const [id, entrance] of Object.entries(hanoiAccess.rearFronts)) {
      const [door, lane] = entrance!.approach;
      expect(planned.buildings.find((h) => h.id === Number(id))?.front).toBe(entrance!.front);
      expect(walk.clear(door!, lane!), `rear door ${id}`).toBe(true);
    }
    for (const line of hanoiAccess.residentialLanes) {
      expect(planned.roads.some((r) => r.line !== line && distanceToRoad(line[0]!, r.line) < 0.07)).toBe(true);
      expect(Object.values(hanoiAccess.rearFronts).filter(
        (entry) => distanceToRoad(entry!.approach[1]!, line) < 0.07,
      ).length).toBeGreaterThanOrEqual(1);
    }
    const remaining = planned.buildings.filter(({ fill }) => fill);
    expect(remaining).toHaveLength(Object.keys(hanoiAccess.fronts).length);
    for (const { id, front, inner } of remaining) {
      const access = hanoiAccess.fronts[id]!;
      expect(inner).toBe(false);
      expect(front).toBe(access.front);
      const [door, lane] = access.approach;
      expect(walk.clear(door!, lane!), `front door ${id}`).toBe(true);
    }
  });

  it("implements approved Tràng Thi T1 layout (removed #1302, straightened -20005, 201 m² courtyard, L-row houses)", () => {
    // Thay thế các assertion tọa độ cũ (-150,227 / -176.7,240.3 / moved 1302) theo phương án T1 chủ dự án đã duyệt.
    const map = planHanoiPreview(city);
    const court = map.roads.find(({ id }) => id === -20005)!;
    const spur = map.roads.find(({ id }) => id === -20006)!;
    const walk = createPreviewWalk(map);
    const surface = indexHanoiStreets(map.roads);
    expect(court).toBeDefined();
    expect(spur).toBeDefined();
    expect(spur.kind).toBe("ngach");
    expect(surface({ x: -165.0, y: 227.4 })).toBe("footway");
    expect(surface({ x: -168.06, y: 237.66 })).toBe("footway");
    for (const lane of [court, spur]) {
      for (const [i, end] of lane.line.slice(1).entries()) {
        expect(walk.clear(lane.line[i]!, end), `lane ${lane.id}:${i}`).toBe(true);
      }
    }
    const ngo7 = map.roads.find(({ id }) => id === 766)!;
    const westLane = map.roads.find(({ id }) => id === -21009)!;
    expect(distanceToRoad(court.line[0]!, ngo7.line)).toBeLessThan(0.07);
    expect(distanceToRoad(court.line.at(-1)!, westLane.line)).toBeLessThan(0.07);
    expect(distanceToRoad(spur.line[0]!, court.line)).toBeLessThan(0.07);
    expect(map.buildings.some(({ id }) => id === 1302)).toBe(false);
    expect(hanoiAccess.courtHouses).toHaveLength(4);
    for (const { id } of hanoiAccess.courtHouses) {
      const [door, lane] = hanoiAccess.fronts[id]!.approach;
      expect(distanceToRoad(lane!, spur.line)).toBeLessThan(0.03);
      expect(walk.clear(door!, lane!), `court house ${id}`).toBe(true);
    }
    const ringArea = (ring: HanoiPoint[]) =>
      Math.abs(ring.slice(1).reduce((s, p, i) => s + ring[i]!.x * p.y - p.x * ring[i]!.y, 0)) / 2;
    const inRing = (pt: HanoiPoint, ring: HanoiPoint[]) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]!, b = ring[j]!;
        if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) {
          inside = !inside;
        }
      }
      return inside;
    };
    const ttCourtSurface = hanoiAccess.courts.find((c) => inRing({ x: -168.5, y: 234.0 }, c.outline));
    expect(ttCourtSurface).toBeDefined();
    expect(ringArea(ttCourtSurface!.outline)).toBeGreaterThanOrEqual(190);
  });

  it("implements approved North block B2 layout (kept -23015/-27026, protected #214/#212, elbow courtyard)", () => {
    const map = planHanoiPreview(city);
    const walk = createPreviewWalk(map);
    const through = map.roads.find(({ id }) => id === -23015)!;
    const stub = map.roads.find(({ id }) => id === -27026)!;
    expect(through).toBeDefined();
    expect(stub).toBeDefined();
    for (const lane of [through, stub]) {
      for (const [i, end] of lane.line.slice(1).entries()) {
        expect(walk.clear(lane.line[i]!, end), `north lane ${lane.id}:${i}`).toBe(true);
      }
    }
    for (const protectedId of [212, 214]) {
      const rawBuilding = city.buildings.find(({ id }) => id === protectedId)!;
      const plannedBuilding = map.buildings.find(({ id }) => id === protectedId)!;
      expect(plannedBuilding.outline).toEqual(rawBuilding.outline);
    }
    for (const id of [-24039, -24038, -24037, -24036]) {
      const entry = hanoiAccess.fronts[id]!;
      expect(entry, `north house ${id}`).toBeDefined();
      expect(walk.clear(entry.approach[0]!, entry.approach[1]!)).toBe(true);
    }
    const rear213 = hanoiAccess.rearFronts[213]!;
    expect(rear213).toBeDefined();
    expect(walk.clear(rear213.approach[0]!, rear213.approach[1]!)).toBe(true);
    const ringArea = (ring: HanoiPoint[]) =>
      Math.abs(ring.slice(1).reduce((s, p, i) => s + ring[i]!.x * p.y - p.x * ring[i]!.y, 0)) / 2;
    const inRing = (pt: HanoiPoint, ring: HanoiPoint[]) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]!, b = ring[j]!;
        if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) {
          inside = !inside;
        }
      }
      return inside;
    };
    const northCourtSurface = hanoiAccess.courts.find((c) => inRing({ x: -2.0, y: -493.0 }, c.outline));
    expect(northCourtSurface).toBeDefined();
    expect(ringArea(northCourtSurface!.outline)).toBeGreaterThanOrEqual(100);
  });

  it("opens both enclosed Lò Sũ blocks to the street network", () => {
    const map = planHanoiPreview(city);
    const walk = createHanoiWalk(
      [...map.buildings, ...COURT_OBSTACLES, ...TREE_OBSTACLES],
      map.water,
      map.plots,
      map.bounds,
    );
    for (const id of [-20500, -20501]) {
      const lane = map.roads.find((road) => road.id === id)!;
      for (const [i, point] of lane.line.slice(1).entries()) {
        expect(
          walk.clear(lane.line[i]!, point),
          `lane ${id}, segment ${i}`,
        ).toBe(true);
      }
      for (const point of [lane.line[0]!, lane.line.at(-1)!]) {
        expect(
          map.roads.some(
            (road) => road.id !== id && distanceToRoad(point, road.line) < 0.07,
          ),
        ).toBe(true);
      }
    }
    const lane = map.roads.find(({ id }) => id === -20500)!;
    const houses = hanoiAccess.networkHouses.filter(({ id }) => {
      const approach = hanoiAccess.fronts[id]?.approach;
      return approach && distanceToRoad(approach.at(-1)!, lane.line) < 0.03;
    });
    expect(houses.length).toBeGreaterThanOrEqual(3);
  });
});
