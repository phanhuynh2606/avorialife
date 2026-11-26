import {
  JOBS_CONFIG as J,
  POIS,
  STALL_RECIPES,
  isNearPoi,
  isWalkable,
  type JobCode,
} from "@avoria/game-config";

type Point = { x: number; y: number };

export interface StallState {
  orderIdx: number;
  step: number;
  completed: number;
  mistakes: number;
}

export interface JobSession {
  job: JobCode;
  area?: string;
  points: Point[];
  done: boolean[];
  stall?: StallState;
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

function nextRecipeIndex(prev: number, rng: () => number): number {
  const n = STALL_RECIPES.length;
  if (n <= 1) return 0;
  const idx = Math.floor(rng() * n);
  return idx === prev ? (idx + 1) % n : idx;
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
  if (job === "stall") {
    if (!isNearPoi(pos, J.stall.poi)) return "Hãy tới Quán Ăn Vặt Dì Út để phụ quán";
    const orderIdx = Math.floor(rng() * STALL_RECIPES.length);
    return {
      job,
      area: J.stall.poi,
      points: [],
      done: [],
      stall: { orderIdx, step: 0, completed: 0, mistakes: 0 },
      startedAt: now,
      endsAt: now + J.stall.timeLimitSec * 1000,
      parMs: 0,
    };
  }
  const start = poiAt(J.paper.poi)!;
  if (!isNearPoi(pos, J.paper.poi)) return "Nhận báo ở Nhà Văn Hóa Phường";
  const points = paperRoute(start, rng);
  let len = 0;
  points.reduce((a, b) => ((len += dist(a, b)), b), start);
  const parMs = (len / J.paper.parSpeed) * 1000;
  return { job, points, done: points.map(() => false), startedAt: now, endsAt: now + parMs * J.paper.limitRatio, parMs };
}

/** Cập nhật theo vị trí mới; true khi có điểm vừa xong. Phát báo phải giao đúng thứ tự; Phụ quán không dùng di chuyển. */
export function stepSession(s: JobSession, pos: Point): boolean {
  if (s.job === "stall") return false;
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

/** Xử lý bấm nguyên liệu cho Phụ quán; server xác thực đúng thứ tự từng bước, sai thì làm lại món hiện tại. */
export function actStallSession(s: JobSession, ingredient: string, rng: () => number): boolean {
  if (s.job !== "stall" || !s.stall) return false;
  const recipe = STALL_RECIPES[s.stall.orderIdx];
  if (!recipe) return false;
  if (recipe.steps[s.stall.step] === ingredient) {
    s.stall.step++;
    if (s.stall.step >= recipe.steps.length) {
      s.stall.completed++;
      s.stall.step = 0;
      s.stall.orderIdx = nextRecipeIndex(s.stall.orderIdx, rng);
    }
  } else {
    s.stall.step = 0;
    s.stall.mistakes++;
  }
  return true;
}

export const sessionComplete = (s: JobSession) => s.job !== "stall" && s.done.every(Boolean);

/** Xu của ca đã xong: Dọn rác cố định; Phát báo theo giờ; Phụ quán nội suy 40–80 Xu theo số đơn đúng. */
export function sessionXu(s: JobSession, now: number): number {
  if (s.job === "cleanup") return J.cleanup.xu;
  if (s.job === "stall") {
    const done = s.stall?.completed ?? 0;
    if (done < 1) return 0;
    const { xuMin, xuMax, targetOrders } = J.stall;
    const ratio = Math.min(1, (done - 1) / Math.max(1, targetOrders - 1));
    return Math.round(xuMin + (xuMax - xuMin) * ratio);
  }
  const { xuMin, xuMax, limitRatio } = J.paper;
  const late = Math.min(1, Math.max(0, (now - s.startedAt - s.parMs) / (s.parMs * (limitRatio - 1))));
  return Math.round(xuMax - (xuMax - xuMin) * late);
}
