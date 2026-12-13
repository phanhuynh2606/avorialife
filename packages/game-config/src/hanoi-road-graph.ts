import type { HanoiMap, HanoiPoint as Point } from "./hanoi-map";
import { hanoiOneway, isHanoiAlley, isPedestrianPath } from "./hanoi-roads";

// lối đi bộ vẫn dùng được (quanh hồ, trong vườn) nhưng tính đắt hơn để chỉ đường ưu tiên bám phố
const FOOTPATH_COST = 3;
// khi đang lái xe: phạt rất mạnh lối đi bộ (hiệu dụng ×120) để xe luôn bám đường nhựa, chỉ rẽ vào lối bộ ở đoạn cuối tới POI trong công viên
const VEHICLE_FOOTPATH_PENALTY = 40;
// đầu đường OSM cách tim đường khác trong khoảng này coi là ngã ba bị hở, nối vào
const SNAP = 2.5;

export interface Edge {
  to: number;
  cost: number;
  roadId?: number;
  pedestrian?: boolean;
  noVehicles?: boolean;
  /** cạnh đi ngược chiều phố một chiều: đi bộ được, lái xe thì cấm */
  against?: boolean;
}

type SegmentClear = (a: Point, b: Point) => boolean;

// Chỉ thêm đường nối cho chỉ đường. Xe NPC vẫn dùng các tuyến phố gốc.
export function withFountainAccess(roads: HanoiMap["roads"]): HanoiMap["roads"] {
  const east = roads.find((road) => road.trafficIsland);
  const west = roads.find((road) => road.id === 609);
  if (!east?.trafficIsland || !west) return roads;
  const { x, y, radius } = east.trafficIsland;
  const [a, b] = west.line;
  const exit = east.line[2];
  if (!a || !b || !exit || a.y === b.y) return roads;
  const onWest = (z: number) => ({ x: a.x + (b.x - a.x) * (z - a.y) / (b.y - a.y), y: z });
  const junction = onWest(y);
  const north = onWest(y - 18);
  const mid = radius + 3.5;
  const arc = Array.from({ length: 17 }, (_, i) => ({
    x: x - mid * Math.cos(i * Math.PI / 16),
    y: y - mid * Math.sin(i * Math.PI / 16),
  }));
  return [
    ...roads.map((road) => road === west ? { ...west, line: [a, junction, north, ...west.line.slice(1)] } : road),
    { ...east, line: [junction, ...arc.slice(1), { x: x + 14, y: y + 5 }, exit] },
    { ...west, line: [north, { x: x - 12, y: y - 10 }, arc[4]!] },
  ];
}

/** Đồ thị tim đường Hà Nội từ HANOI_MAP.roads: nút = điểm gãy/giao lộ, cạnh = đoạn thẳng giữa chúng.
 *  `open` loại cạnh xuyên vật cản dựng thêm sau OSM (tường sân cổng, cây…). */
