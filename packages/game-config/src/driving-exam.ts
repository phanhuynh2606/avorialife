import { z } from "zod";
import { POIS, toHanoiWorld } from "./hanoi-world";
import {
  DRIVING_GROUND,
  DRIVING_GROUND_SOLIDS,
  drivingBIslandBlocks,
  DRIVING_COURSE_LAYOUT,
  DRIVING_PRECINCTS,
  drivingCoursePrecinct,
  drivingFences,
} from "./driving-ground-layout";
export * from "./driving-ground-layout";
import { HANOI_VEHICLE_FOOTPRINTS } from "./hanoi-vehicle-collision";
import { POI_SERVICE, VEHICLE_SHOP_POI, type Point } from "./world";

import {
  DRIVING_STAGE,
  DRIVING_LICENSE,
  DRIVING_FORMER_B_COURSE,
  courseOrigin,
  previousCourseA1,
  previousCourseB,
  sharedCourseA1,
  sharedCourseB,
  formerCourseA1,
  splitCourseB,
  facilityA1,
  facilityB,
  courseA1,
  courseB,
} from "./driving-courses";
export {
  DRIVING_STAGE,
  DRIVING_LICENSE,
  DRIVING_FORMER_B_COURSE,
  type DrivingLicense,
} from "./driving-courses";
export const DRIVING_DRILLS = { A1: courseA1, B: courseB } as const;
export const EXAM_VEHICLES = { A1: "motorbike", B: "car" } as const;
export const DrivingLicenseSchema = z.nativeEnum(DRIVING_LICENSE);
export const DRIVING_EXAM_SHOP_POI = {
  [DRIVING_LICENSE.A1]: VEHICLE_SHOP_POI.CHU_BAY,
  [DRIVING_LICENSE.B]: VEHICLE_SHOP_POI.ANH_KHOA,
} as const;
export const LICENSE_CENTER_POI = POIS.find((p) =>
  p.services?.includes(POI_SERVICE.LICENSE_EXAM),
)!;
// Mốc phố trong bản publish cũ, độc lập với vị trí POI hiện hành.
const legacyPlaza = toHanoiWorld({ x: 60, y: -410 });
const LEGACY_PLAZA_RADIUS = 20;
export const DRIVING_STAGE_NAMES: Readonly<Record<string, string | undefined>> =
  {
    figure_eight: "Vòng số 8",
    narrow: "Đường thẳng hẹp",
    slalom: "Đường có vạch cản",
    bumps: "Đường gồ ghề",
    start: "Xuất phát",
    crosswalk: "Nhường người đi bộ",
    slope: "Dừng và khởi hành ngang dốc",
    wheel_track: "Qua vệt bánh xe và đường vuông góc",
    signal: "Ngã tư có đèn tín hiệu",
    s_bend: "Đường quanh co chữ S",
    parking: "Ghép xe dọc vào nơi đỗ",
    parallel_parking: "Ghép xe ngang vào nơi đỗ",
    railway: "Tạm dừng trước đường sắt",
    acceleration: "Đường thẳng tăng tốc",
    finish: "Kết thúc",
  };

const point = z
  .object({ x: z.number().finite(), y: z.number().finite() })
  .strict();
const courseShape = z
  .object({
    checkpoints: z.array(point).min(3).max(40),
    layout: z
      .number()
      .min(DRIVING_COURSE_LAYOUT.FACILITY)
      .int()
      .max(DRIVING_COURSE_LAYOUT.QCVN)
      .optional(),
    checkpointRadiusM: z.number().positive().max(5),
    laneRadiusM: z.number().positive().max(6),
    stages: z
      .array(
        z
          .object({
            kind: z
              .string()
              .refine((kind) => Object.hasOwn(DRIVING_STAGE_NAMES, kind)),
            at: z.number().int().nonnegative(),
          })
          .strict(),
      )
      .min(1)
      .max(13)
      .optional(),
  })
  .strict();
