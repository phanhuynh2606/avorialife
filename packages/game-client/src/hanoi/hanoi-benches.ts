import {
  bridgeCoordinates,
  CITY_MAP_POIS,
  fromHanoiWorld,
  HANOI_MAP,
  HANOI_SURFACE,
  HANOI_WALK,
  hanoiFootHeight,
  hanoiSurfaceAt,
  PLAYER_COLLISION_RADIUS,
  poiDoorAreas,
  THE_HUC,
  type HanoiPoint as Point,
} from "@avoria/game-config";
import type { StreetTreeInstance, TreeKind } from "../trees";
import { BENCH_FRONT } from "../avatar/constants";
import type { SidewalkPlacement } from "./sidewalk-plan";
import { CITY_PROPS, POLYFORK_BINS, POLYFORK_MOPEDS, CITY_BENCH_SPOTS, DONG_KINH_SQUARE, FOUNTAIN_SCALE } from "./city-prop-placements";
import { STONE_BENCH } from "./street-props";
import { setVehicleBoxes } from "./prop-colliders";

const BENCH_STEP = 15;
export const BENCH_HALF_WIDTH = 0.8;
export const BENCH_HALF_DEPTH = 0.32;
// Thân người chỉ cần cách mép ghế quãng này: không xuyên ghế mà vẫn còn chỗ đứng sát ghế để ngồi xuống
export const BENCH_PAD = 0.14;
export const BENCH_RADIUS = Math.hypot(BENCH_HALF_WIDTH, BENCH_HALF_DEPTH);
export const BENCH_CLEARANCE = 0.2;
const BRIDGE_LENGTH = Math.hypot(
  THE_HUC.shore.x - THE_HUC.island.x,
  THE_HUC.shore.y - THE_HUC.island.y,
);
const SQUARE_RADIUS = 13 * FOUNTAIN_SCALE;
// Lòng bồn cây trong GLB bắt đầu ở 11,143 m tính từ tâm đài phun.
const SQUARE_PLANTER_INNER = 11.143 * FOUNTAIN_SCALE;
const SQUARE_PLANTER_OUTER = 11.945 * FOUNTAIN_SCALE;
const SQUARE_PAVING_HEIGHT = 0.058;
const BRIDGE_HALF_WIDTH = 3.4;

type BenchSpot = readonly [x: number, z: number, yaw: number];
export interface BenchObstacle extends Point {
  radius: number;
}

export function treeBenchObstacle(
  kind: TreeKind,
  { position: [x, , y], scale }: StreetTreeInstance,
): BenchObstacle {
  // Rễ phụ của đa có thể chạm đất xa thân, dưới đầu cành.
  const radius = kind === "banyan" ? 7.6 : kind === "willow" ? 1.05 : 0.75;
  return { x, y, radius: radius * scale };
}

function lakesideSpots(): BenchSpot[] {
  const lake = HANOI_MAP.water.reduce<
    (typeof HANOI_MAP.water)[number] | undefined
  >(
    (largest, water) =>
      !largest || water.outline.length > largest.outline.length
        ? water
        : largest,
    undefined,
  );
  if (!lake) return [];
  const ring = lake.outline;
  const edges = ring.map((a, i) => [a, ring[(i + 1) % ring.length]!] as const);
  const winding = Math.sign(
    edges.reduce((area, [a, b]) => area + a.x * b.y - b.x * a.y, 0),
  );
  const spots: BenchSpot[] = [];
  let walked = 0;
  let next = BENCH_STEP / 2;
  for (const [a, b] of edges) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) continue;
    const nx = (winding * dy) / length;
    const ny = (-winding * dx) / length;
    while (next <= walked + length) {
      const t = (next - walked) / length;
      spots.push([
        a.x + dx * t + nx * 3.2,
        a.y + dy * t + ny * 3.2,
        Math.atan2(-nx, -ny),
      ]);
      next += BENCH_STEP;
    }
    walked += length;
  }
  return spots;
}

export function planStreetBenches(
  { streetSpots, vendors }: { streetSpots: readonly BenchSpot[]; vendors: readonly BenchObstacle[] },
  surroundings: { trees: readonly BenchObstacle[]; sidewalk: readonly SidewalkPlacement[] },
) {
  return planHanoiBenches(streetSpots, [
    ...surroundings.trees,
    ...vendors,
    ...surroundings.sidewalk.map(({ x, z, length, depth }) => ({ x, y: z, radius: Math.hypot(length, depth) / 2 })),
    ...CITY_PROPS.map(({ position: [x, , y], size }) => ({ x, y, radius: size / Math.SQRT2 })),
    ...POLYFORK_BINS.map(([x, , y]) => ({ x, y, radius: 0.4 })),
    ...POLYFORK_MOPEDS.map(([x, , y]) => ({ x, y, radius: 1.1 })),
  ]);
}

