import type { HanoiMap, HanoiPoint as Point } from "./hanoi-map";
import { isPedestrianPath, roadWidth } from "./hanoi-roads";

interface Area {
  ring: Point[];
  west: number;
  east: number;
  north: number;
  south: number;
}

export function streetStrip(
  a: Point,
  b: Point,
  width: number,
  offset = 0,
): Point[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 0.01) return [];
  const nx = -(b.y - a.y) / length;
  const ny = (b.x - a.x) / length;
  return [
    { x: a.x + nx * (offset - width / 2), y: a.y + ny * (offset - width / 2) },
    { x: b.x + nx * (offset - width / 2), y: b.y + ny * (offset - width / 2) },
    { x: b.x + nx * (offset + width / 2), y: b.y + ny * (offset + width / 2) },
    { x: a.x + nx * (offset + width / 2), y: a.y + ny * (offset + width / 2) },
  ];
}

const area = (ring: Point[]): Area => ({
  ring,
  west: Math.min(...ring.map((p) => p.x)),
  east: Math.max(...ring.map((p) => p.x)),
  north: Math.min(...ring.map((p) => p.y)),
  south: Math.max(...ring.map((p) => p.y)),
});
const cross = (a: Point, b: Point, p: Point) =>
  (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const signedArea = (ring: Point[]) =>
  ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    return sum + p.x * q.y - q.x * p.y;
  }, 0) / 2;

function halfPlane(ring: Point[], a: Point, b: Point, side: number): Point[] {
  const result: Point[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!,
      q = ring[(i + 1) % ring.length]!;
    const dp = cross(a, b, p) * side,
      dq = cross(a, b, q) * side;
    if (dp >= 0) result.push(p);
    if (dp >= 0 !== dq >= 0) {
      const t = dp / (dp - dq);
      result.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  }
  return result;
}

// Each strip and junction is convex. Keep the outside fragments of every clip edge.
function subtract(subject: Point[], clip: Point[]): Point[][] {
  const result: Point[][] = [];
  const side = Math.sign(signedArea(clip));
  let rest = subject;
  for (let i = 0; i < clip.length && rest.length >= 3; i++) {
    const a = clip[i]!,
      b = clip[(i + 1) % clip.length]!;
    const outside = halfPlane(rest, a, b, -side);
    if (outside.length >= 3 && Math.abs(signedArea(outside)) > 0.002)
      result.push(outside);
    rest = halfPlane(rest, a, b, side);
  }
  return result;
}

function spatialIndex(areas: Area[]) {
  const buckets = new Map<string, Area[]>();
  function keys(bounds: Area) {
    const out: string[] = [];
    for (
      let x = Math.floor(bounds.west / 16);
      x <= Math.floor(bounds.east / 16);
      x++
    )
      for (
        let y = Math.floor(bounds.north / 16);
        y <= Math.floor(bounds.south / 16);
        y++
      )
        out.push(`${x}:${y}`);
    return out;
  }
  for (const bounds of areas)
    for (const key of keys(bounds)) {
      const bucket = buckets.get(key) ?? [];
      bucket.push(bounds);
      buckets.set(key, bucket);
    }
  return (ring: Point[]) => {
    const bounds = area(ring);
    return [
      ...new Set(keys(bounds).flatMap((key) => buckets.get(key) ?? [])),
    ].filter(
      (b) =>
        b.west <= bounds.east &&
        b.east >= bounds.west &&
        b.north <= bounds.south &&
        b.south >= bounds.north,
    );
  };
}

function streetAreas(roads: HanoiMap["roads"]) {
  const vehicle: Point[][] = [],
    footpaths: Point[][] = [],
    sidewalks: Point[][] = [],
    curbs: Point[][] = [];
  const joints = new Map<
    string,
    { p: Point; width: number; pedestrian: boolean }
  >();
  for (const road of roads) {
    if (road.id === 464) continue; // The Huc deck owns this crossing.
    const pedestrian = isPedestrianPath(road.kind),
      width = roadWidth(road.kind);
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1]!,
        b = road.line[i]!;
      const strip = streetStrip(a, b, width);
      if (!strip.length) continue;
      (pedestrian ? footpaths : vehicle).push(strip);
      if (!pedestrian) {
        sidewalks.push(streetStrip(a, b, width + 2.4));
        for (const side of [-1, 1])
          curbs.push(streetStrip(a, b, 0.18, side * (width / 2 + 0.1)));
      }
      for (const p of [a, b]) {
        const key = `${p.x}:${p.y}:${pedestrian}`;
        if ((joints.get(key)?.width ?? 0) < width)
          joints.set(key, { p, width, pedestrian });
      }
    }
  }
  for (const { p, width, pedestrian } of joints.values()) {
    const circle = (radius: number) =>
      Array.from({ length: 12 }, (_, i) => ({
        x: p.x + Math.cos((i * Math.PI) / 6) * radius,
        y: p.y + Math.sin((i * Math.PI) / 6) * radius,
      }));
    (pedestrian ? footpaths : vehicle).push(circle(width / 2));
    if (!pedestrian) sidewalks.push(circle(width / 2 + 1.2));
  }
  return { vehicle, footpaths, sidewalks, curbs };
}

export function planHanoiStreets(
  roads: HanoiMap["roads"],
  ramps: Point[][] = [],
) {
  const areas = streetAreas(roads);
  const roadIndex = spatialIndex(areas.vehicle.map(area));
  const curbIndex = spatialIndex(
    [...areas.vehicle, ...areas.footpaths, ...ramps].map(area),
  );
  const cut = (ring: Point[], index: ReturnType<typeof spatialIndex>) =>
    index(ring).reduce(
      (pieces, clip) => pieces.flatMap((p) => subtract(p, clip.ring)),
      [ring],
    );
  return {
    roads: areas.vehicle,
    footpaths: areas.footpaths,
    sidewalks: areas.sidewalks.flatMap((ring) => cut(ring, roadIndex)),
    curbs: areas.curbs.flatMap((ring) => cut(ring, curbIndex)),
  };
}

export function indexHanoiStreets(roads: HanoiMap["roads"]) {
  const { vehicle, footpaths, sidewalks } = streetAreas(roads);
  const types = new Map<Point[], "road" | "footway" | "sidewalk">();
  for (const [rings, type] of [
    [sidewalks, "sidewalk"],
    [footpaths, "footway"],
    [vehicle, "road"],
  ] as const)
    for (const ring of rings) types.set(ring, type);
  const index = spatialIndex([...types.keys()].map(area));
  return (p: Point) => {
    let surface: "ground" | "road" | "sidewalk" | "footway" = "ground";
    for (const { ring } of index([p])) {
      const side = Math.sign(signedArea(ring));
      if (
        !ring.every(
          (a, i) => cross(a, ring[(i + 1) % ring.length]!, p) * side >= -0.0001,
        )
      )
        continue;
      const type = types.get(ring)!;
      if (type === "road") return type;
      if (type === "sidewalk" || surface === "ground") surface = type;
    }
    return surface;
  };
}