const course = courseShape.transform((value) => {
  const first = value.checkpoints[0]!;
  // Bản publish cũ và lượt đã trả phí lưu cọc theo tọa độ Quảng Trường Bến Sen.
  if (
    Math.max(
      Math.abs(first.x - legacyPlaza.x),
      Math.abs(first.y - legacyPlaza.y),
    ) > LEGACY_PLAZA_RADIUS
  )
    return value;
  return {
    ...value,
    checkpoints: value.checkpoints.map(({ x, y }) => ({
      x: x - legacyPlaza.x + courseOrigin.x,
      y: y - legacyPlaza.y + courseOrigin.y,
    })),
  };
});

function crossesGroundObstacle(
  from: Point,
  to: Point,
  clearance: number,
  revisedB: boolean,
) {
  if (revisedB) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.25));
    for (let i = 0; i <= steps; i++)
      if (
        drivingBIslandBlocks(
          { x: from.x + (dx * i) / steps, y: from.y + (dy * i) / steps },
          clearance,
        )
      )
        return true;
  }
  const solids = revisedB
    ? drivingFences(DRIVING_PRECINCTS.B)
    : DRIVING_GROUND_SOLIDS;
  return solids.some(({ x, y, w, h }) => {
    let enter = 0;
    let leave = 1;
    for (const [start, end, low, high] of [
      [from.x, to.x, x - clearance, x + w + clearance],
      [from.y, to.y, y - clearance, y + h + clearance],
    ] as const) {
      const delta = end - start;
      if (delta === 0) {
        if (start < low || start > high) return false;
        continue;
      }
      const a = (low - start) / delta;
      const b = (high - start) / delta;
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    }
    return enter <= leave;
  });
}

const groundCourse = course.refine(
  ({ checkpoints, checkpointRadiusM, laneRadiusM, stages, layout }) =>
    checkpointRadiusM <= laneRadiusM &&
    (!stages ||
      (stages[0]?.at === 0 &&
        stages.every(
          (stage, i) =>
            stage.at < checkpoints.length &&
            (i === 0 || stage.at > stages[i - 1]!.at),
        ))) &&
    checkpoints.every((p, i) => {
      const precinct = drivingCoursePrecinct(checkpoints[0]!);
      if (
        precinct
          ? drivingCoursePrecinct(p) !== precinct
          : p.x > 90 - laneRadiusM
      )
        return false;
      const previous = checkpoints[i - 1];
      return (
        p.x >= laneRadiusM &&
        p.x <= DRIVING_GROUND.w - laneRadiusM &&
        p.y >= laneRadiusM &&
        p.y <= DRIVING_GROUND.d - laneRadiusM &&
        !crossesGroundObstacle(
          previous ?? p,
          p,
          laneRadiusM,
          precinct === DRIVING_LICENSE.B && !!layout,
        ) &&
        (!previous ||
          Math.hypot(p.x - previous.x, p.y - previous.y) >
            2 * checkpointRadiusM)
      );
    }),
  "Cọc phải ở vùng đi được, cách nhau hơn đường kính và làn thi phải tránh vật cản",
);