export function buildRoadGraph(roads: HanoiMap["roads"], open: (a: Point, b: Point) => boolean = () => true) {
  const nodes: Point[] = [];
  const adj: Edge[][] = [];
  const ids = new Map<string, number>();
  const node = (p: Point) => {
    const key = `${Math.round(p.x * 10)}:${Math.round(p.y * 10)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = nodes.push(p) - 1;
      adj.push([]);
      ids.set(key, id);
    }
    return id;
  };
  // way: 1 = chỉ được lái từ a sang b (phố một chiều), 0 = hai chiều
  const segs: { a: number; b: number; w: number; pedestrian: boolean; noVehicles: boolean; way: 0 | 1 | -1; roadId: number }[] = [];
  for (const r of roads) {
    const pedestrian = isPedestrianPath(r.kind);
    const noVehicles = isHanoiAlley(r.kind);
    const way = hanoiOneway(r);
    const w = pedestrian ? FOOTPATH_COST : 1;
    for (let i = 1; i < r.line.length; i++) {
      const a = node(r.line[i - 1]!),
        b = node(r.line[i]!);
      if (a !== b) segs.push({ a, b, w, pedestrian, noVehicles, way, roadId: r.id });
    }
  }
  const degree = new Map<number, number>();
  for (const s of segs) for (const n of [s.a, s.b]) degree.set(n, (degree.get(n) ?? 0) + 1);

  // ngã ba chữ T: đầu cụt nằm sát giữa một đoạn khác -> cắt đoạn đó tại hình chiếu
  const splits = new Map<number, { t: number; n: number }[]>();
  for (const [n, d] of degree) {
    if (d !== 1) continue;
    const p = nodes[n]!;
    let best = -1,
      bestT = 0,
      bestD = SNAP;
    segs.forEach((s, i) => {
      if (s.a === n || s.b === n) return;
      const pr = project(p, nodes[s.a]!, nodes[s.b]!);
      if (pr.d < bestD) [best, bestT, bestD] = [i, pr.t, pr.d];
    });
    if (best < 0) continue;
    const list = splits.get(best) ?? [];
    list.push({ t: bestT, n });
    splits.set(best, list);
  }
  const link = (a: number, b: number, w: number, pedestrian: boolean, noVehicles: boolean, way: 0 | 1 | -1 = 0, roadId?: number) => {
    if (a === b || !open(nodes[a]!, nodes[b]!)) return;
    const cost = Math.hypot(nodes[a]!.x - nodes[b]!.x, nodes[a]!.y - nodes[b]!.y) * w;
    adj[a]!.push({ to: b, cost, pedestrian, noVehicles, against: way === -1, roadId });
    adj[b]!.push({ to: a, cost, pedestrian, noVehicles, against: way === 1, roadId });
  };
  const alleyNodes = new Set(segs.filter((s) => s.noVehicles).flatMap((s) => [s.a, s.b]));
  segs.forEach((s, i) => {
    const cuts = (splits.get(i) ?? []).sort((x, y) => x.t - y.t);
    let prev = s.a;
    for (const { t, n } of cuts) {
      const A = nodes[s.a]!,
        B = nodes[s.b]!;
      const m = node({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t });
      link(prev, m, s.w, s.pedestrian, s.noVehicles, s.way, s.roadId);
      link(m, n, s.w, s.pedestrian, s.noVehicles || alleyNodes.has(n));
      prev = m;
    }
    link(prev, s.b, s.w, s.pedestrian, s.noVehicles, s.way, s.roadId);
  });

  /** Điểm chiếu gần nhất, kèm hai đầu cạnh để A* có thể bắt đầu giữa phố. */
  function nearest(p: Point, reach?: SegmentClear, preferVehicle = false, maxConnectorDistance?: number, allowed?: SegmentClear) {
    const strict = maxConnectorDistance !== undefined;
    const found: { d: number; t: number; at: Point; a: number; b: number; pedestrian: boolean; forward: boolean; backward: boolean }[] = [];
    adj.forEach((edges, a) => {
      for (const { to: b, pedestrian, noVehicles, against } of edges) {
        if (b <= a) continue;
        if (preferVehicle && (noVehicles || (strict && pedestrian))) continue;
        const from = nodes[a]!, to = nodes[b]!;
        if (strict && (
          p.x < Math.min(from.x, to.x) - maxConnectorDistance || p.x > Math.max(from.x, to.x) + maxConnectorDistance ||
          p.y < Math.min(from.y, to.y) - maxConnectorDistance || p.y > Math.max(from.y, to.y) + maxConnectorDistance
        )) continue;
        const pr = project(p, from, to);
        if (strict && pr.d > maxConnectorDistance) continue;
        if (allowed && (!allowed(from, to) || !allowed(p, pr.at))) continue;
        found.push({
          ...pr, a, b, pedestrian: !!pedestrian, forward: !against,
          backward: !preferVehicle || adj[b]!.some((e) => e.to === a && !e.noVehicles && !e.against),
        });
      }
    });
    found.sort((x, y) => x.d - y.d);
    if (strict) return found.find((f) => !reach || reach(p, f.at));
    if (preferVehicle) {
      const road = found.find((f) => !f.pedestrian && (!reach || reach(p, f.at))) ??
        found.find((f) => !f.pedestrian);
      if (road) return road;
    }
    return found.find((f) => !reach || reach(p, f.at)) ?? found[0] ??
      { d: Infinity, t: 0, at: p, a: -1, b: -1, pedestrian: false, forward: false, backward: false };
  }

  /** Chỉ dẫn trên bản đồ giới hạn đoạn nối và loại hẳn lối đi bộ khi lái xe. */
  function route(from: Point, to: Point, reach?: SegmentClear, driving = false, maxConnectorDistance?: number, allowed?: SegmentClear): Point[] {
    const strict = maxConnectorDistance !== undefined;
    const s = nearest(from, reach, driving, maxConnectorDistance, allowed),
      e = nearest(to, reach, driving, maxConnectorDistance, allowed);
    if (!s || !e || s.a < 0 || e.a < 0) return [];
    if (
      s.a === e.a && s.b === e.b &&
      (!driving || s.t === e.t || (s.t < e.t ? s.forward : s.backward))
    ) return [s.at, e.at];
    const n = nodes.length;
    const g = new Float64Array(n).fill(Infinity);
    const score = new Float64Array(n);
    const parent = new Int32Array(n).fill(-1);
    const h = (i: number) => Math.hypot(nodes[i]!.x - e.at.x, nodes[i]!.y - e.at.y);
    const open: number[] = [];
    const distance = (p: Point, i: number) => Math.hypot(nodes[i]!.x - p.x, nodes[i]!.y - p.y);
    for (const [i, allowed] of [[s.a, s.backward], [s.b, s.forward]] as const) {
      const cost = distance(s.at, i);
      if (driving && !allowed && cost > 1e-7) continue;
      g[i] = cost;
      score[i] = cost + h(i);
      open.push(i);
    }
    const goal = new Map<number, number>();
    for (const [i, allowed] of [[e.a, e.forward], [e.b, e.backward]] as const) {
      const cost = distance(e.at, i);
      if (!driving || allowed || cost <= 1e-7) goal.set(i, cost);
    }
    let end = -1,
      endCost = Infinity;
    while (open.length) {
      // shortcut: hàng đợi quét tuyến tính, ~1k nút đủ nhanh; map lớn hơn thì đổi sang binary heap
      let k = 0;
      for (let i = 1; i < open.length; i++) if (score[open[i]!]! < score[open[k]!]!) k = i;
      const cur = open.splice(k, 1)[0]!;
      if (score[cur]! >= endCost) break;
      const tail = goal.get(cur);
      if (tail !== undefined && g[cur]! + tail < endCost) [end, endCost] = [cur, g[cur]! + tail];
      for (const { to: nb, cost, pedestrian, noVehicles, against } of adj[cur]!) {
        // lái xe không đi ngược chiều phố một chiều (đi bộ thì được)
        if (driving && (against || noVehicles || (strict && pedestrian))) continue;
        if (allowed && !allowed(nodes[cur]!, nodes[nb]!)) continue;
        const stepCost = driving && pedestrian ? cost * VEHICLE_FOOTPATH_PENALTY : cost;
        if (g[cur]! + stepCost >= g[nb]!) continue;
        g[nb] = g[cur]! + stepCost;
        score[nb] = g[nb]! + h(nb);
        parent[nb] = cur;
        if (!open.includes(nb)) open.push(nb);
      }
    }
    if (end < 0) return [];
    const path: Point[] = [e.at];
    for (let i = end; i !== -1; i = parent[i]!) path.push(nodes[i]!);
    path.push(s.at);
    return path.reverse();
  }

  return { nodes, adj, nearest, route };
}

function project(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  const at = { x: a.x + dx * t, y: a.y + dy * t };
  return { t, at, d: Math.hypot(p.x - at.x, p.y - at.y) };
}
