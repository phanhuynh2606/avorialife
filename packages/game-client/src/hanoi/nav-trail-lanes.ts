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