// Câu hỏi trong game dựa trên Luật 36/2024/QH15, điều 9, 10, 11, 15 và 33.
const previousQuestions = [
  {
    text: "Sau khi uống rượu bia, khi nào được lái xe?",
    options: [
      "Khi không còn nồng độ cồn trong máu hoặc hơi thở",
      "Khi chỉ uống một ly",
      "Khi chạy chậm",
    ],
    correct: 0,
    critical: true,
  },
  {
    text: "Đèn đỏ và không có hiệu lệnh khác, bạn làm gì?",
    options: [
      "Chạy tiếp nếu đường vắng",
      "Dừng trước vạch dừng",
      "Bấm còi rồi đi",
    ],
    correct: 1,
    critical: false,
  },
  {
    text: "Trước khi rẽ, bạn cần làm gì?",
    options: [
      "Tăng tốc để rẽ nhanh",
      "Chỉ bấm còi",
      "Quan sát, giảm tốc và bật tín hiệu báo hướng rẽ",
    ],
    correct: 2,
    critical: false,
  },
  {
    text: "Khi đi xe máy, ai phải đội mũ bảo hiểm và cài quai đúng cách?",
    options: [
      "Cả người lái và người ngồi sau",
      "Chỉ người lái",
      "Chỉ người ngồi sau",
    ],
    correct: 0,
    critical: false,
  },
  {
    text: "Trên ô tô đang chạy, ai phải thắt dây an toàn tại chỗ có trang bị dây?",
    options: [
      "Chỉ lái xe",
      "Người lái và người ngồi ở những chỗ đó",
      "Chỉ người ngồi trước",
    ],
    correct: 1,
    critical: false,
  },
];
const question = z
  .object({
    text: z.string().min(1).max(250),
    options: z.array(z.string().min(1).max(140)).min(2).max(6),
    correct: z.number().int().nonnegative(),
    critical: z.boolean(),
    image: z
      .string()
      .regex(/^\/driving-exam\/(signs|situations)\/q\d{4}\.webp$/)
      .optional(),
  })
  .strict()
  .refine(
    (q) => q.correct < q.options.length,
    "Đáp án phải có trong các lựa chọn",
  );

function previousDefault(value: DrivingCourse, previous: DrivingCourse) {
  return (
    value.layout === previous.layout &&
    (value.stages?.length ?? 0) === (previous.stages?.length ?? 0) &&
    (!value.stages ||
      value.stages.every(
        ({ at, kind }, i) =>
          at === previous.stages?.[i]?.at && kind === previous.stages[i]?.kind,
      )) &&
    value.checkpointRadiusM === previous.checkpointRadiusM &&
    value.laneRadiusM === previous.laneRadiusM &&
    value.checkpoints.length === previous.checkpoints.length &&
    value.checkpoints.every(
      ({ x, y }, i) =>
        x === previous.checkpoints[i]?.x && y === previous.checkpoints[i]?.y,
    )
  );
}

