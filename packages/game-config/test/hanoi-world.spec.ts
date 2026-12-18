import { serviceBuilding } from "../src/hanoi-map";
import { describe, expect, it } from "vitest";
import {
  DONG_KINH_SQUARE,
  HANOI_BASE_MAP,
  NPC_HOUSE_LOT_IDS,
  HANOI_DISCOVERIES,
  HANOI_MAP,
  HANOI_PARK_LANDMARKS,
  HANOI_PARK_AREAS,
  hanoiAccess,
  NAM_HUONG_VISITOR_ENTRY,
  VUA_LE_VISIT,
  planHanoiMap,
  planHanoiPerimeter,
  HANOI_GATES,
  HANOI_PORTALS,
  HANOI_SHOPS,
  HANOI_STALLS,
  STALL_Z,
  HANOI_WALK,
  HANOI_FISHING_ACCESS,
  HANOI_EAST_FISHING_ACCESS,
  LAKE_BOARDWALK_GATE,
  LAKE_BOARDWALK_APPROACH,
  LAKE_BOARDWALK_PANELS,
  FISHING_CONFIG,
  createHanoiWalk,
  createHanoiMapWalk,
  frontFrame,
  groundFloorOutline,
  hasSimpleFacade,
  isOpenShop,
  proceduralBuildings,
  VEHICLES,
  HANOI_VEHICLE_FOOTPRINTS,
  POIS,
  QUAN_AN_VAT_FRAME,
  SPAWN_POINT,
  WORLD_CONFIG,
  THE_HUC,
  CONVENIENCE_STORES,
  SERVICE_BUILDINGS,
  serviceBuildingFrame,
  BIKE_SHOP_LOT_ID,
  SALON_LOT_ID,
  serviceLots,
  hanoiSurfaceAt,
  findCityRoute,
  isWalkable,
  isPathWalkable,
  isNearPoi,
  inParkArea,
  PARK_POI_CODE,
  poiDoorAreas,
  poiLocations,
  cityPoiShortcut,
  indexHanoiStreets,
  isAtExactPoi,
  nearestCityPoi,
  zoneAt,
  toHanoiWorld,
  fromHanoiWorld,
  hanoiWorldHeight,
  gateSpawn,
  courtPoint,
  GATE_Z,
  INTERIORS,
  HANG_HANH,
  buildCompactLayout,
  hangHanhPoint,
  hangHanhShopDepth,
  interiorWalkable,
  nearInteriorDoor,
} from "../src";
import { insideRing } from "../src/hanoi-walk";
import { hanoiFootHeight } from "../src/hanoi-layout";

it("keeps feet above the sidewalk where the eastern gate meets the street", () => {
  expect(hanoiFootHeight({ x: 471.28, y: 220.49 })).toBeCloseTo(0.22);
});

it("follows the rotated showroom slab and both steps without raising the adjacent street", () => {
  const { at } = serviceBuildingFrame(SERVICE_BUILDINGS.find((b) => b.code === "showroom_oto")!);
  const height = (u: number, depth: number) => {
    const p = toHanoiWorld(at(u, depth));
    return hanoiWorldHeight(p.x, p.y);
  };
  expect(hanoiWorldHeight(166.3, 887.39)).toBeCloseTo(0.22);
  expect(height(0, -3.2)).toBeCloseTo(0.22);
  expect(height(0, -2)).toBeCloseTo(0.385);
  expect(height(0, -0.8)).toBeCloseTo(0.545);
  expect(height(2, -0.8)).toBeCloseTo(0.22);
  expect(height(0, -4)).toBeLessThan(0.22);
});

it.each([
  ["thu_y", 0.09], ["tiem_may", 0.09], ["tiem_goi_dau", 0.09],
  ["quan_an_vat", 0.09], ["nha_van_hoa", 0.09], ["cho_troi", 0.136],
  ["tiem_xe_dap", 0.235], ["trung_tam_sat_hach", 0.054],
] as const)("matches the walkable floor at %s", (code, height) => {
  const building = SERVICE_BUILDINGS.find((b) => b.code === code)!;
  const along = "doorAlong" in building ? building.doorAlong ?? 0 : 0;
  const p = toHanoiWorld(serviceBuildingFrame(building).at(along, 0.25));
  expect(hanoiWorldHeight(p.x, p.y)).toBeCloseTo(height, 3);
});

it.each(Object.entries(INTERIORS))(
  "blocks furniture and leaves the entrance open in %s",
  (code, room) => {
    for (const { x, y, w, h } of room.solids)
      expect(interiorWalkable(code, { x: x + w / 2, y: y + h / 2 })).toBe(
        false,
      );
    const { spawn, door } = room;
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(door.x - spawn.x, door.y - spawn.y) / 0.05),
    );
    for (let i = 0; i <= steps; i++)
      expect(
        interiorWalkable(code, {
          x: spawn.x + ((door.x - spawn.x) * i) / steps,
          y: spawn.y + ((door.y - spawn.y) * i) / steps,
        }),
      ).toBe(true);
  },
);

