import { JOBS_CONFIG as J, POIS, isNearPoi, isWalkable, type JobCode } from "@avoria/game-config";

type Point = { x: number; y: number };

export interface JobSession {
  job: JobCode;
  area?: string;
  points: Point[];
  done: boolean[];
  startedAt: number;
  endsAt: number;
  /** Phát báo: giờ chuẩn (ms) theo độ dài tuyến. */
  parMs: number;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const poiAt = (code: string) => POIS.find((p) => p.code === code)?.at;

/** Rải túi rác quanh tâm khu: chỉ chỗ đi được, cách nhau tối thiểu để không chồng lên nhau. */
function scatter(center: Point, rng: () => number): Point[] {
  const { bags, spread } = J.cleanup;
  const out: Point[] = [];
  for (let tries = 0; out.length < bags && tries < bags * 60; tries++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * spread;
    const p = { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r };
    if (isWalkable(p) && out.every((q) => dist(p, q) > 2)) out.push(p);
  }
  return out;
}

/** Tuyến phát báo: chọn ngẫu nhiên trong các POI gần Nhà Văn Hóa, đi lần lượt điểm gần nhất kế tiếp. */
function paperRoute(start: Point, rng: () => number): Point[] {
  const { stops, pool, poi } = J.paper;
  const near = POIS.filter((p) => p.code !== poi)
    .sort((a, b) => dist(a.at, start) - dist(b.at, start))
    .slice(0, pool)
    .map((p) => p.at);
  for (let i = near.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [near[i], near[j]] = [near[j]!, near[i]!];
  }
  const left = near.slice(0, stops);
  const route: Point[] = [];
  let at = start;
  while (left.length) {
    left.sort((a, b) => dist(a, at) - dist(b, at));
    at = left.shift()!;
    route.push(at);
  }
  return route;
}

/** Nhận ca tại chỗ đang đứng; trả chuỗi lỗi khi không nhận được. */
export function startSession(job: JobCode, area: string | undefined, pos: Point, now: number, rng: () => number): JobSession | string {
  if (job === "cleanup") {
    const center = area && (J.cleanup.areas as readonly string[]).includes(area) ? poiAt(area) : undefined;
    if (!center) return "Khu này không có việc dọn";
    if (!isNearPoi(pos, area!)) return "Hãy tới khu cần dọn rồi nhận việc";
    const points = scatter(center, rng);
    return { job, area, points, done: points.map(() => false), startedAt: now, endsAt: now + J.cleanup.timeLimitSec * 1000, parMs: 0 };
  }
  const start = poiAt(J.paper.poi)!;
  if (!isNearPoi(pos, J.paper.poi)) return "Nhận báo ở Nhà Văn Hóa Phường";
  const points = paperRoute(start, rng);
  let len = 0;
  points.reduce((a, b) => ((len += dist(a, b)), b), start);
  const parMs = (len / J.paper.parSpeed) * 1000;
  return { job, points, done: points.map(() => false), startedAt: now, endsAt: now + parMs * J.paper.limitRatio, parMs };
}

/** Cập nhật theo vị trí mới; true khi có điểm vừa xong. Phát báo phải giao đúng thứ tự. */
export function stepSession(s: JobSession, pos: Point): boolean {
  if (s.job === "paper") {
    const i = s.done.indexOf(false);
    if (i < 0 || dist(pos, s.points[i]!) > J.paper.stopRadius) return false;
    s.done[i] = true;
    return true;
  }
  let hit = false;
  s.points.forEach((p, i) => {
    if (!s.done[i] && dist(pos, p) <= J.cleanup.pickRadius) hit = s.done[i] = true;
  });
  return hit;
}

export const sessionComplete = (s: JobSession) => s.done.every(Boolean);

/** Xu của ca đã xong: Dọn rác cố định; Phát báo đủ trong giờ chuẩn là tối đa, chậm hơn giảm dần tới tối thiểu. */
export function sessionXu(s: JobSession, now: number): number {
  if (s.job === "cleanup") return J.cleanup.xu;
  const { xuMin, xuMax, limitRatio } = J.paper;
  const late = Math.min(1, Math.max(0, (now - s.startedAt - s.parMs) / (s.parMs * (limitRatio - 1))));
  return Math.round(xuMax - (xuMax - xuMin) * late);
}
