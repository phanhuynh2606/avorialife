import type { HanoiMap, HanoiPoint as Point } from "./hanoi-map";
import { HANOI_DIVIDED_ROADS, hanoiCarriagewayWidth, hanoiOneway, isHanoiAlley, isPedestrianPath, roadWidth } from "./hanoi-roads";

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
const MEDIAN_CURB_WIDTH = 0.26;
const MEDIAN_STRIPE_LENGTH = 0.85;

interface MedianEdge {
  roadId: number;
  a: Point;
  b: Point;
  side: number;
  width: number;
}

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

type Interpolate<T> = (p: T, q: T, t: number) => T;
const lerpPoint = (p: Point, q: Point, t: number) => ({
  x: p.x + (q.x - p.x) * t,
  y: p.y + (q.y - p.y) * t,
});

function halfPlane<T extends Point>(ring: T[], a: Point, b: Point, side: number, interpolate: Interpolate<T>): T[] {
  const result: T[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!,
      q = ring[(i + 1) % ring.length]!;
    const dp = cross(a, b, p) * side,
      dq = cross(a, b, q) * side;
    if (dp >= 0) result.push(p);
    if (dp >= 0 !== dq >= 0) {
      const t = dp / (dp - dq);
      result.push(interpolate(p, q, t));
    }
  }
  return result;
}

// Each strip and junction is convex. Keep the outside fragments of every clip edge.
function subtract<T extends Point>(
  subject: T[], clip: Point[], interpolate: Interpolate<T>, measure: (ring: T[]) => number, minFragment: number,
): T[][] {
  const result: T[][] = [];
  const side = Math.sign(signedArea(clip));
  let rest = subject;
  for (let i = 0; i < clip.length && rest.length >= 3; i++) {
    const a = clip[i]!,
      b = clip[(i + 1) % clip.length]!;
    if (a.x === b.x && a.y === b.y) continue;
    const outside = halfPlane(rest, a, b, -side, interpolate);
    if (outside.length >= 3 && measure(outside) > minFragment)
      result.push(outside);
    rest = halfPlane(rest, a, b, side, interpolate);
  }
  // Disjoint convex rings can share a bounding box or touch along one edge.
  if (measure(rest) < 1e-9) return [subject];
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

/** Khoảng t của đoạn thẳng nằm trong hợp các đa giác lồi của mặt phố. */
export function indexHanoiSurfaceLines(rings: Point[][]) {
  const index = spatialIndex(rings.map(area));
  const sides = new Map(rings.map((ring) => [ring, Math.sign(signedArea(ring))]));
  return (a: Point, b: Point): [number, number][] => {
    const spans: [number, number][] = [];
    for (const { ring } of index([a, b])) {
      let start = 0;
      let end = 1;
      const side = sides.get(ring)!;
      for (let i = 0; i < ring.length && start <= end; i++) {
        const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
        const from = cross(p, q, a) * side;
        const to = cross(p, q, b) * side;
        if (from < -1e-8 && to < -1e-8) { end = -1; break; }
        if (from < -1e-8) start = Math.max(start, from / (from - to));
        if (to < -1e-8) end = Math.min(end, from / (from - to));
      }
      if (end > start) spans.push([start, end]);
    }
    const merged: [number, number][] = [];
    for (const span of spans.sort((a, b) => a[0] - b[0])) {
      const prev = merged.at(-1);
      if (prev && span[0] <= prev[1] + 1e-7) prev[1] = Math.max(prev[1], span[1]);
      else merged.push(span);
    }
    return merged;
  };
}

const cut = (ring: Point[], index: ReturnType<typeof spatialIndex>) =>
  index(ring).reduce(
    (pieces, clip) => pieces.flatMap((p) => subtract(p, clip.ring, lerpPoint, planarArea, 0.002)),
    [ring],
  );

const planarArea = (ring: Point[]) => Math.abs(signedArea(ring));

export function createHanoiRoadCut(roads: Point[][]) {
  // Phép cắt giao lộ có thể sinh hai đỉnh trùng nhau trong sai số số thực.
  const outlines = roads.map((road) => road.filter((p, i) => {
    const q = road[(i + 1) % road.length]!;
    return Math.hypot(q.x - p.x, q.y - p.y) > 1e-7;
  })).filter((ring) => ring.length >= 3);
  const index = spatialIndex(outlines.map(area));
  return <T extends Point>(ring: T[], interpolate: Interpolate<T>, measure: (ring: T[]) => number) =>
    index(ring).reduce((pieces, { ring: road }) => pieces.flatMap((piece) => {
      const side = Math.sign(signedArea(road));
      // Giữ tường đứng nằm đúng trên mép đường.
      if (road.some((a, i) => {
        const b = road[(i + 1) % road.length]!;
        return piece.every((p) => cross(a, b, p) * side <= 1e-9);
      }))
        return [piece];
      return subtract(piece, road, interpolate, measure, 1e-9);
    }), [ring]);
}

function disjointFragments(rings: Point[][]) {
  const areas = rings.map(area);
  const order = new Map(areas.map((bounds, i) => [bounds, i]));
  const index = spatialIndex(areas);
  return rings.map((ring, i) =>
    cut(ring, (piece) => index(piece).filter((other) => order.get(other)! < i)),
  );
}
const disjointSurfaces = (rings: Point[][]) => disjointFragments(rings).flat();

// Đảo tròn và vạch phân luồng theo ảnh 31/10. Không tạo tuyến xe NPC qua quảng trường.
function fountainLoop({ x, y, radius }: Point & { radius: number }) {
  // Chừa hai quỹ đạo cho xe dài 5 m, giữ khoảng trống trước vùng đón xe ở phía đông.
  const outerRadius = radius + 7;
  const pavement: Point[][] = [], paint: Point[][] = [];
  const point = (i: number, r: number) => ({
    x: x + r * Math.cos(i * Math.PI / 40),
    y: y + r * Math.sin(i * Math.PI / 40),
  });
  for (let i = 0; i < 80; i++) {
    for (const [rings, inner, outer] of [[pavement, radius - 0.5, outerRadius], [paint, radius, radius + 0.19]] as const)
      rings.push([point(i, inner), point(i, outer), point(i + 1, outer), point(i + 1, inner)]);
  }
  // Nối tiếp tuyến ở lối vào Đinh Tiên Hoàng và lối ra Lê Thái Tổ.
  // Bo mũi vỉa hè phía điểm đón. Các tam giác lồi dùng chung cho mặt nhựa và va chạm.
  const start = point(-4, outerRadius + 0.32);
  const pivot = { x: x + 12, y: y + 7 };
  pavement.push([pivot, point(-7, outerRadius), start]);
  let previous = start;
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    const u = 1 - t;
    const next = {
      x: u * u * start.x + 2 * u * t * (x + 18.4) + t * t * (x + 25),
      y: u * u * start.y + 2 * u * t * (y + 3.9) + t * t * (y + 3.45),
    };
    pavement.push([pivot, previous, next]);
    previous = next;
  }
  pavement.push(
    streetStrip({x: x - 11, y: y - 9}, {x: x - 14, y: y - 20}, 6),
  );
  // Vạch đứt giữa hai làn, ngắt ở cửa nhập và thoát.
  for (let i = 35; i < 80; i += 4) {
    const mid = radius + 3.5;
    paint.push([point(i, mid), point(i, mid + 0.14), point(i + 2, mid + 0.14), point(i + 2, mid)]);
  }
  return { pavement, paint };
}

