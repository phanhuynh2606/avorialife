// Kế hoạch tường bao khu sát hạch: đứng cách hàng rào 16 m, chừa cổng trùng tim cổng rào, thêm vài cây điểm xuyết.
// Hàm thuần và xác định để mỗi lần vào sân thấy cùng một cảnh.
import { DRIVING_PRECINCTS } from "@avoria/game-config";

export type Precinct = (typeof DRIVING_PRECINCTS)[keyof typeof DRIVING_PRECINCTS];

/** Tường cách hàng rào 16 m và cao 2,3 m: từ mắt người chơi che hết bãi cỏ và chân trời phía sau. */
export const ENCLOSURE_OFFSET = 16;
export const ENCLOSURE_HEIGHT = 2.3;
export const ENCLOSURE_THICKNESS = 0.3;
/** Cổng bao rộng 10 m, cùng vị trí cổng rào. */
const GATE_HALF = 5;
const PILLAR_SPACING = 6;

/** Một đoạn tường thẳng: tâm, chiều dài và hướng chạy (dọc trục x hay trục z). */
export interface WallRun {
  x: number;
  z: number;
  length: number;
  alongX: boolean;
}

export interface EnclosurePlan {
  runs: WallRun[];
  /** Trụ nhỏ đều dọc tường và ở bốn góc. */
  pillars: [number, number][];
  /** Trụ cao hơn ở hai bên mỗi cổng. */
  posts: [number, number][];
}

const along = (fixed: number, from: number, to: number, alongX: boolean): WallRun =>
  alongX
    ? { x: (from + to) / 2, z: fixed, length: to - from, alongX }
    : { x: fixed, z: (from + to) / 2, length: to - from, alongX };

export function enclosurePlan(area: Precinct): EnclosurePlan {
  const x0 = area.x - ENCLOSURE_OFFSET,
    x1 = area.x + area.w + ENCLOSURE_OFFSET;
  const z0 = area.y - ENCLOSURE_OFFSET,
    z1 = area.y + area.h + ENCLOSURE_OFFSET;
  const half = ENCLOSURE_THICKNESS / 2;
  const gate = area.gate.x;
  const reception = area === DRIVING_PRECINCTS.reception;
  // Cạnh bắc và nam chạy hết chiều rộng; cạnh tây, đông áp sát mặt trong hai cạnh ấy
  const runs: WallRun[] = [
    ...(reception
      ? [along(z0, x0, gate - GATE_HALF, true), along(z0, gate + GATE_HALF, x1, true)]
      : [along(z0, x0, x1, true)]),
    along(z1, x0, gate - GATE_HALF, true),
    along(z1, gate + GATE_HALF, x1, true),
    along(x0, z0 + half, z1 - half, false),
    along(x1, z0 + half, z1 - half, false),
  ];
  const pillars = new Map<string, [number, number]>();
  for (const run of runs) {
    const start = (run.alongX ? run.x : run.z) - run.length / 2;
    const count = Math.max(1, Math.round(run.length / PILLAR_SPACING));
    // hai đầu cạnh tây, đông đã có trụ góc của cạnh bắc, nam
    for (let i = run.alongX ? 0 : 1; i <= (run.alongX ? count : count - 1); i++) {
      const at = start + (run.length * i) / count;
      const point: [number, number] = run.alongX ? [at, run.z] : [run.x, at];
      pillars.set(`${Math.round(at)}:${Math.round(run.alongX ? run.z : run.x)}`, point);
    }
  }
  const posts: [number, number][] = [
    [gate - GATE_HALF, z1],
    [gate + GATE_HALF, z1],
    ...(reception ? ([[gate - GATE_HALF, z0], [gate + GATE_HALF, z0]] as [number, number][]) : []),
  ];
  return { runs, pillars: [...pillars.values()], posts };
}

/** Vài cây điểm xuyết ngay ngoài cổng bao: nhìn ra từ cổng không trống, còn dọc tường đã có hàng cây sát rào. */
export function accentTrees(area: Precinct): [number, number][] {
  const gate = area.gate.x;
  const z0 = area.y - ENCLOSURE_OFFSET,
    z1 = area.y + area.h + ENCLOSURE_OFFSET;
  return [
    [gate - 4.4, z1 + 6.5],
    [gate + 3.6, z1 + 10.5],
    [gate + 10.5, z1 + 5.5],
    ...(area === DRIVING_PRECINCTS.reception
      ? ([[gate - 5.5, z0 - 7], [gate + 4.5, z0 - 11]] as [number, number][])
      : []),
  ];
}
