import { DRIVING_THEORY_RESULT } from "@avoria/contracts";
import {
  SHIPPER_ARRIVAL_SAMPLING,
  DRIVING_A1_PAINT,
  DRIVING_COURSE_LAYOUT,
  DRIVING_STAGE,
  drivingA1Barriers,
  type DrivingCourse,
  type Point,
} from "@avoria/game-config";

export function gradeDrivingTheory(
  questions: readonly { correct: number; critical: boolean }[],
  answers: readonly number[],
  passScore: number,
) {
  if (answers.length !== questions.length) return DRIVING_THEORY_RESULT.SCORE;
  if (questions.some((q, i) => q.critical && q.correct !== answers[i]))
    return DRIVING_THEORY_RESULT.CRITICAL;
  return questions.filter((q, i) => q.correct === answers[i]).length >=
    passScore
    ? DRIVING_THEORY_RESULT.PASSED
    : DRIVING_THEORY_RESULT.SCORE;
}

export function drivingExamStart(
  state: { licensed: boolean; active: boolean; retryAt: number },
  now: number,
) {
  if (state.licensed) return "licensed";
  if (state.active) return "active";
  return now < state.retryAt ? "cooldown" : "charge";
}

export interface DrivingTracePoint extends Point {
  at: number;
  cityVisit: string;
  correctVehicle: boolean;
}

export interface DrivingTraceSample extends DrivingTracePoint {
  trail: DrivingTracePoint[];
  overflow?: boolean;
}

export const drivingPathKey = (attemptId: string) =>
  "license:path:" + attemptId;
export const DRIVING_PATH_GRACE_MS = SHIPPER_ARRIVAL_SAMPLING.maxMs * 3;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
  const t = Math.max(0, Math.min(1, along));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function gradeDrivingPractice(
  samples: readonly DrivingTraceSample[],
  exam: {
    course: DrivingCourse;
    start: number;
    deadline: number;
    cityVisit: string;
  },
  now: number,
) {
  const { checkpoints, checkpointRadiusM, laneRadiusM, layout, stages } =
    exam.course;
  const revised = layout === DRIVING_COURSE_LAYOUT.FACILITY;
  const narrow = revised
    ? stages?.find(({ kind }) => kind === DRIVING_STAGE.NARROW)
    : undefined;
  const slalom = revised
    ? stages?.find(({ kind }) => kind === DRIVING_STAGE.SLALOM)
    : undefined;
  const barriers = slalom ? drivingA1Barriers(exam.course, slalom.at) : [];
  // API xác nhận xe đã ở trong vòng cọc đầu trước khi mở đồng hồ thi.
  let next = 1;
  let lastAt = exam.start;
  for (const sample of samples) {
    if (sample.at > now) break;
    if (sample.at < exam.start) continue;
    if (
      sample.at < lastAt ||
      sample.at - lastAt > DRIVING_PATH_GRACE_MS ||
      sample.overflow
    )
      return { result: "interrupted", next } as const;
    lastAt = sample.at;
    // Chấm cả chuyển động đã xác thực giữa hai mẫu để bắt việc rời vạch rồi quay lại.
    for (const point of [...sample.trail, sample]) {
      if (point.at > exam.deadline) break;
      if (point.at < exam.start) continue;
      if (point.cityVisit !== exam.cityVisit || !point.correctVehicle)
        return { result: "interrupted", next } as const;
      const target = checkpoints[next]!;
      const from = checkpoints[next - 1]!;
      const tacklingNarrow = narrow && next === narrow.at + 1;
      const laneWidth = tacklingNarrow
        ? DRIVING_A1_PAINT.narrowHalfWidth
        : laneRadiusM;
      const crossedBarrier = barriers.some(
        ({ x, y, side }) =>
          Math.abs(point.x - x) <= DRIVING_A1_PAINT.barrierDepth &&
          (point.y - y) * side >= -DRIVING_A1_PAINT.barrierOverCenter &&
          Math.abs(point.y - y) <= laneRadiusM,
      );
      if (crossedBarrier || segmentDistance(point, from, target) > laneWidth)
        return { result: "off_course", next } as const;
      if (
        distance(point, target) <= checkpointRadiusM &&
        ++next === checkpoints.length
      )
        return { result: "passed", next } as const;
    }
  }
  return {
    result: now >= exam.deadline ? "timeout" : "running",
    next,
  } as const;
}