function streetAreas(roads: HanoiMap["roads"]) {
  const vehicle: Point[][] = [],
    footpaths: Point[][] = [],
    alleys: Point[][] = [],
    alleyEdges: Point[][] = [],
    sidewalks: Point[][] = [],
    curbs: Point[][] = [];
  const medianEdges: MedianEdge[] = [];
  const joints = new Map<
    string,
    { p: Point; width: number; pavementWidth: number; surface: Point[][] }
  >();
  for (const road of roads) {
    // Mặt cầu Thê Húc do GLB cầu đảm nhận; nhận theo tên + độ dài vì id đổi mỗi lần import OSM
    if (isTheHucDeck(road)) continue;
    const pedestrian = isPedestrianPath(road.kind),
      alley = isHanoiAlley(road.kind),
      surface = alley ? alleys : pedestrian ? footpaths : vehicle,
      width = hanoiCarriagewayWidth(road);
    const pavementWidth = roadWidth(road.kind);
    const medianSide = width < pavementWidth ? -hanoiOneway(road) : 0;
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
        sidewalks.push(streetStrip(a, b, pavementWidth + SIDEWALK_WIDTH * 2));
        for (const side of [-1, 1]) {
          if (side === medianSide)
            medianEdges.push({ roadId: road.id, a, b, side, width });
          else curbs.push(streetStrip(a, b, 0.18, side * (width / 2 + 0.1)));
        }
      }
      for (const p of [a, b]) {
        const key = `${p.x}:${p.y}:${alley ? "alley" : pedestrian ? "footway" : "road"}`;
        const joint = joints.get(key);
        if (!joint) joints.set(key, { p, width, pavementWidth, surface });
        else {
          joint.width = Math.max(joint.width, width);
          joint.pavementWidth = Math.max(joint.pavementWidth, pavementWidth);
        }
      }
    }
  }
  for (const { p, width, pavementWidth, surface } of joints.values()) {
    const circle = (radius: number) =>
      Array.from({ length: 12 }, (_, i) => ({
        x: p.x + Math.cos((i * Math.PI) / 6) * radius,
        y: p.y + Math.sin((i * Math.PI) / 6) * radius,
      }));
    surface.push(circle(width / 2));
    if (surface === vehicle) sidewalks.push(circle(pavementWidth / 2 + SIDEWALK_WIDTH));
  }
  const islands: Area[] = [];
  for (const { trafficIsland } of roads) {
    if (!trafficIsland) continue;
    const { x, y, radius } = trafficIsland;
    vehicle.push(...fountainLoop(trafficIsland).pavement);
    // Cắt cả phần vỉa hè lọt vào đảo, tránh sinh cột điện và gốc cây trong bể.
    islands.push(area(streetStrip({ x: x - radius, y }, { x: x + radius, y }, 2 * radius)));
  }
  if (!islands.length) return { vehicle, footpaths, alleys, alleyEdges, sidewalks, curbs, medianEdges };
  const islandIndex = spatialIndex(islands);
  return {
    vehicle, footpaths, alleys, alleyEdges, medianEdges,
    sidewalks: sidewalks.flatMap(ring => cut(ring, islandIndex)),
    curbs: curbs.flatMap(ring => cut(ring, islandIndex)),
  };
}

