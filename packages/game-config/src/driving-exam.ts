import { z } from "zod";
import { POIS, toHanoiWorld } from "./hanoi-world";
import { POI_SERVICE, VEHICLE_SHOP_POI, type Point } from "./world";

export const DRIVING_LICENSE = { A1: "A1", B: "B" } as const;
export type DrivingLicense =
  (typeof DRIVING_LICENSE)[keyof typeof DRIVING_LICENSE];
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
export const DRIVING_GROUND = {
  code: "bai_sat_hach",
  kind: "driving_ground",
  name: "Bãi sát hạch",
  w: 90,
  d: 110,
  door: { x: 45, y: 106, r: 2 },
} as const;
const courseOrigin = { x: 8, y: 32 };

export const DRIVING_B_ISLANDS = [
  { x: 57.7, y: 26.5, w: 6.1, h: 14.5, radius: 2.3 },
  { x: 57.7, y: 59.5, w: 12.8, h: 29.5, radius: 3.2 },
  { x: 83.2, y: 62.5, w: 3.7, h: 15, radius: 1.35 },
  { x: 82.0, y: 32.0, w: 4.9, h: 19.2, radius: 1.85 },
] as const;

export const DRIVING_A1_ISLANDS = [
  { x: 13.3, y: 30.5, w: 5.4, h: 5.4, radius: 2.7 },
  { x: 14.3, y: 15.3, w: 5.4, h: 5.4, radius: 2.7 },
  { x: 7, y: 51, w: 36, h: 25, radius: 3.2 },
] as const;

export const DRIVING_GROUND_OBSTACLES = {
  office: { x: 8, y: 85, w: 20, h: 10 },
  tower: { x: 34, y: 83, w: 4, h: 4 },
  booth: { x: 47, y: 101, w: 3, h: 3 },
  parkedCars: { x: 67, y: 99, w: 16, h: 6 },
  bLoopIsland: DRIVING_B_ISLANDS[0],
  bCenterIsland: DRIVING_B_ISLANDS[1],
  bParkingIsland: DRIVING_B_ISLANDS[2],
  bBendIsland: DRIVING_B_ISLANDS[3],
} as const;

