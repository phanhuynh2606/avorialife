import { z } from "zod";
import { POIS, toHanoiWorld } from "./hanoi-world";
import { POI_SERVICE, VEHICLE_SHOP_POI } from "./world";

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
  w: 56,
  d: 70,
  door: { x: 28, y: 67, r: 2 },
} as const;
const courseOrigin = { x: 8, y: 32 };

const point = z
  .object({ x: z.number().finite(), y: z.number().finite() })
  .strict();
const courseShape = z
  .object({
    checkpoints: z.array(point).min(3).max(40),
    checkpointRadiusM: z.number().positive().max(5),
    laneRadiusM: z.number().positive().max(6),
  })
  .strict();
const course = courseShape.transform((value) => {
  const first = value.checkpoints[0]!;
  // Bản publish cũ và lượt đã trả phí lưu cọc theo tọa độ Quảng Trường Bến Sen.
  if (
    Math.max(Math.abs(first.x - legacyPlaza.x), Math.abs(first.y - legacyPlaza.y)) >
    LEGACY_PLAZA_RADIUS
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
const groundCourse = course.refine(
  ({ checkpoints, checkpointRadiusM, laneRadiusM }) =>
    checkpointRadiusM <= laneRadiusM &&
    checkpoints.every((p, i) => {
      const previous = checkpoints[i - 1];
      return (
        p.x >= laneRadiusM &&
        p.x <= DRIVING_GROUND.w - laneRadiusM &&
        p.y >= laneRadiusM &&
        p.y <= DRIVING_GROUND.d - laneRadiusM &&
        (!previous ||
          Math.hypot(p.x - previous.x, p.y - previous.y) >
            2 * checkpointRadiusM)
      );
    }),
  "Cọc phải ở vùng đi được, cách nhau hơn đường kính và nằm trong vạch",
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

const courseA1 = {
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
const courseB = {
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
  .default({});

export type DrivingCourse = z.infer<typeof course>;
export const DrivingExamSnapshotSchema = z.object({
  questions: z.array(question),
  passScore: z.number().int().positive(),
  retryCooldown: z.number().int().positive(),
  practicalSeconds: z.number().int().positive(),
  course: groundCourse,
});