function medianHedge(edge: MedianEdge, oppositeEdges: MedianEdge[]) {
  const { a, b, side, width } = edge;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
  if (length < 5) return [];
  for (const other of oppositeEdges) {
    const dx = other.b.x - other.a.x, dy = other.b.y - other.a.y;
    const along = ux * dx + uy * dy;
    if (Math.abs(along) < Math.hypot(dx, dy) * 0.98) continue;
    const t = ((x - other.a.x) * ux + (y - other.a.y) * uy) / along;
    if (t < 0 || t > 1) continue;
    const gap = ((other.a.y + t * dy - y) * ux - (other.a.x + t * dx - x) * uy) * side;
    const bedWidth = Math.min(1.45, gap - (width + other.width) / 2 - 2 * (MEDIAN_CURB_WIDTH + 0.16));
    if (bedWidth < 0.65) continue;
    return streetStrip(
      { x: a.x + ux * 0.2, y: a.y + uy * 0.2 },
      { x: b.x - ux * 0.2, y: b.y - uy * 0.2 },
      bedWidth,
      side * (gap / 2 + (width - other.width) / 4),
    );
  }
  return [];
}

const between = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

function medianAxis({ a, b }: MedianEdge) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const ux = dx / length, uy = dy / length;
  return {
    project: (p: Point) => (p.x - a.x) * ux + (p.y - a.y) * uy,
    clip: (ring: Point[], distance: number, side: number) => {
      const p = { x: a.x + ux * distance, y: a.y + uy * distance };
      return halfPlane(ring, p, { x: p.x - uy, y: p.y + ux }, side, lerpPoint);
    },
  };
}

// shortcut: the paired branches advance along one axis, use polygon clipping if a branch starts doubling back.
function medianCorridor(forward: MedianEdge[], reverse: MedianEdge[], project: (p: Point) => number) {
  const stations = [...new Set([...forward, ...reverse].flatMap(({ a, b }) => [project(a), project(b)]))]
    .sort((a, b) => a - b);
  const onBranch = (edges: MedianEdge[], distance: number) => {
    for (const { a, b } of edges) {
      const start = project(a), end = project(b);
      if (distance >= Math.min(start, end) && distance <= Math.max(start, end) && start !== end) {
        return between(a, b, (distance - start) / (end - start));
      }
    }
    return undefined;
  };
  return stations.slice(1).flatMap((end, i) => {
    const start = stations[i]!;
    const a = onBranch(forward, start), b = onBranch(forward, end);
    const c = onBranch(reverse, end), d = onBranch(reverse, start);
    return a && b && c && d && end - start > 1e-6 ? [[a, b, c, d]] : [];
  });
}

