// Đồ vật đường phố Hà Nội (quán cóc, cờ, đèn lồng, cột & dây điện) tính từ dãy nhà mặt phố.
// Chỉ ra danh sách biến đổi; HanoiStreetLife vẽ bằng InstancedMesh (1 draw call mỗi loại).
import { HANOI_MAP, hanoiSurfaceAt, roadWidth, SIDEWALK_WIDTH, type HanoiPoint as Point } from "@avoria/game-config";

/** Cột đèn/cột điện chỉ dựng trên vỉa hè thật: điểm rơi vào lòng phố khác (giao lộ), lối đi hay đất trống thì bỏ. */
const onSidewalk = (p: Point) => hanoiSurfaceAt(p) === "sidewalk";

export interface Placement {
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

export function planStreetLife(sidewalkY: number) {
  const stools: Placement[] = [],
    tables: Placement[] = [],
    flags: Placement[] = [],
    lanterns: Placement[] = [];
  for (const h of HANOI_MAP.buildings) {
    if (h.front === undefined || h.hidden3d) continue;
    const a = h.outline[h.front]!,
      b = h.outline[h.front + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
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
    // ~30% nhà buôn (cả nhà hiện đại) có quán cóc ghế nhựa trước cửa
    if ((shop || h.style === 5) && r > 0.7) {
      // quán cóc: bàn thấp + 4 ghế nhựa quanh bàn, giữa vỉa hè
      const c = at(0, 1.45);
      tables.push({ x: c.x, y: sidewalkY, z: c.y, yaw: faceStreet, k: 0 });
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2 + 0.4;
        stools.push({
          x: c.x + Math.cos(ang) * 0.62,
          y: sidewalkY,
          z: c.y + Math.sin(ang) * 0.62,
          yaw: ang,
          k: (h.id + i) % 2,
        });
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

  // Cột điện dọc phố có tên, mép vỉa hè sát lòng đường; dây võng nối các cột liên tiếp
  const poles: Placement[] = [];
  const wires: { a: Point; b: Point; sag: number }[] = [];
  for (const road of HANOI_MAP.roads) {
    if (!road.name || ["path", "service"].includes(road.kind)) continue;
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
        const p = { x: a.x + ux * t - uy * off, y: a.y + uy * t + ux * off };
        // dây chỉ võng giữa 2 cột thật liên tiếp; cột bị bỏ (rơi vào giao lộ) thì đứt dây ở đó
        if (onSidewalk(p)) {
          poles.push({ x: p.x, y: sidewalkY, z: p.y, yaw: Math.atan2(ux, uy), k: hash(poles.length) });
          if (last && Math.hypot(last.x - p.x, last.y - p.y) < 40) wires.push({ a: last, b: p, sag: 0.5 + hash(poles.length * 5) * 0.6 });
          last = p;
        } else last = null;
        next += 28;
      }
      walked += len;
    }
  }
  // Đèn đường cột gang kiểu ven hồ: mỗi 22 m, phía đối diện cột điện (bên trái chiều vẽ đường), cách bó vỉa 0,5 m
  const lamps: Placement[] = [];
  for (const road of HANOI_MAP.roads) {
    if (!road.name || ["path", "service"].includes(road.kind)) continue;
    const off = roadWidth(road.kind) / 2 + 0.5;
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
        const p = { x: a.x + ux * t + uy * off, y: a.y + uy * t - ux * off };
        if (onSidewalk(p) && !lamps.some((l) => Math.hypot(l.x - p.x, l.z - p.y) < 12))
          // yaw: tay đèn vươn ra phía lòng đường
          lamps.push({ x: p.x, y: sidewalkY, z: p.y, yaw: Math.atan2(-ux, -uy), k: 0 });
        next += 22;
      }
      walked += len;
    }
  }
  return { lamps, stools, tables, flags, lanterns, poles, wires };
}
