import { describe, expect, it } from "vitest";
import {
  CITY_MAP_POIS,
  distance,
  routeLength,
  SHIPPER_CONFIG,
  SPAWN_POINT,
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
      const route = npcRideRoute(SPAWN_POINT, poi.at, poi.code);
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
