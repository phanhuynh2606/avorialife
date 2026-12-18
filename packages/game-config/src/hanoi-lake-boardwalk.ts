import { bridgeCoordinates, THE_HUC } from "./hanoi-bridge";
import { HANOI_MAP } from "./hanoi-map";
import type { createHanoiWalk, Point, Polygon } from "./hanoi-walk";

export const LAKE_BOARDWALK_TOP = 0.67;
const INSET = 3.3;
const HALF_WIDTH = 1.85;
const CELL_SIZE = 12;
const RAIL_WIDTH = 0.11;
const LANDING_HALF_WIDTH = 8.6;
const LANDING_TOP = 0.075;
const BRIDGE_LANDING = { x: 215.1, y: THE_HUC.viewpoint.y };
export const LAKE_BOARDWALK_DOCKS = {
  west: { shore: { x: 50.9772116295, y: -33.4395277335 }, yaw: 260 * Math.PI / 180 },
  east: { shore: { x: 263.6532354265, y: -34.9992754175 }, yaw: 82 * Math.PI / 180 },
};
const DOCK_SETBACK = 6.14;
const { shore: westShore, yaw: westYaw } = LAKE_BOARDWALK_DOCKS.west;
const shorePoint = (depth: number, across = 0) => ({
  x: westShore.x - Math.sin(westYaw) * depth + Math.cos(westYaw) * across,
  y: westShore.y - Math.cos(westYaw) * depth - Math.sin(westYaw) * across,
});
export const LAKE_BOARDWALK_GATE = shorePoint(INSET);
export const LAKE_BOARDWALK_APPROACH = shorePoint(-2);
const ENTRY_START = -1.65;
const ENTRY_END = 1.92;
const ENTRY_HALF_WIDTH = 1.16;
function entryHeight(depth: number) {
  return 0.075 + (LAKE_BOARDWALK_TOP - 0.075) * (depth - ENTRY_START) / (ENTRY_END - ENTRY_START);
}
export const LAKE_BOARDWALK_ENTRY = [ENTRY_START, 0.75, ENTRY_END].slice(1).map((end, i) => {
  const start = i === 0 ? ENTRY_START : 0.75;
  return {
    edge: [shorePoint(start, ENTRY_HALF_WIDTH), shorePoint(end, ENTRY_HALF_WIDTH),
      shorePoint(end, -ENTRY_HALF_WIDTH), shorePoint(start, -ENTRY_HALF_WIDTH)] as const,
    heights: [entryHeight(start), entryHeight(end), entryHeight(end), entryHeight(start)],
    outerRail: i > 0,
    innerRail: i > 0,
    stone: false,
  };
});

export function lakeDockFront({ shore, yaw }: (typeof LAKE_BOARDWALK_DOCKS)[keyof typeof LAKE_BOARDWALK_DOCKS]) {
  return { x: shore.x - Math.sin(yaw) * DOCK_SETBACK, y: shore.y - Math.cos(yaw) * DOCK_SETBACK };
}

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

function landApproach(point: Point) {
  return point.x > 190 && Math.abs(point.y - BRIDGE_LANDING.y) < 12;
}

function deckHeight(point: Point) {
  if (!landApproach(point)) return LAKE_BOARDWALK_TOP;
  // Meet the existing stone landing east of the bridge rather than crossing the red railings.
  const across = Math.abs(bridgeCoordinates(point).across);
  return LANDING_TOP + (LAKE_BOARDWALK_TOP - LANDING_TOP) * clamp((across - LANDING_HALF_WIDTH) / 3.4);
}

function bankPoint(point: Point) {
  if (landApproach(point)) {
    const distance = Math.abs(point.y - BRIDGE_LANDING.y);
    const t = clamp((12 - distance) / 9);
    return { x: point.x + (BRIDGE_LANDING.x - point.x) * t * t * (3 - 2 * t), y: point.y };
  }
  // Curve around the existing pier at the Bến Tàu footprint.
  if (point.x < 90) {
    const t = clamp((16 - Math.abs(point.y - 61.9)) / 11);
    return { x: point.x + Math.max(0, 65.9 - point.x) * t * t * (3 - 2 * t), y: point.y };
  }
  return point;
}