it("leaves 1.2 m of walkable clearance between showroom displays and reception", () => {
  const room = Object.values(INTERIORS).find((def) => def.kind === "showroom")!;
  const walk = (x: number, y: number) => interiorWalkable(room.poi, { x, y });
  expect(walk(room.spawn.x, room.spawn.y)).toBe(true);
  expect(walk(room.counter.x, room.counter.y)).toBe(false);
  for (const slot of room.slots) expect(walk(slot.x, slot.y)).toBe(false);

  const firstRowBay = room.slots.find((slot) => slot.x === 4.8)!;
  const angle = firstRowBay.yaw;
  for (let across = 0; across <= 12; across++) {
    for (let along = 0; along <= 90; along++) {
      const z = -2.25 + along * 0.05;
      const x = 1.95 + across * 0.1;
      expect(walk(
        firstRowBay.x + x * Math.cos(angle) + z * Math.sin(angle),
        firstRowBay.y - x * Math.sin(angle) + z * Math.cos(angle),
      )).toBe(true);
    }
    for (let step = 0; step <= 90; step++)
      expect(walk(4 + step * 0.1, 26.03 + across * 0.1)).toBe(true);
    for (let step = 0; step <= 70; step++)
      expect(walk(34 + step * 0.1, 17.63 + across * 0.1)).toBe(true);
  }
});

it("leaves a recessed ground-floor entrance open and blocks the actual back wall", () => {
  const building = {
    id: 30000, front: 0, style: 1, height: 8, fill: true, street: "Phố thử",
    outline: [{ x: 90, y: 380 }, { x: 100, y: 380 }, { x: 100, y: 388 }, { x: 90, y: 388 }, { x: 90, y: 380 }],
  };
  const walk = createHanoiMapWalk({ ...HANOI_MAP, buildings: [building], roads: [], water: [], plots: [] });
  expect(walk.walkable({ x: 95, y: 381 })).toBe(true);
  expect(walk.walkable({ x: 95, y: 383 })).toBe(false);
  const car = HANOI_VEHICLE_FOOTPRINTS.car!;
  const yaw = Math.PI / 2;
  expect(walk.sweepVehicle({ x: 92, y: 381, yaw }, { x: 98, y: 381, yaw }, car).hit).toBeNull();
  expect(walk.sweepVehicle({ x: 95, y: 381, yaw }, { x: 95, y: 383, yaw }, car).hit).not.toBeNull();
});

it("blocks car and motorbike sweeps through a solid median but leaves the junction open", () => {
  const walk = createHanoiMapWalk({
    ...HANOI_MAP,
    buildings: [], water: [], plots: [],
    roads: [
      { id: 674, kind: "secondary", line: [{ x: 0, y: 106 }, { x: 60, y: 106 }] },
      { id: 677, kind: "secondary", line: [{ x: 0, y: 94 }, { x: 60, y: 94 }] },
      { id: 1, kind: "residential", line: [{ x: 45, y: 84 }, { x: 45, y: 116 }] },
    ],
  });
  for (const vehicle of ["car", "motorbike"]) {
    const cross = (x: number) => walk.sweepVehicle(
      { x, y: 94, yaw: 0 },
      { x, y: 106, yaw: 0 },
      HANOI_VEHICLE_FOOTPRINTS[vehicle]!,
    );
    expect(cross(20).hit).not.toBeNull();
    expect(cross(45).hit).toBeNull();
  }
  expect(walk.clear({ x: 45, y: 94 }, { x: 45, y: 106 })).toBe(true);
});

it("blocks the motorbike footprint at street-level walls of rendered Hanoi buildings", () => {
  const alleyNames = new Set(HANOI_MAP.roads.flatMap(({ kind, name }) =>
    name && (kind === "ngo" || kind === "ngach") ? [name] : [],
  ));
  const missedWalls = proceduralBuildings(HANOI_MAP.buildings).flatMap((house) => {
    if ((house.minHeight ?? 0) >= 2.5) return [];
    const wall = isOpenShop(house) && !hasSimpleFacade(house, alleyNames)
      ? groundFloorOutline(house) : house.outline;
    const missed = [wall, ...(house.holes ?? [])].some((ring) =>
      ring.slice(1).some((b, index) => {
        const a = ring[index]!;
        const pose = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, yaw: 0 };
        return !HANOI_WALK.sweepVehicle(pose, pose, HANOI_VEHICLE_FOOTPRINTS.motorbike).hit;
      }),
    );
    return missed ? [house.id] : [];
  });
  expect(missedWalls).toEqual([]);
});

it("stops a motorbike at the original frontage of the flower shop", () => {
  const flowerShop = HANOI_MAP.buildings.find(({ id }) => id === 1015)!;
  const walk = createHanoiMapWalk({ ...HANOI_MAP, buildings: [flowerShop] });
  const { a, b, nx, ny } = frontFrame(flowerShop);
  const at = (out: number) => ({
    x: (a.x + b.x) / 2 + nx * out,
    y: (a.y + b.y) / 2 + ny * out,
    yaw: Math.atan2(-nx, -ny),
  });
  const footprint = HANOI_VEHICLE_FOOTPRINTS.motorbike;
  const stop = walk.sweepVehicle(at(1.5), at(-1.2), footprint);
  expect(stop.hit).not.toBeNull();
  expect(stop.pose.x * nx + stop.pose.y * ny).toBeGreaterThan(at(0).x * nx + at(0).y * ny);
});
import snapshot from "../../../apps/web/public/maps/hanoi-preview.json";

