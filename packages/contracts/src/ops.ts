import { z } from "zod";

export const ADMIN_OPS = {
  EVENTS: "ops/events",
  EVENT_TEMPLATES: "ops/events/templates",
  ANNOUNCEMENTS: "ops/announcements",
  MAINTENANCE: "ops/maintenance",
  BANNED_WORDS: "chat/banned-words",
  BROADCASTS: "ops/mail/broadcasts",
  QUEUES: "ops/queues",
} as const;

export const OPS_WORKER_QUEUE = {
  ANALYTICS_RETENTION: "analytics-retention-queue",
  CHAT_RETENTION: "chat-retention-queue",
  EVENT_CLOSE: "event-close",
  NOTIFICATION: "notification-queue",
  MAIL_BROADCAST: "mail-broadcast",
  SHIPPER_PARCELS: "shipper-parcels",
} as const;

export const OPS_QUEUE_JOB_STATES = [
  "waiting",
  "active",
  "delayed",
  "failed",
  "completed",
] as const;
export const OpsQueueJobIdSchema = z.string().min(1).max(256);

export interface OpsFailedJob {
  id: string;
  name: string;
  failedReason: string;
  attemptsMade: number;
  timestamp: number;
}

export interface OpsWorkerQueue {
  name: (typeof OPS_WORKER_QUEUE)[keyof typeof OPS_WORKER_QUEUE];
  counts: Record<(typeof OPS_QUEUE_JOB_STATES)[number], number>;
  /** Số worker đang nghe hàng đợi; 0 = app worker không chạy, job sẽ nằm chờ mãi. */
  workers: number;
  failedJobs: OpsFailedJob[];
}

export const OPS_STATUS = "v1/ops/status";
export const OPS_CACHE_TTL_SECONDS = 60;
export const OPS_BROADCAST_MAX_STACKS = 5;
export const OPS_CACHE_KEY = {
  STATUS: "ops:status",
  BANNED_WORDS: "chat:banned_words",
} as const;

export const OPS_MAINTENANCE_MODE = {
  WARN_ONLY: "WARN_ONLY",
  BLOCK_LOGIN: "BLOCK_LOGIN",
} as const;
export const OPS_EVENT_STATUS = {
  DRAFT: "DRAFT",
  SCHEDULED: "SCHEDULED",
  LIVE: "LIVE",
  ENDED: "ENDED",
  CLOSED: "CLOSED",
} as const;
export const OPS_BROADCAST_STATUS = {
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
} as const;

const date = z.string().datetime({ offset: true });
const title = z.string().trim().min(1).max(160);
const body = z.string().trim().min(1).max(4000);
const code = z.string().regex(/^[a-z0-9_]{1,64}$/);
const positiveInt = z.number().int().min(1).max(2_147_483_647);
const range = { startsAt: date, endsAt: date };
const validRange = (input: { startsAt: string; endsAt: string }) =>
  Date.parse(input.startsAt) < Date.parse(input.endsAt);

export const OpsReasonSchema = z.strictObject({
  reason: z.string().trim().min(5, "Lý do tối thiểu 5 ký tự").max(500),
});
const reason = OpsReasonSchema.shape;

export const OpsEventTemplatesQuery = z.strictObject({ startsAt: date.optional() });
export const OpsScheduleEventSchema = OpsReasonSchema.extend({ updatedAt: date });
export const OpsEventFieldsSchema = z.strictObject({
  ...range,
  eventCode: code,
  claimEndsAt: date,
  enabledComponents: z.record(z.boolean()),
  communityGoalTargets: z.array(positiveInt),
  configOverride: z.record(z.unknown()).nullable(),
});
export const OpsEventCreateSchema = OpsEventFieldsSchema.extend(reason);
export const OpsEventEditSchema = OpsEventFieldsSchema.partial().extend(reason);
export type OpsEventCreate = z.infer<typeof OpsEventCreateSchema>;
export type OpsEventEdit = z.infer<typeof OpsEventEditSchema>;
export type OpsEvent = z.infer<typeof OpsEventFieldsSchema> & {
  id: string;
  updatedAt: string;
  status: keyof typeof OPS_EVENT_STATUS;
};

const announcement = z.strictObject({
  ...range,
  title,
  body,
  enabled: z.boolean(),
});
const maintenance = z.strictObject({
  ...range,
  mode: z.nativeEnum(OPS_MAINTENANCE_MODE),
  message: body,
});
export const OpsAnnouncementWriteSchema = announcement
  .extend(reason)
  .refine(validRange, "Thời điểm kết thúc phải sau thời điểm bắt đầu");
export const OpsMaintenanceWriteSchema = maintenance
  .extend(reason)
  .refine(validRange, "Thời điểm kết thúc phải sau thời điểm bắt đầu");
export type OpsAnnouncementWrite = z.infer<typeof OpsAnnouncementWriteSchema>;
export type OpsMaintenanceWrite = z.infer<typeof OpsMaintenanceWriteSchema>;
export const OpsAnnouncementSchema = announcement.extend({ id: z.string() }).strip();
export type OpsAnnouncement = z.infer<typeof OpsAnnouncementSchema>;
export type OpsMaintenance = z.infer<typeof maintenance> & {
  id: string;
  cancelledAt: string | null;
};

export const OpsStatusSchema = z.object({
  announcements: z.array(
    announcement.omit({ enabled: true }).extend({ id: z.string() }),
  ),
  maintenance: maintenance
    .extend({
      id: z.string(),
      active: z.boolean(),
    })
    .nullable(),
});
export type OpsStatus = z.infer<typeof OpsStatusSchema>;

export const OpsBroadcastWriteSchema = z.strictObject({
  title,
  body,
  targetFilter: z
    .strictObject({
      minLevel: positiveInt.optional(),
      maxLevel: positiveInt.optional(),
      activeSinceDays: positiveInt.max(36_500).optional(),
    })
    .refine(
      ({ minLevel, maxLevel }) =>
        minLevel === undefined ||
        maxLevel === undefined ||
        minLevel <= maxLevel,
      "Cấp tối thiểu phải nhỏ hơn hoặc bằng cấp tối đa",
    ),
  rewardXu: z.number().int().min(0).max(1000),
  rewardItems: z
    .array(z.strictObject({ code, quantity: positiveInt }))
    .max(OPS_BROADCAST_MAX_STACKS)
    .refine(
      (items) => new Set(items.map((item) => item.code)).size === items.length,
      "Mỗi mã vật phẩm chỉ xuất hiện một lần",
    ),
  ...reason,
});
export type OpsBroadcastWrite = z.infer<typeof OpsBroadcastWriteSchema>;

export function fitsBroadcastItemStacks(
  items: OpsBroadcastWrite["rewardItems"],
  maxPerStack: number,
): boolean {
  return (
    items.reduce(
      (total, item) => total + Math.ceil(item.quantity / maxPerStack),
      0,
    ) <= OPS_BROADCAST_MAX_STACKS
  );
}

export type OpsBroadcast = OpsBroadcastWrite & {
  id: string;
  status: keyof typeof OPS_BROADCAST_STATUS;
  totalRecipients: number;
  sentCount: number;
  createdAt: string;
  completedAt: string | null;
};