function direction(a: Point, b: Point) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
}

function interpolate(a: Point, b: Point, t: number) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function insetRing(ring: readonly Point[], inset: number) {
  return ring.map((p, i) => {
    const a = direction(ring[(i + ring.length - 1) % ring.length]!, p);
    const b = direction(p, ring[(i + 1) % ring.length]!);
    const miter = Math.max(0.72, 1 + a.x * b.x + a.y * b.y);
    return { x: p.x + (a.y + b.y) * inset / miter, y: p.y - (a.x + b.x) * inset / miter };
  });
}

// The mapped outer shoreline is clockwise. Inner island shorelines are excluded.
const shore = HANOI_MAP.water[0]!.outline.slice(0, -1);
const center = insetRing(shore, INSET);
const shorelineSamples = center.flatMap((a, i) => {
  const b = center[(i + 1) % center.length]!;
  const count = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2.3));
  return Array.from({ length: count }, (_, n) => bankPoint(interpolate(a, b, n / count)));
});
function roundCorners(points: readonly Point[], weight: number) {
  return points.map((sample, i) => {
    const a = points[(i + points.length - 1) % points.length]!;
    const b = points[(i + 1) % points.length]!;
    return interpolate(sample, interpolate(a, b, 0.5), weight);
  });
}
const samples = roundCorners(roundCorners(shorelineSamples, 0.4), 0.32);
const outside = insetRing(samples, -HALF_WIDTH);
const inside = insetRing(samples, HALF_WIDTH);

function bridgePlaza(point: Point) {
  return point.x > BRIDGE_LANDING.x - 6 &&
    Math.abs(bridgeCoordinates(point).across) < LANDING_HALF_WIDTH;
}

function entranceGap(point: Point) {
  const dx = point.x - westShore.x, dy = point.y - westShore.y;
  return Math.abs(dx * Math.cos(westYaw) - dy * Math.sin(westYaw)) < 1.5 &&
    Math.hypot(dx, dy) < 4;
}

function branchGap(point: Point) {
  return Object.values(LAKE_BOARDWALK_DOCKS).some(({ shore, yaw }) => {
    const dx = point.x - shore.x, dy = point.y - shore.y;
    return Math.abs(dx * Math.cos(yaw) - dy * Math.sin(yaw)) < 1.5 &&
      Math.abs(dx * Math.sin(yaw) + dy * Math.cos(yaw)) < 6.5;
  });
}

export const LAKE_BOARDWALK_PANELS = samples.map((mid, i) => {
  const next = (i + 1) % samples.length;
  const edge = [outside[i]!, outside[next]!, inside[next]!, inside[i]!] as const;
  const center = interpolate(mid, samples[next]!, 0.5);
  const innerMid = interpolate(edge[3], edge[2], 0.5);
  return {
    center,
    edge,
    heights: edge.map(deckHeight),
    stone: bridgePlaza(center) && center.x >= BRIDGE_LANDING.x - 4,
    outerRail: !bridgePlaza(edge[0]) && !bridgePlaza(edge[1]) &&
      !entranceGap(interpolate(edge[0], edge[1], 0.5)),
    innerRail: !bridgePlaza(edge[2]) && !bridgePlaza(edge[3]) && !branchGap(innerMid),
  };
});

export const LAKE_BOARDWALK_RAILS: Polygon[] = [...LAKE_BOARDWALK_PANELS, ...LAKE_BOARDWALK_ENTRY].flatMap(({ edge, outerRail, innerRail }, i) => {
  const pairs = [
    ...(outerRail ? [[edge[0], edge[1]] as const] : []),
    ...(innerRail ? [[edge[3], edge[2]] as const] : []),
  ];
  return pairs.map(([a, b], j) => {
    const d = direction(a, b);
    const nx = -d.y * RAIL_WIDTH, ny = d.x * RAIL_WIDTH;
    const p = { x: a.x + nx, y: a.y + ny };
    return { id: -280000 - i * 2 - j, outline: [
      p, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }, p,
    ] };
  });
});