describe("Hanoi main city", () => {
  it("sweeps the front, sides and rotation of each vehicle footprint", () => {
    expect(Object.keys(HANOI_VEHICLE_FOOTPRINTS).sort()).toEqual(Object.keys(VEHICLES).sort());
    const post = { id: 1, outline: [
      { x: -0.1, y: -0.1 }, { x: 0.1, y: -0.1 }, { x: 0.1, y: 0.1 },
      { x: -0.1, y: 0.1 }, { x: -0.1, y: -0.1 },
    ] };
    const walk = createHanoiWalk([post]);
    const car = HANOI_VEHICLE_FOOTPRINTS.car;
    const start = { x: 0, y: -5, yaw: 0 };
    expect(walk.clear(start, { x: 0, y: -1 })).toBe(true);
    const impact = walk.sweepVehicle(start, { x: 0, y: 6, yaw: 0 }, car);
    expect(impact.hit).not.toBeNull();
    expect(impact.pose.y).toBeCloseTo(-2.11, 1);
    const side = { x: 0.7, y: 0, yaw: 0 };
    expect(walk.sweepVehicle(side, side, car).hit).not.toBeNull();
    expect(walk.sweepVehicle(side, side, HANOI_VEHICLE_FOOTPRINTS.bicycle).hit).toBeNull();
    const turn = { x: 0, y: -1.6, yaw: Math.PI / 2 };
    expect(walk.sweepVehicle(turn, { ...turn, yaw: -Math.PI / 2 }, car).hit).not.toBeNull();
  });

  it("blocks the park landmark bases and keeps the Vua Le approach walkable", () => {
    for (const [name, point] of Object.entries(HANOI_PARK_LANDMARKS)) {
      if (name === "nha_bat_giac") continue;
      expect(isWalkable(toHanoiWorld(point)), name).toBe(false);
    }
    const memorial = HANOI_PARK_LANDMARKS.cam_tu_quan;
    expect(isWalkable(toHanoiWorld({ x: memorial.x, y: memorial.y - 5 }))).toBe(false);
    expect(hanoiAccess.rearFronts[383]).toBeUndefined();
    expect(HANOI_MAP.roads.find(({ id }) => id === -27045)?.kind).toBe("footway");
    expect(isWalkable(toHanoiWorld(VUA_LE_VISIT))).toBe(true);
  });

  it("keeps the pavilion stairs and deck walkable and blocks its side railing", () => {
    const { x, y } = HANOI_PARK_LANDMARKS.nha_bat_giac;
    const deck = toHanoiWorld({ x, y });
    const stairs = toHanoiWorld({ x, y: y + 9 });
    expect(isPathWalkable(stairs, deck)).toBe(true);
    expect(isPathWalkable(toHanoiWorld({ x: x + 8, y }), deck)).toBe(false);
    const tread = toHanoiWorld({ x, y: y + 8 });
    expect(hanoiWorldHeight(tread.x, tread.y)).toBeGreaterThan(hanoiWorldHeight(stairs.x, stairs.y));
    expect(hanoiWorldHeight(deck.x, deck.y)).toBeGreaterThan(hanoiWorldHeight(tread.x, tread.y));
  });

  it.each([
    [170, 269, true], [388, 85, true],
    [171, 277.6, true], [171, 278.1, false],
    [388, 60, false], [388, 61.5, true],
    [171, 285, false], [388, 58, false],
    [300, 285, false], [430, 150, false],
  ])("checks the park polygons at map point (%s, %s)", (x, y, expected) => {
    expect(inParkArea(toHanoiWorld({ x, y }))).toBe(expected);
  });

  it("keeps the old park interaction available at the bench POI", () => {
    const bench = toHanoiWorld({ x: 171.7, y: 283 });
    expect(isNearPoi(bench, PARK_POI_CODE)).toBe(true);
    expect(inParkArea(bench)).toBe(false);
    expect(cityPoiShortcut(nearestCityPoi(bench), false)).toEqual({ code: PARK_POI_CODE });
  });

  it("selects exactly one park polygon for each landmark", () => {
    const anchors = [{ x: 170, y: 269 }, HANOI_PARK_LANDMARKS.nha_bat_giac];
    expect(HANOI_PARK_AREAS).toHaveLength(2);
    const matches = HANOI_PARK_AREAS.map(({ outline, holes }) =>
      anchors.map((p) => insideRing(p, outline) && !holes?.some((hole) => insideRing(p, hole))),
    );
    expect(matches).toEqual(expect.arrayContaining([[true, false], [false, true]]));
  });

  it("uses E for the nearby service at every POI with an interaction point in the park", () => {
    const checked = new Set<string>();
    for (const poi of POIS) {
      if (poi.code === PARK_POI_CODE) continue;
      const points = [...poiLocations(poi), ...(poiDoorAreas(poi.code) ?? []).map(({ at }) => at)];
      for (const point of points) {
        if (!inParkArea(point) || !isNearPoi(point, poi.code)) continue;
        expect(cityPoiShortcut(nearestCityPoi(point), true)).toEqual({ code: poi.code });
        checked.add(poi.code);
      }
    }
    expect([...checked]).toEqual(expect.arrayContaining(["tiem_tien_loi", "ben_tau"]));
    expect(cityPoiShortcut(nearestCityPoi(toHanoiWorld(HANOI_PARK_LANDMARKS.nha_bat_giac)), true))
      .toEqual({ code: PARK_POI_CODE, minigame: true });
  });

  it("opens all four sides of the ring road and stops movement at the perimeter wall", () => {
    const ring = planHanoiPerimeter(HANOI_BASE_MAP.bounds).road.line.map(toHanoiWorld);
    for (const [i, end] of ring.slice(1).entries()) {
      expect(isPathWalkable(ring[i]!, end)).toBe(true);
    }
    const hangBe = toHanoiWorld({ x: 291.4, y: -524 });
    const onRing = { x: hangBe.x, y: ring[0]!.y };
    const outside = { x: hangBe.x, y: WORLD_CONFIG.origin.y - 1 };
    expect(isPathWalkable(hangBe, onRing)).toBe(true);
    expect(findCityRoute(hangBe, onRing).at(-1)).toEqual(onRing);
    expect(zoneAt(onRing)).toBe(zoneAt(hangBe));
    expect(isPathWalkable(onRing, outside)).toBe(false);
    expect(zoneAt(outside)).toBeNull();
  });

  it("validates movement through the shared Tràng Thi and northern alleys", () => {
    for (const id of [-20005, -23015]) {
      const alley = HANOI_MAP.roads.find((road) => road.id === id)!;
      for (const [i, end] of alley.line.slice(1).entries()) {
        expect(isPathWalkable(toHanoiWorld(alley.line[i]!), toHanoiWorld(end))).toBe(true);
      }
    }
    const { pathJoin, gate, landing } = NAM_HUONG_VISITOR_ENTRY;
    expect(isPathWalkable(toHanoiWorld(pathJoin), toHanoiWorld(gate))).toBe(true);
    expect(isPathWalkable(toHanoiWorld(gate), toHanoiWorld(landing))).toBe(true);
    expect(isWalkable(toHanoiWorld({ x: -15, y: -85 }))).toBe(false);
  });

  it("places Dì Út's kiosk and interaction on the Tràng Thi frontage", () => {
    const [x, y] = serviceLots.quan_an_vat;
    expect(hanoiSurfaceAt({ x, y })).toBe("sidewalk");
    expect(HANOI_WALK.clear({ x: 28.4, y: 246.1 }, { x, y })).toBe(true);

    const frame = QUAN_AN_VAT_FRAME;
    const angle = (frame.deg * Math.PI) / 180;
    const forward = { x: Math.sin(angle), y: Math.cos(angle) };
    const corners = ([[-2.7, -1.625], [2.7, -1.625], [2.7, 1.52], [-2.7, 1.52]] as const)
      .map(([u, v]) => ({
        x: frame.x + u * forward.y + v * forward.x,
        y: frame.y - u * forward.x + v * forward.y,
      }));
    for (const [i, corner] of corners.entries()) {
      expect(hanoiSurfaceAt(corner)).not.toBe("road");
      expect(HANOI_WALK.clear(corner, corners[(i + 1) % corners.length]!)).toBe(true);
    }
  });

  it("validates walking inside the Hàng Hành street district (lab scene)", () => {
    const room = INTERIORS[HANG_HANH]!;
    const walk = (x: number, z: number) => interiorWalkable(HANG_HANH, hangHanhPoint(x, z));
    expect(interiorWalkable(HANG_HANH, room.spawn)).toBe(true);
    expect(nearInteriorDoor(HANG_HANH, room.spawn)).toBe(false);
    expect(interiorWalkable(HANG_HANH, room.door)).toBe(true);
    expect(walk(0, 8)).toBe(true);
    expect(walk(-20, -22.6)).toBe(true);
    expect(walk(20, -36.7)).toBe(true);
    expect(walk(0, 25)).toBe(true);
    expect(walk(0, 29)).toBe(false);
    expect(buildCompactLayout().filter((plot) => !plot.far).length).toBeGreaterThan(40);
    expect(walk(-8, -50)).toBe(false);
    const shop = buildCompactLayout().find((plot) => plot.id.startsWith("mainW") && hangHanhShopDepth(plot) > 0)!;
    expect(walk(shop.x - 0.65, shop.z)).toBe(true);
    expect(walk(shop.x - hangHanhShopDepth(shop) - 0.4, shop.z)).toBe(false);
  });
  it("uses the planned layout from the import snapshot and reversible world coordinates", () => {
    expect(HANOI_BASE_MAP).toEqual(snapshot);
    expect(HANOI_MAP.buildings).toBe(HANOI_MAP.buildings);
    for (const id of NPC_HOUSE_LOT_IDS) {
      expect(serviceBuilding(id)).toEqual(HANOI_MAP.buildings.find((house) => house.id === id));
    }
    expect(HANOI_MAP).toEqual(planHanoiMap(HANOI_BASE_MAP));
    expect(fromHanoiWorld(toHanoiWorld(THE_HUC.shore))).toEqual(THE_HUC.shore);
    expect(zoneAt(SPAWN_POINT)).toBe(SPAWN_POINT.zoneId);
    expect(isWalkable(SPAWN_POINT)).toBe(true);
    expect(zoneAt({ x: NaN, y: 2 })).toBeNull();
    expect(isPathWalkable(SPAWN_POINT, { x: NaN, y: 2 })).toBe(false);
    expect(findCityRoute(SPAWN_POINT, { x: Infinity, y: 2 })).toEqual([]);
    expect(isWalkable({ x: WORLD_CONFIG.origin.x + WORLD_CONFIG.width + 1, y: 20 })).toBe(false);
  });
  it("matches Bưu điện Hà Nội collision to the main building and keeps its forecourt clear", () => {
    const landmark = HANOI_MAP.landmarks!.find(({ id }) => id === "buu_dien")!;
    expect(landmark.w).toBeLessThanOrEqual(75);
    expect(landmark.d).toBeLessThanOrEqual(28);
    const { x, y, w, d, angle } = landmark;
    const radians = (angle * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const corners = ([
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ] as const).map(([u, v]) => ({ x: x + u * cos + v * sin, y: y - u * sin + v * cos }));
    const collision = HANOI_MAP.buildings.filter(({ glb }) => glb).find(({ outline }) =>
      corners.every((corner) => outline.some((p) => Math.hypot(p.x - corner.x, p.y - corner.y) < 0.02)),
    );
    expect(collision).toBeDefined();
    expect(isWalkable(toHanoiWorld({ x, y }))).toBe(false);
    const otherBuildings = HANOI_MAP.buildings.filter(({ glb }) => !glb);
    const other = createHanoiWalk(otherBuildings);
    expect(corners.every((corner, i) => other.clear(corner, corners[(i + 1) % corners.length]!))).toBe(true);
    expect(otherBuildings.flatMap(({ outline }) => outline).some((p) =>
      Math.abs((p.x - x) * cos - (p.y - y) * sin) < w / 2 &&
      Math.abs((p.x - x) * sin + (p.y - y) * cos) < d / 2,
    )).toBe(false);
    expect(other.walkable({ x: 264, y: 176 })).toBe(true);
  });
  it.each([
    ["Đông Kinh Nghĩa Thục", 61.5, -426.1, 32],
    ["Đài Vua Lê", -8, -87, 24],
    ["Bắc Bộ Phủ", 444, 178, 38],
    ["Nhà Thờ Lớn", -165, -65, 24],
    ["Tượng đài Lý Thái Tổ", 364, 85, 12],
  ] as const)("keeps %s free of synthetic infill", (_name, x, y, radius) => {
    const fill = HANOI_MAP.buildings.filter((building) => building.fill);
    const intersecting = fill.filter(({ outline }) => outline.some((p, index) => {
      if (index === 0) return Math.hypot(x - p.x, y - p.y) < radius;
      const a = outline[index - 1]!;
      const dx = p.x - a.x;
      const dy = p.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - a.x - t * dx, y - a.y - t * dy) < radius;
    }));
    expect(intersecting.map(({ id }) => id)).toEqual([]);
    expect(createHanoiWalk(fill).walkable({ x, y })).toBe(true);
  });
  it("keeps all four return portals and shop approaches reachable", () => {
    for (const gate of HANOI_GATES) {
      const from = toHanoiWorld(gateSpawn(gate));
      const portal = HANOI_PORTALS.find((p) => p.id === gate.id)!;
      expect(portal.at).toEqual(toHanoiWorld(courtPoint(gate, 0, GATE_Z)));
      const shops = HANOI_SHOPS.filter((shop) => shop.gate === gate.id);
      expect(shops.map((shop) => shop.at)).toEqual(
        HANOI_STALLS.map((stall) =>
          toHanoiWorld(courtPoint(gate, stall.x, STALL_Z + 1.85)),
        ),
      );
      expect(
        Math.hypot(
          shops[0]!.at.x - shops[1]!.at.x,
          shops[0]!.at.y - shops[1]!.at.y,
        ),
      ).toBeGreaterThan(10);
      for (const to of [
        portal.at,
        ...HANOI_SHOPS.filter((s) => s.gate === gate.id).map((s) => s.at),
      ]) {
        const route = findCityRoute(from, to);
        expect(
          route.length,
          `${gate.id}: ${JSON.stringify(to)}`,
        ).toBeGreaterThan(1);
        for (let i = 1; i < route.length; i++)
          expect(isPathWalkable(route[i - 1]!, route[i]!)).toBe(true);
      }
      for (const shop of HANOI_SHOPS.filter((s) => s.gate === gate.id))
        expect(isNearPoi(shop.at, shop.code)).toBe(true);
    }
  });
  it("connects the ring to the fishing seats and standing spots while keeping the lake blocked", () => {
    const hut = SERVICE_BUILDINGS.find(({ code }) => code === FISHING_CONFIG.poi)!;
    const { at } = serviceBuildingFrame(hut);
    const shore = toHanoiWorld(at(0, -2.1));
    const landing = toHanoiWorld(at(0, 0.05));
    expect(isPathWalkable(shore, landing)).toBe(true);
    expect(hanoiWorldHeight(landing.x, landing.y)).toBeCloseTo(0.67);
    const junction = toHanoiWorld(at(0, 3.05));
    expect(isPathWalkable(landing, junction)).toBe(true);
    expect(isPathWalkable(junction, toHanoiWorld(HANOI_FISHING_ACCESS.keeper))).toBe(true);
    expect(HANOI_FISHING_ACCESS.stations).toHaveLength(6);
    for (const point of [...HANOI_FISHING_ACCESS.stations, ...HANOI_FISHING_ACCESS.standingSpots]) {
      const station = toHanoiWorld(point);
      const route = findCityRoute(junction, station);
      expect(route.at(-1)).toEqual(station);
      expect(route.every((p, i) => i === 0 || isPathWalkable(route[i - 1]!, p))).toBe(true);
      expect(nearestCityPoi(station)?.code).toBe(FISHING_CONFIG.poi);
      expect(isNearPoi(station, FISHING_CONFIG.poi)).toBe(true);
    }
    expect(isNearPoi(shore, FISHING_CONFIG.poi)).toBe(false);
    expect(isWalkable(toHanoiWorld(at(0, 6.1)))).toBe(false);
    expect(isWalkable(toHanoiWorld(at(5.13, 3.3)))).toBe(false);
    expect(isWalkable(toHanoiWorld(at(3, 1.1)))).toBe(false);
  });

  it("walks from the ring through the eastern shelter to four separate fishing seats", () => {
    const access = HANOI_EAST_FISHING_ACCESS;
    const hut = SERVICE_BUILDINGS.find(({ code }) => code === FISHING_CONFIG.eastPoi)!;
    const { at } = serviceBuildingFrame(hut);
    const arrival = toHanoiWorld(access.arrival);
    const entry = toHanoiWorld(access.entry);
    const deck = toHanoiWorld(at(0, 3.22));
    expect(isPathWalkable(arrival, entry)).toBe(true);
    expect(hanoiWorldHeight(entry.x, entry.y)).toBeCloseTo(0.67);
    expect(isPathWalkable(entry, deck)).toBe(true);
    expect(access.stations).toHaveLength(4);
    for (const local of access.stations) {
      const seat = toHanoiWorld(local);
      expect(isPathWalkable(deck, seat)).toBe(true);
      expect(nearestCityPoi(seat)?.code).toBe(FISHING_CONFIG.eastPoi);
      expect(isNearPoi(seat, FISHING_CONFIG.eastPoi)).toBe(true);
    }
    expect(isWalkable(toHanoiWorld(at(1.2, 2.21)))).toBe(false);
    expect(isWalkable(toHanoiWorld(at(0, 4.9)))).toBe(false);
    const west = toHanoiWorld(HANOI_FISHING_ACCESS.keeper);
    expect(findCityRoute(west, entry).at(-1)).toEqual(entry);
  });

  it("closes the pedestrian ring, connects both chòi and blocks the old entrances from the shore", () => {
    const panels = LAKE_BOARDWALK_PANELS;
    for (let i = 0; i < panels.length; i++) {
      const a = panels[i]!.center, b = panels[(i + 1) % panels.length]!.center;
      expect(HANOI_WALK.clear(a, b), `boardwalk panel ${i}`).toBe(true);
    }
    const approach = toHanoiWorld(LAKE_BOARDWALK_APPROACH);
    const gate = toHanoiWorld(LAKE_BOARDWALK_GATE);
    expect(isPathWalkable(approach, gate)).toBe(true);
    for (const code of [FISHING_CONFIG.poi, FISHING_CONFIG.eastPoi]) {
      const hut = SERVICE_BUILDINGS.find((b) => b.code === code)!;
      const { at } = serviceBuildingFrame(hut);
      expect(HANOI_WALK.clear(at(3.6, -8.1), at(3.6, -2.1))).toBe(false);
      const path = findCityRoute(approach, POIS.find((poi) => poi.code === code)!.at);
      expect(path.length).toBeGreaterThan(2);
      expect(path.every((p, i) => i === 0 || isPathWalkable(path[i - 1]!, p))).toBe(true);
    }
  });

  it("allows purchasing bait and fishing from open floor away from the marked seats", () => {
    for (const [code, v] of [[FISHING_CONFIG.poi, 4.05], [FISHING_CONFIG.eastPoi, 2.08]] as const) {
      const hut = SERVICE_BUILDINGS.find((building) => building.code === code)!;
      const { at } = serviceBuildingFrame(hut);
      const openFloor = toHanoiWorld(at(0, v));
      expect(nearestCityPoi(openFloor)?.code).toBe(code);
      expect(isNearPoi(openFloor, code)).toBe(true);
      expect(isNearPoi(toHanoiWorld(at(0, -2.1)), code)).toBe(false);
    }
  });

  it("leaves the entrance to Cầu Thê Húc on the existing pedestrian surface", () => {
    const from = { x: 221.1, y: -277.38 };
    expect(HANOI_WALK.clear(from, THE_HUC.shore)).toBe(true);
    const landing = toHanoiWorld(THE_HUC.viewpoint);
    expect(hanoiWorldHeight(landing.x, landing.y)).toBeCloseTo(0.075);
    expect(LAKE_BOARDWALK_PANELS.some((panel) => panel.stone)).toBe(true);
  });

  it("exposes every existing service at a walkable point with the matching zone", () => {
    for (const poi of POIS) {
      expect(isWalkable(poi.at), poi.code).toBe(true);
      expect(zoneAt(poi.at), poi.code).toBe(poi.zoneId);
      expect(isNearPoi(poi.at, poi.code), poi.code).toBe(true);
    }
  });
  it("keeps the POI door outlines on walkable ground and shares their bounds with interaction", () => {
    const streets = indexHanoiStreets(HANOI_MAP.roads);
    const doors = POIS.flatMap(({ code }) => (poiDoorAreas(code) ?? []).map((area) => ({ code, ...area })));
    expect(doors).toHaveLength(23);
    for (const door of doors) {
      const { code, at, yaw, halfWidth, halfDepth } = door;
      const local = (x: number, y: number) => ({
        x: at.x + Math.cos(yaw) * x + Math.sin(yaw) * y,
        y: at.y - Math.sin(yaw) * x + Math.cos(yaw) * y,
      });
      expect(halfWidth * 2, code).toBeGreaterThanOrEqual(3);
      for (const x of [-halfWidth, -halfWidth / 2, 0, halfWidth / 2, halfWidth]) {
        for (const y of [-halfDepth, -halfDepth / 2, 0, halfDepth / 2, halfDepth]) {
          const point = local(x * 0.999, y * 0.999);
          expect.soft(streets(fromHanoiWorld(point)), code).not.toBe("road");
          expect.soft(isNearPoi(point, code), `${code} (${x}, ${y})`).toBe(true);
          if (code !== PARK_POI_CODE && inParkArea(point)) {
            expect.soft(cityPoiShortcut(nearestCityPoi(point), true), code).toEqual({ code });
          }
        }
      }
      expect.soft(isNearPoi(local(0, halfDepth + 0.05), code), code).toBe(false);
    }
  });
  it("allows interacting one metre to the side and two metres back from the entrance", () => {
    for (const code of ["van_phong_phuong", "tiem_hat_giong", "cho_troi", "nha_van_hoa", "tiem_tien_loi"]) {
      for (const { entrance, yaw } of poiDoorAreas(code)!) {
        for (const side of [-1, 1]) {
          expect(isNearPoi({
            x: entrance.x + Math.cos(yaw) * side + Math.sin(yaw) * 2,
            y: entrance.y - Math.sin(yaw) * side + Math.cos(yaw) * 2,
          }, code), code).toBe(true);
        }
      }
    }
    const { entrance, yaw } = poiDoorAreas("van_phong_phuong")![0]!;
    const road = { x: entrance.x + Math.sin(yaw) * 5, y: entrance.y + Math.cos(yaw) * 5 };
    expect(indexHanoiStreets(HANOI_MAP.roads)(fromHanoiWorld(road))).toBe("road");
    expect(isNearPoi(road, "van_phong_phuong")).toBe(false);
  });
  it("keeps the culture hall forecourt and steps open while blocking the walls", () => {
    const hall = SERVICE_BUILDINGS.find(({ code }) => code === "nha_van_hoa")!;
    const { at } = serviceBuildingFrame(hall);
    const forecourt = toHanoiWorld(at(0, 1.25));
    const landing = toHanoiWorld(at(0, 3.2));
    const vestibule = toHanoiWorld(at(0, 4.4));
    expect(isPathWalkable(forecourt, landing)).toBe(true);
    expect(isPathWalkable(landing, vestibule)).toBe(true);
    expect(hanoiWorldHeight(landing.x, landing.y)).toBeCloseTo(0.57);
    expect(isWalkable(toHanoiWorld(at(3, 4.4)))).toBe(false);
    expect(isWalkable(toHanoiWorld(at(0, 6.2)))).toBe(false);
  });
  it("uses the same bridge collision and foot height for server and local/remote avatars", () => {
    const a = toHanoiWorld(THE_HUC.shore),
      b = toHanoiWorld(THE_HUC.island);
    expect(isPathWalkable(a, b)).toBe(true);
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    expect(hanoiWorldHeight(middle.x, middle.y)).toBeGreaterThan(1);
    expect(isWalkable(toHanoiWorld({ x: 130, y: 0 }))).toBe(false);
    expect(HANOI_WALK.walkable(fromHanoiWorld(a))).toBe(isWalkable(a));
  });
  it("uses the Ngoc Son GLB plinth for collision and leaves the grass and gate approach open", () => {
    const temple = HANOI_MAP.buildings.find(({ id }) => id === 524);
    const original = HANOI_BASE_MAP.buildings.find(({ id }) => id === 524);
    expect(temple).toMatchObject({ glb: true, outline: original?.outline });
    expect(HANOI_WALK.walkable({ x: 144, y: -275 })).toBe(false);
    expect(
      isPathWalkable(
        toHanoiWorld({ x: 134.6, y: -280 }),
        toHanoiWorld({ x: 134.6, y: -266 }),
      ),
    ).toBe(true);
    expect(isWalkable(toHanoiWorld({ x: 152, y: -267 }))).toBe(false);
    expect(isWalkable(toHanoiWorld({ x: 144, y: -265.6 }))).toBe(false);
    expect(HANOI_WALK.clear(THE_HUC.island, { x: 156, y: -282.65 })).toBe(true);
  });
  it("keeps the Dac Nguyet Lau arch open and blocks its masonry", () => {
    expect(HANOI_WALK.clear({ x: 157.8, y: -282.87 }, THE_HUC.island)).toBe(true);
    expect(HANOI_WALK.walkable({ x: 160.46, y: -284.44 })).toBe(false);
    expect(HANOI_WALK.walkable({ x: 160.14, y: -280.86 })).toBe(false);
    expect(HANOI_WALK.walkable({ x: 160.01, y: -279.46 })).toBe(false);
  });
  it.each([
    ["Đình Trấn Ba", 331],
    ["Tháp Rùa", 3],
  ])("uses the GLB for %s and keeps the original footprint", (_name, id) => {
    const original = HANOI_BASE_MAP.buildings.find((house) => house.id === id);
    expect(original).toBeDefined();
    expect(HANOI_MAP.buildings.find((house) => house.id === id)).toEqual({
      ...original,
      glb: true,
    });
  });
  it("opens the stairs and floor at Dinh Tran Ba while blocking its columns and plinth sides", () => {
    expect(isPathWalkable(toHanoiWorld({ x: 148.3, y: -253.7 }), toHanoiWorld({ x: 148.3, y: -245.1 }))).toBe(true);
    expect(isWalkable(toHanoiWorld({ x: 149.65, y: -252.45 }))).toBe(false);
    expect(isPathWalkable(toHanoiWorld({ x: 143.8, y: -249.4 }), toHanoiWorld({ x: 145.3, y: -249.4 }))).toBe(false);
    const { x, y } = toHanoiWorld({ x: 148.3, y: -249.4 });
    expect(hanoiWorldHeight(x, y)).toBeCloseTo(0.685);
    expect(hanoiWorldHeight(x, y + 3.8)).toBeCloseTo(0.215);
  });
  it("routes to the new ice cream counter and keeps both shop footprints solid", () => {
    const entrance = HANOI_MAP.pois!.find(p => p.name.normalize("NFC") === "Kem Tràng Tiền")!;
    const stop = HANOI_DISCOVERIES.find(p => p.name === "Kem Tràng Tiền")!;
    expect(stop.at).toEqual(toHanoiWorld({ x: entrance.x, y: entrance.y }));
    expect(stop.description).toContain("18 Hàng Bài");
    expect(findCityRoute(SPAWN_POINT, stop.at).at(-1)).toEqual(stop.at);
    expect(HANOI_WALK.walkable({ x: 198, y: 407 })).toBe(false);
    expect(HANOI_WALK.walkable({ x: 386.14, y: 373.35 })).toBe(false);
  });

  it.each([
    [1048, { x: 294.41, y: -336.11 }, { x: 287.17, y: -336.11 }],
  ])("cuts only the landmark overlap out of procedural building %i", (id, overlap, remainder) => {
    const building = HANOI_MAP.buildings.find((house) => house.id === id)!;
    const buildingWalk = createHanoiWalk([building]);
    expect(buildingWalk.walkable(overlap)).toBe(true);
    expect(buildingWalk.walkable(remainder)).toBe(false);
    expect(HANOI_WALK.walkable(remainder)).toBe(false);
  });
  it("opens the middle gate of Den Ba Kieu and blocks its barred side gates", () => {
    const yaw = -1.45;
    const point = (x: number, z: number) => toHanoiWorld({
      x: 291.5 + x * Math.cos(yaw) + z * Math.sin(yaw),
      y: -330.1 - x * Math.sin(yaw) + z * Math.cos(yaw),
    });
    expect(isPathWalkable(point(0, 7.1), point(0, 4.2))).toBe(true);
    expect(isPathWalkable(point(3, 6.9), point(3, 4.2))).toBe(false);
    const courtyard = point(0, 4.2);
    expect(hanoiWorldHeight(courtyard.x, courtyard.y)).toBeCloseTo(0.32);
  });
  it("places every service lot off carriageways and spaced at least 40 m apart", () => {
    const entries = [
      ...Object.entries(serviceLots),
      ...CONVENIENCE_STORES
        .filter(({ id }) => id !== "hang-trong") // Tiệm Hàng Trống dùng chung điểm dịch vụ tiem_tien_loi.
        .map(({ id, x, y }) => [id, [x, y]] as const),
    ];
    for (const [code, [x, y]] of entries) {
      expect(hanoiSurfaceAt({ x, y }), `${code} surface`).not.toBe("road");
      expect(isWalkable(toHanoiWorld({ x, y })), `${code} access`).toBe(true);
    }
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const [a, [ax, ay]] = entries[i]!;
        const [b, [bx, by]] = entries[j]!;
        expect(
          Math.hypot(ax - bx, ay - by),
          `${a} <-> ${b}`,
        ).toBeGreaterThanOrEqual(40);
      }
    }
    const [plazaX, plazaY] = serviceLots.quang_truong;
    expect(plazaY).toBeGreaterThan(DONG_KINH_SQUARE.y);
    expect(Math.hypot(plazaX - DONG_KINH_SQUARE.x, plazaY - DONG_KINH_SQUARE.y)).toBeGreaterThan(14);
    for (const id of [BIKE_SHOP_LOT_ID, SALON_LOT_ID]) {
      const lot = HANOI_MAP.buildings.find((b) => b.id === id);
      expect(lot?.front, `lot ${id}`).toBeDefined();
      expect(lot?.hidden3d, `lot ${id}`).toBeFalsy();
    }
    const hall = SERVICE_BUILDINGS.find(({ code }) => code === "khu_tro_choi")!;
    const { outline } = serviceBuildingFrame(hall);
    expect(outline.every((p) => p.x > 384 + 48)).toBe(true);
  });
  it("allows walking straight into both convenience store interiors while blocking walls", () => {
    for (const store of CONVENIENCE_STORES) {
      const cos = Math.cos(store.rotY);
      const sin = Math.sin(store.rotY);
      const local = (lx: number, lz: number) =>
        toHanoiWorld({
          x: store.x + lx * cos + lz * sin,
          y: store.y - lx * sin + lz * cos,
        });
      const outside = local(0, store.depth / 2 + 1.4);
      const inside = local(0, 0);
      const backWall = local(0, -store.depth / 2 + 0.12);
      expect(isWalkable(outside), `${store.id} outside`).toBe(true);
      expect(isWalkable(inside), `${store.id} inside`).toBe(true);
      expect(isPathWalkable(outside, inside), `${store.id} door entry`).toBe(true);
      expect(isNearPoi(inside, "tiem_tien_loi"), `${store.id} interaction`).toBe(true);
      expect(isWalkable(backWall), `${store.id} back wall blocked`).toBe(false);
    }
  });
  it("routes vehicles along carriageways instead of cutting through lakeside park footpaths", () => {
    // Ngã tư Lê Thái Tổ × Hàng Khay (góc Tây Nam Hồ Gươm) -> Khu Trò Chơi / Bờ Đông
    const from = toHanoiWorld({ x: 60, y: 234 });
    const to = POIS.find((p) => p.code === "khu_tro_choi")!.at;
    const driveRoute = findCityRoute(from, to, true);
    expect(driveRoute.length).toBeGreaterThan(2);
    for (let i = 1; i < driveRoute.length; i++)
      expect(isPathWalkable(driveRoute[i - 1]!, driveRoute[i]!)).toBe(true);
    // Các đoạn giữa hành trình (bỏ 2 đoạn đầu/cuối nối lề đường vào đích) phải bám đường xe chạy, không chui qua lối đi bộ công viên
    const mid = driveRoute.slice(2, -2);
    expect(mid.length).toBeGreaterThan(0);
    const roadPoints = mid.filter((p) => hanoiSurfaceAt(fromHanoiWorld(p)) === "road").length;
    expect(roadPoints / mid.length).toBeGreaterThan(0.8);
  });
  it("finds nearest interactive city POI and exact Shipper bounds", () => {
    const fuel = POIS.find((p) => p.code === "cay_xang_1")!;
    expect(nearestCityPoi(fuel.at)?.code).toBe("cay_xang_1");
    expect(isAtExactPoi(fuel.at, "cay_xang_1")).toBe(true);
    expect(isAtExactPoi({ x: fuel.at.x + fuel.radius + 0.5, y: fuel.at.y }, "cay_xang_1")).toBe(false);
    // Cổng Xóm Vườn dùng luồng sáng chuyển cảnh nên nearestCityPoi không lấy cho phím E
    expect(nearestCityPoi(HANOI_PORTALS[0]!.at)?.code).not.toBe("cong_xom_vuon");
  });
});
