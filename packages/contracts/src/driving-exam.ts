import { z } from "zod";

export const DrivingYawSchema = z.number().finite().min(-Math.PI).max(Math.PI);
export const DRIVING_EXAM_ACTION = {
  START: "start",
  THEORY: "theory",
  SAFETY: "safety",
  JUDGE: "judge",
  ABANDON: "abandon",
} as const;

/** Lỗi sa hình, mỗi lỗi trừ điểm chứ không dừng lượt thi. */
export const DrivingFaultSchema = z.enum([
  "off_course",
  "no_stop",
  "red_light",
  "rollback",
  "wheel_track",
  "no_reverse",
  "no_park",
  "too_slow",
]);
export type DrivingFault = z.infer<typeof DrivingFaultSchema>;
/** Kết quả sa hình do client chấm; máy chủ chỉ lưu. */
const DrivingPracticeReportSchema = z
  .object({
    result: z.enum(["passed", "score", "timeout"]),
    faults: z.array(DrivingFaultSchema).max(20),
  })
  .strict();
export type DrivingPracticeReport = z.infer<typeof DrivingPracticeReportSchema>;

const attempt = { attemptId: z.string().uuid() };
export const DrivingExamCommandSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal(DRIVING_EXAM_ACTION.START),
      license: z.string().max(2),
    })
    .strict(),
  z
    .object({
      action: z.literal(DRIVING_EXAM_ACTION.THEORY),
      ...attempt,
      answers: z.array(z.number().int().min(0).max(5)).min(1).max(20),
    })
    .strict(),
  z
    .object({ action: z.literal(DRIVING_EXAM_ACTION.SAFETY), ...attempt })
    .strict(),
  z
    .object({
      action: z.literal(DRIVING_EXAM_ACTION.JUDGE),
      ...attempt,
      /** Bỏ trống để đóng lượt đã hết giờ mà client không báo kết quả. */
      report: DrivingPracticeReportSchema.optional(),
    })
    .strict(),
  z
    .object({ action: z.literal(DRIVING_EXAM_ACTION.ABANDON), ...attempt })
    .strict(),
]);
export type DrivingExamCommand = z.infer<typeof DrivingExamCommandSchema>;

export const DRIVING_EXAM_PHASE = {
  THEORY: "THEORY",
  SAFETY: "SAFETY",
  PRACTICE: "PRACTICE",
  FAILED: "FAILED",
  PASSED: "PASSED",
} as const;

export const DRIVING_THEORY_RESULT = {
  PASSED: "passed",
  SCORE: "theory",
  CRITICAL: "theory_critical",
} as const;

const point = z.object({ x: z.number(), y: z.number() });
export const DrivingExamViewSchema = z.object({
  id: z.string().uuid(),
  license: z.string(),
  phase: z.nativeEnum(DRIVING_EXAM_PHASE),
  deadlineAt: z.string().datetime().nullable(),
  retryAt: z.string().datetime().nullable(),
  result: z.string().nullable(),
  /** Lỗi sa hình đã bị trừ điểm. */
  faults: z.array(DrivingFaultSchema).optional(),
  next: z.number().int().nonnegative(),
  course: z.object({
    checkpoints: z.array(point),
    checkpointRadiusM: z.number(),
    laneRadiusM: z.number(),
    layout: z.number().int().positive().optional(),
    stages: z
      .array(z.object({ kind: z.string(), at: z.number().int().nonnegative() }))
      .optional(),
  }),
  questions: z.array(
    z.object({
      text: z.string(),
      options: z.array(z.string()),
      critical: z.boolean(),
      image: z
        .string()
        .regex(/^\/driving-exam\/(signs|situations)\/q\d{4}\.webp$/)
        .optional(),
    }),
  ),
});
export const DrivingExamBoardSchema = z.object({
  attempts: z.array(DrivingExamViewSchema),
  licenses: z.array(z.string()),
  missingVehicleReasons: z.record(z.string()).optional(),
  offer: z.object({
    feeXu: z.object({ A1: z.number(), B: z.number() }),
    questionCount: z.number(),
    passScore: z.number(),
    questionCountB: z.number().optional(),
    passScoreB: z.number().optional(),
    practicalSeconds: z.number(),
    practicalSecondsB: z.number().optional(),
    retryCooldown: z.number(),
  }),
  serverNow: z.string().datetime(),
});
export type DrivingExamBoard = z.infer<typeof DrivingExamBoardSchema>;
export type DrivingExamView = z.infer<typeof DrivingExamViewSchema>;
