import {
  isHanoiAlley,
  type HanoiMap,
  type HanoiPoint,
} from "@avoria/game-config";

export type HanoiMapLabelBounds = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};
type Label = HanoiMapLabelBounds & {
  id: number;
  name: string;
  x: number;
  y: number;
  path: string;
  font: number;
  alley: boolean;
  alternatives?: readonly Label[];
};

const ALLEY_VIEW_WIDTH = 330;
const STREET_LABEL_GAP = 120;
const ROAD_LABEL_RANK: Readonly<Record<string, number>> = {
  primary: 6,
  trunk: 6,
  motorway: 6,
  secondary: 5,
  tertiary: 4,
  residential: 3,
  minor: 3,
  unclassified: 3,
  living_street: 2,
  pedestrian: 2,
  service: 1,
  ngo: 0,
  ngach: 0,
};

function joinStreetLines(a: HanoiPoint[], b: HanoiPoint[]) {
  for (const first of [a, [...a].reverse()]) {
    const end = first.at(-1)!;
    const previous = first.findLast((p) => p.x !== end.x || p.y !== end.y);
    if (!previous) continue;
    for (const second of [b, [...b].reverse()]) {
      const start = second[0]!;
      if (Math.hypot(end.x - start.x, end.y - start.y) >= 0.5) continue;
      const next = second.find((p) => p.x !== start.x || p.y !== start.y);
      if (!next) continue;
      const ax = end.x - previous.x,
        ay = end.y - previous.y;
      const bx = next.x - start.x,
        by = next.y - start.y;
      if (
        (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by)) >=
        0.5 - 1e-10
      )
        return [...first, ...second.slice(1)];
    }
  }
  return null;
}

function mergeStreetSegments(roads: HanoiMap["roads"]) {
  const groups = new Map<string, HanoiMap["roads"]>();
  for (const road of roads) {
    if (!road.name?.trim() || road.line.length < 2) continue;
    const name = road.name.trim();
    const group = groups.get(name) ?? [];
    group.push(road);
    groups.set(name, group);
  }
  const merged: (HanoiMap["roads"][number] & {
    originals: HanoiMap["roads"];
  })[] = [];
  for (const group of groups.values()) {
    const remaining = [...group];
    while (remaining.length) {
      let road = remaining.shift()!;
      const originals = [road];
      for (let i = 0; i < remaining.length; i++) {
        const next = remaining[i]!;
        const line = joinStreetLines(road.line, next.line);
        if (!line) continue;
        road = {
          ...road,
          line,
          kind:
            (ROAD_LABEL_RANK[next.kind] ?? 1) >
            (ROAD_LABEL_RANK[road.kind] ?? 1)
              ? next.kind
              : road.kind,
        };
        remaining.splice(i, 1);
        originals.push(next);
        // Đoạn vừa nối có thể mở đường tới đoạn đã xét trước đó.
        i = -1;
      }
      merged.push({ ...road, originals });
    }
  }
  return merged;
}

function textBounds(
  line: HanoiPoint[],
  start: number,
  end: number,
  size: number,
) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  let walked = 0;
  for (const [i, b] of line.slice(1).entries()) {
    const a = line[i]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > 0 && walked <= end && walked + length >= start) {
      for (const distance of [
        Math.max(start, walked),
        Math.min(end, walked + length),
      ]) {
        const t = (distance - walked) / length;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    walked += length;
  }
  return {
    left: left - size,
    right: right + size,
    top: top - size,
    bottom: bottom + size,
  };
}

function prepareRoadLabel(road: HanoiMap["roads"][number], font: number) {
  const name = road.name?.trim().replace(/^Phố /, "");
  if (!name || name === "Cầu Thê Húc" || road.line.length < 2) return [];
  const alley = isHanoiAlley(road.kind);
  const first = road.line[0]!;
  const last = road.line.at(-1)!;
  const line =
    first.x < last.x || (first.x === last.x && first.y >= last.y)
      ? road.line
      : [...road.line].reverse();
  const length = line.slice(1).reduce((sum, p, i) => {
    const q = line[i]!;
    return sum + Math.hypot(p.x - q.x, p.y - q.y);
  }, 0);
  const size = alley
    ? Math.min(font * 0.78, (length * 0.9) / (name.length * 0.6))
    : font;
  const width = name.length * size * 0.6;
  if (length === 0 || size < font * 0.5 || width > length * 0.9001) return [];
  const box = textBounds(
    line,
    (length - width) / 2,
    (length + width) / 2,
    size,
  );
  return [
    {
      ...box,
      id: road.id,
      name,
      length,
      rank: ROAD_LABEL_RANK[road.kind] ?? 1,
      alley,
      font: size,
      x: (box.left + box.right) / 2,
      y: (box.top + box.bottom) / 2,
      path: "M " + line.map((p) => `${p.x},${p.y}`).join(" L "),
    },
  ];
}

export function prepareHanoiStreetLabels(
  roads: HanoiMap["roads"],
  font: number,
) {
  return mergeStreetSegments(roads)
    .flatMap((road) =>
      prepareRoadLabel(road, font).map((label) => ({
        ...label,
        // Giữ vị trí đoạn gốc khi vừa khung để không dời chữ vào tên địa điểm.
        alternatives:
          road.originals.length > 1
            ? road.originals
                .flatMap((original) => prepareRoadLabel(original, font))
                .sort((a, b) => b.length - a.length)
            : [],
      })),
    )
    .sort((a, b) => b.rank - a.rank || b.length - a.length);
}

export function planHanoiStreetLabels(
  candidates: readonly Label[],
  view: HanoiMapLabelBounds,
) {
  const showAlleys = view.right - view.left <= ALLEY_VIEW_WIDTH;
  const labels: Label[] = [];
  for (const candidate of candidates) {
    for (const c of [...(candidate.alternatives ?? []), candidate]) {
      if (
        (c.alley && !showAlleys) ||
        c.left < view.left ||
        c.right > view.right ||
        c.top < view.top ||
        c.bottom > view.bottom
      )
        continue;
      if (
        labels.some(
          (l) =>
            (l.name === c.name &&
              Math.hypot(l.x - c.x, l.y - c.y) < STREET_LABEL_GAP) ||
            (c.left < l.right &&
              c.right > l.left &&
              c.top < l.bottom &&
              c.bottom > l.top),
        )
      )
        continue;
      labels.push(c);
      break;
    }
  }
  return labels;
}
