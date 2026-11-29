import type { HanoiMap, HanoiPoint as Point } from "./hanoi-map";
import { hanoiOneway, isHanoiAlley, isPedestrianPath, roadWidth } from "./hanoi-roads";

interface Area {
  ring: Point[];
  west: number;
  east: number;
  north: number;
  south: number;
}

/** Vỉa hè mỗi bên (m), khớp SIDEWALK trong scripts/hanoi-frontage.py: đủ chỗ người đi, quán cóc, xe dựng. */
export const SIDEWALK_WIDTH = 2.5;
const ALLEY_EDGE_WIDTH = 0.14;

export function isTheHucDeck(road: HanoiMap["roads"][number]) {
  if (road.name !== "Cầu Thê Húc") return false;
  const a = road.line[0]!,
    b = road.line.at(-1)!;
  return Math.hypot(b.x - a.x, b.y - a.y) > 20;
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
    if (a.x === b.x && a.y === b.y) continue;
    const outside = halfPlane(rest, a, b, -side);
    if (outside.length >= 3 && Math.abs(signedArea(outside)) > 0.002)
      result.push(outside);
    rest = halfPlane(rest, a, b, side);
  }
  // Disjoint convex rings can share a bounding box or touch along one edge.
  if (Math.abs(signedArea(rest)) < 1e-9) return [subject];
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

const cut = (ring: Point[], index: ReturnType<typeof spatialIndex>) =>
  index(ring).reduce(
    (pieces, clip) => pieces.flatMap((p) => subtract(p, clip.ring)),
    [ring],
  );

function disjointSurfaces(rings: Point[][]) {
  const areas = rings.map(area);
  const order = new Map(areas.map((bounds, i) => [bounds, i]));
  const index = spatialIndex(areas);
  return rings.flatMap((ring, i) =>
    cut(ring, (piece) => index(piece).filter((other) => order.get(other)! < i)),
  );
}

function streetAreas(roads: HanoiMap["roads"]) {
  const vehicle: Point[][] = [],
    footpaths: Point[][] = [],
    alleys: Point[][] = [],
    alleyEdges: Point[][] = [],
    sidewalks: Point[][] = [],
    curbs: Point[][] = [];
  const joints = new Map<
    string,
    { p: Point; width: number; surface: Point[][] }
  >();
  for (const road of roads) {
    // Mặt cầu Thê Húc do GLB cầu đảm nhận; nhận theo tên + độ dài vì id đổi mỗi lần import OSM
    if (isTheHucDeck(road)) continue;
    const pedestrian = isPedestrianPath(road.kind),
      alley = isHanoiAlley(road.kind),
      surface = alley ? alleys : pedestrian ? footpaths : vehicle,
      width = roadWidth(road.kind);
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1]!,
        b = road.line[i]!;
      const strip = streetStrip(a, b, width);
      if (!strip.length) continue;
      surface.push(strip);
      if (alley)
        for (const side of [-1, 1])
          alleyEdges.push(streetStrip(a, b, ALLEY_EDGE_WIDTH, side * (width - ALLEY_EDGE_WIDTH) / 2));
      if (!pedestrian) {
        sidewalks.push(streetStrip(a, b, width + SIDEWALK_WIDTH * 2));
        for (const side of [-1, 1])
          curbs.push(streetStrip(a, b, 0.18, side * (width / 2 + 0.1)));
      }
      for (const p of [a, b]) {
        const key = `${p.x}:${p.y}:${alley ? "alley" : pedestrian ? "footway" : "road"}`;
        if ((joints.get(key)?.width ?? 0) < width)
          joints.set(key, { p, width, surface });
      }
    }
  }
  for (const { p, width, surface } of joints.values()) {
    const circle = (radius: number) =>
      Array.from({ length: 12 }, (_, i) => ({
        x: p.x + Math.cos((i * Math.PI) / 6) * radius,
        y: p.y + Math.sin((i * Math.PI) / 6) * radius,
      }));
    surface.push(circle(width / 2));
    if (surface === vehicle) sidewalks.push(circle(width / 2 + SIDEWALK_WIDTH));
  }
  return { vehicle, footpaths, alleys, alleyEdges, sidewalks, curbs };
}