function paintMedianCurbs(
  vehicle: Point[][], corridors: Point[][], cuts: Point[][],
  { project, clip }: ReturnType<typeof medianAxis>,
) {
  const corridorIndex = spatialIndex(corridors.map(area));
  const index = spatialIndex(cuts.map(area));
  const stripes: { outline: Point[]; red: boolean }[] = [];
  for (const ring of vehicle) {
    if (!corridorIndex(ring).length) continue;
    const side = Math.sign(signedArea(ring));
    const normals = ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      return { x: side * (b.y - a.y) / length, y: side * (a.x - b.x) / length };
    });
    // A shared outer vertex miters adjacent curb faces around the asphalt edge.
    const outer = ring.map((p, i) => {
      const a = normals[(i + ring.length - 1) % ring.length]!, b = normals[i]!;
      const factor = MEDIAN_CURB_WIDTH / (1 + a.x * b.x + a.y * b.y);
      return { x: p.x + (a.x + b.x) * factor, y: p.y + (a.y + b.y) * factor };
    });
    for (const [i, a] of ring.entries()) {
      const j = (i + 1) % ring.length;
      const strip = [a, ring[j]!, outer[j]!, outer[i]!];
      for (const { ring: corridor } of corridorIndex(strip)) {
        const sign = Math.sign(signedArea(corridor));
        const inside = corridor.reduce(
          (piece, p, i) => halfPlane(piece, p, corridor[(i + 1) % corridor.length]!, sign, lerpPoint), strip,
        );
        if (Math.abs(signedArea(inside)) <= 1e-5) continue;
        for (const piece of cut(inside, index)) {
          const distances = piece.map(project);
          const first = Math.floor(Math.min(...distances) / MEDIAN_STRIPE_LENGTH);
          const last = Math.floor(Math.max(...distances) / MEDIAN_STRIPE_LENGTH);
          // Both sides use the same paint stations, including where asphalt strips meet.
          for (let block = first; block <= last; block++) {
            const outline = clip(clip(piece, block * MEDIAN_STRIPE_LENGTH, -1), (block + 1) * MEDIAN_STRIPE_LENGTH, 1);
            if (Math.abs(signedArea(outline)) > 1e-5) stripes.push({ outline, red: block % 2 === 0 });
          }
        }
      }
    }
  }
  return disjointFragments(stripes.map(({ outline }) => outline)).flatMap((parts, i) =>
    parts.map((outline) => ({ outline, red: stripes[i]!.red })),
  );
}

