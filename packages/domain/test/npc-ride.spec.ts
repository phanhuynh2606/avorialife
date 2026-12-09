import { describe, expect, it } from "vitest";
import {
  CITY_MAP_POIS,
  cityCurbStop,
  distance,
  fromHanoiWorld,
  hanoiSurfaceAt,
  isPathWalkable,
  LAKE_BOARDWALK_APPROACH,
  LICENSE_CENTER_CODE,
  poiDoorAreas,
  routeLength,
  SHIPPER_CONFIG,
  SPAWN_POINT,
  toHanoiWorld,
} from "@avoria/game-config";
import {
  npcRideFare,
  npcRidePickup,
  npcRidePose,
  npcRideRoute,
} from "../src/npc-ride";

const config = SHIPPER_CONFIG.npcRide;

describe("Crab NPC", () => {
  it("tính cước sàn, làm tròn Xu và lấy quãng đường theo tuyến có vòng", () => {
    expect(npcRideFare(40, config)).toBe(150);
    expect(npcRideFare(301, config)).toBe(251);
    const plan = CITY_MAP_POIS.map((poi) => {
      const stop = cityCurbStop(poi.at, poi.code);
      const route = stop ? npcRideRoute(SPAWN_POINT, stop) : [];
      return { route, meters: routeLength(route) };
    }).find(
      ({ route, meters }) =>
        route.length > 2 && meters > distance(SPAWN_POINT, route.at(-1)!) + 10,
    );
    expect(plan).toBeDefined();
    const { route, meters } = plan!;
    expect(npcRideFare(meters, config)).toBeGreaterThan(
      npcRideFare(distance(SPAWN_POINT, route.at(-1)!), config),
    );
    expect(npcRidePose(route, meters)).toMatchObject(route.at(-1)!);
  });

  it.each([
    [LICENSE_CENTER_CODE, 11],
    ["tiem_may", 9],
    ["cho_troi", 9],
    ["khu_cau_ca", 9],
    ["tiem_goi_dau", 4],
  ] as const)("trả khách %s bên lề trước lối vào", (code, maxMeters) => {
    const poi = CITY_MAP_POIS.find((item) => item.code === code)!;
    const frontage = code === "khu_cau_ca"
      ? toHanoiWorld(LAKE_BOARDWALK_APPROACH)
      : poiDoorAreas(code)?.[0]?.at ?? poi.at;
    const stop = cityCurbStop(poi.at, code)!;
    expect(stop).toBeDefined();
    expect(hanoiSurfaceAt(fromHanoiWorld(stop))).toBe("road");
    expect(isPathWalkable(stop, frontage)).toBe(true);
    const meters = distance(stop, frontage);
    expect(meters).toBeLessThan(maxMeters);
    const pastCurb = {
      x: stop.x + 1.55 * (frontage.x - stop.x) / meters,
      y: stop.y + 1.55 * (frontage.y - stop.y) / meters,
    };
    expect(hanoiSurfaceAt(fromHanoiWorld(pastCurb))).not.toBe("road");
    expect(npcRideRoute(SPAWN_POINT, stop).at(-1)).toEqual(stop);
  });

  it("trả khách ghim trong Ngõ 6 Bà Triệu ở đường xe ngoài miệng ngõ", () => {
    const pin = toHanoiWorld({ x: 21.98, y: 410.78 });
    expect(hanoiSurfaceAt(fromHanoiWorld(pin))).toBe("footway");
    const stop = cityCurbStop(pin)!;
    expect(hanoiSurfaceAt(fromHanoiWorld(stop))).toBe("road");
    expect(distance(stop, pin)).toBeLessThan(3);
    expect(npcRideRoute(SPAWN_POINT, stop).at(-1)).toEqual(stop);
  });

  it("cho tài xế từ đường trong bán kính yêu cầu tới điểm đón trong giới hạn chờ", () => {
    const pickup = npcRidePickup(SPAWN_POINT, config);
    expect(pickup).not.toBeNull();
    expect(distance(SPAWN_POINT, pickup!.route[0]!)).toBeGreaterThanOrEqual(
      config.driverDistanceM.min,
    );
    expect(distance(SPAWN_POINT, pickup!.route[0]!)).toBeLessThanOrEqual(
      config.driverDistanceM.max,
    );
    expect(pickup!.seconds).toBeGreaterThanOrEqual(
      config.pickupWaitSeconds.min,
    );
    expect(pickup!.seconds).toBeLessThanOrEqual(config.pickupWaitSeconds.max);
    expect(pickup!.route.at(-1)).toMatchObject({
      x: SPAWN_POINT.x,
      y: SPAWN_POINT.y,
    });
  });

  it("nội suy theo quãng đã đi qua khúc rẽ", () => {
    expect(
      npcRidePose(
        [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 40 },
        ],
        120,
      ),
    ).toEqual({ x: 100, y: 20, yaw: 0 });
  });
});
