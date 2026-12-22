import { createHanoiMapWalk, planHanoiMapStreets } from "./hanoi-layout";
import type { HanoiMap, HanoiPoint as Point } from "./hanoi-map";
import {
  HANOI_ROAD_CLOSURES,
  roadClosureClearance,
} from "./hanoi-road-closures";
import { HANOI_SIGNALS } from "./hanoi-signals";
import { toHanoiWorld } from "./hanoi-world";
import { buildRoadGraph } from "./hanoi-road-graph";
import { hanoiCarriagewayWidth, hanoiOneway, roadWidth } from "./hanoi-roads";
import {
  indexHanoiSurfaceLines,
  planRoadMarkings,
} from "./hanoi-street-layout";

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

type Step = ReturnType<typeof step> & {
  crossing?: boolean;
  signal?: { axis: number; offset: number };
};

// Include short connectors between trimmed lanes. This runs once in the geometry worker.
function indexStopLine(leg: Step) {
  const start = toHanoiWorld(leg.a);
  const dx = leg.b.x - leg.a.x,
    dy = leg.b.y - leg.a.y;
  for (const line of HANOI_SIGNALS) {
    const x = start.x - line.x,
      y = start.y - line.y;
    const before = x * line.ux + y * line.uy;
    const approach = -(dx * line.ux + dy * line.uy);
    if (before < 0 || before >= approach) continue;
    const t = before / approach;
    if (
      Math.abs((x + dx * t) * line.uy - (y + dy * t) * line.ux) <=
      line.halfWidth
    ) {
      leg.signal = { axis: line.axis, offset: t * leg.length };
      return;
    }
  }
}
type Link = { to: number; turn?: Step };
export type HanoiAmbientTrack = Step & {
  links: Link[];
  end?: number;
  reverse?: number;
};

export function planHanoiAmbientPaths(map: HanoiMap) {
  const streets = planHanoiMapStreets(map);
  const clear = roadClosureClearance(HANOI_ROAD_CLOSURES);
  const graph = buildRoadGraph(map.roads, clear);
  const roads = new Map(map.roads.map((road) => [road.id, road]));

  const walk = createHanoiMapWalk(map);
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
        let lane = step(lerp(left, right, start), lerp(left, right, end));
        // Reuse the same obstacle map as the player. Try a parallel strip
        // first, then keep the longest unobstructed portion of the sidewalk.
        if (walking && !walk.clear(lane.a, lane.b)) {
          let best: Step | undefined;
          for (const shift of [0, -0.5, 0.6]) {
            const move = (p: Point) => ({
              x: p.x - dy * shift,
              y: p.y + dx * shift,
            });
            const a = move(lane.a),
              b = move(lane.b);
            const samples = Math.ceil(lane.length / 0.18);
            let first = 0;
            for (let i = 0; i <= samples; i++) {
              const free = walk.walkable(lerp(a, b, i / samples));
              if (free && i < samples) continue;
              const last = free ? i : i - 1;
              if (
                last > first &&
                ((last - first) * lane.length) / samples >
                  (best?.length ?? 0.25)
              ) {
                const candidate = step(
                  lerp(a, b, first / samples),
                  lerp(a, b, last / samples),
                );
                const [span] = surface(candidate.a, candidate.b);
                if (
                  span &&
                  span[0] <= 1e-6 &&
                  span[1] >= 1 - 1e-6 &&
                  walk.clear(candidate.a, candidate.b)
                )
                  best = candidate;
              }
              first = i + 1;
            }
            if (best && best.length >= lane.length - 0.01) break;
          }
          if (!best) continue;
          lane = best;
        }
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
          // Offset lanes can overlap on very short edges. A connector
          // reversing into either lane makes the vehicle face its followers.
          if (
            !walking &&
            (Math.cos(path.yaw - turn.yaw) < 0 ||
              Math.cos(next.yaw - turn.yaw) < 0)
          )
            continue;
          if (walking && !walk.clear(turn.a, turn.b)) continue;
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
  // Split the two sidewalks at the actual painted crossing. Keep straight
  // exits as well, so walkers choose at the curb, never halfway across.
  function landing(p: Point) {
    let best: { index: number; point: Point; distance: number } | undefined;
    walkers.forEach(({ a, b, length }, index) => {
      const t =
        ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) /
        (length * length);
      if (t * length < 0.4 || (1 - t) * length < 0.4) return;
      const point = lerp(a, b, t);
      const distance = Math.hypot(p.x - point.x, p.y - point.y);
      if (distance < (best?.distance ?? 1.1)) best = { index, point, distance };
    });
    return best;
  }
  function split(index: number, point: Point) {
    const lane = walkers[index]!;
    const to = walkers.push({ ...lane, ...step(point, lane.b) }) - 1;
    Object.assign(lane, step(lane.a, point), { links: [{ to }] });
    return to;
  }
  planRoadMarkings(map.roads, (a, b) => {
    const left = landing(a),
      right = landing(b);
    if (
      !left ||
      !right ||
      left.index === right.index ||
      !walk.clear(left.point, right.point) ||
      !clear(left.point, right.point)
    )
      return;
    const l = split(left.index, left.point),
      r = split(right.index, right.point);
    walkers[left.index]!.links.push({
      to: r,
      turn: { ...step(left.point, right.point), crossing: true },
    });
    walkers[right.index]!.links.push({
      to: l,
      turn: { ...step(right.point, left.point), crossing: true },
    });
  });
  // A pedestrian can retrace a sidewalk and continue at the previous fork.
  // Reverse links use the same checked geometry in the opposite direction.
  const reverse = walkers.length;
  for (let i = 0; i < reverse; i++) {
    const lane = walkers[i]!;
    walkers.push({
      ...step(lane.b, lane.a),
      from: lane.end,
      end: lane.from,
      links: [],
    });
  }
  for (let i = 0; i < reverse; i++) {
    for (const { turn, to } of walkers[i]!.links) {
      walkers[to + reverse]!.links.push({
        to: i + reverse,
        turn: turn
          ? { ...step(turn.b, turn.a), crossing: turn.crossing }
          : undefined,
      });
    }
  }
  for (let i = 0; i < walkers.length; i++) {
    const lane = walkers[i]!;
    lane.reverse = (i + reverse) % walkers.length;
    if (!lane.links.length) lane.links.push({ to: lane.reverse });
  }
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
  for (const lane of vehicles) {
    indexStopLine(lane);
    for (const link of lane.links) if (link.turn) indexStopLine(link.turn);
  }
  return { vehicles, walkers };
}

export type HanoiAmbientPaths = ReturnType<typeof planHanoiAmbientPaths>;
