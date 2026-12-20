import { BadRequestException } from "@nestjs/common";
import { isNearPoi, POIS } from "@avoria/game-config";
import type { RedisTokenService } from "../modules/auth/services/redis-token.service";

/** Kiểm tra vị trí ở POI qua Redis presence; thiếu presence hoặc sai khu vực → NOT_IN_RANGE. */
export async function assertNearPoi(
  redis: Pick<RedisTokenService, "get"> | undefined,
  playerId: string,
  poiCode: string | readonly string[] | { at: { x: number; y: number }; radius: number },
  options?: boolean | { exactPlacement?: boolean; outdoorsOnly?: boolean; indoorsOnly?: boolean },
): Promise<void> {
  const outdoorsOnly = typeof options === "boolean" ? options : Boolean(options?.outdoorsOnly);
  const exactPlacement = typeof options === "object" && Boolean(options?.exactPlacement);
  const indoorsOnly = typeof options === "object" && Boolean(options?.indoorsOnly);
  const nearbyMessage = indoorsOnly ? "Bạn cần vào bên trong địa điểm này" : "Bạn cần đứng gần địa điểm này ngoài phố";
  const point = typeof poiCode === "object" && "radius" in poiCode ? poiCode : undefined;
  const codes = typeof poiCode === "string" ? [poiCode] : "radius" in poiCode ? [] : poiCode;
  if (!redis) {
    throw new BadRequestException({
      code: "NOT_IN_RANGE",
      message: nearbyMessage,
    });
  }
  const raw = await redis.get(`presence:${playerId}`).catch(() => null);
  if (!raw) {
    throw new BadRequestException({
      code: "NOT_IN_RANGE",
      message: indoorsOnly ? nearbyMessage : "Bạn cần ra phố và đứng gần địa điểm này",
    });
  }
  try {
    const p = JSON.parse(raw) as {
      zoneId?: string | null;
      x?: number | null;
      y?: number | null;
      indoors?: boolean;
      interiorCode?: string;
    };
    if (
      p.zoneId &&
      (!outdoorsOnly || !p.indoors) &&
      (!indoorsOnly || (p.indoors === true && codes.some((code) => code === p.interiorCode))) &&
      typeof p.x === "number" &&
      typeof p.y === "number"
    ) {
      const position = { x: p.x, y: p.y };
      if (point && Math.hypot(p.x - point.at.x, p.y - point.at.y) <= point.radius) return;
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
    message: nearbyMessage,
  });
}
