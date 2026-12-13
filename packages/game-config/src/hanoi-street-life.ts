// Đồ vật đường phố Hà Nội (quán cóc, cờ, đèn lồng, cột & dây điện) tính từ dãy nhà mặt phố.
// Chỉ ra danh sách biến đổi; HanoiStreetLife vẽ bằng InstancedMesh (1 draw call mỗi loại).
import type { HanoiMap, HanoiPoint as Point } from "./hanoi-map";
import { HANOI_LAKESIDE_STREETS, isPedestrianPath, roadWidth } from "./hanoi-roads";
import { indexHanoiStreets, SIDEWALK_WIDTH } from "./hanoi-street-layout";

export const HANOI_STREET_POST = {
  utility: { radius: 0.16, sides: 6 },
  lamp: { radius: 0.30, sides: 8 },
} as const;

export interface HanoiStreetPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** tham số phụ: màu (index), độ dài dây… */
  k: number;
}

const hash = (n: number) => ((Math.imul(n + 0x9e37, 2654435761) >>> 0) % 1000) / 1000;

/** Phố cổ phía Bắc (khớp district() trong scripts/hanoi-frontage.py) */
const oldQuarter = (x: number, y: number) => y < -330 || (x < -60 && y < -120);

const ALLEY_NUDGE_SHIFTS = [0, 2.2, -2.2, 3.2, -3.2, 4.2, -4.2] as const;

type ReservedAccess = readonly [from: Point, to: Point, clearance?: number];

export function planStreetLife(sidewalkY: number, map: HanoiMap, reservedAccess: readonly ReservedAccess[]) {
  const previous = streetPlans.get(map);
  if (previous?.height === sidewalkY) return previous.layout;
  const layout = buildStreetLife(sidewalkY, map, reservedAccess);
  streetPlans.set(map, { height: sidewalkY, layout });
  return layout;
}

const streetPlans = new WeakMap<HanoiMap, { height: number; layout: ReturnType<typeof buildStreetLife> }>();