/** Lòng phố được ưu tiên tại miệng ngõ, kể cả khi tim ngõ nối vào tim phố. */
export function hanoiAlleyClearance(roads: HanoiMap["roads"]) {
  const { vehicle, alleys } = streetAreas(roads);
  const roadIndex = spatialIndex(vehicle.map(area));
  const alleyIndex = spatialIndex(alleys.flatMap((ring) => cut(ring, roadIndex)).map(area));
  return (from: Point, to: Point) =>
    !alleyIndex([from, to]).some(({ ring }) => {
      let start = 0;
      let end = 1;
      const side = Math.sign(signedArea(ring));
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!;
        const b = ring[(i + 1) % ring.length]!;
        const f = cross(a, b, from) * side + 1e-7;
        const t = cross(a, b, to) * side + 1e-7;
        if (f >= 0 && t >= 0) continue;
        if (f < 0 && t < 0) return false;
        const crossing = f / (f - t);
        if (f < 0) start = Math.max(start, crossing);
        else end = Math.min(end, crossing);
        if (start > end) return false;
      }
      return true;
    });
}

export function planHanoiStreets(
  roads: HanoiMap["roads"],
  ramps: Point[][] = [],
) {
  const areas = streetAreas(roads);
  const roadIndex = spatialIndex(areas.vehicle.map(area));
  const alleyIndex = spatialIndex([...areas.vehicle, ...areas.alleys].map(area));
  const curbIndex = spatialIndex(
    [...areas.vehicle, ...areas.footpaths, ...areas.alleys, ...ramps].map(area),
  );
  const curbs = disjointSurfaces(areas.curbs).flatMap((ring) => cut(ring, curbIndex));
  const pavingCuts = spatialIndex([...areas.vehicle, ...areas.alleys, ...curbs].map(area));
  return {
    roads: disjointSurfaces(areas.vehicle),
    // lối đi bộ OSM hay chạy cắt ngang/đâm vào lòng đường: cắt bỏ phần trên mặt nhựa như vỉa hè
    footpaths: areas.footpaths.flatMap((ring) => cut(ring, alleyIndex)),
    alleys: areas.alleys.flatMap((ring) => cut(ring, roadIndex)),
    alleyEdges: areas.alleyEdges.flatMap((ring) => cut(ring, roadIndex)),
    sidewalks: disjointSurfaces(areas.sidewalks).flatMap((ring) => cut(ring, pavingCuts)),
    curbs,
  };
}

export function indexHanoiStreets(roads: HanoiMap["roads"]) {
  const { vehicle, footpaths, alleys, sidewalks } = streetAreas(roads);
  const types = new Map<Point[], "road" | "footway" | "sidewalk" | "alley">();
  for (const [rings, type] of [
    [sidewalks, "sidewalk"],
    [footpaths, "footway"],
    [alleys, "alley"],
    [vehicle, "road"],
  ] as const)
    for (const ring of rings) types.set(ring, type);
  const index = spatialIndex([...types.keys()].map(area));
  return (p: Point) => {
    let surface: "ground" | "sidewalk" | "footway" = "ground";
    let alley = false;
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
      if (type === "alley") alley = true;
      else if (type === "sidewalk" || surface === "ground") surface = type;
    }
    return alley ? "footway" : surface;
  };
}

/** Vạch tim đứt và vạch qua đường; mũi tên đặt theo từng nhánh giao lộ. */
export const ROAD_MARKING = {
  dash: 2.5,
  gap: 3.5,
  lineWidth: 0.15,
  junctionClear: 8,
  zebraStripe: 0.5,
  zebraGap: 0.6,
  zebraLength: 3,
} as const;

const ARROW = {
  junctionOffset: 13.5,
  midpointFrom: 120,
  shaft: 2.4,
  shaftWidth: 0.22,
  head: 1.2,
  headWidth: 0.9,
} as const;
const TWO_LANE_WIDTH = 8;

interface MarkingNode {
  p: Point;
  edges: MarkingEdge[];
}

interface MarkingEdge {
  a: MarkingNode;
  b: MarkingNode;
  length: number;
  width: number;
  way: number;
}

interface MarkingSpan {
  start: MarkingNode;
  end: MarkingNode;
  parts: { a: Point; ux: number; uy: number; length: number }[];
  length: number;
  width: number;
  way: number;
}

const otherEnd = (edge: MarkingEdge, node: MarkingNode) =>
  edge.a === node ? edge.b : edge.a;
const directionFrom = (edge: MarkingEdge, node: MarkingNode) =>
  edge.a === node ? edge.way : -edge.way;

