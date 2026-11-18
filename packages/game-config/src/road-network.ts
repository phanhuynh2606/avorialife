import type { Point, Rect } from "./world";

export interface CityRoad {
  from: Point;
  to: Point;
  width: number;
  sidewalk: number;
  markedCenter?: boolean;
}

/** Compile the current orthogonal city layout; sloped roads need a polygon surface. */
export function buildRoadNetwork(
  cityId: string,
  roads: readonly CityRoad[],
  crosswalks: readonly Rect[],
) {
  const corridors = roads.map((road) => {
    const { from, to, width, sidewalk } = road;
    const horizontal = from.y === to.y;
    const bounds = {
      x: Math.min(from.x, to.x) - (horizontal ? 0 : width / 2),
      y: Math.min(from.y, to.y) - (horizontal ? width / 2 : 0),
      w: Math.abs(to.x - from.x) + (horizontal ? 0 : width),
      h: Math.abs(to.y - from.y) + (horizontal ? width : 0),
    };
    const sidewalkBounds: Rect = {
      x: bounds.x - sidewalk,
      y: bounds.y - sidewalk,
      w: bounds.w + sidewalk * 2,
      h: bounds.h + sidewalk * 2,
    };
    return { ...road, horizontal, bounds, sidewalkBounds };
  });

  const pointId = ({ x, y }: Point) => `${x}:${y}`;
  const nodes = new Map<string, { id: string; at: Point }>();
  const extraPoints = corridors.map(({ from, to }) => [from, to]);
  for (let i = 0; i < corridors.length; i++) {
    const a = corridors[i]!;
    for (let j = i + 1; j < corridors.length; j++) {
      const b = corridors[j]!;
      if (a.horizontal === b.horizontal) continue;
      const h = a.horizontal ? a : b;
      const v = a.horizontal ? b : a;
      // A side street's asphalt can end at the curb; its graph continues to the junction.
      const x = v.from.x;
      const y = h.from.y;
      if (
        x < h.bounds.x - v.width / 2 ||
        x > h.bounds.x + h.bounds.w + v.width / 2 ||
        y < v.bounds.y - h.width / 2 ||
        y > v.bounds.y + v.bounds.h + h.width / 2
      )
        continue;
      const junction = { x, y };
      extraPoints[i]!.push(junction);
      extraPoints[j]!.push(junction);
    }
  }

  const segments = corridors.flatMap((road, corridor) => {
    const along = road.horizontal ? "x" : "y";
    const points = [
      ...new Map(extraPoints[corridor]!.map((p) => [pointId(p), p])).values(),
    ].sort((a, b) => a[along] - b[along]);
    for (const at of points) {
      const id = pointId(at);
      nodes.set(id, { id, at });
    }
    return points.slice(1).map((to, i) => ({
      from: pointId(points[i]!),
      to: pointId(to),
      corridor,
      length: to[along] - points[i]![along],
    }));
  });
  return {
    cityId,
    corridors,
    nodes: [...nodes.values()],
    segments,
    crosswalks,
  };
}