export function planHanoiBenches(
  streetSpots: readonly BenchSpot[],
  obstacles: readonly BenchObstacle[],
) {
  const benches: {
    id: typeof STONE_BENCH;
    position: [number, number, number];
    rotationY: number;
  }[] = [];
  const occupied = [
    ...obstacles,
    { ...DONG_KINH_SQUARE, radius: 5.3 * FOUNTAIN_SCALE },
    ...CITY_MAP_POIS.flatMap((poi) =>
      (poiDoorAreas(poi.code) ?? []).map(({ at }) => ({
        ...fromHanoiWorld(at),
        radius: PLAYER_COLLISION_RADIUS,
      })),
    ),
  ];
  const place = (x: number, y: number, yaw: number) => {
    const { along, across } = bridgeCoordinates({ x, y });
    if (
      along >= -1.5 - BENCH_RADIUS &&
      along <= BRIDGE_LENGTH + 1.5 + BENCH_RADIUS &&
      Math.abs(across) <= BRIDGE_HALF_WIDTH + BENCH_RADIUS
    )
      return false;
    if (
      occupied.some(
        (o) =>
          Math.hypot(o.x - x, o.y - y) <
          o.radius + BENCH_RADIUS + BENCH_CLEARANCE,
      )
    )
      return false;

    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const onSquare =
      Math.hypot(x - DONG_KINH_SQUARE.x, y - DONG_KINH_SQUARE.y) <
      SQUARE_RADIUS - BENCH_RADIUS;
    for (let u = -4; u <= 4; u++) {
      for (let v = -2; v <= 2; v++) {
        const dx = (u * BENCH_HALF_WIDTH) / 4;
        const dz = (v * BENCH_HALF_DEPTH) / 2;
        const p = { x: x + cos * dx + sin * dz, y: y - sin * dx + cos * dz };
        const squareDistance = Math.hypot(
          p.x - DONG_KINH_SQUARE.x,
          p.y - DONG_KINH_SQUARE.y,
        );
        // HANOI_WALK chừa 0,36 m quanh mọi bờ nước, nhà, trụ đèn và công trình.
        if (
          !HANOI_WALK.walkable(p) ||
          (squareDistance >= SQUARE_PLANTER_INNER - BENCH_CLEARANCE &&
            squareDistance <= SQUARE_PLANTER_OUTER + BENCH_CLEARANCE) ||
          (!onSquare && hanoiSurfaceAt(p) === "road")
        )
          return false;
      }
    }
    const height = hanoiFootHeight({ x, y });
    benches.push({
      id: STONE_BENCH,
      position: [
        x,
        onSquare
          ? Math.max(height, HANOI_SURFACE.ground + SQUARE_PAVING_HEIGHT)
          : height,
        y,
      ],
      rotationY: yaw,
    });
    occupied.push({ x, y, radius: BENCH_RADIUS });
    return true;
  };

  for (const [x, y, yaw] of [
    ...CITY_BENCH_SPOTS,
    ...lakesideSpots(),
    ...streetSpots,
  ]) {
    // Giữ ghế gần chỗ cũ khi một gốc cây hoặc vật cản chiếm vị trí ban đầu.
    for (const shift of [0, -1.5, 1.5, -3, 3]) {
      if (place(x + shift * Math.cos(yaw), y - shift * Math.sin(yaw), yaw))
        break;
    }
  }
  return benches;
}

export interface BenchSeat { x: number; z: number; yaw: number }
let benchSeats: BenchSeat[] = [];
/** Ghi vị trí ghế đá đã dựng (toạ độ thế giới phố): bấm "Ngồi" tìm được ghế, và xe không đi xuyên ghế. */
export function setBenchSeats(seats: BenchSeat[]) {
  benchSeats = seats;
  setVehicleBoxes(seats.map(({ x, z, yaw }) => ({ x, z, yaw, halfL: BENCH_HALF_WIDTH, halfD: BENCH_HALF_DEPTH })));
}
/** Ghế đá gần nhất trong bán kính; mặt ghế quay theo +Z cục bộ nên hướng ngồi = rotationY của ghế. */
export function nearestBenchSeat(x: number, z: number, max = 1.8, seats: readonly BenchSeat[] = benchSeats): BenchSeat | null {
  let best: BenchSeat | null = null;
  let bestD = max;
  for (const s of seats) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bestD) [best, bestD] = [s, d];
  }
  return best;
}
/** Ghế đá mà thân người (cộng `BENCH_PAD`) đang chạm vào; dùng chung cho chặn đi bộ và nhảy/lộn qua ghế. */
export function benchAt(x: number, z: number, seats: readonly BenchSeat[] = benchSeats): BenchSeat | null {
  // loại nhanh bằng đường tròn bao ghế (cộng BENCH_PAD): tìm đường gọi hàm này hàng chục nghìn lần một lần bấm đất
  const reach = Math.hypot(BENCH_HALF_WIDTH + BENCH_PAD, BENCH_HALF_DEPTH + BENCH_PAD);
  for (const s of seats) {
    const dx = x - s.x,
      dz = z - s.z;
    if (dx * dx + dz * dz > reach * reach) continue;
    const sin = Math.sin(s.yaw),
      cos = Math.cos(s.yaw);
    if (
      Math.abs(dx * cos - dz * sin) < BENCH_HALF_WIDTH + BENCH_PAD &&
      Math.abs(dx * sin + dz * cos) < BENCH_HALF_DEPTH + BENCH_PAD
    )
      return s;
  }
  return null;
}
/** Thân người (cộng `BENCH_PAD`) chạm ghế nào không; ghế quay theo yaw như mặt ngồi. */
export const hitsBench = (x: number, z: number, seats: readonly BenchSeat[] = benchSeats) =>
  benchAt(x, z, seats) !== null;
/** Chỗ đứng trước ghế để ngồi xuống (quay cùng hướng với người ngồi); nằm ngoài lề va chạm. */
export function benchFront(seat: BenchSeat): BenchSeat {
  return {
    x: seat.x + Math.sin(seat.yaw) * BENCH_FRONT,
    z: seat.z + Math.cos(seat.yaw) * BENCH_FRONT,
    yaw: seat.yaw,
  };
}