const fee = z.number().int().nonnegative().max(1_000_000);
const theoryCount = z.number().int().min(1).max(20);
export const DrivingExamConfigSchema = z
  .object({
    questions: z.array(question).min(1).max(40).optional(),
    questionCount: theoryCount.optional(),
    passScore: theoryCount.optional(),
    questionCountB: theoryCount.optional(),
    passScoreB: theoryCount.optional(),
    feeXu: z
      .object({ A1: fee.default(100), B: fee.default(200) })
      .strict()
      .default({}),
    retryCooldown: z.number().int().positive().max(86_400).default(60),
    practicalSeconds: z.number().int().min(15).max(180).default(120),
    practicalSecondsB: z.number().int().min(15).max(180).default(180),
    courses: z
      .object({
        A1: groundCourse.default(courseA1),
        B: groundCourse.default(courseB),
      })
      .strict()
      .default({}),
  })
  .strict()
  .transform(
    ({
      questions,
      questionCount,
      passScore,
      questionCountB,
      passScoreB,
      ...cfg
    }) => {
      // Chỉ thay bộ mặc định đã publish. Giữ nguyên bộ riêng do Admin chỉnh.
      const oldDefault =
        (questionCount ?? 5) === 5 &&
        (passScore ?? 4) === 4 &&
        JSON.stringify(questions) === JSON.stringify(previousQuestions);
      const custom = oldDefault ? undefined : questions;
      const countA1 = oldDefault ? 7 : (questionCount ?? (custom ? 5 : 7));
      const scoreA1 = oldDefault ? 6 : (passScore ?? (custom ? 4 : 6));
      return {
        ...cfg,
        ...(custom && { questions: custom }),
        questionCount: countA1,
        passScore: scoreA1,
        questionCountB: questionCountB ?? (custom ? countA1 : 10),
        passScoreB: passScoreB ?? (custom ? scoreA1 : 8),
      };
    },
  )
  .refine(
    (cfg) =>
      cfg.passScore <= cfg.questionCount &&
      cfg.passScoreB <= cfg.questionCountB &&
      (!cfg.questions ||
        (Math.max(cfg.questionCount, cfg.questionCountB) <=
          cfg.questions.length &&
          cfg.questions.filter((q) => q.critical).length === 1)),
    "Số câu/điểm sàn không hợp lệ hoặc thiếu đúng một câu điểm liệt",
  )
  .refine(
    ({ courses }) =>
      Object.values(DRIVING_LICENSE).every((license) => {
        const precinct = drivingCoursePrecinct(
          courses[license].checkpoints[0]!,
        );
        return !precinct || precinct === license;
      }),
    "Tuyến thi phải thuộc đúng sân của hạng bằng",
  )
  .transform((cfg) => ({
    ...cfg,
    // Chỉ nâng mặc định cũ khi đọc config Published, lượt đã trả phí đọc schema snapshot riêng.
    courses: {
      A1:
        previousDefault(cfg.courses.A1, facilityA1) ||
        previousDefault(cfg.courses.A1, previousCourseA1) ||
        previousDefault(cfg.courses.A1, sharedCourseA1) ||
        previousDefault(cfg.courses.A1, formerCourseA1)
          ? courseA1
          : cfg.courses.A1,
      B:
        previousDefault(cfg.courses.B, facilityB) ||
        previousDefault(cfg.courses.B, previousCourseB) ||
        previousDefault(cfg.courses.B, sharedCourseB) ||
        previousDefault(cfg.courses.B, splitCourseB) ||
        previousDefault(cfg.courses.B, DRIVING_FORMER_B_COURSE)
          ? courseB
          : cfg.courses.B,
    },
  }))
  .default({});

export type DrivingCourse = z.infer<typeof course>;

export const DRIVING_A1_PAINT = {
  narrowHalfWidth: 1.36,
  barrierOverCenter: 0.15,
  barrierDepth: 0.17,
} as const;

export function drivingA1Barriers(course: DrivingCourse, at: number) {
  const start = course.checkpoints[at];
  if (!start) return [];
  return course.checkpoints.slice(at + 1, at + 5).map(({ x }, index) => ({
    x,
    y: start.y,
    side: index % 2 === 0 ? -1 : 1,
  }));
}

// Luật chấm từng bài sân B mới, bám sa hình thật nhưng nới cho điều khiển bàn phím.
export const DRIVING_B_RULES = {
  // Dừng hẳn: tâm xe xê dịch dưới stillM trong ít nhất stopMs.
  stopMs: 1000,
  stillM: 0.1,
  // Đầu xe phải dừng trong khoảng này phía trước vạch, không chạm vạch.
  stopWindowM: 2,
  rollbackM: 0.5,
  trackLengthM: 4,
  trackToleranceM: 0.45,
  reverseFraction: 0.8,
  noseM: HANOI_VEHICLE_FOOTPRINTS.car![2],
  // Bài 9: phải đạt 20 km/h như sa hình thật, đo tốc độ qua từng quãng 0,4 giây.
  minAccelerationMps: 20 / 3.6,
  speedWindowMs: 400,
  // Bài 7 và 10: tâm xe dừng cách tâm ô đỗ không quá mức này.
  parkToleranceM: 1.2,
  // Chu kỳ đèn ngã tư tính từ hạn thi để client và server cùng thấy một màu.
  signal: { redMs: 6000, greenMs: 8000, yellowMs: 2000, graceMs: 500 },
} as const;

/** Sa hình tính như thi thật: đủ 100 điểm, mỗi lỗi trừ 5, từ 80 điểm là đậu. */
export const DRIVING_SCORE = { full: 100, fault: 5, pass: 80 } as const;
export const drivingScore = (faults: number) =>
  Math.max(0, DRIVING_SCORE.full - faults * DRIVING_SCORE.fault);