function markingNetwork(roads: HanoiMap["roads"]) {
  const nodes = new Map<string, MarkingNode>();
  const edges: MarkingEdge[] = [];
  function node(p: Point) {
    const key = [Math.round(p.x), Math.round(p.y)].join(":");
    let found = nodes.get(key);
    if (!found) {
      found = { p, edges: [] };
      nodes.set(key, found);
    }
    return found;
  }
  for (const road of roads) {
    if (isPedestrianPath(road.kind)) continue;
    const width = roadWidth(road.kind);
    const way = hanoiOneway(road);
    for (let i = 1; i < road.line.length; i++) {
      const a = node(road.line[i - 1]!);
      const b = node(road.line[i]!);
      if (a === b) continue;
      const edge = { a, b, width, way, length: Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y) };
      edges.push(edge);
      a.edges.push(edge);
      b.edges.push(edge);
    }
  }

  function continuation(at: MarkingNode, incoming: MarkingEdge): MarkingEdge | undefined {
    if (at.edges.length !== 2) return;
    const next = at.edges.find((edge) => edge !== incoming)!;
    if (next.width === incoming.width && directionFrom(next, at) === -directionFrom(incoming, at))
      return next;
    return undefined;
  }

  const seen = new Set<MarkingEdge>();
  const spans: MarkingSpan[] = [];
  function addSpan(start: MarkingNode, first: MarkingEdge) {
    const parts: MarkingSpan["parts"] = [];
    let end = start;
    let length = 0;
    for (let edge: MarkingEdge | undefined = first; edge && !seen.has(edge); edge = continuation(end, edge)) {
      seen.add(edge);
      const a = end.p;
      end = otherEnd(edge, end);
      parts.push({
        a, ux: (end.p.x - a.x) / edge.length, uy: (end.p.y - a.y) / edge.length, length: edge.length,
      });
      length += edge.length;
    }
    spans.push({ start, end, parts, length, width: first.width, way: directionFrom(first, start) });
  }

  // Ghép các mảnh OSM qua đỉnh bậc hai để đặt vạch theo khoảng cách trên cả đoạn phố.
  for (const edge of edges)
    for (const end of [edge.a, edge.b])
      if (!seen.has(edge) && !continuation(end, edge)) addSpan(end, edge);
  for (const edge of edges)
    if (!seen.has(edge)) addSpan(edge.a, edge);
  return { spans, junctions: [...nodes.values()].filter(({ edges }) => edges.length >= 3) };
}

function markingQuad(c: Point, ux: number, uy: number, along: number, across: number): Point[] {
  return [
    { x: c.x - ux * along - uy * across, y: c.y - uy * along + ux * across },
    { x: c.x + ux * along - uy * across, y: c.y + uy * along + ux * across },
    { x: c.x + ux * along + uy * across, y: c.y + uy * along - ux * across },
    { x: c.x - ux * along + uy * across, y: c.y - uy * along - ux * across },
  ];
}

function roadOffset(c: Point, ux: number, uy: number, offset: number): Point {
  return { x: c.x - uy * offset, y: c.y + ux * offset };
}

function appendArrow(out: Point[][], c: Point, ux: number, uy: number) {
  const base = {
    x: c.x + ux * (ARROW.shaft - ARROW.head) / 2,
    y: c.y + uy * (ARROW.shaft - ARROW.head) / 2,
  };
  const shaft = { x: base.x - ux * ARROW.shaft / 2, y: base.y - uy * ARROW.shaft / 2 };
  out.push(markingQuad(shaft, ux, uy, ARROW.shaft / 2, ARROW.shaftWidth / 2));
  out.push([
    roadOffset(base, ux, uy, ARROW.headWidth / 2),
    { x: base.x + ux * ARROW.head, y: base.y + uy * ARROW.head },
    roadOffset(base, ux, uy, -ARROW.headWidth / 2),
  ]);
}

