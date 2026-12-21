import {
  DRIVING_B_RAMP,
  DRIVING_B_RULES,
  DRIVING_DRILLS,
  DRIVING_STAGE as S,
  type DrivingCourse,
  type DrivingLicense,
} from "@avoria/game-config";

export type Drill = { license: DrivingLicense; kind: string; seconds: number };

export function drillStages(license: DrivingLicense) {
  return DRIVING_DRILLS[license].stages.filter(
    ({ kind }) => kind !== S.START && kind !== S.FINISH,
  );
}

// The training car stalls if it comes to rest again on the climb after restarting.
export function hillStart() {
  const crest =
    DRIVING_B_RAMP.x - DRIVING_B_RAMP.length / 2 + DRIVING_B_RAMP.climb;
  let stopped = false,
    restarted = false;
  let still: { x: number; at: number } | undefined;
  return (x: number, at: number) => {
    if (x < DRIVING_B_RAMP.x - DRIVING_B_RAMP.length / 2 || x >= crest)
      return false;
    if (!still || Math.abs(x - still.x) > DRIVING_B_RULES.stillM) {
      if (stopped && still && x > still.x) restarted = true;
      still = { x, at };
    }
    if (at - still.at < DRIVING_B_RULES.stopMs) return false;
    stopped = true;
    return restarted;
  };
}

export function drillRoute({ license, kind }: Drill) {
  const full = DRIVING_DRILLS[license];
  const stages = full.stages;
  const i = stages.findIndex((stage) => stage.kind === kind);
  const at = stages[i]!.at;
  // Include the approach to the stop line or bay, and the exit after parking.
  const offset =
    kind === S.PARKING
      ? 3
      : kind === S.PARALLEL_PARKING
        ? 2
        : kind === S.CROSSWALK ||
            kind === S.SLOPE ||
            kind === S.RAILWAY ||
            kind === S.SIGNAL
          ? 1
          : 0;
  const first = at - offset;
  const end =
    kind === S.S_BEND
      ? stages[i + 1]!.at - 3
      : kind === S.PARKING
        ? at + 2
        : kind === S.ACCELERATION
          ? at + 2
          : kind === S.SLOPE
            ? at + 1
            : (stages[i + 1]?.at ?? full.checkpoints.length - 1);
  const course: DrivingCourse = {
    ...full,
    checkpoints: full.checkpoints.slice(first, end + 1),
    stages: [{ kind, at: offset }],
  };
  const [from, to] = course.checkpoints;
  const spawn = {
    ...from!,
    riding: true,
    vehicleYaw: Math.atan2(to!.x - from!.x, to!.y - from!.y),
  };
  return { full, course, first, spawn, offset };
}
