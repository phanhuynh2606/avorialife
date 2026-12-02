import type { HanoiLot, HanoiPoint } from "./hanoi-map";
import { SIDEWALK_WIDTH } from "./hanoi-street-layout";
import { FUEL_STATIONS } from "./world";

export const STATION_DRIVEWAY_WIDTH = 3.6;

export function stationRamp(
  lot: HanoiLot,
  surfaceAt: (point: HanoiPoint) => string,
) {
  const yaw = (lot.angle * Math.PI) / 180;
  const dx = Math.sin(yaw),
    dy = Math.cos(yaw);
  const from = { x: lot.x + (dx * lot.d) / 2, y: lot.y + (dy * lot.d) / 2 };
  const far = stationDriveway(lot).to;
  const reach = (far.x - from.x) * dx + (far.y - from.y) * dy;
  const at = (distance: number, offset = 0): HanoiPoint => ({
    x: from.x + dx * distance + dy * offset,
    y: from.y + dy * distance - dx * offset,
  });
  const halfWidth = STATION_DRIVEWAY_WIDTH / 2;
  const reachesRoad = (distance: number) =>
    [-halfWidth, 0, halfWidth].some(
      (offset) => surfaceAt(at(distance, offset)) === "road",
    );
  // The authored endpoint is inside the road. End the ramp at the first edge
  // reached by its width, so it never covers the lane line or asphalt.
  let low = 0,
    high = reach;
  if (reachesRoad(high)) {
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2;
      if (reachesRoad(mid)) high = mid;
      else low = mid;
    }
  } else low = reach;
  return {
    from,
    to: at(low),
  };
}

export function stationDriveway(lot: HanoiLot) {
  const yaw = (lot.angle * Math.PI) / 180;
  const dx = Math.sin(yaw),
    dy = Math.cos(yaw);
  return {
    from: {
      x: lot.x + dx * (lot.d / 2 - 1.5),
      y: lot.y + dy * (lot.d / 2 - 1.5),
    },
    to: {
      x: lot.entrance.x + dx * SIDEWALK_WIDTH,
      y: lot.entrance.y + dy * SIDEWALK_WIDTH,
    },
  };
}

export function containsStationDriveway(
  point: HanoiPoint,
  { from, to }: ReturnType<typeof stationDriveway>,
) {
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const x = point.x - from.x,
    y = point.y - from.y;
  const lengthSq = dx * dx + dy * dy;
  const along = x * dx + y * dy;
  return (
    along >= -1e-9 &&
    along <= lengthSq + 1e-9 &&
    (x * dy - y * dx) ** 2 <= (STATION_DRIVEWAY_WIDTH / 2) ** 2 * lengthSq
  );
}

/** Solid parts at vehicle height in local station coordinates. The slab and overhead canopy are driveable. */
export function stationSolidParts(lot: HanoiLot) {
  const parts: {
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    bottom?: number;
    color: string;
  }[] = [];
  const fuel = FUEL_STATIONS[lot.id];
  if (fuel === "petrol") {
    for (const x of [-4, 4])
      for (const z of [-3.1, 2.1])
        parts.push({
          x,
          z,
          width: 0.3,
          depth: 0.3,
          height: 5.2,
          color: "#e4e1d8",
        });
    for (const x of [-2.4, 2.4]) {
      parts.push({
        x,
        z: -0.5,
        width: 1.1,
        depth: 3.6,
        height: 0.2,
        color: "#d3c34a",
      });
      for (const z of [-1.4, 0.4])
        parts.push({
          x,
          z,
          width: 0.72,
          depth: 0.46,
          height: 1.5,
          bottom: 0.2,
          color: "#c8342b",
        });
    }
    parts.push({
      x: -lot.w / 2 + 2.3,
      z: -lot.d / 2 + 1.7,
      width: 3.6,
      depth: 2.8,
      height: 3,
      color: "#ece3cf",
    });
    parts.push({
      x: lot.w / 2 - 1,
      z: lot.d / 2 - 0.9,
      width: 0.16,
      depth: 0.16,
      height: 4.4,
      color: "#5d5d58",
    });
  } else if (fuel === "electric") {
    for (const x of [-5, 5])
      for (const z of [-3.4, 1.8])
        parts.push({
          x,
          z,
          width: 0.22,
          depth: 0.22,
          height: 3.6,
          color: "#d9d6cf",
        });
    for (const x of [-3.2, 0, 3.2])
      parts.push({
        x,
        z: -lot.d / 2 + 0.7,
        width: 0.55,
        depth: 0.4,
        height: 1.7,
        color: "#2e9c63",
      });
    parts.push({
      x: lot.w / 2 - 0.9,
      z: lot.d / 2 - 0.8,
      width: 0.14,
      depth: 0.14,
      height: 3.8,
      color: "#5d5d58",
    });
  }
  return parts;
}
