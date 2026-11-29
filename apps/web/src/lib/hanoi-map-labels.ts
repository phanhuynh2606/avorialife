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
};

const ALLEY_VIEW_WIDTH = 330;
const STREET_LABEL_GAP = 120;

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

export function prepareHanoiStreetLabels(roads: HanoiMap["roads"], font: number) {
  return roads
    .flatMap((road) => {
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
      if (length === 0 || size < font * 0.5 || width > length * 0.9001)
        return [];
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
          alley,
          font: size,
          x: (box.left + box.right) / 2,
          y: (box.top + box.bottom) / 2,
          path: "M " + line.map((p) => `${p.x},${p.y}`).join(" L "),
        },
      ];
    })
    .sort((a, b) => Number(a.alley) - Number(b.alley) || b.length - a.length);
}

export function planHanoiStreetLabels(
  candidates: readonly Label[],
  view: HanoiMapLabelBounds,
) {
  const showAlleys = view.right - view.left <= ALLEY_VIEW_WIDTH;
  const labels: Label[] = [];
  for (const c of candidates) {
    if (
      (c.alley && !showAlleys) ||
      c.left < view.left ||
      c.right > view.right ||
      c.top < view.top ||
      c.bottom > view.bottom
    ) continue;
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
  }
  return labels;
}
