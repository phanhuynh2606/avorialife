import { ECDH, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { Prisma, PrismaClient } from "@avoria/database";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationFeed,
  type NotificationPreferencesInput,
  type NotificationPreferencesView,
  type NotificationsReadInput,
  type PushSubscriptionInput,
} from "@avoria/contracts";

const FEED_LIMIT = 50;

@Injectable()
export class NotificationsService {
  constructor(private readonly db: PrismaClient) {}

  async getPreferences(playerId: string): Promise<NotificationPreferencesView> {
    const row = await this.db.notificationPreference.findUnique({
      where: { playerId },
    });
    const { cropsReady, buildDone, eventStart, dogHungry, quietHoursEnabled } =
      row ?? DEFAULT_NOTIFICATION_PREFERENCES;
    return {
      cropsReady,
      buildDone,
      eventStart,
      dogHungry,
      quietHoursEnabled,
      vapidPublicKey: process.env.VAPID_PUBLIC_KEY || null,
    };
  }

  async setPreferences(playerId: string, input: NotificationPreferencesInput) {
    await this.db.notificationPreference.upsert({
      where: { playerId },
      create: { playerId, ...input },
      update: input,
    });
    return this.getPreferences(playerId);
  }

  async subscribe(
    playerId: string,
    { endpoint, keys, userAgent }: PushSubscriptionInput,
  ) {
    try {
      // Khóa đúng độ dài vẫn có thể không phải là điểm hợp lệ trên P-256.
      ECDH.convertKey(keys.p256dh, "prime256v1", "base64url");
      if (
        Buffer.from(keys.auth, "base64url").toString("base64url") !== keys.auth
      ) {
        throw new Error("invalid auth encoding");
      }
    } catch {
      throw new BadRequestException("Khoá Web Push không hợp lệ.");
    }
    // Endpoint chỉ chuyển tài khoản khi trình duyệt giữ cả hai khóa hiện tại.
    const written = await this.db.$executeRaw`
      INSERT INTO push_subscriptions (id, player_id, endpoint, p256dh, auth, user_agent, updated_at)
      VALUES (${randomUUID()}, ${playerId}, ${endpoint}, ${keys.p256dh}, ${keys.auth}, ${userAgent ?? null}, CURRENT_TIMESTAMP)
      ON CONFLICT (endpoint) DO UPDATE SET
        player_id = EXCLUDED.player_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
        user_agent = EXCLUDED.user_agent, updated_at = EXCLUDED.updated_at
      WHERE push_subscriptions.player_id = EXCLUDED.player_id OR
        (push_subscriptions.p256dh = EXCLUDED.p256dh AND push_subscriptions.auth = EXCLUDED.auth)
    `;
    if (!written) {
      throw new ConflictException(
        "Không thể đăng ký địa chỉ Web Push này. Vui lòng thử lại.",
      );
    }
    return { ok: true };
  }

  async unsubscribe(playerId: string, endpoint: string) {
    await this.db.pushSubscription.deleteMany({
      where: { playerId, endpoint },
    });
    return { ok: true };
  }

  async feed(playerId: string): Promise<NotificationFeed> {
    const where = { playerId, channel: "IN_APP" as const };
    const [unreadCount, rows] = await this.db.$transaction(
      [
        this.db.notificationLog.count({ where: { ...where, readAt: null } }),
        this.db.notificationLog.findMany({
          where,
          orderBy: [{ sentAt: "desc" }, { id: "desc" }],
          take: FEED_LIMIT,
          select: {
            id: true,
            kind: true,
            title: true,
            body: true,
            sentAt: true,
            readAt: true,
          },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      unreadCount,
      items: rows.map((row) => ({
        ...row,
        sentAt: row.sentAt.toISOString(),
        readAt: row.readAt?.toISOString() ?? null,
      })),
    };
  }

  async markRead(playerId: string, input: NotificationsReadInput) {
    const result = await this.db.notificationLog.updateMany({
      where: {
        playerId,
        channel: "IN_APP",
        readAt: null,
        ...("ids" in input
          ? { id: { in: input.ids } }
          : { sentAt: { lte: new Date(input.through) } }),
      },
      data: { readAt: new Date() },
    });
    return { markedCount: result.count };
  }
}
