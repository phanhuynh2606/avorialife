import { randomUUID } from "node:crypto";
import type { JobActIntent, JobStateEvent } from "@avoria/contracts";
import {
  JOBS_CONFIG as J,
  POIS, jobGauge,
  STALL_RECIPES,
  cleanupBagsForShift,
  findCityNavigationRoute,
  isNearPoi,
  isWalkable,
  routeLength,
  type JobCode,
  type JobsConfig,
} from "@avoria/game-config";
import { dealDossier } from "./papers";

type Point = { x: number; y: number };

export interface StallState {
  orderIdx: number;
  step: number;
  completed: number;
  mistakes: number;
  orderNumber: number;
  orderStartedAt: number;
  orderEndsAt: number;
  orderDurationMs: number;
}

export interface JobSession {
  job: JobCode;
  area?: string;
  points: Point[];
  done: boolean[];
  stall?: StallState;
  challenge?: NonNullable<JobStateEvent["session"]>["challenge"];
  answer?: string;
  fault?: string;
  startedAt: number;
  endsAt: number;
  /** Phát báo: giờ chuẩn (ms) theo độ dài tuyến. */
  parMs: number;
  routeMeters?: number;
  cleanupMapHints?: number;
  stallDifficulty?: JobsConfig["stallDifficulty"];
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const poiAt = (code: string) => POIS.find((p) => p.code === code)?.at;

/** Rải túi rác quanh tâm khu: chỉ chỗ đi được, cách nhau tối thiểu để không chồng lên nhau. */
function scatter(center: Point, bags: number, rng: () => number): Point[] {
  const { spread } = J.cleanup;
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
export function createPaperRoute(rng: () => number) {
  const { stops, pool, poi } = J.paper;
  const start = poiAt(poi)!;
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
  let meters = 0;
  let directMeters = 0;
  at = start;
  for (const point of route) {
    const leg = findCityNavigationRoute(at, point);
    if (!leg.length) return null;
    meters += routeLength(leg);
    directMeters += dist(at, point);
    at = point;
  }
  return { points: route, meters, parMs: (directMeters / J.paper.parSpeed) * 1000 };
}

function nextRecipeIndex(prev: number, rng: () => number): number {
  const lengths = STALL_RECIPES.map((recipe) => recipe.steps.length);
  const steps = prev < 0
    ? Math.min(...lengths)
    : Math.min(Math.max(...lengths), lengths[prev]! + 1);
  const options = lengths.flatMap((length, i) => (prev < 0 ? length === steps : length >= steps && i !== prev) ? [i] : []);
  return options[Math.floor(rng() * options.length)] ?? prev;
}

type CounterJob = Exclude<JobCode, "paper" | "cleanup" | "stall">;

// Đủ để xem con dấu và lý do sai; cũng chặn bấm bừa liên tục.
const PAPERS_PAUSE_MS = { correct: 900, wrong: 2500 };

function deal(job: CounterJob, now: number, rng: () => number, completed = 0, previous?: string) {
  const papers = job === "papers" ? dealDossier(completed, now, rng, previous) : undefined;
  const choices =
    papers
      ? ([[papers.dossier.purpose, papers.fault ? "return" : "approve"]] as const)
      : ([
          ["Lốp non hơi", "pump"],
          ["Xích khô", "oil"],
          ["Ốc phanh lỏng", "key"],
        ] as const);
  const timed = J[job].sweepMs > 0;
  const [prompt, answer] = timed
    ? (["", job === "pour" ? "release" : "hit"] as const)
    : choices[Math.floor(rng() * choices.length)]!;
  return {
    answer,
    fault: papers?.fault,
    challenge: {
      ...(papers && { dossier: papers.dossier }),
      round: randomUUID(),
      prompt,
      startedAt: now,
      target: timed ? 0.25 + rng() * 0.5 : 0,
      sweepMs: J[job].sweepMs,
      holding: false,
      completed: 0,
      hits: 0,
    },
  };
}

export function actChallenge(s: JobSession, intent: JobActIntent, now: number, rng: () => number) {
  const { job, challenge: c } = s;
  if (
    !c ||
    !("round" in intent) ||
    c.round !== intent.round ||
    now < c.startedAt ||
    now >= s.endsAt ||
    job === "paper" ||
    job === "cleanup" ||
    job === "stall"
  )
    return false;
  const { action } = intent;
  if (job === "pour" && !c.holding) {
    if (action !== "hold") return false;
    c.startedAt = now;
    c.holding = true;
    return true;
  }
  const rule = J[job];
  let correct = action === s.answer;
  if (c.sweepMs) {
    if (!correct) return false;
    const position = jobGauge(now - c.startedAt, c.sweepMs, job === "snip");
    correct = Math.abs(position - c.target) <= rule.margin + rule.toleranceMs / c.sweepMs;
  } else if (!(job === "repair" ? ["pump", "oil", "key"] : ["approve", "return"]).includes(action))
    return false;
  const hits = c.hits + Number(correct);
  // Việc chọn đáp án: sai thì mất một lượt đạt, để đoán mò không có lời.
  const completed = c.sweepMs ? c.completed + Number(hits === rule.hits) : Math.max(0, c.completed + (correct ? 1 : -1));
  const next = deal(job, now, rng, completed, c.dossier?.person);
  const pause = job === "papers" ? PAPERS_PAUSE_MS[correct ? "correct" : "wrong"] : 0;
  const lastFault = s.fault;
  s.answer = next.answer;
  s.fault = next.fault;
  s.challenge = {
    ...next.challenge,
    startedAt: now + pause,
    ...(lastFault && { lastFault }),
    correct,
    completed,
    hits: hits % rule.hits,
  };
  return true;
}

/** Nhận ca tại chỗ đang đứng; trả chuỗi lỗi khi không nhận được. */
export function startSession(
  job: JobCode,
  area: string | undefined,
  pos: Point,
  now: number,
  rng: () => number,
  completedShifts = 0,
  config: JobsConfig = J,
  preparedRoute?: ReturnType<typeof createPaperRoute>,
): JobSession | string {
  if (job === "cleanup") {
    const center = area && (J.cleanup.areas as readonly string[]).includes(area) ? poiAt(area) : undefined;
    if (!center) return "Khu này không có việc dọn";
    if (!isNearPoi(pos, area!)) return "Hãy tới khu cần dọn rồi nhận việc";
    const bags = cleanupBagsForShift(completedShifts, config);
    const points = scatter(center, bags, rng);
    if (points.length !== bags) return "Chưa chuẩn bị đủ túi rác, hãy nhận ca lại";
    return { job, area, points, done: points.map(() => false), startedAt: now, endsAt: now + J.cleanup.timeLimitSec * 1000, parMs: 0, cleanupMapHints: config.cleanupMapHints };
  }
  if (job === "stall") {
    if (!isNearPoi(pos, J.stall.poi)) return "Hãy tới Quán Ăn Vặt Dì Út để phụ quán";
    const orderIdx = nextRecipeIndex(-1, rng);
    const { stallDifficulty } = config;
    const endsAt = now + J.stall.timeLimitSec * 1000;
    const orderDurationMs = Math.min(endsAt - now, stallDifficulty.orderSecondsStart * 1000);
    return {
      job,
      area: J.stall.poi,
      points: [],
      done: [],
      stall: {
        orderIdx, step: 0, completed: 0, mistakes: 0, orderNumber: 0,
        orderStartedAt: now,
        orderEndsAt: now + orderDurationMs,
        orderDurationMs,
      },
      stallDifficulty,
      startedAt: now,
      endsAt,
      parMs: 0,
    };
  }
  if (job !== "paper") {
    const { poi, timeLimitSec } = J[job];
    if (!isNearPoi(pos, poi)) return "Hãy đến đúng nơi nhận việc";
    return { job, area: poi, points: [], done: [], startedAt: now, endsAt: now + timeLimitSec * 1000, parMs: 0, ...deal(job, now, rng) };
  }
  if (!isNearPoi(pos, J.paper.poi)) return "Nhận báo ở Nhà Văn Hóa Phường";
  const route = preparedRoute ?? createPaperRoute(rng);
  if (!route) return "Chưa tìm được đường phát báo, hãy nhận ca lại";
  const { walkSpeed, perStopSeconds, slack } = config.paperDeadline;
  const { points, meters, parMs } = route;
  const durationMs = Math.ceil((meters / walkSpeed + points.length * perStopSeconds) * slack * 1000);
  return { job, points, done: points.map(() => false), startedAt: now, endsAt: now + durationMs, parMs, routeMeters: Math.round(meters) };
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

function advanceOrder(stall: StallState, s: JobSession, difficulty: JobsConfig["stallDifficulty"], now: number, rng: () => number) {
  stall.orderNumber++;
  stall.step = 0;
  stall.orderIdx = nextRecipeIndex(stall.orderIdx, rng);
  const seconds = Math.max(difficulty.orderSecondsMin, difficulty.orderSecondsStart - stall.orderNumber * difficulty.stepDown);
  stall.orderStartedAt = now;
  stall.orderDurationMs = Math.min(s.endsAt - now, seconds * 1000);
  stall.orderEndsAt = now + stall.orderDurationMs;
}

export function expireStallOrder(s: JobSession, now: number, rng: () => number): boolean {
  const { stall, stallDifficulty } = s;
  if (!stall || !stallDifficulty || now < stall.orderEndsAt || now >= s.endsAt) return false;
  advanceOrder(stall, s, stallDifficulty, now, rng);
  return true;
}

/** Bấm sai quay về bước đầu và mất thời gian của món hiện tại. */
export function actStallSession(s: JobSession, ingredient: string, rng: () => number, now: number): boolean {
  const { stall, stallDifficulty } = s;
  if (!stall || !stallDifficulty || now >= stall.orderEndsAt) return false;
  const recipe = STALL_RECIPES[stall.orderIdx]!;
  if (recipe.steps[stall.step] === ingredient) {
    stall.step++;
    if (stall.step >= recipe.steps.length) {
      stall.completed++;
      advanceOrder(stall, s, stallDifficulty, now, rng);
    }
  } else {
    stall.step = 0;
    stall.mistakes++;
    stall.orderEndsAt -= stallDifficulty.wrongPenaltySeconds * 1000;
    expireStallOrder(s, now, rng);
  }
  return true;
}

/** Nhặt hoặc giao hết điểm; việc ở quầy thì đủ chỉ tiêu, vì Xu đã kịch trần nên không bắt ngồi chờ hết giờ. */
export function sessionComplete(s: JobSession) {
  if (s.job === "cleanup" || s.job === "paper") return s.points.length > 0 && s.done.every(Boolean);
  return (s.challenge ?? s.stall)!.completed >= J[s.job].targetOrders;
}

/** Xu của ca đã xong: Dọn rác cố định; Phát báo theo giờ; Phụ quán nội suy 40–80 Xu theo số đơn đúng. */
export function sessionXu(s: JobSession, now: number): number {
  if (s.job === "cleanup") return J.cleanup.xu;
  if (s.job !== "paper") {
    const done = s.challenge?.completed ?? s.stall?.completed ?? 0;
    if (done < 1) return 0;
    const { xuMin, xuMax, targetOrders } = J[s.job];
    const ratio = Math.min(1, (done - 1) / Math.max(1, targetOrders - 1));
    return Math.round(xuMin + (xuMax - xuMin) * ratio);
  }
  const { xuMin, xuMax, limitRatio } = J.paper;
  const late = Math.min(1, Math.max(0, (now - s.startedAt - s.parMs) / (s.parMs * (limitRatio - 1))));
  return Math.round(xuMax - (xuMax - xuMin) * late);
}
