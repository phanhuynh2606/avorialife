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

const cut = (ring: Point[], index: ReturnType<typeof spatialIndex>) =>
  index(ring).reduce(
    (pieces, clip) => pieces.flatMap((p) => subtract(p, clip.ring)),
    [ring],
  );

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
  return {
    roads: areas.vehicle,
    // lối đi bộ OSM hay chạy cắt ngang/đâm vào lòng đường: cắt bỏ phần trên mặt nhựa như vỉa hè
    footpaths: areas.footpaths.flatMap((ring) => cut(ring, alleyIndex)),
    alleys: areas.alleys.flatMap((ring) => cut(ring, roadIndex)),
    alleyEdges: areas.alleyEdges.flatMap((ring) => cut(ring, roadIndex)),
    sidewalks: areas.sidewalks.flatMap((ring) => cut(ring, alleyIndex)),
    curbs: areas.curbs.flatMap((ring) => cut(ring, curbIndex)),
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

/** Vạch sơn theo QCVN 41: vạch vàng chia 2 chiều (đứt ở phố vừa, liền kép ở phố lớn), vạch trắng sát mép, vạch qua đường ở giao lộ. */
export const ROAD_MARKING = {
  dash: 2.5,
  gap: 3.5,
  lineWidth: 0.15,
  // khoảng chừa trống quanh giao lộ (m) để vạch không chạy vào ngã tư
  junctionClear: 8,
  zebraStripe: 0.5,
  zebraGap: 0.6,
  zebraLength: 3,
  // phố từ 10 m: vạch vàng liền kép; từ 8 m: vạch vàng đứt + vạch trắng mép
  doubleFrom: 10,
  centerFrom: 8,
} as const;

/** Mũi tên một chiều: thân dài 2,4 m + đầu tam giác, cách nhau ONEWAY_ARROW.every m, né giao lộ. */
export const ONEWAY_ARROW = { every: 24, shaft: 2.4, shaftWidth: 0.22, head: 1.2, headWidth: 0.9 } as const;

function onewayMarks(
  line: Point[],
  w: number,
  nearJunction: (p: Point, clear: number) => boolean,
  quad: (c: Point, ux: number, uy: number, along: number, across: number) => Point[],
  out: Point[][],
) {
  const A = ONEWAY_ARROW;
  const clear = w / 2 + SIDEWALK_WIDTH + 2;
  // phố đủ 2 làn cùng chiều: mỗi làn một mũi tên, giữa là vạch trắng đứt
  const lanes = w >= ROAD_MARKING.centerFrom ? [-w / 4, w / 4] : [0];
  let next = A.every / 2;
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!,
      b = line[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.01) continue;
    const ux = (b.x - a.x) / len,
      uy = (b.y - a.y) / len;
    for (; next < walked + len; next += A.every) {
      const t = next - walked;
      const c = { x: a.x + ux * t, y: a.y + uy * t };
      if (nearJunction(c, clear)) continue;
      for (const o of lanes) {
        const m = { x: c.x - uy * o, y: c.y + ux * o };
        out.push(quad(m, ux, uy, A.shaft / 2, A.shaftWidth / 2));
        const tip = { x: m.x + ux * (A.shaft / 2 + A.head), y: m.y + uy * (A.shaft / 2 + A.head) };
        const base = { x: m.x + ux * (A.shaft / 2), y: m.y + uy * (A.shaft / 2) };
        const hw = A.headWidth / 2;
        // cùng chiều vòng với quad() để mặt tam giác quay lên trời
        out.push([{ x: base.x - uy * hw, y: base.y + ux * hw }, tip, { x: base.x + uy * hw, y: base.y - ux * hw }]);
      }
      if (lanes.length > 1)
        out.push(quad({ x: c.x + ux * (A.every / 2), y: c.y + uy * (A.every / 2) }, ux, uy, ROAD_MARKING.dash / 2, ROAD_MARKING.lineWidth / 2));
    }
    walked += len;
  }
}