export const DRIVING_SIGNAL_LAMP = { RED: 0, YELLOW: 1, GREEN: 2 } as const;
export type DrivingSignalLamp =
  (typeof DRIVING_SIGNAL_LAMP)[keyof typeof DRIVING_SIGNAL_LAMP];

export function drivingSignalLamp(ms: number): DrivingSignalLamp {
  const { redMs, greenMs, yellowMs } = DRIVING_B_RULES.signal;
  const cycle = redMs + greenMs + yellowMs;
  const t = ((ms % cycle) + cycle) % cycle;
  if (t < redMs) return DRIVING_SIGNAL_LAMP.RED;
  return t < redMs + greenMs
    ? DRIVING_SIGNAL_LAMP.GREEN
    : DRIVING_SIGNAL_LAMP.YELLOW;
}

// Vị trí vạch dừng so với cọc của bài, đo dọc hướng xe chạy (âm là trước cọc).
export function drivingStopLineOffset(
  kind: string,
  laneRadiusM: number,
  layout?: number,
) {
  if (kind === DRIVING_STAGE.CROSSWALK) return -2.4;
  if (kind === DRIVING_STAGE.SLOPE) return 0;
  if (kind === DRIVING_STAGE.RAILWAY)
    return layout === DRIVING_COURSE_LAYOUT.QCVN ? -5.7 : -2.6;
  if (kind === DRIVING_STAGE.SIGNAL) return -(laneRadiusM + 1.8);
  return undefined;
}

// Tâm ô đỗ so với cọc bài đỗ, đo theo hướng xe tiến vào.
export const DRIVING_BAY_OFFSET: Partial<Record<string, number>> = {
  [DRIVING_STAGE.PARKING]: -0.9,
  [DRIVING_STAGE.PARALLEL_PARKING]: -1.3,
};

// Ngã tư và ô đỗ lấy hướng xe đi tới; các bài khác lấy hướng xe rời cọc.
export function drivingStageAxis(
  course: DrivingCourse,
  at: number,
  kind: string,
) {
  const p = course.checkpoints[at]!;
  const before = course.checkpoints[at - 1];
  const after = course.checkpoints[at + 1];
  const arrive =
    !after ||
    kind === DRIVING_STAGE.PARKING ||
    kind === DRIVING_STAGE.PARALLEL_PARKING ||
    (kind === DRIVING_STAGE.SIGNAL && !!course.layout);
  const from = arrive && before ? before : p;
  const to = arrive && before ? p : (after ?? p);
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

export function drivingStopLines(course: DrivingCourse) {
  if (!course.layout) return [];
  return (course.stages ?? []).flatMap(({ kind, at }) => {
    const offset = drivingStopLineOffset(
      kind,
      course.laneRadiusM,
      course.layout,
    );
    if (offset === undefined) return [];
    const p = course.checkpoints[at]!;
    const dir = drivingStageAxis(course, at, kind);
    return [
      { kind, at, x: p.x + dir.x * offset, y: p.y + dir.y * offset, dir },
    ];
  });
}

export function drivingParkingBays(course: DrivingCourse) {
  if (!course.layout) return [];
  return (course.stages ?? []).flatMap(({ kind, at }) => {
    const offset = DRIVING_BAY_OFFSET[kind];
    if (offset === undefined) return [];
    const p = course.checkpoints[at]!;
    const dir = drivingStageAxis(course, at, kind);
    return [{ kind, at, x: p.x + dir.x * offset, y: p.y + dir.y * offset }];
  });
}

export const DrivingExamSnapshotSchema = z.object({
  questions: z.array(question),
  passScore: z.number().int().positive(),
  retryCooldown: z.number().int().positive(),
  practicalSeconds: z.number().int().positive(),
  course: groundCourse,
});
