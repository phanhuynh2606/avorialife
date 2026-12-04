import { BadRequestException } from "@nestjs/common";
import { isNearPoi, POIS } from "@avoria/game-config";
import type { RedisTokenService } from "../modules/auth/services/redis-token.service";

/** Kiểm tra người chơi đang đứng trong vùng POI ngoài phố qua Redis presence; thiếu Redis/presence hoặc đứng xa → NOT_IN_RANGE. */
export async function assertNearPoi(
  redis: Pick<RedisTokenService, "get"> | undefined,
  playerId: string,
  poiCode: string | readonly string[],
  options?: boolean | { exactPlacement?: boolean; outdoorsOnly?: boolean },
): Promise<void> {
  const outdoorsOnly = typeof options === "boolean" ? options : Boolean(options?.outdoorsOnly);
  const exactPlacement = typeof options === "object" && Boolean(options?.exactPlacement);
  const codes = typeof poiCode === "string" ? [poiCode] : poiCode;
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
      typeof p.y === "number"
    ) {
      const position = { x: p.x, y: p.y };
      for (const code of codes) {
        if (!isNearPoi(position, code)) continue;
        if (!exactPlacement) return;
        const poi = POIS.find((entry) => entry.code === code);
        if (poi && Math.abs(position.x - poi.at.x) <= poi.radius && Math.abs(position.y - poi.at.y) <= poi.radius) return;
      }
    }
  } catch {
    /* JSON lỗi coi như không hợp lệ */
  }
  throw new BadRequestException({
    code: "NOT_IN_RANGE",
    message: "Bạn cần đứng gần địa điểm này ngoài phố",
  });
}