export function planRoadMarkings(roads: HanoiMap["roads"]) {
  const vehicle = roads.filter((r) => !isPedestrianPath(r.kind) && r.kind !== "service" && r.line.length > 1);
  // Giao lộ = đỉnh có ≥3 nhánh, tính cả đỉnh giữa tuyến (phố nhánh đâm vào giữa phố chạy thẳng)
  const key = (p: Point) => `${Math.round(p.x)}:${Math.round(p.y)}`;
  const degree = new Map<string, number>();
  const nodes = new Map<string, Point>();
  for (const r of vehicle)
    r.line.forEach((p, i) => {
      degree.set(key(p), (degree.get(key(p)) ?? 0) + (i === 0 || i === r.line.length - 1 ? 1 : 2));
      nodes.set(key(p), p);
    });
  const junctions = [...degree].filter(([, n]) => n >= 3).map(([k]) => nodes.get(k)!);
  const nearJunction = (p: Point, clear: number) => junctions.some((j) => Math.hypot(j.x - p.x, j.y - p.y) < clear);
  const quad = (c: Point, ux: number, uy: number, along: number, across: number): Point[] => [
    { x: c.x - ux * along - uy * across, y: c.y - uy * along + ux * across },
    { x: c.x + ux * along - uy * across, y: c.y + uy * along + ux * across },
    { x: c.x + ux * along + uy * across, y: c.y + uy * along - ux * across },
    { x: c.x - ux * along + uy * across, y: c.y - uy * along - ux * across },
  ];
  const dashes: Point[][] = [],
    yellow: Point[][] = [],
    edges: Point[][] = [];
  for (const r of vehicle) {
    const w = roadWidth(r.kind);
    const way = hanoiOneway(r);
    // phố một chiều: không có vạch vàng tim đường; kẻ mũi tên trắng chỉ chiều đi (cả phố nhỏ) + vạch trắng đứt chia làn
    if (way) {
      onewayMarks(way === -1 ? [...r.line].reverse() : r.line, w, nearJunction, quad, dashes);
      continue;
    }
    if (w < ROAD_MARKING.centerFrom) continue; // phố nhỏ: không kẻ vạch
    const clear = w / 2 + SIDEWALK_WIDTH + 2;
    const solid = w >= ROAD_MARKING.doubleFrom;
    let phase = 0;
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1]!,
        b = r.line[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.01) continue;
      const ux = (b.x - a.x) / len,
        uy = (b.y - a.y) / len;
      const step = solid ? 1.5 : ROAD_MARKING.dash + ROAD_MARKING.gap;
      const piece = solid ? 1.5 : ROAD_MARKING.dash;
      for (let t = -phase; t < len; t += step) {
        const s = Math.max(0, t),
          e = Math.min(len, t + piece);
        if (e - s < 0.3) continue;
        const c = { x: a.x + ux * ((s + e) / 2), y: a.y + uy * ((s + e) / 2) };
        if (nearJunction(c, clear)) continue;
        const half = (e - s) / 2 + (solid ? 0.01 : 0);
        if (solid)
          for (const o of [-0.14, 0.14]) yellow.push(quad({ x: c.x - uy * o, y: c.y + ux * o }, ux, uy, half, ROAD_MARKING.lineWidth / 2));
        else yellow.push(quad(c, ux, uy, half, ROAD_MARKING.lineWidth / 2));
        for (const side of [-1, 1]) {
          const o = side * (w / 2 - 0.45);
          edges.push(quad({ x: c.x - uy * o, y: c.y + ux * o }, ux, uy, half, ROAD_MARKING.lineWidth / 2));
        }
      }
      phase = (phase + len) % step;
    }
  }
  const zebras: Point[][] = [];
  const done: Point[] = [];
  for (const j of junctions) {
    // 2 giao lộ sát nhau chỉ kẻ 1 bộ vạch, tránh vạch chồng chéo
    if (done.some((d) => Math.hypot(d.x - j.x, d.y - j.y) < 15)) continue;
    const arms: { r: (typeof vehicle)[number]; ux: number; uy: number }[] = [];
    for (const r of vehicle)
      r.line.forEach((p, i) => {
        if (Math.hypot(p.x - j.x, p.y - j.y) >= 1.5) return;
        for (const next of [r.line[i - 1], r.line[i + 1]]) {
          if (!next) continue;
          const len = Math.hypot(next.x - j.x, next.y - j.y);
          if (len < 3) continue;
          const ux = (next.x - j.x) / len,
            uy = (next.y - j.y) / len;
          // nhánh gần cùng hướng (đường đôi OSM) chỉ giữ 1
          if (arms.every((o) => o.ux * ux + o.uy * uy < Math.cos(Math.PI / 5))) arms.push({ r, ux, uy });
        }
      });
    if (arms.length < 3) continue;
    done.push(j);
    const reach = Math.max(...arms.map(({ r }) => roadWidth(r.kind))) / 2 + SIDEWALK_WIDTH + 1.6;
    for (const { r, ux, uy } of arms) {
      const w = roadWidth(r.kind);
      const c = { x: j.x + ux * reach, y: j.y + uy * reach };
      const step = ROAD_MARKING.zebraStripe + ROAD_MARKING.zebraGap;
      const n = Math.floor((w - 0.6) / step);
      for (let k = 0; k < n; k++) {
        const off = -((n - 1) * step) / 2 + k * step;
        const sc = { x: c.x - uy * off, y: c.y + ux * off };
        zebras.push(quad(sc, ux, uy, ROAD_MARKING.zebraLength / 2, ROAD_MARKING.zebraStripe / 2));
      }
    }
  }
  // dashes (trắng) = vạch mép; yellow = vạch chia 2 chiều
  dashes.push(...edges);
  return { dashes, yellow, zebras };
}
