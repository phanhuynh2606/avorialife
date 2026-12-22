import {
  DRIVING_THEORY_RESULT,
  type DrivingFault,
  type DrivingPracticeReport,
} from "@avoria/contracts";
import {
  DRIVING_A1_PAINT,
  DRIVING_B_RAMP,
  DRIVING_COURSE_LAYOUT,
  DRIVING_STAGE,
  drivingA1Barriers,
  DRIVING_B_RULES,
  DRIVING_SCORE,
  DRIVING_SIGNAL_LAMP,
  drivingParkingBays,
  drivingScore,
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

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
  const t = Math.max(0, Math.min(1, along));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Xe đi ngoài vòng đích nhưng đã nằm trong làn kế tiếp thì vẫn tính là qua cọc. Đoạn quay đầu lùi xe bắt buộc phải tới vòng. */
function enteredNextLane(p: Point, before: Point, corner: Point, after: Point | undefined, lane: number) {
  if (!after) return false;
  const [ax, ay] = [corner.x - before.x, corner.y - before.y];
  const [bx, by] = [after.x - corner.x, after.y - corner.y];
  const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by));
  return (
    cos > -0.5 &&
    (p.x - corner.x) * bx + (p.y - corner.y) * by > 0 &&
    segmentDistance(p, corner, after) <= lane
  );
}

export type DrivingPoint = Point & { at: number; yaw?: number };
export interface DrivingGrade {
  result: "running" | DrivingPracticeReport["result"];
  /** Cọc đang phải tới. */
  next: number;
  faults: readonly DrivingFault[];
}

// Đã ra vạch thì phải vào sâu hơn ngần này mới tính là trở lại làn, để đi sát mép không bị trừ liên tục.
const LANE_RETURN_M = 0.3;

/**
 * Chấm sa hình theo từng vị trí xe. Mắc lỗi chỉ trừ điểm rồi chạy tiếp; trượt khi dưới điểm đậu hoặc hết giờ.
 * `from` nối tiếp lượt đang chạy dở sau khi tải lại trang.
 */
