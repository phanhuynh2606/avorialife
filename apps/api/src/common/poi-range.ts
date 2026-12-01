import { BadRequestException } from "@nestjs/common";
import { isNearPoi } from "@avoria/game-config";
import type { RedisTokenService } from "../modules/auth/services/redis-token.service";

/** Kiểm tra người chơi đang đứng trong vùng POI ngoài phố qua Redis presence; thiếu Redis/presence hoặc đứng xa → NOT_IN_RANGE. */
export async function assertNearPoi(
  redis: RedisTokenService | undefined,
  playerId: string,
  poiCode: string,
  outdoorsOnly = false,
): Promise<void> {
  if (!redis) {
    throw new BadRequestException({
      code: "NOT_IN_RANGE",
      message: "Bạn cần đứng gần địa điểm này ngoài phố",
    });
  }
  const raw = await redis.get(`presence:${playerId}`).catch(() => null);
  if (!raw) {
    throw new BadRequestException({
      code: "NOT_IN_RANGE",
      message: "Bạn cần ra phố và đứng gần địa điểm này",
    });
  }
  try {
    const p = JSON.parse(raw) as {
      zoneId?: string | null;
      x?: number | null;
      y?: number | null;
      indoors?: boolean;
    };
    if (
      p.zoneId &&
      (!outdoorsOnly || !p.indoors) &&
      typeof p.x === "number" &&
      typeof p.y === "number" &&
      isNearPoi({ x: p.x, y: p.y }, poiCode)
    ) {
      return;
    }
  } catch {
    /* JSON lỗi coi như không hợp lệ */
  }
  throw new BadRequestException({
    code: "NOT_IN_RANGE",
    message: "Bạn cần đứng gần địa điểm này ngoài phố",
  });
}
