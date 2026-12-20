import {
  HANOI_MAP,
  HANOI_ROAD_GRAPH,
  hanoiNavLaneOffset,
  toHanoiWorld,
  type HanoiPoint,
} from "@avoria/game-config";
import { CubicBezierCurve, Vector2 } from "three/webgpu";

const EDGE_EPSILON = 0.001;
const TURN_STEPS = 8;

/** Tên group gốc của dải mũi tên chỉ đường; gương chiếu hậu ẩn theo tên này khi vẽ. */
export const NAV_TRAIL_NAME = "nav-trail";

const BRAKE_DECEL = 4;
const TURN_WINDOW_M = 6;
const SHARP_TURN_COS = Math.cos(Math.PI / 4);

/**
 * 0 = xanh (chưa cần phanh), 1 = cam (phải giảm tốc ngay).
 * So quãng phanh ước lượng v²/(2·a) với quãng đường còn tới khúc cua: còn gấp đôi quãng phanh thì chưa báo,
 * bằng hoặc ngắn hơn thì báo tối đa, ở giữa nội suy smoothstep. Đi chậm thì quãng phanh rất ngắn nên luôn xanh.
 */
export function brakeWarning(speedMps: number, distanceM: number): number {
  const d = distanceM > 1e-6 ? distanceM : 1e-6;
  const t = Math.min(1, Math.max(0, (speedMps * speedMps) / (BRAKE_DECEL * d) - 1));
  return t * t * (3 - 2 * t);
}

function cumulative(route: readonly HanoiPoint[]) {
  const cum = [0];
  for (let i = 1; i < route.length; i++)
    cum.push(cum[i - 1]! + Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.y - route[i - 1]!.y));
  return cum;
}

/**
 * Quãng đường dọc lộ trình tới các khúc cua gắt (từ 45°). Lộ trình theo lưới 2 m nên gấp khúc:
 * so hướng hai dây cung dài TURN_WINDOW_M trước và sau mỗi đỉnh rồi lấy giữa mỗi đoạn bị đánh dấu.
 */
export function routeTurns(route: readonly HanoiPoint[]): number[] {
  if (route.length < 2) return [];
  const cum = cumulative(route);
  // Đỉnh đầu tiên trước (step âm) hoặc sau `from` cách ít nhất TURN_WINDOW_M
  const reach = (from: number, step: number) => {
    let i = from;
    while (i + step >= 0 && i + step < route.length && Math.abs(cum[i + step]! - cum[from]!) < TURN_WINDOW_M)
      i += step;
    return i;
  };
  const heading = (a: number, b: number) => {
    const dx = route[b]!.x - route[a]!.x,
      dy = route[b]!.y - route[a]!.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: dx / length, y: dy / length };
  };
  const turns: number[] = [];
  let mark = -1;
  for (let k = 0; k < route.length; k++) {
    const back = reach(k, -1),
      ahead = reach(k, 1);
    const before = heading(back, k),
      after = heading(k, ahead);
    // Hai dây cung đủ dài mới tin; đầu và cuối lộ trình không có gì để so.
    const sharp =
      cum[k]! - cum[back]! >= TURN_WINDOW_M / 2 &&
      cum[ahead]! - cum[k]! >= TURN_WINDOW_M / 2 &&
      before.x * after.x + before.y * after.y < SHARP_TURN_COS;
    if (sharp) {
      if (mark < 0) mark = k;
    } else if (mark >= 0) {
      turns.push(cum[(mark + k - 1) >> 1]!);
      mark = -1;
    }
  }
  if (mark >= 0) turns.push(cum[(mark + route.length - 1) >> 1]!);
  return turns;
}

/** Quãng đường dọc lộ trình từ điểm gần `at` nhất tới khúc cua gắt kế tiếp; không có khúc cua thì tới đích. */
export function distanceToNextTurn(
  route: readonly HanoiPoint[],
  at: HanoiPoint,
  turns: readonly number[] = routeTurns(route),
): number {
  if (route.length < 2) return 0;
  const cum = cumulative(route);
  let k = 0,
    best = Infinity;
  for (const [i, p] of route.entries()) {
    const d = (p.x - at.x) ** 2 + (p.y - at.y) ** 2;
    if (d < best) {
      best = d;
      k = i;
    }
  }
  return (turns.find((t) => t > cum[k]!) ?? cum.at(-1)!) - cum[k]!;
}