function buildStreetLife(sidewalkY: number, map: HanoiMap, reservedAccess: readonly ReservedAccess[]) {
  const surfaceAt = indexHanoiStreets(map.roads);
  const footpaths = map.roads.flatMap((road) => {
    if (!isPedestrianPath(road.kind) || road.line.length < 2) return [];
    const half = roadWidth(road.kind) / 2;
    return road.line.slice(1).map((b, i) => {
      const a = road.line[i]!;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      return { a, dx, dy, lenSq: dx * dx + dy * dy || 1, half };
    });
  });
  /** Điểm đặt vật dụng phải nằm trên vỉa hè thật và chừa khoảng mở miệng ngõ (ngo/ngach). */
  const onClearSidewalk = (p: Point, alleyMargin = 0.45) => {
    if (surfaceAt(p) !== "sidewalk") return false;
    for (const seg of footpaths) {
      const t = Math.max(0, Math.min(1, ((p.x - seg.a.x) * seg.dx + (p.y - seg.a.y) * seg.dy) / seg.lenSq));
      if (Math.hypot(p.x - seg.a.x - seg.dx * t, p.y - seg.a.y - seg.dy * t) < seg.half + alleyMargin) return false;
    }
    return true;
  };
  const accessSegments = reservedAccess.map(([a, b, clearance = 0.85]) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    return { a, dx, dy, lenSq: dx * dx + dy * dy || 1, clearanceSq: clearance ** 2 };
  });
  const canPlacePost = (p: Point) =>
    onClearSidewalk(p) &&
    accessSegments.every(({ a, dx, dy, lenSq, clearanceSq }) => {
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
      return (p.x - a.x - dx * t) ** 2 + (p.y - a.y - dy * t) ** 2 >= clearanceSq;
    });

  const stools: HanoiStreetPlacement[] = [],
    tables: HanoiStreetPlacement[] = [],
    flags: HanoiStreetPlacement[] = [],
    lanterns: HanoiStreetPlacement[] = [];
  for (const h of map.buildings) {
    if (h.front === undefined || h.hidden3d) continue;
    const a = h.outline[h.front]!,
      b = h.outline[h.front + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.01) continue;
    const ux = (b.x - a.x) / len,
      uy = (b.y - a.y) / len;
    // pháp tuyến ngoài của cạnh mặt tiền (vòng CCW theo toạ độ bản đồ) → hướng ra phố
    const nx = uy,
      ny = -ux;
    const mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2;
    const r = hash(h.id);
    const at = (along: number, out: number): Point => ({ x: mx + ux * along + nx * out, y: my + uy * along + ny * out });
    // yaw để trục +Z của đồ vật nhìn ra phố
    const faceStreet = Math.atan2(nx, ny);
    const shop = h.style === 1 || h.style === 2 || h.style === 4;
    // ~30% nhà buôn (cả nhà hiện đại) có quán cóc ghế nhựa trên vỉa hè, dịch sang vỉa hè nếu chạm miệng ngõ
    if ((shop || h.style === 5) && r > 0.7) {
      const maxShift = Math.max(0, len / 2 - 0.8);
      for (const shift of [0, 1.2, -1.2, 2.0, -2.0]) {
        if (Math.abs(shift) > maxShift) continue;
        const c = at(shift, 1.45);
        const seats = Array.from({ length: 4 }, (_, i) => {
          const ang = (i * Math.PI) / 2 + 0.4;
          return { x: c.x + Math.cos(ang) * 0.62, y: c.y + Math.sin(ang) * 0.62, ang, k: (h.id + i) % 2 };
        });
        if (!onClearSidewalk(c, 0.45) || seats.some((s) => !onClearSidewalk(s, 0.3))) continue;
        tables.push({ x: c.x, y: sidewalkY, z: c.y, yaw: faceStreet, k: 0 });
        for (const s of seats) stools.push({ x: s.x, y: sidewalkY, z: s.y, yaw: s.ang, k: s.k });
        break;
      }
    }
    const height = h.height ?? 7;
    if (hash(h.id * 3) < 0.25 && height > 5) {
      const p = at(len / 2 - 0.5, 0.25);
      flags.push({ x: p.x, y: Math.min(4.4, height - 1.5), z: p.y, yaw: faceStreet, k: 0 });
    }
    if (shop && oldQuarter(mx, my)) {
      for (const s of [-1, 1]) {
        const p = at((s * len) / 3, 0.55);
        lanterns.push({ x: p.x, y: 2.85, z: p.y, yaw: 0, k: (h.id + s + 2) % 2 });
      }
    }
  }

  // Cột điện dọc phố có tên, mép vỉa hè sát lòng đường; gặp miệng ngõ thì dịch lên vỉa hè cạnh miệng ngõ
  const islands = map.roads.flatMap(road => road.trafficIsland ? [road.trafficIsland] : []);
  const poles: HanoiStreetPlacement[] = [];
  const wires: { a: Point; b: Point; sag: number }[] = [];
  for (const road of map.roads) {
    if (!road.name || isPedestrianPath(road.kind) || road.kind === "service") continue;
    const off = roadWidth(road.kind) / 2 + SIDEWALK_WIDTH - 0.35;
    let walked = 0;
    let next = 14; // cột đầu cách đầu phố 14 m, sau đó cứ 28 m một cột
    let last: Point | null = null;
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1]!,
        b = road.line[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.01) continue;
      const ux = (b.x - a.x) / len,
        uy = (b.y - a.y) / len;
      while (next <= walked + len) {
        const t = next - walked;
        let placed: Point | null = null;
        // Dời cột dọc phố qua hết miệng vòng xuyến để giữ thứ tự các tủ điện theo cột.
        const nearIsland = islands.some(p => Math.hypot(a.x + ux * t - p.x, a.y + uy * t - p.y) < p.radius + 12);
        for (const shift of nearIsland ? [...ALLEY_NUDGE_SHIFTS, 8, -8, 10, -10] : ALLEY_NUDGE_SHIFTS) {
          const ts = t + shift;
          if (ts < 0 || ts > len) continue;
          const p = { x: a.x + ux * ts - uy * off, y: a.y + uy * ts + ux * off };
          if (canPlacePost(p)) {
            placed = p;
            break;
          }
        }
        // dây chỉ võng giữa 2 cột thật liên tiếp; cột bị bỏ (rơi vào giao lộ) thì đứt dây ở đó
        if (placed) {
          poles.push({ x: placed.x, y: sidewalkY, z: placed.y, yaw: Math.atan2(ux, uy), k: hash(poles.length) });
          if (last && Math.hypot(last.x - placed.x, last.y - placed.y) < 40)
            wires.push({ a: last, b: placed, sag: 0.5 + hash(poles.length * 5) * 0.6 });
          last = placed;
        } else last = null;
        next += 28;
      }
      walked += len;
    }
  }
  // Đèn đường cột gang kiểu ven hồ: mỗi 22 m, phía đối diện cột điện; gặp miệng ngõ thì dịch lên vỉa hè liền kề
  const lamps: HanoiStreetPlacement[] = [];
  const festiveLamps: HanoiStreetPlacement[] = [];
  for (const road of map.roads) {
    if (!road.name || isPedestrianPath(road.kind) || road.kind === "service") continue;
    const width = roadWidth(road.kind);
    const off = width / 2 + 0.5;
    const festive = width >= 10 || HANOI_LAKESIDE_STREETS.has(road.name);
    let walked = 0;
    let next = 6;
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1]!,
        b = road.line[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.01) continue;
      const ux = (b.x - a.x) / len,
        uy = (b.y - a.y) / len;
      while (next <= walked + len) {
        const t = next - walked;
        for (const shift of ALLEY_NUDGE_SHIFTS) {
          const ts = t + shift;
          if (ts < 0 || ts > len) continue;
          const p = { x: a.x + ux * ts + uy * off, y: a.y + uy * ts - ux * off };
          if (canPlacePost(p) && !lamps.some((l) => Math.hypot(l.x - p.x, l.z - p.y) < 12)) {
            // yaw: tay đèn vươn ra phía lòng đường
            const lamp = { x: p.x, y: sidewalkY, z: p.y, yaw: Math.atan2(-ux, -uy), k: 0 };
            lamps.push(lamp);
            if (festive) festiveLamps.push(lamp);
            break;
          }
        }
        next += 22;
      }
      walked += len;
    }
  }
  return { lamps, festiveLamps, stools, tables, flags, lanterns, poles, wires };
}