export const DRIVING_STAGE = {
  FIGURE_EIGHT: "figure_eight",
  NARROW: "narrow",
  SLALOM: "slalom",
  BUMPS: "bumps",
  START: "start",
  CROSSWALK: "crosswalk",
  SLOPE: "slope",
  SIGNAL: "signal",
  S_BEND: "s_bend",
  PARKING: "parking",
  RAILWAY: "railway",
  ACCELERATION: "acceleration",
  FINISH: "finish",
} as const;
type DrivingStage = (typeof DRIVING_STAGE)[keyof typeof DRIVING_STAGE];
export const DRIVING_STAGE_NAMES: Readonly<Record<string, string | undefined>> =
  {
    figure_eight: "Vòng số 8",
    narrow: "Đường thẳng hẹp",
    slalom: "Đường có vạch cản",
    bumps: "Đường gồ ghề",
    start: "Xuất phát",
    crosswalk: "Nhường người đi bộ",
    slope: "Dừng và khởi hành ngang dốc",
    signal: "Ngã tư có đèn tín hiệu",
    s_bend: "Đường quanh co chữ S",
    parking: "Ghép xe dọc vào nơi đỗ",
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

function crossesGroundObstacle(from: Point, to: Point, clearance: number) {
  return Object.values(DRIVING_GROUND_OBSTACLES).some(({ x, y, w, h }) => {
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
  ({ checkpoints, checkpointRadiusM, laneRadiusM, stages }) =>
    checkpointRadiusM <= laneRadiusM &&
    (!stages ||
      (stages[0]?.at === 0 &&
        stages.every(
          (stage, i) =>
            stage.at < checkpoints.length &&
            (i === 0 || stage.at > stages[i - 1]!.at),
        ))) &&
    checkpoints.every((p, i) => {
      const previous = checkpoints[i - 1];
      return (
        p.x >= laneRadiusM &&
        p.x <= DRIVING_GROUND.w - laneRadiusM &&
        p.y >= laneRadiusM &&
        p.y <= DRIVING_GROUND.d - laneRadiusM &&
        !crossesGroundObstacle(previous ?? p, p, laneRadiusM) &&
        (!previous ||
          Math.hypot(p.x - previous.x, p.y - previous.y) >
            2 * checkpointRadiusM)
      );
    }),
  "Cọc phải ở vùng đi được, cách nhau hơn đường kính và làn thi phải tránh vật cản",
);

// Câu hỏi trong game dựa trên Luật 36/2024/QH15, điều 9, 10, 11, 15 và 33.
const questions = [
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
  })
  .strict()
  .refine(
    (q) => q.correct < q.options.length,
    "Đáp án phải có trong các lựa chọn",
  );

const checkpoints = (offsets: readonly (readonly [number, number])[]) =>
  offsets.map(([x, y]) => ({ x: courseOrigin.x + x, y: courseOrigin.y + y }));

const previousCourseA1 = {
  checkpoints: checkpoints([
    [14, -16],
    [12, -21],
    [7, -23],
    [2, -21],
    [0, -16],
    [2, -11],
    [7, -9],
    [12, -11],
    [14, -16],
    [16, -21],
    [21, -23],
    [26, -21],
    [28, -16],
    [26, -11],
    [21, -9],
    [16, -11],
    [14, -16],
  ]),
  checkpointRadiusM: 1.65,
  laneRadiusM: 2.15,
};
const previousCourseB = {
  checkpoints: checkpoints([
    [6, 18],
    [11, 18],
    [15, 17],
    [19, 20],
    [22, 24],
    [26, 27],
    [30, 26],
    [33, 22],
  ]),
  checkpointRadiusM: 1.8,
  laneRadiusM: 2.8,
};

function markedCourse(
  layout: readonly (readonly [number, number, DrivingStage?])[],
  checkpointRadiusM: number,
  laneRadiusM: number,
) {
  return {
    checkpoints: layout.map(([x, y]) => ({ x, y })),
    checkpointRadiusM,
    laneRadiusM,
    stages: layout.flatMap(([, , kind], at) => (kind ? [{ kind, at }] : [])),
  };
}

const S = DRIVING_STAGE;
const courseA1 = markedCourse(
  [
    [8, 44, S.FIGURE_EIGHT],
    [11, 39],
    [16, 40],
    [21, 38],
    [23, 34],
    [22, 30],
    [18, 26],
    [14, 28],
    [10, 31],
    [9, 35],
    [11, 39],
    [16, 40],
    [21, 38],
    [23, 34],
    [22, 30],
    [18, 26],
    [14, 23],
    [11, 19],
    [11, 15],
    [15, 11],
    [20, 11],
    [24, 14],
    [25, 19],
    [29, 22, S.NARROW],
    [40, 22],
    [45, 22],
    [48, 24],
    [49, 27],
    [47.5, 30],
    [44, 31, S.SLALOM],
    [40, 29.5],
    [36, 32.5],
    [32, 29.5],
    [28, 31],
    [25, 33],
    [24, 36.5],
    [26, 40],
    [30, 42, S.BUMPS],
    [39, 42],
    [47, 42],
  ],
  1.25,
  2.05,
);

const courseB = markedCourse(
  [
    [54, 99, S.START],
    [54, 87, S.CROSSWALK],
    [54, 73, S.SLOPE],
    [54, 57, S.SIGNAL],
    [54, 32],
    [54, 24, S.S_BEND],
    [58, 17],
    [65, 14],
    [72, 17],
    [75, 24],
    [73, 30],
    [68, 35],
    [67, 42],
    [71, 49],
    [76, 54],
    [78, 59],
    [80, 64],
    [80, 74, S.PARKING],
    [80, 65],
    [80, 74],
    [78, 81, S.RAILWAY],
    [78, 86],
    [76, 90],
    [71, 94, S.ACCELERATION],
    [63, 94],
    [58, 94, S.FINISH],
  ],
  1.6,
  2.8,
);

function previousDefault(value: DrivingCourse, previous: DrivingCourse) {
  return (
    !value.stages &&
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
export const DrivingExamConfigSchema = z
  .object({
    questions: z.array(question).min(1).max(40).default(questions),
    questionCount: z.number().int().min(1).max(20).default(5),
    passScore: z.number().int().min(1).max(20).default(4),
    feeXu: z
      .object({ A1: fee.default(100), B: fee.default(200) })
      .strict()
      .default({}),
    retryCooldown: z.number().int().positive().max(86_400).default(60),
    practicalSeconds: z.number().int().min(15).max(180).default(120),
    courses: z
      .object({
        A1: groundCourse.default(courseA1),
        B: groundCourse.default(courseB),
      })
      .strict()
      .default({}),
  })
  .strict()
  .refine(
    (cfg) =>
      cfg.passScore <= cfg.questionCount &&
      cfg.questionCount <= cfg.questions.length &&
      cfg.questions.filter((q) => q.critical).length === 1,
    "Số câu/điểm sàn không hợp lệ hoặc thiếu đúng một câu điểm liệt",
  )
  .transform((cfg) => ({
    ...cfg,
    // Chỉ nâng mặc định cũ khi đọc config Published, lượt đã trả phí đọc schema snapshot riêng.
    courses: {
      A1: previousDefault(cfg.courses.A1, previousCourseA1)
        ? courseA1
        : cfg.courses.A1,
      B: previousDefault(cfg.courses.B, previousCourseB)
        ? courseB
        : cfg.courses.B,
    },
  }))
  .default({});

export type DrivingCourse = z.infer<typeof course>;
export const DrivingExamSnapshotSchema = z.object({
  questions: z.array(question),
  passScore: z.number().int().positive(),
  retryCooldown: z.number().int().positive(),
  practicalSeconds: z.number().int().positive(),
  course: groundCourse,
});