const key = (x: number, y: number) => `${x}:${y}`;
function indexPanels() {
  const panelsByCell = new Map<string, Array<(typeof LAKE_BOARDWALK_PANELS)[number]>>();
  for (const panel of LAKE_BOARDWALK_PANELS) {
    const { edge } = panel;
    const xs = edge.map((p) => Math.floor(p.x / CELL_SIZE));
    const ys = edge.map((p) => Math.floor(p.y / CELL_SIZE));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
        const cell = key(x, y);
        const panels = panelsByCell.get(cell) ?? [];
        panels.push(panel);
        panelsByCell.set(cell, panels);
      }
    }
  }
  return panelsByCell;
}

let panelIndex: ReturnType<typeof indexPanels> | undefined;

export function lakeBoardwalkHeight(point: Point): number | undefined {
  const dx = point.x - westShore.x, dy = point.y - westShore.y;
  const depth = -dx * Math.sin(westYaw) - dy * Math.cos(westYaw);
  if (depth >= ENTRY_START && depth <= ENTRY_END &&
      Math.abs(dx * Math.cos(westYaw) - dy * Math.sin(westYaw)) <= ENTRY_HALF_WIDTH)
    return entryHeight(depth);
  const cell = (panelIndex ??= indexPanels()).get(key(Math.floor(point.x / CELL_SIZE), Math.floor(point.y / CELL_SIZE)));
  if (!cell) return undefined;
  for (const { edge, stone } of cell) {
    if (stone) continue;
    let inside = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const a = edge[i]!, b = edge[j]!;
      if ((a.y > point.y) !== (b.y > point.y) &&
        point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    if (inside) return deckHeight(point);
  }
  return undefined;
}

export function routeLakeBoardwalk(
  from: Point,
  to: Point,
  walk: Pick<ReturnType<typeof createHanoiWalk>, "clear" | "route">,
  onDeck: (point: Point) => boolean,
  dockLink: (point: Point) => Point[],
): Point[] {
  if (!onDeck(from) && !onDeck(to)) return [];
  const panels = LAKE_BOARDWALK_PANELS;
  function connect(point: Point): { index: number; points: Point[] } | undefined {
    const points = [point];
    if (!onDeck(point)) {
      const road = walk.route(point, LAKE_BOARDWALK_APPROACH);
      if (!road.length || !walk.clear(LAKE_BOARDWALK_APPROACH, LAKE_BOARDWALK_GATE)) return undefined;
      points.splice(0, 1, ...road, LAKE_BOARDWALK_GATE);
    }
    function nearestCenter(start: Point) {
      let index = -1, distance = 5.5;
      panels.forEach(({ center }, i) => {
        const d = Math.hypot(start.x - center.x, start.y - center.y);
        if (d < distance && walk.clear(start, center)) {
          index = i;
          distance = d;
        }
      });
      return index;
    }
    let index = nearestCenter(points.at(-1)!);
    if (index < 0) {
      for (const p of dockLink(point)) {
        const last = points.at(-1)!;
        if (walk.clear(last, p)) points.push(p);
        else {
          const local = walk.route(last, p, undefined, 8);
          if (local.length < 2) return undefined;
          points.push(...local.slice(1));
        }
      }
      index = nearestCenter(points.at(-1)!);
    }
    return index >= 0 ? { index, points } : undefined;
  }
  const start = connect(from), end = connect(to);
  if (!start || !end) return [];
  const count = panels.length;
  const clockwise = (end.index - start.index + count) % count;
  const step = clockwise <= count / 2 ? 1 : -1;
  const steps = step > 0 ? clockwise : count - clockwise;
  const path = [...start.points, panels[start.index]!.center];
  for (let i = 1; i <= steps; i++) {
    const point = panels[(start.index + i * step + count) % count]!.center;
    const last = path.at(-1)!;
    const previous = path.at(-2);
    if (i > 1 && previous && Math.hypot(point.x - previous.x, point.y - previous.y) <= 18 &&
        walk.clear(previous, point)) path[path.length - 1] = point;
    else if (walk.clear(last, point)) path.push(point);
    else return [];
  }
  return [...path, ...end.points.reverse()];
}