export function planRoadMarkings(roads: HanoiMap["roads"]) {
  const { spans, junctions } = markingNetwork(roads);
  const crossings = junctions.map(({ p, edges }) => ({
    p,
    radius: Math.max(...edges.map(({ width }) => width)) / 2 +
      SIDEWALK_WIDTH + 1.6 + ROAD_MARKING.zebraLength / 2,
  }));
  const nearJunction = (p: Point, extra: number) =>
    crossings.some(({ p: j, radius }) => Math.hypot(j.x - p.x, j.y - p.y) < radius + extra);
  const dashes: Point[][] = [];
  const yellow: Point[][] = [];
  const zebras: Point[][] = [];
  const dashStep = ROAD_MARKING.dash + ROAD_MARKING.gap;
  const dashHalfWidth = ROAD_MARKING.lineWidth / 2;

  for (const { start, end, parts, length, width, way } of spans) {
    const hasTwoLanes = width >= TWO_LANE_WIDTH;
    const positions: number[] = [];
    const before = start.edges.length >= 3;
    const after = end.edges.length >= 3;
    const offset = ARROW.junctionOffset;
    const arrowLength = ARROW.shaft + ARROW.head;
    const minLength = offset + arrowLength / 2;
    if (before && after && length >= 24 && length < 2 * offset + arrowLength) {
      // Hai nhánh sát nhau dùng chung một bộ ở giữa để mũi tên không chồng.
      positions.push(length / 2);
    } else {
      if (before && length >= minLength) positions.push(offset);
      if (after && length >= minLength) positions.push(length - offset);
    }
    if (way && length > ARROW.midpointFrom) positions.push(length / 2);

    let walked = 0;
    for (const part of parts) {
      const { a, ux, uy } = part;
      const at = (distance: number) => ({ x: a.x + ux * distance, y: a.y + uy * distance });
      for (const position of positions) {
        if (position < walked || position >= walked + part.length) continue;
        const c = at(position - walked);
        if (nearJunction(c, arrowLength / 2)) continue;
        if (!way) {
          appendArrow(dashes, roadOffset(c, ux, uy, width / 4), ux, uy);
          appendArrow(dashes, roadOffset(c, ux, uy, -width / 4), -ux, -uy);
        } else {
          for (const lane of hasTwoLanes ? [-width / 4, width / 4] : [0])
            appendArrow(dashes, roadOffset(c, ux, uy, lane), ux * way, uy * way);
        }
      }
      if (!way || hasTwoLanes) {
        for (let t = -(walked % dashStep); t < part.length; t += dashStep) {
          const s = Math.max(0, t);
          const e = Math.min(part.length, t + ROAD_MARKING.dash);
          if (e - s < 0.3) continue;
          const c = at((s + e) / 2);
          const half = (e - s) / 2;
          if (nearJunction(c, half)) continue;
          (way ? dashes : yellow).push(markingQuad(c, ux, uy, half, dashHalfWidth));
          if (!way && hasTwoLanes)
            for (const side of [-1, 1])
              dashes.push(markingQuad(roadOffset(c, ux, uy, side * (width / 2 - 0.45)), ux, uy, half, dashHalfWidth));
        }
      }
      walked += part.length;
    }
  }

  const done: Point[] = [];
  for (const j of junctions) {
    // Hai cụm nút OSM sát nhau chỉ vẽ một bộ vạch qua đường.
    if (done.some((d) => Math.hypot(d.x - j.p.x, d.y - j.p.y) < 15)) continue;
    const arms: { width: number; ux: number; uy: number }[] = [];
    for (const edge of j.edges) {
      if (edge.length < 3) continue;
      const next = otherEnd(edge, j).p;
      const ux = (next.x - j.p.x) / edge.length;
      const uy = (next.y - j.p.y) / edge.length;
      if (arms.every((o) => o.ux * ux + o.uy * uy < Math.cos(Math.PI / 5)))
        arms.push({ width: edge.width, ux, uy });
    }
    if (arms.length < 3) continue;
    done.push(j.p);
    const reach = Math.max(...arms.map(({ width }) => width)) / 2 + SIDEWALK_WIDTH + 1.6;
    for (const { width, ux, uy } of arms) {
      const c = { x: j.p.x + ux * reach, y: j.p.y + uy * reach };
      const step = ROAD_MARKING.zebraStripe + ROAD_MARKING.zebraGap;
      const n = Math.floor((width - 0.6) / step);
      for (let k = 0; k < n; k++) {
        const off = (k - (n - 1) / 2) * step;
        zebras.push(markingQuad(roadOffset(c, ux, uy, off), ux, uy, ROAD_MARKING.zebraLength / 2, ROAD_MARKING.zebraStripe / 2));
      }
    }
  }
  return { dashes, yellow, zebras };
}
