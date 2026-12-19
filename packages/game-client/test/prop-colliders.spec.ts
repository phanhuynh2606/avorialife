import {
  CITY_MAP_POIS,
  cityCurbStop,
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_PORTALS,
  HANOI_SURFACE,
  HANOI_VEHICLE_FOOTPRINTS,
  PLAYER_HEIGHT,
  planStreetLife,
  SPAWN_POINT,
  type Point,
  poiDoorAreas,
  poiLocations,
} from "@avoria/game-config";
import { afterEach, describe, expect, it } from "vitest";
import { ALLEY_BENCHES, POLYFORK_FRENCH_VILLAS } from "../src/hanoi/city-prop-placements";
import { hanoiBenchTreeObstacles } from "../src/hanoi/city-detail-plan";
import { planHanoiProps, streetPropBoxes } from "../src/hanoi/HanoiPropsLayer";
import { BENCH_HALF_WIDTH, benchFront, hitsBench, setBenchSeats } from "../src/hanoi/hanoi-benches";
import {
  bodyHitsProp,
  propOutline,
  propsAt,
  setPropBoxes,
  setVehicleBoxes,
  vehicleHitsProp,
  type PropBox,
} from "../src/hanoi/prop-colliders";
import { WALK_WIDTH } from "../src/hanoi/sidewalk-plan";
import { planSidewalkLife } from "../src/hanoi/sidewalk-life";
import { STONE_BENCH } from "../src/hanoi/street-props";
import { cityWalkable } from "../src/player-walk";

const sidewalk = planSidewalkLife();
const plan = planHanoiProps({ trees: hanoiBenchTreeObstacles(), sidewalk });
const benches = plan.props[STONE_BENCH];
// đồ phố dựng ở toạ độ bản đồ, người chơi đứng ở toạ độ thế giới (cộng HANOI_OFFSET)
const world = ({ x, y }: Point) => ({ x: x + HANOI_OFFSET.x, z: y + HANOI_OFFSET.y });
const at = (x: number, z: number, yaw = 0) => ({ x, y: z, yaw });

afterEach(() => {
  setPropBoxes([]);
  setBenchSeats([]);
});

describe("prop collider registry", () => {
  // trục X cục bộ của món (dài 2 m) quay ra thành trục Z thế giới; trục Z cục bộ (sâu 1 m) thành trục X
  const stall: PropBox = { x: 10, z: -4, halfL: 1, halfD: 0.5, yaw: Math.PI / 2 };

  it("blocks a body at the prop edge plus the body radius, turned like the prop", () => {
    setPropBoxes([stall]);
    expect(bodyHitsProp(10, -4, 0.3)).toBe(true);
    expect(bodyHitsProp(10.5 + 0.3 - 0.01, -4, 0.3)).toBe(true);
    expect(bodyHitsProp(10, -4 + 1 + 0.3 - 0.01, 0.3)).toBe(true);
    expect(bodyHitsProp(10.5 + 0.3 + 0.02, -4, 0.3)).toBe(false);
    expect(bodyHitsProp(10, -4 + 1 + 0.3 + 0.02, 0.3)).toBe(false);
    setPropBoxes([]);
    expect(bodyHitsProp(10, -4, 0.3)).toBe(false);
  });

  it("blocks a vehicle once its frame touches the prop, and only then", () => {
    setPropBoxes([stall]);
    const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS.bicycle!;
    // hông xe chạm mép sâu của món
    expect(vehicleHitsProp(at(10.5 + half - 0.05, -4), "bicycle")).toBe(true);
    expect(vehicleHitsProp(at(10.5 + half + 0.05, -4), "bicycle")).toBe(false);
    // đầu xe và đuôi xe tính từ tâm theo hướng đi (+Z khi yaw = 0)
    expect(vehicleHitsProp(at(10, -5 - front + 0.05), "bicycle")).toBe(true);
    expect(vehicleHitsProp(at(10, -5 - front - 0.05), "bicycle")).toBe(false);
    expect(vehicleHitsProp(at(10, -3 + rear - 0.05), "bicycle")).toBe(true);
    expect(vehicleHitsProp(at(10, -3 + rear + 0.05), "bicycle")).toBe(false);
  });

  it("lets vehicle-only boxes stop vehicles without blocking walkers", () => {
    setVehicleBoxes([stall]);
    expect(bodyHitsProp(10, -4, 0.3)).toBe(false);
    expect(vehicleHitsProp(at(10, -4), "bicycle")).toBe(true);
  });

  it("registers every planned stone bench as a vehicle-only box", () => {
    const first = plan.seats[0]!;
    expect(hitsBench(first.x, first.z)).toBe(false);
    setBenchSeats(plan.seats);
    expect(benches.length).toBeGreaterThan(20);
    const half = HANOI_VEHICLE_FOOTPRINTS.bicycle![0];
    for (const bench of benches) {
      const center = world({ x: bench.elements[12]!, y: bench.elements[14]! });
      const yaw = Math.atan2(bench.elements[8]!, bench.elements[10]!);
      expect(vehicleHitsProp(at(center.x, center.z), "bicycle")).toBe(true);
      // xe đậu song song cạnh ghế: hông xe chạm mép dài ghế thì chặn, cách ra 0,1 m thì thôi
      const beside = (gap: number) => ({
        x: center.x + Math.cos(yaw) * (BENCH_HALF_WIDTH + half + gap),
        y: center.z - Math.sin(yaw) * (BENCH_HALF_WIDTH + half + gap),
      });
      expect(vehicleHitsProp({ ...beside(-0.05), yaw }, "bicycle")).toBe(true);
      expect(vehicleHitsProp({ ...beside(0.05), yaw }, "bicycle")).toBe(false);
    }
  });
});

