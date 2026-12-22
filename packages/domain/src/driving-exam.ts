import {
  DRIVING_THEORY_RESULT,
  type DrivingTracePoint,
} from "@avoria/contracts";
import {
  SHIPPER_ARRIVAL_SAMPLING,
  DRIVING_A1_PAINT,
  DRIVING_B_RAMP,
  DRIVING_COURSE_LAYOUT,
  DRIVING_STAGE,
  drivingA1Barriers,
  DRIVING_B_RULES,
  DRIVING_SIGNAL_LAMP,
  drivingParkingBays,
  drivingSignalLamp,
  drivingStopLines,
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

export type { DrivingTracePoint };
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

/** Xe ôm góc vuông sát phía trong đi ngoài vòng đích nhưng đã nằm trong làn kế tiếp: vẫn tính là qua góc. */
function turnedCorner(p: Point, from: Point, corner: Point, after: Point | undefined, lane: number) {
  if (!after) return false;
  const [ax, ay] = [corner.x - from.x, corner.y - from.y];
  const [bx, by] = [after.x - corner.x, after.y - corner.y];
  const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by));
  return (
    Math.abs(cos) < 0.5 &&
    (p.x - corner.x) * bx + (p.y - corner.y) * by > 0 &&
    segmentDistance(p, corner, after) <= lane
  );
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
  const revised = !!layout;
  const qcvn = layout === DRIVING_COURSE_LAYOUT.QCVN;
  const narrow = revised
    ? stages?.find(({ kind }) => kind === DRIVING_STAGE.NARROW)
    : undefined;
  const slalom = revised
    ? stages?.find(({ kind }) => kind === DRIVING_STAGE.SLALOM)
    : undefined;
  const barriers = slalom ? drivingA1Barriers(exam.course, slalom.at) : [];
  const rules = DRIVING_B_RULES;
  const stopLines = drivingStopLines(exam.course);
  const bays = drivingParkingBays(exam.course);
  const acceleration = revised
    ? stages?.find(({ kind }) => kind === DRIVING_STAGE.ACCELERATION)
    : undefined;
  const garage = qcvn && bays.find((b) => b.kind === DRIVING_STAGE.PARKING);
  const track =
    qcvn && stages?.find((s) => s.kind === DRIVING_STAGE.WHEEL_TRACK);
  const slope = qcvn && stages?.find((s) => s.kind === DRIVING_STAGE.SLOPE);
  let furthest = -Infinity;
  let previous: DrivingTracePoint | undefined;
  let moving = 0,
    reversing = 0;
  const stopped = new Set<number>();
  const parked = new Set<number>();
  const lineAlong: (number | undefined)[] = [];
  let still: DrivingTracePoint | undefined;
  let speedFrom: DrivingTracePoint | undefined;
  let topSpeed = 0;
  // Đèn đỏ chỉ tính khi đỏ cả trước và sau graceMs, bù độ trễ mạng.
  const red = (at: number) =>
    [-1, 1].every(
      (side) =>
        drivingSignalLamp(at - exam.deadline + side * rules.signal.graceMs) ===
        DRIVING_SIGNAL_LAMP.RED,
    );
  // Bài phải xong trước khi xe rời đoạn của nó; trả về lỗi nếu còn thiếu.
  const unfinished = () => {
    if (bays.some(({ at }, i) => next > at + 1 && !parked.has(i)))
      return "no_park" as const;
    if (
      acceleration &&
      next > acceleration.at + 1 &&
      topSpeed < rules.minAccelerationMps
    )
      return "too_slow" as const;
    return undefined;
  };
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
      if (
        slope &&
        (next === slope.at || next === slope.at + 1) &&
        point.x >= DRIVING_B_RAMP.x - DRIVING_B_RAMP.length / 2 &&
        point.x <=
          DRIVING_B_RAMP.x - DRIVING_B_RAMP.length / 2 + DRIVING_B_RAMP.climb
      ) {
        furthest = Math.max(furthest, point.x);
        if (furthest - point.x > rules.rollbackM)
          return { result: "rollback", next } as const;
      }
      if (track && next === track.at + 1) {
        const start = checkpoints[track.at]!;
        const along = start.x - point.x;
        if (
          along >= 0 &&
          along <= rules.trackLengthM &&
          Math.abs(point.y - start.y) > rules.trackToleranceM
        )
          return { result: "wheel_track", next } as const;
      }
      if (
        garage &&
        next >= garage.at - 1 &&
        next <= garage.at + 1 &&
        !parked.has(bays.indexOf(garage)) &&
        previous &&
        distance(previous, point) > 0.001
      ) {
        if (point.yaw === undefined || !Number.isFinite(point.yaw))
          return { result: "update_required", next } as const;
        moving++;
        if (
          (point.x - previous.x) * Math.sin(point.yaw) +
            (point.y - previous.y) * Math.cos(point.yaw) <
          0
        )
          reversing++;
      }
      previous = point;
      const target = checkpoints[next]!;
      const from = checkpoints[next - 1]!;
      const tacklingNarrow =
        narrow && next === narrow.at + 1 && (!qcvn || point.x >= from.x);
      const laneWidth = tacklingNarrow
        ? qcvn
          ? 0.6
          : DRIVING_A1_PAINT.narrowHalfWidth
        : laneRadiusM;
      const crossedBarrier = barriers.some(
        ({ x, y, side }) =>
          Math.abs(point.x - x) <= DRIVING_A1_PAINT.barrierDepth &&
          (point.y - y) * side >= -DRIVING_A1_PAINT.barrierOverCenter &&
          Math.abs(point.y - y) <= laneRadiusM,
      );
      if (crossedBarrier || segmentDistance(point, from, target) > laneWidth)
        return { result: "off_course", next } as const;
      if (!still || distance(point, still) > rules.stillM) still = point;
      const halted = point.at - still.at >= rules.stopMs;
      for (const [i, line] of stopLines.entries()) {
        if (next < line.at || next > line.at + 1) continue;
        const along =
          (point.x - line.x) * line.dir.x + (point.y - line.y) * line.dir.y;
        const nose = along + rules.noseM;
        const before = lineAlong[i];
        lineAlong[i] = nose;
        if (line.kind === DRIVING_STAGE.SIGNAL) {
          if (before !== undefined && before <= 0 && nose > 0 && red(point.at))
            return { result: "red_light", next } as const;
          continue;
        }
        if (halted && nose <= 0 && nose >= -(qcvn ? rules.stopWindowM : 5))
          stopped.add(i);
        if (along > 0 && !stopped.has(i))
          return { result: "no_stop", next } as const;
      }
      for (const [i, bay] of bays.entries())
        if (
          halted &&
          next >= bay.at &&
          next <= bay.at + 1 &&
          distance(point, bay) <= rules.parkToleranceM
        ) {
          if (
            bay === garage &&
            (!moving || reversing / moving < rules.reverseFraction)
          )
            return { result: "no_reverse", next } as const;
          parked.add(i);
        }
      if (acceleration && next === acceleration.at + 1) {
        speedFrom ??= point;
        const elapsed = point.at - speedFrom.at;
        if (elapsed >= rules.speedWindowMs) {
          topSpeed = Math.max(
            topSpeed,
            (distance(point, speedFrom) * 1000) / elapsed,
          );
          speedFrom = point;
        }
      }
      if (
        distance(point, target) <= checkpointRadiusM ||
        turnedCorner(point, from, target, checkpoints[next + 1], laneRadiusM)
      ) {
        next++;
        const missing = unfinished();
        if (missing) return { result: missing, next } as const;
        if (next === checkpoints.length)
          return { result: "passed", next } as const;
      }
    }
  }
  return {
    result: now >= exam.deadline ? "timeout" : "running",
    next,
  } as const;
}
