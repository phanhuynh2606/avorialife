import { randomUUID } from "node:crypto";
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PrismaClient } from "@avoria/database";
import {
  OPS_CACHE_KEY,
  OPS_CACHE_TTL_SECONDS,
  OPS_MAINTENANCE_MODE,
  OpsStatusSchema,
  type OpsStatus,
} from "@avoria/contracts";
import { RedisTokenService } from "../auth/services/redis-token.service";

const KEY = OPS_CACHE_KEY.STATUS;
const TTL = OPS_CACHE_TTL_SECONDS;

@Injectable()
export class OpsStatusService {
  private readonly logger = new Logger(OpsStatusService.name);

  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis: RedisTokenService,
  ) {}

  async get(now = new Date()): Promise<OpsStatus> {
    let pending: string | undefined;
    try {
      const value = await this.redis.get(KEY);
      if (value?.startsWith("{")) {
        pending = value;
        const { validUntil, status } = JSON.parse(value);
        if (now.getTime() < validUntil) return OpsStatusSchema.parse(status);
      } else if (value === null) {
        const token = randomUUID();
        if (await this.redis.set(KEY, token, TTL, true)) pending = token;
      }
    } catch {
      // Redis chỉ là cache. Cửa sổ bảo trì vẫn được kiểm tra từ PostgreSQL.
    }

    const announcementFields = {
      id: true,
      title: true,
      body: true,
      startsAt: true,
      endsAt: true,
    } as const;
    const windowFields = {
      id: true,
      message: true,
      mode: true,
      startsAt: true,
      endsAt: true,
    } as const;
    const [announcements, nextAnnouncement, activeWindows, nextWindow] =
      await Promise.all([
        this.prisma.announcement.findMany({
          where: { enabled: true, startsAt: { lte: now }, endsAt: { gt: now } },
          orderBy: { startsAt: "desc" },
          select: announcementFields,
        }),
        this.prisma.announcement.findFirst({
          where: { enabled: true, startsAt: { gt: now } },
          orderBy: { startsAt: "asc" },
          select: { startsAt: true },
        }),
        this.prisma.maintenanceWindow.findMany({
          where: {
            cancelledAt: null,
            startsAt: { lte: now },
            endsAt: { gt: now },
          },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
          select: windowFields,
        }),
        this.prisma.maintenanceWindow.findFirst({
          where: { cancelledAt: null, startsAt: { gt: now } },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
          select: windowFields,
        }),
      ]);
    const active =
      activeWindows.find(
        ({ mode }) => mode === OPS_MAINTENANCE_MODE.BLOCK_LOGIN,
      ) ?? activeWindows[0];
    const window = active ?? nextWindow;
    const dates = <T extends { startsAt: Date; endsAt: Date }>(row: T) => ({
      ...row,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
    });
    const status: OpsStatus = {
      announcements: announcements.map(dates),
      maintenance: window
        ? { ...dates(window), active: Boolean(active) }
        : null,
    };
    if (pending) {
      const validUntil = Math.min(
        now.getTime() + TTL * 1000,
        nextAnnouncement?.startsAt.getTime() ?? Infinity,
        nextWindow?.startsAt.getTime() ?? Infinity,
        ...announcements.map(({ endsAt }) => endsAt.getTime()),
        active?.endsAt.getTime() ?? Infinity,
      );
      await this.redis
        .replaceCacheValue(
          KEY,
          pending,
          JSON.stringify({ status, validUntil }),
          TTL,
        )
        .catch(() => undefined);
    }
    return status;
  }

  async assertLoginAllowed() {
    const { maintenance } = await this.get();
    if (
      maintenance?.active &&
      maintenance.mode === OPS_MAINTENANCE_MODE.BLOCK_LOGIN
    ) {
      throw new ServiceUnavailableException({
        code: "MAINTENANCE",
        message: maintenance.message,
      });
    }
  }

  async invalidate() {
    await this.redis.del(KEY).catch((error: unknown) => {
      this.logger.warn("Không xóa được cache trạng thái vận hành", error);
    });
  }
}