describe("planned street props", () => {
  const vignettes = sidewalk.filter(({ kind }) => kind === "tea" || kind === "vendor" || kind === "bicycle");

  it("follows the vignette switch: props that are not drawn do not block", () => {
    const full = streetPropBoxes(sidewalk, true);
    const lean = streetPropBoxes(sidewalk, false);
    expect(vignettes.length).toBeGreaterThan(0);
    expect(full).toHaveLength(lean.length + vignettes.length);
    for (const p of vignettes) {
      const at = world({ x: p.x, y: p.z });
      setPropBoxes(lean);
      expect(bodyHitsProp(at.x, at.z, 0.3)).toBe(false);
      setPropBoxes(full);
      expect(bodyHitsProp(at.x, at.z, 0.3)).toBe(true);
    }
  });

  it("blocks the spot under every drawn sidewalk prop and keeps its walk strip passable", () => {
    setPropBoxes(streetPropBoxes(sidewalk, true));
    const blockedStrip: string[] = [];
    for (const p of sidewalk) {
      const under = world({ x: p.x, y: p.z });
      expect(cityWalkable(under.x, under.z), `${p.kind} at ${p.x}, ${p.z}`).toBe(false);
      // dải đi bộ 1,2 m kế bên món, về phía walkSide: món khác không được lấn vào
      const reach = (p.depth + WALK_WIDTH) / 2;
      const strip = world({
        x: p.x + Math.sin(p.yaw) * p.walkSide * reach,
        y: p.z + Math.cos(p.yaw) * p.walkSide * reach,
      });
      if (bodyHitsProp(strip.x, strip.z, 0.3)) blockedStrip.push(`${p.kind} at ${p.x}, ${p.z}`);
    }
    expect(blockedStrip).toEqual([]);
  });

  it("never closes a fixed destination: POI doors, portals, spawn and bench fronts", () => {
    setBenchSeats(plan.seats);
    const spots: { name: string; at: Point }[] = [
      ...CITY_MAP_POIS.flatMap((poi) => [
        { name: poi.code, at: poi.at },
        ...poiLocations(poi).map((at, i) => ({ name: `${poi.code} #${i}`, at })),
        ...(poiDoorAreas(poi.code) ?? []).flatMap((door) => [
          { name: `${poi.code} entrance`, at: door.entrance },
          { name: `${poi.code} door`, at: door.at },
          ...(door.driveApproach ? [{ name: `${poi.code} drive approach`, at: door.driveApproach }] : []),
        ]),
      ]),
      ...HANOI_PORTALS.flatMap((portal) => [
        { name: `${portal.id} portal`, at: portal.at },
        { name: `${portal.id} street stop`, at: portal.streetStop },
      ]),
      { name: "spawn", at: SPAWN_POINT },
      ...benches.map((bench, i) => {
        const front = benchFront({
          x: bench.elements[12]! + HANOI_OFFSET.x,
          z: bench.elements[14]! + HANOI_OFFSET.y,
          yaw: Math.atan2(bench.elements[8]!, bench.elements[10]!),
        });
        return { name: `bench front #${i}`, at: { x: front.x, y: front.z } };
      }),
    ];
    // điểm đứng: sau khi chặn đồ phố vẫn đi được (đã đi được sẵn thì không bị đóng thêm)
    const before = spots.map(({ at }) => cityWalkable(at.x, at.y));
    setPropBoxes(streetPropBoxes(sidewalk, true));
    for (const { name, at } of spots)
      expect(hitsBench(at.x, at.y), name).toBe(false);
    const closed = spots.filter((_, i) => before[i] && !cityWalkable(spots[i]!.at.x, spots[i]!.at.y));
    expect(closed.map(({ name }) => name)).toEqual([]);
    expect(before.filter((_, i) => spots[i]!.name.startsWith("bench front")).every(Boolean)).toBe(true);
    // chỗ xe tự lái tới đỗ trước cửa POI: ô tô quay hướng nào cũng không chạm đồ
    const stops = CITY_MAP_POIS.flatMap((poi) => {
      const stop = cityCurbStop(poi.at, poi.code);
      return stop ? [{ name: `${poi.code} curb stop`, at: stop }] : [];
    });
    expect(stops.length).toBeGreaterThan(0);
    for (const { name, at } of stops)
      for (let k = 0; k < 8; k++)
        expect(vehicleHitsProp({ x: at.x, y: at.y, yaw: (k * Math.PI) / 4 }, "car"), `${name} yaw ${k}`).toBe(false);
  });

  it("blocks alley benches, street-life cafe tables/stools and Polyfork buildings with real heights", () => {
    setPropBoxes(streetPropBoxes(sidewalk, true));
    // Ghế đá hẻm và quán cóc thấp hơn người (< 1,6 m) nên vừa chặn đi xuyên vừa lộn qua được
    for (const [x, z] of ALLEY_BENCHES) {
      const spot = world({ x, y: z });
      expect(cityWalkable(spot.x, spot.z)).toBe(false);
      for (const code of ["bicycle", "motorbike", "car"] as const)
        expect(vehicleHitsProp(at(spot.x, spot.z), code)).toBe(true);
      const hit = propsAt(spot.x, spot.z, 0.3)[0];
      expect(hit?.height).toBeLessThan(PLAYER_HEIGHT);
      expect(propOutline(hit!).length).toBe(5);
    }
    const { tables, stools } = planStreetLife(HANOI_SURFACE.sidewalk, HANOI_MAP);
    expect(tables.length).toBeGreaterThan(0);
    expect(stools.length).toBeGreaterThan(0);
    const tableSpot = world({ x: tables[0]!.x, y: tables[0]!.z });
    expect(cityWalkable(tableSpot.x, tableSpot.z)).toBe(false);
    expect(propsAt(tableSpot.x, tableSpot.z, 0.3)[0]?.height).toBeLessThan(PLAYER_HEIGHT);
    const stoolSpot = world({ x: stools[0]!.x, y: stools[0]!.z });
    expect(cityWalkable(stoolSpot.x, stoolSpot.z)).toBe(false);
    expect(propsAt(stoolSpot.x, stoolSpot.z, 0.3)[0]?.height).toBeLessThan(PLAYER_HEIGHT);

    const [vx, , vz] = POLYFORK_FRENCH_VILLAS[0]!;
    const villaSpot = world({ x: vx, y: vz });
    expect(cityWalkable(villaSpot.x, villaSpot.z)).toBe(false);
    expect(propsAt(villaSpot.x, villaSpot.z, 0.3)[0]?.height).toBeGreaterThanOrEqual(PLAYER_HEIGHT);
  });
});
