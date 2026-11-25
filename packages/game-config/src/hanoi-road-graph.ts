import type { HanoiMap, HanoiPoint as Point } from "./hanoi-map";
import { isPedestrianPath } from "./hanoi-roads";

// lối đi bộ vẫn dùng được (quanh hồ, trong vườn) nhưng tính đắt hơn để chỉ đường ưu tiên bám phố
const FOOTPATH_COST = 3;
// khi đang lái xe: phạt rất mạnh lối đi bộ (hiệu dụng ×120) để xe luôn bám đường nhựa, chỉ rẽ vào lối bộ ở đoạn cuối tới POI trong công viên
const VEHICLE_FOOTPATH_PENALTY = 40;
// đầu đường OSM cách tim đường khác trong khoảng này coi là ngã ba bị hở, nối vào
const SNAP = 2.5;

export interface Edge {
  to: number;
  cost: number;
  pedestrian?: boolean;
  /** cạnh đi ngược chiều phố một chiều: đi bộ được, lái xe thì cấm */
  against?: boolean;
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
  const segs: { a: number; b: number; w: number; pedestrian: boolean; way: 0 | 1 | -1 }[] = [];
  for (const r of roads) {
    const pedestrian = isPedestrianPath(r.kind);
    const w = pedestrian ? FOOTPATH_COST : 1;
    for (let i = 1; i < r.line.length; i++) {
      const a = node(r.line[i - 1]!),
        b = node(r.line[i]!);
      if (a !== b) segs.push({ a, b, w, pedestrian, way: r.oneway ?? 0 });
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
  const link = (a: number, b: number, w: number, pedestrian: boolean, way: 0 | 1 | -1 = 0) => {
    if (!open(nodes[a]!, nodes[b]!)) return;
    const cost = Math.hypot(nodes[a]!.x - nodes[b]!.x, nodes[a]!.y - nodes[b]!.y) * w;
    adj[a]!.push({ to: b, cost, pedestrian, against: way === -1 });
    adj[b]!.push({ to: a, cost, pedestrian, against: way === 1 });
  };
  segs.forEach((s, i) => {
    const cuts = (splits.get(i) ?? []).sort((x, y) => x.t - y.t);
    let prev = s.a;
    for (const { t, n } of cuts) {
      const A = nodes[s.a]!,
        B = nodes[s.b]!;
      const m = node({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t });
      link(prev, m, s.w, s.pedestrian, s.way);
      if (m !== n) link(m, n, s.w, s.pedestrian);
      prev = m;
    }
    link(prev, s.b, s.w, s.pedestrian, s.way);
  });

  /** Điểm gần nhất trên đồ thị mà `reach` cho đi thẳng tới (không có thì lấy điểm gần nhất); kèm 2 đầu cạnh để A* xuất phát giữa cạnh. */
  function nearest(p: Point, reach?: (a: Point, b: Point) => boolean, preferVehicle = false) {
    const found: { d: number; at: Point; a: number; b: number; pedestrian: boolean }[] = [];
    adj.forEach((edges, a) => {
      for (const { to: b, pedestrian } of edges) {
        if (b < a) continue;
        const pr = project(p, nodes[a]!, nodes[b]!);
        found.push({ d: pr.d, at: pr.at, a, b, pedestrian: !!pedestrian });
      }
    });
    found.sort((x, y) => x.d - y.d);
    if (preferVehicle) {
      const road = found.find((f) => !f.pedestrian && (!reach || reach(p, f.at))) ?? found.find((f) => !f.pedestrian);
      if (road) return road;
    }
    return found.find((f) => !reach || reach(p, f.at)) ?? found[0] ?? { d: Infinity, at: p, a: -1, b: -1, pedestrian: false };
  }

  /** Tuyến theo tim đường từ điểm chiếu của `from` tới điểm chiếu của `to` (A*). `driving`: bám đường xe chạy, né lối bộ công viên. */
  function route(from: Point, to: Point, reach?: (a: Point, b: Point) => boolean, driving = false): Point[] {
    const s = nearest(from, reach, driving),
      e = nearest(to, reach, driving);
    if (s.a < 0 || e.a < 0) return [];
    if ((s.a === e.a && s.b === e.b) || (s.a === e.b && s.b === e.a)) return [s.at, e.at];
    const n = nodes.length;
    const g = new Float64Array(n).fill(Infinity);
    const parent = new Int32Array(n).fill(-1);
    const h = (i: number) => Math.hypot(nodes[i]!.x - e.at.x, nodes[i]!.y - e.at.y);
    const open: number[] = [];
    for (const i of [s.a, s.b]) {
      g[i] = Math.hypot(nodes[i]!.x - s.at.x, nodes[i]!.y - s.at.y);
      open.push(i);
    }
    const goal = new Map([e.a, e.b].map((i) => [i, Math.hypot(nodes[i]!.x - e.at.x, nodes[i]!.y - e.at.y)]));
    let end = -1,
      endCost = Infinity;
    while (open.length) {
      // shortcut: hàng đợi quét tuyến tính, ~1k nút đủ nhanh; map lớn hơn thì đổi sang binary heap
      let k = 0;
      for (let i = 1; i < open.length; i++) if (g[open[i]!]! + h(open[i]!) < g[open[k]!]! + h(open[k]!)) k = i;
      const cur = open.splice(k, 1)[0]!;
      if (g[cur]! + h(cur) >= endCost) break;
      const tail = goal.get(cur);
      if (tail !== undefined && g[cur]! + tail < endCost) [end, endCost] = [cur, g[cur]! + tail];
      for (const { to: nb, cost, pedestrian, against } of adj[cur]!) {
        // lái xe không đi ngược chiều phố một chiều (đi bộ thì được)
        if (driving && against) continue;
        const stepCost = driving && pedestrian ? cost * VEHICLE_FOOTPATH_PENALTY : cost;
        if (g[cur]! + stepCost >= g[nb]!) continue;
        g[nb] = g[cur]! + stepCost;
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