function direction(a: HanoiPoint, b: HanoiPoint) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return { ux: (b.x - a.x) / length, uy: (b.y - a.y) / length, length };
}

function buildRoadEdges() {
  const { nodes, adj } = HANOI_ROAD_GRAPH;
  const roads = new Map(HANOI_MAP.roads.map((road) => [road.id, road]));
  return adj.flatMap((edges, from) =>
    edges.flatMap(({ to, roadId }) => {
      const road = roadId === undefined ? undefined : roads.get(roadId);
      if (!road || to <= from) return [];
      const a = toHanoiWorld(nodes[from]!);
      const b = toHanoiWorld(nodes[to]!);
      return [{ a, ...direction(a, b), offset: hanoiNavLaneOffset(road) }];
    }),
  );
}

type RoadEdge = ReturnType<typeof buildRoadEdges>[number];
let roadEdges: RoadEdge[] | undefined;

function roadEdgeOffset(a: HanoiPoint, b: HanoiPoint) {
  const contains = (p: HanoiPoint, edge: RoadEdge) => {
    const x = p.x - edge.a.x,
      y = p.y - edge.a.y;
    const along = x * edge.ux + y * edge.uy;
    return (
      along >= -EDGE_EPSILON &&
      along <= edge.length + EDGE_EPSILON &&
      Math.abs(x * edge.uy - y * edge.ux) <= EDGE_EPSILON
    );
  };
  // Chỉ nhận cạnh chứa cả hai đầu để đoạn nối từ lề ra tim đường giữ nguyên.
  return (
    (roadEdges ??= buildRoadEdges()).find(
      (edge) => contains(a, edge) && contains(b, edge),
    )?.offset ?? 0
  );
}

/** Tạo đường riêng cho mũi tên. Trong XZ, hướng phải của (+x, +z) là (-z, +x). */
export function offsetNavTrail(
  route: readonly HanoiPoint[],
  driving: boolean,
  offsetAt = roadEdgeOffset,
): readonly HanoiPoint[] {
  if (!driving || route.length < 2) return route;
  const points = route.filter(
    (p, i) => i === 0 || p.x !== route[i - 1]!.x || p.y !== route[i - 1]!.y,
  );
  const segments = points.slice(1).map((b, i) => {
    const a = points[i]!;
    const { ux, uy, length } = direction(a, b);
    const offset = offsetAt(a, b);
    const shift = (p: HanoiPoint) =>
      new Vector2(p.x - uy * offset, p.y + ux * offset);
    return {
      a: shift(a),
      b: shift(b),
      tangent: new Vector2(ux, uy),
      length,
      offset,
    };
  });
  if (!segments.some(({ offset }) => offset > 0)) return route;

  const result: HanoiPoint[] = [segments[0]!.a];
  for (let i = 0; i < segments.length - 1; i++) {
    const current = segments[i]!,
      next = segments[i + 1]!;
    if (current.b.distanceToSquared(next.a) <= EDGE_EPSILON ** 2) {
      result.push(current.b);
      continue;
    }
    // Chừa tối đa nửa mỗi đoạn để hai cung ở hai đầu đoạn ngắn không chồng lên nhau.
    const span = 2 * Math.max(current.offset, next.offset);
    const before = current.offset ? Math.min(span, current.length / 2) : 0;
    const after = next.offset ? Math.min(span, next.length / 2) : 0;
    const entry = current.b.clone().addScaledVector(current.tangent, -before);
    const exit = next.a.clone().addScaledVector(next.tangent, after);
    const curve = new CubicBezierCurve(
      entry,
      entry.clone().addScaledVector(current.tangent, before / 2),
      exit.clone().addScaledVector(next.tangent, -after / 2),
      exit,
    );
    result.push(...curve.getPoints(TURN_STEPS));
  }
  result.push(segments.at(-1)!.b);
  return result;
}
