import { planHanoiMapStreets } from "./hanoi-layout";
import type { HanoiMap, HanoiPoint as Point } from "./hanoi-map";
import {
  HANOI_ROAD_CLOSURES,
  roadClosureClearance,
} from "./hanoi-road-closures";
import { buildRoadGraph } from "./hanoi-road-graph";
import { hanoiCarriagewayWidth, hanoiOneway, roadWidth } from "./hanoi-roads";
import { indexHanoiSurfaceLines } from "./hanoi-street-layout";

const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

function step(a: Point, b: Point) {
  return {
    a,
    b,
    length: Math.hypot(b.x - a.x, b.y - a.y),
    yaw: Math.atan2(b.x - a.x, b.y - a.y),
  };
}

type Step = ReturnType<typeof step>;
type Link = { to: number; turn?: Step };
export type HanoiAmbientTrack = Step & { links: Link[] };

export function planHanoiAmbientPaths(map: HanoiMap) {
  const streets = planHanoiMapStreets(map);
  const clear = roadClosureClearance(HANOI_ROAD_CLOSURES);
  const graph = buildRoadGraph(map.roads, clear);
  const roads = new Map(map.roads.map((road) => [road.id, road]));

  function tracks(walking: boolean) {
    const surface = indexHanoiSurfaceLines(
      walking ? streets.sidewalks : streets.roads,
    );
    const medians = indexHanoiSurfaceLines([
      ...streets.medianCurbs,
      ...streets.medianHedges,
    ]);
    const starts = new Map<number, number[]>();
    const paths: (HanoiAmbientTrack & { from: number; end: number })[] = [];
    graph.adj.forEach((edges, from) => {
      for (const edge of edges) {
        if (edge.roadId === undefined || edge.pedestrian || edge.noVehicles)
          continue;
        const road = roads.get(edge.roadId)!;
        const width = hanoiCarriagewayWidth(road);
        if (
          (!walking && (edge.against || width < 5)) ||
          (walking && edge.against && width < roadWidth(road.kind))
        )
          continue;
        const a = graph.nodes[from]!,
          b = graph.nodes[edge.to]!;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length < 0.1) continue;
        const offset = walking
          ? width / 2 + 0.9
          : width * (hanoiOneway(road) ? 0.19 : 0.25);
        const dx = (b.x - a.x) / length,
          dy = (b.y - a.y) / length;
        const left = { x: a.x - dy * offset, y: a.y + dx * offset };
        const right = { x: b.x - dy * offset, y: b.y + dx * offset };
        const trim = Math.min(0.2, (walking ? 0.25 : width / 3) / length);
        const spans = surface(left, right);
        // Vỉa hè có thể ngắt ở ngã tư. Xe chỉ nhận làn phủ hết đoạn.
        const span = walking
          ? spans.reduce<[number, number] | undefined>(
              (best, next) =>
                !best || next[1] - next[0] > best[1] - best[0] ? next : best,
              undefined,
            )
          : spans.find(([start, end]) => start <= trim && end >= 1 - trim);
        if (!span) continue;
        const start = Math.max(span[0] + 0.001, trim);
        const end = Math.min(span[1] - 0.001, 1 - trim);
        if ((end - start) * length < 0.25) continue;
        const lane = step(lerp(left, right, start), lerp(left, right, end));
        if (
          !walking &&
          (!clear(lane.a, lane.b) || medians(lane.a, lane.b).length)
        )
          continue;
        const outgoing = starts.get(from) ?? [];
        outgoing.push(paths.length);
        starts.set(from, outgoing);
        paths.push({ ...lane, from, end: edge.to, links: [] });
      }
    });

    for (const path of paths) {
      for (const to of starts.get(path.end) ?? []) {
        const next = paths[to]!;
        if (next.end === path.from || Math.cos(next.yaw - path.yaw) < -0.5)
          continue;
        const turn = step(path.b, next.a);
        if (turn.length > (walking ? 2.5 : 14)) continue;
        if (turn.length > 0.001) {
          const [span] = surface(turn.a, turn.b);
          if (!span || span[0] > 1e-6 || span[1] < 1 - 1e-6) continue;
          if (
            !walking &&
            (!clear(turn.a, turn.b) || medians(turn.a, turn.b).length)
          )
            continue;
        }
        path.links.push({ to, turn: turn.length > 0.001 ? turn : undefined });
      }
    }
    return paths;
  }

  const vehicles = tracks(false);
  const walkers = tracks(true);
  // Bỏ nhánh cụt để xe luôn có đường chạy tiếp cùng chiều.
  const incoming = vehicles.map(() => [] as number[]);
  vehicles.forEach(({ links }, from) =>
    links.forEach(({ to }) => incoming[to]!.push(from)),
  );
  const deadEnds = vehicles.flatMap(({ links }, i) =>
    links.length ? [] : [i],
  );
  for (const dead of deadEnds) {
    for (const from of incoming[dead]!) {
      const path = vehicles[from]!;
      path.links = path.links.filter(({ to }) => to !== dead);
      if (!path.links.length) deadEnds.push(from);
    }
  }
  return { vehicles, walkers };
}

export type HanoiAmbientPaths = ReturnType<typeof planHanoiAmbientPaths>;
