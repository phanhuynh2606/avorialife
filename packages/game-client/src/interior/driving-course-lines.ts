import type { Point } from "@avoria/game-config";
type Edge = (from: Point, to: Point) => void;
function arc(
  edge: Edge,
  x: number,
  y: number,
  r: number | ((t: number) => number),
  start: number,
  end: number,
  open?: (p: Point) => boolean,
) {
  const point = (i: number) => {
    const radius = typeof r === "number" ? r : r((i - start) / (end - start));
    return { x: x + radius * Math.cos(i), y: y + radius * Math.sin(i) };
  };
  const steps = Math.ceil((end - start) * 12);
  for (let i = 0; i < steps; i++) {
    const a = start + ((end - start) * i) / steps;
    const b = start + ((end - start) * (i + 1)) / steps;
    if (!open?.(point((a + b) / 2))) edge(point(a), point(b));
  }
}

export function paintBike(edge: Edge) {
  for (const x of [112, 121]) {
    arc(edge, x, 48, 3.75, 0, 2 * Math.PI);
    arc(
      edge,
      x,
      48,
      5.25,
      0,
      2 * Math.PI,
      (p) =>
        Math.abs(p.x - 116.5) < 0.84 ||
        (x === 112 && p.y < 45 && p.x > 111 && p.x < 114) ||
        (x === 121 && p.y > 51 && p.x > 118 && p.x < 121),
    );
  }
  for (const side of [-1, 1]) {
    edge(
      { x: 110 + side * 0.6, y: 41 - side * 0.6 },
      { x: 112.5 + side * 0.6, y: 43.5 - side * 0.6 },
    );
    edge({ x: 120, y: 54.5 + side * 0.75 }, { x: 128, y: 56 + side * 0.6 });
    for (const [y, width, end] of [
      [56, 0.6, 146],
      [65, 1.5, 146],
      [74, 0.75, 143],
    ] as const)
      edge({ x: 128, y: y + side * width }, { x: end, y: y + side * width });
    arc(
      edge,
      146,
      60.5,
      (t) => 4.5 + side * (0.6 + 0.9 * t),
      -Math.PI / 2,
      Math.PI / 2,
    );
    arc(
      edge,
      128,
      69.5,
      (t) => 4.5 + side * (0.75 + 0.75 * t),
      Math.PI / 2,
      1.5 * Math.PI,
    );
  }
}
export function paintCar(edge: Edge) {
  const line = (...path: [number, number][]) =>
    path
      .slice(1)
      .forEach(([x, y], i) =>
        edge({ x: path[i]![0], y: path[i]![1] }, { x, y }),
      );
  for (const side of [-1, 1]) {
    const w = side * 1.75;
    line([187, 98 + w], [206, 98 + w]);
    line(
      [246, 98 + w],
      [251 + w * 0.4, 98 + w],
      [259 + w, 90 + w * 0.4],
      [259 + w, 78 - w],
      [248, 78 - w],
    );
    const v = side * 2.2;
    line(
      [248, 78 - v],
      [238 + v, 78 - v],
      [238 + v, 67 - v],
      [218 + v, 67 - v],
      [218 + v, 60],
    );
    line([218 + v, 52], [218 + v, 45]);
    arc(edge, 223, 45, 5 - v, Math.PI, 2 * Math.PI);
    arc(edge, 233, 45, 5 + v, 0, Math.PI);
    line([238 + v, 45], [238 + v, 30 - v], [226, 30 - v]);
    line(
      [222, 30 - v],
      [202 + v, 30 - v],
      [202 + v, 14 + v],
      [182 + v, 14 + v],
      [182 + v, 31],
    );
    line([182 + w, 31], [182 + w, 74]);
  }
  line([221, 32.2], [227, 32.2]);
  line([180.25, 74], [177.75, 76.7], [177.75, 82.7], [180.25, 83]);
  line([183.75, 74], [183.75, 91]);
  line([180.25, 83], [180.25, 91]);
}
