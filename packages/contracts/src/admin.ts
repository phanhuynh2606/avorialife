import { z } from "zod";
import { PlayerIdSchema } from "./ids";

// ---------------- Admin (task 42) ----------------
export const AdminLoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  // Bỏ trống được khi server tắt TOTP (ADMIN_TOTP_REQUIRED=false)
  totp: z.string().regex(/^\d{6}$/).optional(),
});
export type AdminLoginRequest = z.infer<typeof AdminLoginRequestSchema>;

const reason = z.string().trim().min(5, "Lý do tối thiểu 5 ký tự").max(500);

/** Bước 1 gửi không có confirmToken → nhận bản xem trước + token; bước 2 gửi lại kèm token mới thực hiện. */
export const AdminAdjustRequestSchema = z
  .object({
    xu: z.number().int().default(0),
    items: z
      .array(
        z.object({
          code: z.string().min(1),
          quantity: z.number().int().positive(),
        }),
      )
      .default([]),
    reason,
    confirmToken: z.string().optional(),
  })
  .refine((b) => b.xu !== 0 || b.items.length > 0, {
    message: "Cần ít nhất Xu hoặc 1 món đồ",
  });
export type AdminAdjustRequest = z.infer<typeof AdminAdjustRequestSchema>;

// Mute bắt buộc số phút hợp lệ (discriminated union, R6)
const muteMinutes = z
  .number()
  .int()
  .positive()
  .max(30 * 24 * 60);

export const AdminModerateRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("MUTE"),
    minutes: muteMinutes,
    reason,
  }),
  z.object({
    action: z.enum(["UNMUTE", "BAN", "UNBAN"]),
    reason,
  }),
]);
export type AdminModerateRequest = z.infer<typeof AdminModerateRequestSchema>;

export const AdminResetPasswordRequestSchema = z.object({
  reason: z.string().trim().min(3, "Lý do tối thiểu 3 ký tự").max(500),
});
export type AdminResetPasswordRequest = z.infer<typeof AdminResetPasswordRequestSchema>;

export const CreateChatReportSchema = z.object({
  targetId: PlayerIdSchema,
  chatLogId: z.string().uuid().optional(),
  reason: z.string().trim().min(3).max(300),
});
export type CreateChatReportRequest = z.infer<typeof CreateChatReportSchema>;

export const ReportStateSchema = z.enum([
  "PENDING",
  "REVIEWING",
  "RESOLVED",
  "DISMISSED",
]);
export type ReportStateDto = z.infer<typeof ReportStateSchema>;

export const AdminReportsQuerySchema = z.object({
  state: z
    .enum(["PENDING", "REVIEWING", "RESOLVED", "DISMISSED", "ALL"])
    .default("PENDING"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(5000).default(0),
});
export type AdminReportsQuery = z.infer<typeof AdminReportsQuerySchema>;

export const AdminResolveReportSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("MUTE"),
    minutes: muteMinutes,
    reason,
  }),
  z.object({
    action: z.enum(["DISMISS", "WARN", "BAN"]),
    reason,
  }),
]);
export type AdminResolveReportRequest = z.infer<
  typeof AdminResolveReportSchema
>;

export const AdminBannedWordSchema = z.object({
  word: z.string().trim().min(2).max(64),
  reason,
});
export type AdminBannedWordRequest = z.infer<typeof AdminBannedWordSchema>;

export const AdminChatReportItemSchema = z.object({
  id: z.string().uuid(),
  state: ReportStateSchema,
  reason: z.string(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  reporter: z.object({
    id: PlayerIdSchema,
    username: z.string(),
    displayName: z.string(),
  }),
  target: z.object({
    id: PlayerIdSchema,
    username: z.string(),
    displayName: z.string(),
    chatMutedUntil: z.string().nullable(),
    accountStatus: z.enum(["ACTIVE", "BANNED", "SUSPENDED"]),
  }),
  chatLog: z
    .object({
      id: z.string().uuid(),
      zoneId: z.string(),
      channel: z.string(),
      message: z.string(),
      createdAt: z.string(),
    })
    .nullable(),
  evidenceExpired: z.boolean(),
  contextLogs: z.array(
    z.object({
      id: z.string().uuid(),
      playerId: PlayerIdSchema,
      username: z.string(),
      message: z.string(),
      createdAt: z.string(),
      isReported: z.boolean(),
    }),
  ),
  recentReportCount: z.number().int().nonnegative(),
});
export type AdminChatReportItem = z.infer<typeof AdminChatReportItemSchema>;

export const AdminReportsListResponseSchema = z.object({
  items: z.array(AdminChatReportItemSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export type AdminReportsListResponse = z.infer<
  typeof AdminReportsListResponseSchema
>;

export const AdminBannedWordItemSchema = z.object({
  word: z.string(),
  addedBy: z.string().uuid().nullable(),
  createdAt: z.string(),
});
export type AdminBannedWordItem = z.infer<typeof AdminBannedWordItemSchema>;

// Publish/rollback cần nhập lại TOTP (MFA cho thao tác production) + lý do
export const AdminPublishRequestSchema = z.object({
  payload: z.unknown(),
  totp: z.string().regex(/^\d{6}$/).optional(),
  reason,
});
export type AdminPublishRequest = z.infer<typeof AdminPublishRequestSchema>;

export const AdminPublishResponseSchema = z.strictObject({
  domain: z.string().min(1),
  version: z.number().int().positive(),
  patchNotes: z.strictObject({
    previousVersion: z.number().int().positive().nullable(),
    title: z.string().min(1),
    body: z.string().min(1),
  }),
  /** Lúc người chơi bắt đầu thấy số mới (domain ghim theo ngày thì là 00:00 hôm sau). */
  effectiveAt: z.string(),
  /** Giải thích cho Admin: áp dụng ngay hay chờ mốc, phần nào không theo bản này. */
  effectiveNote: z.string(),
});
export type AdminPublishResponse = z.infer<typeof AdminPublishResponseSchema>;

export const AdminWikiMarkdownSchema = z.strictObject({
  configVersion: z.string().min(1),
  markdown: z.string().min(1),
});

export const AdminGiftcodeCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(4)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/),
  xu: z.number().int().nonnegative().default(0),
  items: z
    .array(
      z.object({
        code: z.string().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .default([]),
  maxUses: z.number().int().positive().nullable().default(null),
  startsAt: z.coerce.date().nullable().default(null),
  endsAt: z.coerce.date().nullable().default(null),
  reason,
}).refine((g) => !g.startsAt || !g.endsAt || g.endsAt > g.startsAt, {
  message: "Ngày hết hạn phải sau ngày bắt đầu",
  path: ["endsAt"],
});
export type AdminGiftcodeCreate = z.infer<typeof AdminGiftcodeCreateSchema>;
