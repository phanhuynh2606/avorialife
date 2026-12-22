import { describe, expect, it } from "vitest";
import cityJson from "../public/maps/hanoi-preview.json";
import {
  COURT_OBSTACLES,
  createHanoiWalk,
  createHanoiMapWalk,
  GAME_HALL_BUILDING,
  hanoiAccess,
  NAM_HUONG_VISITOR_ENTRY,
  namHuongEntranceHeight,
  planHanoiMap,
  indexHanoiStreets,
  perimeterWalls,
  planHanoiPerimeter,
  TREE_OBSTACLES,
  type HanoiMap,
  type HanoiPoint,
} from "@avoria/game-config";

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

function inRing(point: HanoiPoint, ring: HanoiPoint[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

describe("Hanoi road surfaces", () => {
  it("aligns the lab Game Hall with Lý Thái Tổ and clears its full facade", () => {
    const planned = planHanoiMap(city);
    const [a, b] = planned.roads.find(({ id }) => id === 612)!.line;
    const { front, yaw } = GAME_HALL_BUILDING.placement;
    const depth = GAME_HALL_BUILDING.d;
    const x = Math.sin(yaw);
    const y = Math.cos(yaw);
    const walk = createHanoiMapWalk(planned);
    expect((b!.x - a!.x) * x + (b!.y - a!.y) * y).toBeCloseTo(0, 8);
    expect((b!.x - front.x) * x + (b!.y - front.y) * y).toBeGreaterThan(0);
    expect(walk.walkable({ x: front.x - x * depth / 2, y: front.y - y * depth / 2 })).toBe(false);
    const streetDistance = (a!.x - front.x) * x + (a!.y - front.y) * y;
    for (const offset of [-11, -8, -4, 0, 4, 8, 11]) {
      const at = (distance: number) => ({
        x: front.x + y * offset + x * distance,
        y: front.y - x * offset + y * distance,
      });
      expect(walk.clear(at(1), at(streetDistance)), `hall facade offset ${offset}`).toBe(true);
    }
  });

  it("opens the Lê Lai rear door through the resized fill lot", () => {
    const planned = planHanoiMap(city);
    const walk = createHanoiMapWalk(planned);
    const fill = planned.buildings.find(({ id }) => id === 2391)!;
    const rear = planned.buildings.find(({ id }) => id === 493)!;
    const alley = planned.roads.find(({ id }) => id === 757)!;
    const approach = hanoiAccess.rearFronts[493]!;
    const [door, tip] = approach.approach;
    const lane = hanoiAccess.residentialLanes.find((line) => distanceToRoad(tip!, line) < 0.01)!;
    const mouth = lane[0]!;
    expect(fill.outline).not.toEqual(city.buildings.find(({ id }) => id === 2391)!.outline);
    expect(rear.outline).toEqual(city.buildings.find(({ id }) => id === 493)!.outline);
    expect(rear.front).toBe(approach.front);
    expect(distanceToRoad(mouth, alley.line)).toBeLessThan(0.07);
    expect(walk.clear(mouth, tip!)).toBe(true);
    expect(walk.clear(tip!, door!)).toBe(true);
  });

  it("connects the Lê Lai alley to the northern path and a rear courtyard", () => {
    const planned = planHanoiMap(city);
    const walk = createHanoiMapWalk(planned);
    const road = (id: number) => planned.roads.find((item) => item.id === id)!;
    const through = road(-23021);
    const east = road(-23022);
    const alley = road(757);
    expect(distanceToRoad(through.line[0]!, alley.line)).toBeLessThan(0.07);
    expect(distanceToRoad(through.line.at(-1)!, road(269).line)).toBeLessThan(0.07);
    expect(distanceToRoad(east.line[0]!, through.line)).toBeLessThan(0.07);
    expect(hanoiAccess.courts.some(({ outline, holes }) => {
      const end = east.line.at(-1)!;
      return inRing(end, outline) && !holes.some((hole) => inRing(end, hole));
    })).toBe(true);
    for (const route of [alley, through, east]) {
      for (const [index, end] of route.line.slice(1).entries()) {
        expect(walk.clear(route.line[index]!, end), `road ${route.id} segment ${index}`).toBe(true);
      }
    }
  });

  it.each([
    { rearId: 279, parentId: -21003, fillIds: [1948] },
    { rearId: 409, parentId: 579, fillIds: [2000, 2001] },
    { rearId: 274, parentId: -20001, fillIds: [] },
    { rearId: 313, parentId: -20001, fillIds: [] },
    { rearId: 467, parentId: -20001, fillIds: [] },
    { rearId: 371, parentId: 770, fillIds: [] },
    { rearId: 319, parentId: -27090, fillIds: [] },
    { rearId: 320, parentId: -27090, fillIds: [] },
    { rearId: 322, parentId: -27090, fillIds: [] },
    { rearId: 314, parentId: -27090, fillIds: [] },
  ])("opens rear house $rearId while keeping access to the resized fill lots", ({ rearId, parentId, fillIds }) => {
    const planned = planHanoiMap(city);
    const walk = createHanoiMapWalk(planned);
    const [door, tip] = hanoiAccess.rearFronts[rearId]!.approach;
    const branch = hanoiAccess.residentialLanes.find((line) => distanceToRoad(tip!, line) < 0.01)!;
    const parent = planned.roads.find(({ id }) => id === parentId)!;
    expect(distanceToRoad(branch[0]!, parent.line)).toBeLessThan(0.07);
    for (const [i, point] of branch.slice(1).entries()) {
      expect(walk.clear(branch[i]!, point)).toBe(true);
    }
    expect(walk.clear(tip!, door!)).toBe(true);
    expect(planned.buildings.find(({ id }) => id === rearId)!.outline).toEqual(
      city.buildings.find(({ id }) => id === rearId)!.outline,
    );
    for (const id of fillIds) {
      expect(hanoiAccess.moved[id]).toBeDefined();
      const [door, lane] = hanoiAccess.fronts[id]!.approach;
      expect(walk.clear(door!, lane!)).toBe(true);
    }
  });

  it("connects Ngõ 27 Cầu Gỗ through to the northern ring without a blocked alley", () => {
    const planned = planHanoiMap(city);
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
    const planned = planHanoiMap(city);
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
    const planned = planHanoiMap(city);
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
    const planned = planHanoiMap(city);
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
    const planned = planHanoiMap(city);
    const perimeter = planHanoiPerimeter(city.bounds);
    const ring = perimeter.road;
    expect(planned.bounds).toEqual(perimeter.bounds);
    expect(planned.roads).toContainEqual(ring);
    const cityRoads = city.roads.map(perimeter.extendRoad);
    for (const corner of ring.line.slice(0, -1)) {
      expect(cityRoads.some((road) => !isPedestrianPath(road.kind) &&
        road.line.some((point) => point.x === corner.x))).toBe(true);
      expect(cityRoads.some((road) => !isPedestrianPath(road.kind) &&
        road.line.some((point) => point.y === corner.y))).toBe(true);
    }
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
    const planned = planHanoiMap(city);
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
    const planned = planHanoiMap(city);
    const walk = createHanoiMapWalk(planned);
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
      for (const [index, endpoint] of [line[0]!, line.at(-1)!].entries()) {
        const endsInCourt = index === 1 && hanoiAccess.courts.some(({ outline, holes }) =>
          inRing(endpoint, outline) && !holes.some((hole) => inRing(endpoint, hole)),
        );
        // OSM way 1558737327 is a cul-de-sac with a junction partway along it.
        const mappedDeadEnd = index === 1 && id === -23024;
        expect(
          endsInCourt || mappedDeadEnd || connections.some(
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
    // Hai dãy phố Đinh Tiên Hoàng mở cửa thẳng ra hè, không đi qua ngõ.
    const facing = planned.buildings.filter(({ id }) => id <= -25200 && id > -25210);
    expect(facing).toHaveLength(10);
    for (const { id, outline: [a, b] } of facing) {
      const door = { x: (a!.x + b!.x) / 2 - 0.6, y: (a!.y + b!.y) / 2 };
      expect(walk.clear(door, { x: door.x - 3, y: door.y }), `street door ${id}`).toBe(true);
    }
    const remaining = planned.buildings.filter((house) => house.fill && !facing.includes(house));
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
    const map = planHanoiMap(city);
    const court = map.roads.find(({ id }) => id === -20005)!;
    const spur = map.roads.find(({ id }) => id === -20006)!;
    const walk = createHanoiMapWalk(map);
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
    const ttCourtSurface = hanoiAccess.courts.find((c) => inRing({ x: -168.5, y: 234.0 }, c.outline));
    expect(ttCourtSurface).toBeDefined();
    expect(ringArea(ttCourtSurface!.outline)).toBeGreaterThanOrEqual(190);
  });

  it("implements approved North block B2 layout (kept -23015/-27026, protected #214/#212, elbow courtyard)", () => {
    const map = planHanoiMap(city);
    const walk = createHanoiMapWalk(map);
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
    const northCourtSurface = hanoiAccess.courts.find((c) => inRing({ x: -2.0, y: -493.0 }, c.outline));
    expect(northCourtSurface).toBeDefined();
    expect(ringArea(northCourtSurface!.outline)).toBeGreaterThanOrEqual(100);
  });

  it("serves the Nhà Chung cluster while preserving the existing lots", () => {
    const map = planHanoiMap(city);
    const walk = createHanoiMapWalk(map);
    const road = (id: number) => map.roads.find((item) => item.id === id)!;
    const link = road(-23031);
    const innerLane = road(-21022);
    expect(distanceToRoad(link.line[0]!, road(588).line)).toBeLessThan(0.07);
    expect(distanceToRoad(link.line.at(-1)!, innerLane.line)).toBeLessThan(0.07);
    const [fillDoor, fillJoin] = hanoiAccess.fronts[2810]!.approach;
    expect(distanceToRoad(fillJoin!, innerLane.line)).toBeLessThan(0.07);
    expect(walk.clear(fillJoin!, fillDoor!)).toBe(true);

    for (const id of [40, 42, 44, 45, 134, 525, 526]) {
      const [door, join] = hanoiAccess.rearFronts[id]!.approach;
      expect(walk.clear(join!, door!), `rear door #${id}`).toBe(true);
      expect(
        map.roads.some(
          ({ id, line }) => id <= -27118 && distanceToRoad(join!, line) < 0.07,
        ),
      ).toBe(true);
    }
    for (const id of [190, 193, 2810]) {
      expect(map.buildings.find((house) => house.id === id)?.outline).toEqual(
        city.buildings.find((house) => house.id === id)?.outline,
      );
    }
  });

  it("connects the reviewed doors in the Quang Trung and Hai Bà Trưng cluster", () => {
    const map = planHanoiMap(city);
    const walk = createHanoiMapWalk(map);
    const road = (id: number) => map.roads.find((item) => item.id === id)!;
    const link = road(-23032);
    expect(distanceToRoad(link.line[0]!, road(667).line)).toBeLessThan(0.07);
    expect(distanceToRoad(link.line.at(-1)!, road(395).line)).toBeLessThan(0.07);

    const houseIds = [205, 269, 300, 49, 50, 56, 60, 65, 67];
    for (const [index, houseId] of houseIds.entries()) {
      const house = map.buildings.find(({ id }) => id === houseId);
      const [door, join] = hanoiAccess.rearFronts[houseId]!.approach;
      const branch = road(-27125 - index);
      expect(roadWidth(branch.kind)).toBe(2);
      expect(distanceToRoad(join!, branch.line)).toBeLessThan(0.07);
      expect(walk.clear(join!, door!), `door #${houseId}`).toBe(true);
      expect(house?.outline).toEqual(
        city.buildings.find(({ id }) => id === houseId)?.outline,
      );
    }
  });

  it("shares the Tràng Tiền approaches between their rear doors", () => {
    const map = planHanoiMap(city);
    const walk = createHanoiMapWalk(map);
    const roads = new Map(map.roads.map((road) => [road.id, road]));
    const groups = [
      [-27134, 394],
      [-27135, 396, 400, 402],
      [-27136, 403],
      [-27137, 404],
      [-27138, 405],
      [-27139, 399, 406],
      [-27140, 407],
      [-27141, 408],
      [-27142, 460],
      [-27143, 463],
      [-27144, 464],
      [-27145, 465],
    ];
    for (const [roadId, ...houseIds] of groups) {
      const { kind, line } = roads.get(roadId!)!;
      expect(roadWidth(kind)).toBe(2);
      for (const houseId of houseIds) {
        const [door, join] = hanoiAccess.rearFronts[houseId]!.approach;
        expect(distanceToRoad(join!, line)).toBeLessThan(0.07);
        expect(walk.clear(join!, door!), `rear door #${houseId}`).toBe(true);
        for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
          const point = {
            x: door!.x + t * (join!.x - door!.x),
            y: door!.y + t * (join!.y - door!.y),
          };
          const inGarden = hanoiAccess.gardens.some(
            ({ outline, holes }) =>
              inRing(point, outline) && !holes?.some((ring) => inRing(point, ring)),
          );
          expect(inGarden, `garden over approach to #${houseId}`).toBe(false);
        }
      }
    }
    const ngo39 = roads.get(-23023)!.line;
    for (const roadId of [-27143, -27144, -27145]) {
      expect(distanceToRoad(roads.get(roadId)!.line[0]!, ngo39)).toBeLessThan(
        0.07,
      );
    }
    for (const id of [457, 532, 535, 541]) {
      expect(map.buildings.find((house) => house.id === id)).toEqual(
        city.buildings.find((house) => house.id === id),
      );
    }
  });

  it("connects the Bà Triệu rear doors and retains access to the trimmed lots", () => {
    const map = planHanoiMap(city);
    const walk = createHanoiMapWalk(map);
    const road = (id: number) => map.roads.find((item) => item.id === id)!;
    const connections = [
      { houseId: 273, roadId: -27146, parent: -20001 },
      { houseId: 299, roadId: -27147, parent: 782, fill: 2519 },
      { houseId: 303, roadId: -27148, parent: 733, fill: 1226 },
      { houseId: 305, roadId: -27149, parent: -23010, fill: 1220 },
      { houseId: 360, roadId: -27150, parent: -27092 },
      { houseId: 369, roadId: -27151, parent: -20001 },
      { houseId: 552, roadId: -27152, parent: -20001 },
    ];
    for (const { houseId, roadId, parent, fill } of connections) {
      const { kind, line } = road(roadId);
      const [door, join] = hanoiAccess.rearFronts[houseId]!.approach;
      expect(roadWidth(kind)).toBe(2);
      expect(distanceToRoad(line[0]!, road(parent).line)).toBeLessThan(0.07);
      expect(distanceToRoad(join!, line)).toBeLessThan(0.07);
      expect(walk.clear(join!, door!), `rear door #${houseId}`).toBe(true);
      if (fill) {
        const { front, approach: [fillDoor, fillJoin] } = hanoiAccess.fronts[fill]!;
        const lot = map.buildings.find(({ id }) => id === fill)!;
        const [a, b] = [lot.outline[front]!, lot.outline[front + 1]!];
        expect(hanoiAccess.moved[fill]).toBeDefined();
        expect(lot.front).toBe(front);
        expect(Math.hypot(fillDoor!.x - (a.x + b.x) / 2, fillDoor!.y - (a.y + b.y) / 2)).toBeCloseTo(0.54, 1);
        expect(distanceToRoad(fillJoin!, line)).toBeLessThan(0.07);
        expect(walk.clear(fillJoin!, fillDoor!), `fill door #${fill}`).toBe(true);
      }
    }
    for (const id of [153, 208, 209, 212, 214, 290, 312, 367]) {
      expect(map.buildings.find((house) => house.id === id)).toEqual(
        city.buildings.find((house) => house.id === id),
      );
    }
  });

  it("opens the street-facing gate and connects Hàng Trống to the Vua Lê monument", () => {
    const map = planHanoiMap(city);
    const temple = map.buildings.find(({ id }) => id === 232);
    expect(temple).toEqual(city.buildings.find(({ id }) => id === 232));
    const walk = createHanoiMapWalk(map);
    const { pathJoin, gate, landing } = NAM_HUONG_VISITOR_ENTRY;
    const path = map.roads.find(({ id }) => id === 411)!;
    expect(distanceToRoad(pathJoin, path.line)).toBeLessThan(0.07);
    expect(walk.clear(pathJoin, gate)).toBe(true);
    expect(walk.clear(gate, landing)).toBe(true);
    expect(namHuongEntranceHeight(landing)).toBeCloseTo(0.31);
    expect(namHuongEntranceHeight(pathJoin)).toBeUndefined();
    expect(walk.walkable({ x: -15, y: -85 })).toBe(false);
    const passage = map.roads.find(({ name }) => name === "Lối đi Đài Vua Lê")!;
    expect(passage.line[0]).toEqual(pathJoin);
    for (const [i, point] of passage.line.slice(1).entries()) {
      expect(walk.clear(passage.line[i]!, point), `monument passage ${i}`).toBe(true);
    }
    expect(walk.route(pathJoin, passage.line.at(-1)!).length).toBeGreaterThan(1);
  });

  it("connects Ngõ 39 Tràng Tiền to the lab street network", () => {
    const map = planHanoiMap(city);
    const walk = createHanoiMapWalk(map);
    const alley = map.roads.find(({ id }) => id === -23023)!;
    const street = map.roads.find(({ id }) => id === 665)!;
    const ring = map.roads.find(({ id }) => id === -20001)!;
    const feeder = map.roads.find(({ id }) => id === 503)!;
    expect(roadWidth(alley.kind)).toBe(2);
    expect(distanceToRoad(alley.line[0]!, street.line)).toBeLessThan(0.07);
    expect(distanceToRoad(alley.line.at(-1)!, ring.line)).toBeLessThan(0.07);
    const crossing = { x: 365.75, y: 359.05 };
    expect(distanceToRoad(crossing, alley.line)).toBeLessThan(0.07);
    expect(distanceToRoad(crossing, feeder.line)).toBeLessThan(0.07);
    for (const [i, end] of alley.line.slice(1).entries()) {
      expect(walk.clear(alley.line[i]!, end), `alley segment ${i}`).toBe(true);
    }
  });

  it("restores the reviewed OSM links without leaving isolated alleys", () => {
    const map = planHanoiMap(city);
    const walk = createHanoiMapWalk(map);
    const junctions = [
      [-23024, 671, 271],
      [-23025, -20001, 565],
      [-23026, -20001, 567],
      [-23027, -20001, 579],
      [-23028, -23029, 461],
      [-23029, 470, -23028, -27045],
      [-23030, 647, -20001],
    ];
    const road = (id: number) => map.roads.find((item) => item.id === id)!;
    const touches = (alley: HanoiPoint[], target: HanoiPoint[]) =>
      alley.some((point) => distanceToRoad(point, target) < 0.07) ||
      target.some((point) => distanceToRoad(point, alley) < 0.07);
    for (const [id, ...neighbors] of junctions) {
      const { line, kind } = road(id!);
      expect(roadWidth(kind)).toBe(2);
      for (const neighbor of neighbors) {
        expect(touches(line, road(neighbor).line), `${id} ↔ ${neighbor}`).toBe(
          true,
        );
      }
      for (const [i, end] of line.slice(1).entries()) {
        expect(walk.clear(line[i]!, end), `${id} segment ${i}`).toBe(true);
      }
    }
    expect(road(-23024).line.at(-1)).toEqual({ x: 368.68, y: -137.14 });
  });

  it("opens both enclosed Lò Sũ blocks to the street network", () => {
    const map = planHanoiMap(city);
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