export function drivingGrader(
  course: DrivingCourse,
  deadline: number,
  from: Pick<DrivingGrade, "next" | "faults"> = { next: 1, faults: [] },
) {
  const { checkpoints, checkpointRadiusM, laneRadiusM, layout, stages } = course;
  const revised = !!layout;
  const qcvn = layout === DRIVING_COURSE_LAYOUT.QCVN;
  const stageOf = (kind: string) => stages?.find((stage) => stage.kind === kind);
  const narrow = revised ? stageOf(DRIVING_STAGE.NARROW) : undefined;
  const slalom = revised ? stageOf(DRIVING_STAGE.SLALOM) : undefined;
  const barriers = slalom ? drivingA1Barriers(course, slalom.at) : [];
  const rules = DRIVING_B_RULES;
  const stopLines = drivingStopLines(course);
  const bays = drivingParkingBays(course);
  const acceleration = revised ? stageOf(DRIVING_STAGE.ACCELERATION) : undefined;
  const garage = qcvn && bays.find((b) => b.kind === DRIVING_STAGE.PARKING);
  const track = qcvn && stageOf(DRIVING_STAGE.WHEEL_TRACK);
  const slope = qcvn && stageOf(DRIVING_STAGE.SLOPE);

  const faults = [...from.faults];
  let next = from.next;
  let result: DrivingGrade["result"] = "running";
  // Bắt đầu ngoài làn (vừa tải lại trang) thì chưa trừ điểm.
  let outside = true;
  let rolledBack = false;
  let leftTrack = false;
  let furthest = -Infinity;
  let previous: DrivingPoint | undefined;
  let moving = 0,
    reversing = 0;
  const stopped = new Set<number>();
  const parked = new Set(
    bays.flatMap(({ at }, i) => (next > at + 1 ? [i] : [])),
  );
  const lineAlong: (number | undefined)[] = [];
  let still: DrivingPoint | undefined;
  let speedFrom: DrivingPoint | undefined;
  let topSpeed = acceleration && next > acceleration.at + 1 ? Infinity : 0;
  // Đèn đỏ chỉ tính khi đỏ cả trước và sau graceMs, để người chơi không bị bắt lỗi lúc đèn vừa đổi.
  const red = (at: number) =>
    [-1, 1].every(
      (side) =>
        drivingSignalLamp(at - deadline + side * rules.signal.graceMs) ===
        DRIVING_SIGNAL_LAMP.RED,
    );

  // Bài phải xong trước khi xe rời đoạn của nó.
  const checkUnfinished = () => {
    for (const [i, { at }] of bays.entries())
      if (next > at + 1 && !parked.has(i)) {
        faults.push("no_park");
        parked.add(i);
      }
    if (
      acceleration &&
      next > acceleration.at + 1 &&
      topSpeed < rules.minAccelerationMps
    ) {
      faults.push("too_slow");
      topSpeed = Infinity;
    }
  };

  const drive = (point: DrivingPoint) => {
    if (
      slope &&
      (next === slope.at || next === slope.at + 1) &&
      point.x >= DRIVING_B_RAMP.x - DRIVING_B_RAMP.length / 2 &&
      point.x <=
        DRIVING_B_RAMP.x - DRIVING_B_RAMP.length / 2 + DRIVING_B_RAMP.climb
    ) {
      furthest = Math.max(furthest, point.x);
      if (!rolledBack && furthest - point.x > rules.rollbackM) {
        rolledBack = true;
        faults.push("rollback");
      }
    }
    if (track && !leftTrack && next === track.at + 1) {
      const start = checkpoints[track.at]!;
      const along = start.x - point.x;
      if (
        along >= 0 &&
        along <= rules.trackLengthM &&
        Math.abs(point.y - start.y) > rules.trackToleranceM
      ) {
        leftTrack = true;
        faults.push("wheel_track");
      }
    }
    if (
      garage &&
      next >= garage.at - 1 &&
      next <= garage.at + 1 &&
      !parked.has(bays.indexOf(garage)) &&
      previous &&
      point.yaw !== undefined &&
      distance(previous, point) > 0.001
    ) {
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
    const before = checkpoints[next - 1]!;
    const tacklingNarrow =
      narrow && next === narrow.at + 1 && (!qcvn || point.x >= before.x);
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
    const off = segmentDistance(point, before, target);
    if (crossedBarrier || off > laneWidth) {
      if (!outside) faults.push("off_course");
      outside = true;
    } else if (off <= laneWidth - LANE_RETURN_M) outside = false;
    if (!still || distance(point, still) > rules.stillM) still = point;
    const halted = point.at - still.at >= rules.stopMs;
    for (const [i, line] of stopLines.entries()) {
      if (next < line.at || next > line.at + 1) continue;
      const along =
        (point.x - line.x) * line.dir.x + (point.y - line.y) * line.dir.y;
      const nose = along + rules.noseM;
      const noseBefore = lineAlong[i];
      lineAlong[i] = nose;
      if (line.kind === DRIVING_STAGE.SIGNAL) {
        if (
          noseBefore !== undefined &&
          noseBefore <= 0 &&
          nose > 0 &&
          red(point.at)
        )
          faults.push("red_light");
        continue;
      }
      // Nối lại lượt khi xe đã qua vạch thì không bắt dừng lần nữa.
      if (noseBefore === undefined && along > 0) stopped.add(i);
      if (halted && nose <= 0 && nose >= -(qcvn ? rules.stopWindowM : 5))
        stopped.add(i);
      if (along > 0 && !stopped.has(i)) {
        stopped.add(i);
        faults.push("no_stop");
      }
    }
    for (const [i, bay] of bays.entries())
      if (
        halted &&
        !parked.has(i) &&
        next >= bay.at &&
        next <= bay.at + 1 &&
        distance(point, bay) <= rules.parkToleranceM
      ) {
        if (
          bay === garage &&
          (!moving || reversing / moving < rules.reverseFraction)
        )
          faults.push("no_reverse");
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
      enteredNextLane(point, before, target, checkpoints[next + 1], laneRadiusM)
    ) {
      next++;
      checkUnfinished();
    }
  };

  return (point: DrivingPoint): DrivingGrade => {
    if (result === "running") {
      if (point.at > deadline) result = "timeout";
      else {
        drive(point);
        if (drivingScore(faults.length) < DRIVING_SCORE.pass) result = "score";
        else if (next === checkpoints.length) result = "passed";
      }
    }
    return { result, next, faults };
  };
}
