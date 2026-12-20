import {
  DRIVING_B_RAMP,
  drivingRampHeight,
  type Point,
} from "@avoria/game-config";
import type { DrivingGroundPart } from "./DrivingGroundBatch";

type Edge = (from: Point, to: Point) => void;
function arc(
  edge: Edge,
  x: number,
  y: number,
  r: number | ((t: number) => number),
  start: number,
  end: number,
  open?: (p: Point) => boolean,
  steps = Math.ceil((end - start) * 12),
) {
  const point = (i: number) => {
    const radius = typeof r === "number" ? r : r((i - start) / (end - start));
    return { x: x + radius * Math.cos(i), y: y + radius * Math.sin(i) };
  };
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
function polyline(edge: Edge) {
  return (...path: [number, number][]) =>
    path
      .slice(1)
      .forEach(([x, y], i) =>
        edge({ x: path[i]![0], y: path[i]![1] }, { x, y }),
      );
}

export function paintCar(edge: Edge) {
  const line = polyline(edge);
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

const BLOCK_LENGTH = 1.25;

export function curbBlocks(parts: DrivingGroundPart[], ramp = false): Edge {
  let stripe = 0;
  return (from, to) => {
    const dx = to.x - from.x;
    const dz = to.y - from.y;
    const length = Math.hypot(dx, dz);
    if (length < 0.01) return;
    const count = Math.ceil(length / BLOCK_LENGTH);
    const rise = ramp
      ? drivingRampHeight(to.x, DRIVING_B_RAMP.y) -
        drivingRampHeight(from.x, DRIVING_B_RAMP.y)
      : 0;
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count;
      const x = from.x + t * dx;
      parts.push({
        at: [
          x,
          0.08 + (ramp ? drivingRampHeight(x, DRIVING_B_RAMP.y) : 0),
          from.y + t * dz,
        ],
        size: [0.22, 0.16, Math.hypot(length, rise) / count + 0.018],
        yaw: Math.atan2(dx, dz),
        pitch: -Math.atan2(rise, length),
        color: stripe++ % 2 === 0 ? "#af3630" : "#eee9da",
      });
    }
  };
}

// Outer asphalt edges of the QCVN course. Leave the pickup, return and crossing arms open.
export function paintCarCurbs(parts: DrivingGroundPart[]) {
  const edge = curbBlocks(parts);
  const line = polyline(edge);
  const bend = (x: number, y: number, r: number, start: number, end: number) =>
    arc(
      edge,
      x,
      y,
      r,
      start,
      end,
      undefined,
      Math.ceil(((end - start) * r) / BLOCK_LENGTH),
    );
  const pi = Math.PI;
  line([189, 100.4], [206, 100.4]);
  line([187, 95.6], [206, 95.6]);
  const ramp = curbBlocks(parts, true);
  for (const y of [95.7, 100.3]) {
    const { x, length, climb } = DRIVING_B_RAMP;
    const left = x - length / 2,
      right = x + length / 2;
    ramp({ x: left, y }, { x: left + climb, y });
    ramp({ x: left + climb, y }, { x: right - climb, y });
    ramp({ x: right - climb, y }, { x: right, y });
  }
  line(
    [246, 100.4],
    [252, 100.4],
    [261.4, 91],
    [261.4, 75.6],
    [240.4, 75.6],
    [240.4, 64.6],
    [221.55, 64.6],
    [221.55, 59.55],
    [228, 59.55],
  );
  line(
    [246, 95.6],
    [250, 95.6],
    [256.6, 89],
    [256.6, 80.4],
    [235.6, 80.4],
    [235.6, 69.4],
    [218, 69.4],
    [214.45, 67],
    [214.45, 59.55],
    [208, 59.55],
  );
  bend(228, 56, 3.55, -pi / 2, pi / 2);
  bend(208, 56, 3.55, pi / 2, 1.5 * pi);
  line([208, 52.45], [214.45, 52.45], [214.45, 46], [215.6, 43.4]);
  line([228, 52.45], [221.55, 52.45], [221.55, 46], [220.6, 43.8]);
  for (const side of [-1, 1]) {
    const r = 5 + side * 2.4;
    bend(223, 45, 10 - r, pi + 0.22, 2 * pi);
    bend(233, 45, r, 0, pi);
    line(
      [233 + r, 45],
      [233 + r, 30 - side * 2.4],
      [224 + side * 2.4, 30 - side * 2.4],
    );
  }
  line([226.4, 27.6], [226.4, 22]);
  bend(224, 22, 2.4, pi, 2 * pi);
  line(
    [221.6, 22],
    [221.6, 27.6],
    [204.4, 27.6],
    [204.4, 11.6],
    [179.6, 11.6],
    [179.6, 66.6],
    [176.6, 74.6],
    [176.6, 81.4],
    [179.6, 91],
    [177.9, 94.5],
    [177, 103],
  );
  line(
    [226.4, 32.4],
    [199.6, 32.4],
    [199.6, 16.4],
    [184.4, 16.4],
    [184.4, 91],
    [183.5, 95],
  );
}
