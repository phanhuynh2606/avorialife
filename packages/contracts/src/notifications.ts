import { z } from "zod";

export const NotificationRoutes = {
  BASE: "v1/notifications",
  PREFERENCES: "preferences",
  SUBSCRIPTION: "push/subscribe",
  FEED: "feed",
  READ: "read",
} as const;

export const NOTIFICATION_KIND = {
  CROP_READY: "CROP_READY",
  BUILD_DONE: "BUILD_DONE",
  EVENT_START: "EVENT_START",
  DOG_HUNGRY: "DOG_HUNGRY",
} as const;

export const BUILD_NOTIFICATION_PREFIX = "build:";
export const BUILD_NOTIFICATION_MESSAGE = {
  title: "Xây xong rồi!",
  body: "Ghé vườn để xem công trình đã sẵn sàng.",
};

export const notificationPreferencesSchema = z
  .object({
    cropsReady: z.boolean(),
    buildDone: z.boolean(),
    eventStart: z.boolean(),
    dogHungry: z.boolean(),
    quietHoursEnabled: z.boolean(),
  })
  .strict();

export type NotificationPreferencesInput = z.infer<
  typeof notificationPreferencesSchema
>;
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferencesInput = {
  cropsReady: true,
  buildDone: true,
  eventStart: true,
  dogHungry: true,
  quietHoursEnabled: true,
};

export interface NotificationPreferencesView extends NotificationPreferencesInput {
  vapidPublicKey: string | null;
}

// Worker chỉ gửi tới push service của trình duyệt để subscription không trở thành URL gọi tùy ý.
export const pushEndpoint = z
  .string()
  .max(2048)
  .url()
  .regex(
    /^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*web\.push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)\/[^\s\\#]+$/i,
    "Push endpoint không hợp lệ hoặc không được hỗ trợ",
  );

export const pushEndpointSchema = z.object({ endpoint: pushEndpoint }).strict();

export const pushSubscriptionSchema = pushEndpointSchema.extend({
  keys: z
    .object({
      p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
      auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    })
    .strict(),
  userAgent: z.string().max(512).optional(),
});

export const notificationsReadSchema = z.union([
  z.object({ ids: z.array(z.string().uuid()).min(1).max(50) }).strict(),
  z.object({ through: z.string().datetime() }).strict(),
]);

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
export type NotificationsReadInput = z.infer<typeof notificationsReadSchema>;

export interface NotificationFeedItem {
  id: string;
  kind: (typeof NOTIFICATION_KIND)[keyof typeof NOTIFICATION_KIND];
  title: string;
  body: string;
  sentAt: string;
  readAt: string | null;
}

export interface NotificationFeed {
  unreadCount: number;
  items: NotificationFeedItem[];
}
