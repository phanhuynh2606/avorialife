import { HANOI_MAP, type HanoiPoint as Point } from "./hanoi-map";
import { GAME_DAY_OFFSET_MS } from "./game-day";

/** Các tuyến của phố đi bộ Hồ Gươm (theo bản đồ tham khảo của PO), cộng cả dải ven hồ. */
export const WALKING_STREET_NAMES = [
  "Phố Đinh Tiên Hoàng",
  "Phố Lê Thái Tổ",
  "Phố Hàng Khay",
  "Phố Tràng Tiền",
  "Phố Đinh Lễ",
  "Phố Lê Thạch",
  "Phố Lê Lai",
  "Phố Trần Nguyên Hãn",
  "Phố Hàng Dầu",
  "Phố Lò Sũ",
  "Phố Hồ Hoàn Kiếm",
  "Phố Cầu Gỗ",
  "Phố Báo Khánh",
  "Phố Hàng Bài",
] as const;

export const WALKING_STREET = {
  // Giờ game (UTC+7): tối thứ Sáu 19:00 tới hết Chủ nhật, giống phố đi bộ thật
  startDay: 5,
  startHour: 19,
  endDay: 0,
  endHour: 24,
  // Bán kính tính "trong phố" quanh tim đường và quanh mép hồ (m)
  streetRadius: 9,
  lakeRadius: 32,
} as const;

const segments: [Point, Point][] = HANOI_MAP.roads
  .filter((r) => (WALKING_STREET_NAMES as readonly string[]).includes(r.name ?? ""))
  .flatMap((r) => r.line.slice(1).map((b, i) => [r.line[i]!, b] as [Point, Point]));
const lake = HANOI_MAP.water.reduce((a, b) => (a.outline.length > b.outline.length ? a : b)).outline;

function segDist(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function inRing(p: Point, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!,
      b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Điểm (toạ độ bản đồ, chưa cộng HANOI_OFFSET) có nằm trong vùng phố đi bộ không. */
export function inWalkingStreetZone(p: Point): boolean {
  if (segments.some(([a, b]) => segDist(p, a, b) < WALKING_STREET.streetRadius)) return true;
  if (inRing(p, lake)) return true;
  for (let i = 1; i < lake.length; i++)
    if (segDist(p, lake[i - 1]!, lake[i]!) < WALKING_STREET.lakeRadius) return true;
  return false;
}

/** Phố đi bộ đang mở (cấm xe) theo giờ game UTC+7. */
export function walkingStreetOpen(now = new Date()): boolean {
  const t = new Date(now.getTime() + GAME_DAY_OFFSET_MS);
  const day = t.getUTCDay();
  const hour = t.getUTCHours();
  if (day === WALKING_STREET.startDay) return hour >= WALKING_STREET.startHour;
  return day === 6 || day === WALKING_STREET.endDay;
}

/**
 * Rào chắn ở mọi đường xe dẫn vào vùng phố đi bộ: đặt ngay trước điểm đường bước vào vùng,
 * chắn ngang lòng đường. Trả về toạ độ bản đồ + góc (rad, quay quanh trục đứng) + bề rộng lòng đường.
 */
export function planWalkingStreetBarriers(width: (kind: string) => number) {
  const out: { x: number; y: number; yaw: number; w: number }[] = [];
  const zoneNames = new Set<string>(WALKING_STREET_NAMES);
  for (const r of HANOI_MAP.roads) {
    if (zoneNames.has(r.name ?? "") || ["path", "footway", "steps", "cycleway", "service"].includes(r.kind)) continue;
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1]!,
        b = r.line[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let prev = inWalkingStreetZone(a);
      for (let t = 1; t <= len; t += 1) {
        const p = { x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len };
        const now = inWalkingStreetZone(p);
        if (now !== prev) {
          // lùi 1,5 m ra phía ngoài vùng
          const back = now ? -1.5 : 1.5;
          const q = { x: p.x + ((b.x - a.x) / len) * back, y: p.y + ((b.y - a.y) / len) * back };
          if (!out.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 6))
            out.push({ ...q, yaw: Math.atan2(b.x - a.x, b.y - a.y) + Math.PI / 2, w: width(r.kind) });
          prev = now;
        }
      }
    }
  }
  return out;
}
