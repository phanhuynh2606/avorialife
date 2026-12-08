import type { RidePose } from "@avoria/contracts";
import {
  distance,
  findCityNavigationRoute,
  HANOI_ROAD_GRAPH,
  isPathWalkable,
  routeLength,
  toHanoiWorld,
  type Point,
  type ShipperConfig,
} from "@avoria/game-config";

type RideConfig = ShipperConfig["npcRide"];

export function npcRideFare(meters: number, config: RideConfig) {
  return Math.max(
    config.minimumXu,
    Math.round(config.openingXu + meters * config.pricePerMeter),
  );
}

export function npcRideRoute(
  from: Point,
  to: Point,
  poiCode?: string,
): Point[] {
  const route = findCityNavigationRoute(from, to, true, poiCode);
  const start = route[0];
  const end = route.at(-1);
  if (
    !start ||
    !end ||
    !isPathWalkable(from, start) ||
    (!poiCode && !isPathWalkable(end, to))
  )
    return [];
  return [
    ...(distance(from, start) > 0.001 ? [from] : []),
    ...route,
    ...(!poiCode && distance(end, to) > 0.001 ? [to] : []),
  ];
}

export function npcRidePickup(at: Point, config: RideConfig) {
  const range = config.driverDistanceM;
  const wait = config.pickupWaitSeconds;
  // shortcut: dùng tài xế NPC; ghép tài xế người chơi sau S2-11.
  const candidates = HANOI_ROAD_GRAPH.nodes
    .map((node) => {
      const point = toHanoiWorld(node);
      return { point, meters: distance(at, point) };
    })
    .filter(({ meters }) => meters >= range.min && meters <= range.max)
    .sort(
      (a, b) =>
        Math.abs(a.meters - (range.min + range.max) / 2) -
        Math.abs(b.meters - (range.min + range.max) / 2),
    );
  for (const { point } of candidates.slice(0, 12)) {
    const route = npcRideRoute(point, at);
    if (route.length < 2) continue;
    const seconds = routeLength(route) / config.driverSpeedMps;
    if (seconds <= wait.max)
      return { route, seconds: Math.max(wait.min, seconds) };
  }
  return null;
}

export function npcRidePose(route: readonly Point[], meters: number): RidePose {
  let last = route[0]!;
  let yaw = 0;
  for (const next of route.slice(1)) {
    const length = distance(last, next);
    if (length === 0) continue;
    yaw = Math.atan2(next.x - last.x, next.y - last.y);
    if (meters <= length) {
      const t = Math.max(0, meters) / length;
      return {
        x: last.x + t * (next.x - last.x),
        y: last.y + t * (next.y - last.y),
        yaw,
      };
    }
    meters -= length;
    last = next;
  }
  return { ...last, yaw };
}
