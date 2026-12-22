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

type Lane = readonly (readonly [x: number, y: number, half: number])[];
const LOOP = { left: 112, right: 121, y: 48, inner: 3.75, outer: 5.25 } as const;
const turn = (x: number, y: number, from: number, to: number, a: number, b: number): Lane =>
  Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    const angle = from + (to - from) * t;
    return [x + 4.5 * Math.cos(angle), y + 4.5 * Math.sin(angle), a + (b - a) * t];
  });
// Hai làn nối vào vòng số 8 bám đúng cọc chấm 0→17 và 19→21.
const BIKE_ENTRY: Lane = [[110, 41, 0.75], [115.18, 44.82, 0.75]];
const BIKE_EXIT: Lane = [
  [117.82, 51.18, 0.75],
  [121, 55, 0.75],
  [128, 56, 0.6],
  ...turn(146, 60.5, -Math.PI / 2, Math.PI / 2, 0.6, 1.5),
  ...turn(128, 69.5, -Math.PI / 2, -1.5 * Math.PI, 1.5, 0.75),
  [143, 74, 0.75],
];

/** Hai mép của làn, nối góc nhọn để không hở ở chỗ đổi hướng. */
function laneEdges(lane: Lane): [Point, Point][] {
  return lane.map(([x, y, half], i) => {
    const [px, py] = lane[i - 1] ?? [x, y];
    const [nx, ny] = lane[i + 1] ?? [x, y];
    const a = Math.atan2(y - py, x - px);
    const b = Math.atan2(ny - y, nx - x);
    const before = i === 0 ? b : a;
    const bend = i === lane.length - 1 ? 0 : Math.atan2(Math.sin(b - before), Math.cos(b - before)) / 2;
    const angle = before + bend + Math.PI / 2;
    const r = half / Math.cos(bend);
    const dx = r * Math.cos(angle);
    const dy = r * Math.sin(angle);
    return [{ x: x - dx, y: y - dy }, { x: x + dx, y: y + dy }];
  });
}

function laneDistance(p: Point, lane: Lane) {
  const [[ax, ay], [bx, by]] = [lane[0]!, lane[1]!];
  const t = ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2);
  const k = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - ax - k * (bx - ax), p.y - ay - k * (by - ay));
}

export function paintBike(edge: Edge) {
  const { left, right, y, inner, outer } = LOOP;
  for (const [x, other, lane] of [[left, right, BIKE_ENTRY], [right, left, BIKE_EXIT]] as const) {
    arc(edge, x, y, inner, 0, 2 * Math.PI);
    // Mép ngoài chỉ hở ở chỗ hai vòng giao nhau và ở miệng làn vào, làn ra.
    arc(
      edge, x, y, outer, 0, 2 * Math.PI,
      (p) => Math.hypot(p.x - other, p.y - y) < outer || laneDistance(p, lane) < 0.75,
      360,
    );
    const edges = laneEdges(lane);
    for (const side of [0, 1] as const)
      for (let i = 1; i < edges.length; i++) {
        const from = edges[i - 1]![side];
        const to = edges[i]![side];
        // Phần làn nằm trong vòng tròn không kẻ vạch, tránh cắt ngang đường chạy.
        const steps = Math.hypot(from.x - x, from.y - y) < outer || Math.hypot(to.x - x, to.y - y) < outer ? 60 : 1;
        const at = (k: number) => ({ x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps });
        let start: Point | undefined;
        for (let k = 0; k < steps; k++) {
          const m = at(k + 0.5);
          if (steps > 1 && Math.hypot(m.x - x, m.y - y) < outer) {
            if (start) edge(start, at(k));
            start = undefined;
          } else start ??= at(k);
        }
        if (start) edge(start, to);
      }
  }
}

/** Các mảnh mặt đường A1, dùng chung tuyến với vạch sơn. */
export function bikeLaneQuads(): [Point, Point, Point, Point][] {
  const { left, right, y, inner, outer } = LOOP;
  const strips = [BIKE_ENTRY, BIKE_EXIT].map(laneEdges);
  for (const x of [left, right])
    strips.push(
      Array.from({ length: 65 }, (_, i) => {
        const a = (i / 64) * 2 * Math.PI;
        const at = (r: number) => ({ x: x + r * Math.cos(a), y: y + r * Math.sin(a) });
        return [at(outer), at(inner)];
      }),
    );
  return strips.flatMap((strip) =>
    strip.slice(1).map((pair, i): [Point, Point, Point, Point] => [...strip[i]!, ...pair]),
  );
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
    // Vạch mép ngắt ở lối sang đường, từ vạch dừng tới hết các sọc.
    line([187, 98 + w], [196.6, 98 + w]);
    line([200.7, 98 + w], [206, 98 + w]);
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
