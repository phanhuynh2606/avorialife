import { useEffect, useRef, useState } from "react";
import {
  distance,
  findCityNavigationRoute,
  type PoiDef,
  type Point,
} from "@avoria/game-config";
import { clamp, routeToStop } from "../components/city-map-view";

const EMPTY_ROUTE: Point[] = [];
const REPATH_DISTANCE = 12;
const REPATH_INTERVAL_MS = 2000;

export function closestRouteSegment(pos: Point, route: readonly Point[]) {
  let distanceSquared = Infinity;
  let next = 1;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!;
    const b = route[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = clamp(
      ((pos.x - a.x) * dx + (pos.y - a.y) * dy) / (dx * dx + dy * dy || 1),
      0,
      1,
    );
    const squared = (pos.x - a.x - t * dx) ** 2 + (pos.y - a.y - t * dy) ** 2;
    if (squared <= distanceSquared) {
      distanceSquared = squared;
      next = i;
    }
  }
  return { distanceSquared, next };
}

// Tuyến có thể được giữ lại trong hai giây, nhưng người chơi vẫn di chuyển.
export function remainingRouteMeters(
  pos: Point,
  route: readonly Point[],
  next = closestRouteSegment(pos, route).next,
) {
  let meters = 0;
  for (let i = next; i < route.length; i++)
    meters += distance(i === next ? pos : route[i - 1]!, route[i]!);
  return meters;
}

export function useCityRoute(
  target: PoiDef | null,
  x: number,
  y: number,
  driving: boolean,
  parking?: Point,
) {
  const last = useRef<{
    target: PoiDef;
    driving: boolean;
    parking?: Point;
    origin: Point;
    time: number;
    route: Point[];
  } | null>(null);
  const [result, setResult] = useState<typeof last.current>(null);
  useEffect(() => {
    if (!target) {
      last.current = null;
      setResult(null);
      return;
    }
    const now = performance.now();
    const pos = { x, y };
    const previous = last.current;
    if (
      previous?.target === target &&
      previous.driving === driving &&
      previous.parking === parking &&
      now - previous.time < REPATH_INTERVAL_MS &&
      (previous.route.length < 2
        ? distance(pos, previous.origin) <= REPATH_DISTANCE
        : closestRouteSegment(pos, previous.route).distanceSquared <=
          REPATH_DISTANCE ** 2)
    )
      return;
    const route = parking
      ? routeToStop(pos, parking, driving)
      : findCityNavigationRoute(pos, target.at, driving, target.code);
    const next = {
      target,
      driving,
      parking,
      origin: pos,
      time: now,
      route: route.length ? route : EMPTY_ROUTE,
    };
    last.current = next;
    setResult(next);
  }, [target, x, y, driving, parking]);
  return result?.target === target &&
    result.driving === driving &&
    result.parking === parking
    ? result.route
    : EMPTY_ROUTE;
}
