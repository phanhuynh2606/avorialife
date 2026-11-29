import type { HanoiMap, HanoiPoint } from "./hanoi-map";
import { isPedestrianPath } from "./hanoi-roads";

const RING_GAP = 10;
const EDGE_DEPTH = 23;
const VERGE = 6.55;

export function planHanoiPerimeter({ west, north, east, south }: HanoiMap["bounds"]) {
  const ring = {
    west: west - RING_GAP,
    north: north - RING_GAP,
    east: east + RING_GAP,
    south: south + RING_GAP,
  };
  const bounds = {
    west: ring.west - EDGE_DEPTH,
    north: ring.north - EDGE_DEPTH,
    east: ring.east + EDGE_DEPTH,
    south: ring.south + EDGE_DEPTH,
  };
  const road: HanoiMap["roads"][number] = {
    id: -20001,
    kind: "tertiary",
    name: "Đường ven khu Hoàn Kiếm",
    line: [
      { x: ring.west, y: ring.north },
      { x: ring.east, y: ring.north },
      { x: ring.east, y: ring.south },
      { x: ring.west, y: ring.south },
      { x: ring.west, y: ring.north },
    ],
  };

  // The import clips street ends at the old bounds. Extend those ends to the ring.
  const extend = (point: HanoiPoint): HanoiPoint => {
    if (Math.abs(point.x - west) < 0.06) return { ...point, x: ring.west };
    if (Math.abs(point.x - east) < 0.06) return { ...point, x: ring.east };
    if (Math.abs(point.y - north) < 0.06) return { ...point, y: ring.north };
    if (Math.abs(point.y - south) < 0.06) return { ...point, y: ring.south };
    return point;
  };
  function extendRoad(road: HanoiMap["roads"][number]) {
    if (isPedestrianPath(road.kind) || road.line.length < 2) return road;
    const first = road.line[0]!;
    const last = road.line[road.line.length - 1]!;
    const start = extend(first);
    const end = extend(last);
    if (start === first && end === last) return road;
    return {
      ...road,
      line: [
        ...(start === first ? [] : [start]),
        ...road.line,
        ...(end === last ? [] : [end]),
      ],
    };
  }

  return { bounds, road, extendRoad };
}

const rectangle = (
  left: number,
  top: number,
  right: number,
  bottom: number,
) => [
  { x: left, y: top },
  { x: right, y: top },
  { x: right, y: bottom },
  { x: left, y: bottom },
  { x: left, y: top },
];

export function hanoiPerimeterBounds({ west, east, north, south }: HanoiMap["bounds"]) {
  const inset = EDGE_DEPTH - VERGE - 4;
  return {
    west: west + inset,
    east: east - inset,
    north: north + inset,
    south: south - inset,
  };
}

export function perimeterWalls(bounds: HanoiMap["bounds"]) {
  const { west, east, north, south } = hanoiPerimeterBounds(bounds);
  const outline = [
    { x: west, y: north },
    { x: east, y: north },
    { x: east, y: south },
    { x: west, y: south },
  ];
  const width = 0.45;
  return outline.map((from, i) => {
    const to = outline[(i + 1) % outline.length]!;
    const center = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const vertical = from.x === to.x;
    const length = Math.hypot(to.x - from.x, to.y - from.y) + width;
    return {
      center,
      length,
      width,
      yaw: Math.atan2(from.y - to.y, to.x - from.x),
      obstacle: {
        id: -20020 - i,
        outline: rectangle(
          center.x - (vertical ? width : length) / 2,
          center.y - (vertical ? length : width) / 2,
          center.x + (vertical ? width : length) / 2,
          center.y + (vertical ? length : width) / 2,
        ),
      },
    };
  });
}