function planMedians(
  roads: HanoiMap["roads"],
  edges: MedianEdge[],
  vehicle: Point[][],
  cuts: Point[][],
  plantingCuts: Point[][],
) {
  const junctions = edges.length ? markingNetwork(roads).junctions : [];
  const buffers = junctions.map((node) => Array.from({ length: 16 }, (_, i) => {
    const angle = Math.PI * i / 8;
    const radius = junctionMarkingRadius(node) + 0.65;
    return { x: node.p.x + radius * Math.cos(angle), y: node.p.y + radius * Math.sin(angle) };
  }));
  const paint = HANOI_DIVIDED_ROADS.flatMap(({ forward, reverse }) => {
    const a = edges.filter(({ roadId }) => forward.some((id) => id === roadId));
    const b = edges.filter(({ roadId }) => reverse.some((id) => id === roadId));
    if (!a[0] || !b.length) return [];
    const axis = medianAxis(a[0]);
    const corridors = medianCorridor(a, b, axis.project);
    return paintMedianCurbs(vehicle, corridors, cuts, axis);
  });
  const curbs = paint.map(({ outline }) => outline);
  const hedgeIndex = spatialIndex([...cuts, ...buffers, ...curbs, ...plantingCuts].map(area));
  const hedges = HANOI_DIVIDED_ROADS.flatMap(({ forward, reverse }) => {
    const opposite = edges.filter(({ roadId }) => roadId === reverse[0]);
    return edges.filter(({ roadId }) => roadId === forward[0]).flatMap((edge) => {
      const ring = medianHedge(edge, opposite);
      return ring.length
        ? cut(ring, hedgeIndex).filter((piece) => Math.abs(signedArea(piece)) > 0.4)
        : [];
    });
  });
  return { curbs, paint, hedges };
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
  medianPlantingCuts: Point[][] = [],
  sidewalkCuts: Point[][] = [],
) {
  const areas = streetAreas(roads);
  const roadIndex = spatialIndex(areas.vehicle.map(area));
  const alleyIndex = spatialIndex([...areas.vehicle, ...areas.alleys].map(area));
  const curbCuts = [...areas.vehicle, ...areas.footpaths, ...areas.alleys, ...ramps];
  const curbIndex = spatialIndex(curbCuts.map(area));
  const curbs = disjointSurfaces(areas.curbs).flatMap((ring) => cut(ring, curbIndex));
  const medians = planMedians(roads, areas.medianEdges, areas.vehicle, curbCuts, medianPlantingCuts);
  const pavingCuts = spatialIndex([...areas.vehicle, ...areas.alleys, ...curbs, ...medians.curbs, ...sidewalkCuts].map(area));
  return {
    roads: disjointSurfaces(areas.vehicle),
    // lối đi bộ OSM hay chạy cắt ngang/đâm vào lòng đường: cắt bỏ phần trên mặt nhựa như vỉa hè
    footpaths: areas.footpaths.flatMap((ring) => cut(ring, alleyIndex)),
    alleys: areas.alleys.flatMap((ring) => cut(ring, roadIndex)),
    alleyEdges: areas.alleyEdges.flatMap((ring) => cut(ring, roadIndex)),
    sidewalks: disjointSurfaces(areas.sidewalks).flatMap((ring) => cut(ring, pavingCuts)),
    curbs,
    medianCurbs: medians.curbs,
    medianCurbPaint: medians.paint,
    medianHedges: medians.hedges,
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
  spacing: 26,
  minSpan: 20,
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

export const junctionMarkingRadius = ({ edges }: MarkingNode) =>
  Math.max(...edges.map(({ width }) => width)) / 2 +
  SIDEWALK_WIDTH + 1.6 + ROAD_MARKING.zebraLength / 2;

const otherEnd = (edge: MarkingEdge, node: MarkingNode) =>
  edge.a === node ? edge.b : edge.a;
const directionFrom = (edge: MarkingEdge, node: MarkingNode) =>
  edge.a === node ? edge.way : -edge.way;

export function markingNetwork(roads: HanoiMap["roads"]) {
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
    const width = hanoiCarriagewayWidth(road);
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

export function planRoadMarkings(roads: HanoiMap["roads"], onCrossing?: (a: Point, b: Point) => void) {
  const { spans, junctions } = markingNetwork(roads);
  const crossings = new Map(junctions.map((node) => [node, {
    p: node.p,
    radius: junctionMarkingRadius(node),
  }] as const));
  const junctionAreas = [...crossings.values()];
  const nearJunction = (p: Point, extra: number) =>
    junctionAreas.some(({ p: j, radius }) => Math.hypot(j.x - p.x, j.y - p.y) < radius + extra);
  const dashes: Point[][] = [];
  const yellow: Point[][] = [];
  const zebras: Point[][] = [];
  const dashStep = ROAD_MARKING.dash + ROAD_MARKING.gap;
  const dashHalfWidth = ROAD_MARKING.lineWidth / 2;

  for (const { start, end, parts, length, width, way } of spans) {
    const hasTwoLanes = width >= TWO_LANE_WIDTH;
    const arrowHalf = (ARROW.shaft + ARROW.head) / 2;
    const first = (crossings.get(start)?.radius ?? 0) + arrowHalf;
    const last = length - (crossings.get(end)?.radius ?? 0) - arrowHalf;
    const count = length >= ARROW.minSpan && first <= last
      ? Math.max(1, Math.ceil((last - first) / ARROW.spacing))
      : 0;
    const positions = Array.from({ length: count }, (_, i) =>
      first + (last - first) * (i + 0.5) / count,
    );

    let walked = 0;
    for (const part of parts) {
      const { a, ux, uy } = part;
      const at = (distance: number) => ({ x: a.x + ux * distance, y: a.y + uy * distance });
      for (const position of positions) {
        if (position < walked || position >= walked + part.length) continue;
        const c = at(position - walked);
        if (nearJunction(c, arrowHalf)) continue;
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

  const majorJunctions: Point[] = [];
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
    if (j.edges.some(({ width, way }) => width >= roadWidth("secondary") || way !== 0)) majorJunctions.push(j.p);
    const reach = Math.max(...arms.map(({ width }) => width)) / 2 + SIDEWALK_WIDTH + 1.6;
    for (const { width, ux, uy } of arms) {
      const c = { x: j.p.x + ux * reach, y: j.p.y + uy * reach };
      const step = ROAD_MARKING.zebraStripe + ROAD_MARKING.zebraGap;
      const n = Math.floor((width - 0.6) / step);
      if (n > 0 && onCrossing) {
        const curb = width / 2 + 0.9;
        onCrossing(roadOffset(c, ux, uy, -curb), roadOffset(c, ux, uy, curb));
      }
      for (let k = 0; k < n; k++) {
        const off = (k - (n - 1) / 2) * step;
        zebras.push(markingQuad(roadOffset(c, ux, uy, off), ux, uy, ROAD_MARKING.zebraLength / 2, ROAD_MARKING.zebraStripe / 2));
      }
    }
  }
  for (const { trafficIsland } of roads)
    if (trafficIsland) dashes.push(...fountainLoop(trafficIsland).paint);
  return { dashes, yellow, zebras, majorJunctions };
}
