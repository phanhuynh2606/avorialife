import { BadRequestException } from "@nestjs/common";
import { isNearPoi, POIS } from "@avoria/game-config";
import type { RedisTokenService } from "../modules/auth/services/redis-token.service";

type Redis = Pick<RedisTokenService, "get"> | undefined;
type Presence = {
  zoneId?: string | null;
  x?: number | null;
  y?: number | null;
  indoors?: boolean;
  interiorCode?: string;
};
type Range = { codes: readonly string[]; point?: { at: { x: number; y: number }; radius: number } };

function parsePresence(raw: string | null): Presence | null {
  try {
    return raw ? (JSON.parse(raw) as Presence) : null;
  } catch {
    return null; // JSON lỗi coi như không hợp lệ
  }
}

/** Presence có zone, đứng đúng loại trong/ngoài nhà và trong vùng POI (cùng luật cho người gọi và người ngồi cùng). */
function inRange(p: Presence, { codes, point }: Range, outdoorsOnly: boolean, indoorsOnly: boolean, exactPlacement: boolean) {
  if (
    !p.zoneId ||
    (outdoorsOnly && p.indoors) ||
    (indoorsOnly && !(p.indoors === true && codes.some((code) => code === p.interiorCode))) ||
    typeof p.x !== "number" ||
    typeof p.y !== "number"
  ) {
    return false;
  }
  const position = { x: p.x, y: p.y };
  if (point && Math.hypot(p.x - point.at.x, p.y - point.at.y) <= point.radius) return true;
  for (const code of codes) {
    if (!isNearPoi(position, code)) continue;
    if (!exactPlacement) return true;
    const poi = POIS.find((entry) => entry.code === code);
    if (poi && Math.abs(position.x - poi.at.x) <= poi.radius && Math.abs(position.y - poi.at.y) <= poi.radius) return true;
  }
  return false;
}

/** Kiểm tra vị trí ở POI qua Redis presence; thiếu presence hoặc sai khu vực → NOT_IN_RANGE. */
export async function assertNearPoi(
  redis: Redis,
  playerId: string,
  poiCode: string | readonly string[] | { at: { x: number; y: number }; radius: number },
  options?: boolean | { exactPlacement?: boolean; outdoorsOnly?: boolean; indoorsOnly?: boolean },
): Promise<void> {
  const outdoorsOnly = typeof options === "boolean" ? options : Boolean(options?.outdoorsOnly);
  const exactPlacement = typeof options === "object" && Boolean(options?.exactPlacement);
  const indoorsOnly = typeof options === "object" && Boolean(options?.indoorsOnly);
  const nearbyMessage = indoorsOnly ? "Bạn cần vào bên trong địa điểm này" : "Bạn cần đứng gần địa điểm này ngoài phố";
  const range: Range = typeof poiCode === "string"
    ? { codes: [poiCode] }
    : "radius" in poiCode
      ? { codes: [], point: poiCode }
      : { codes: poiCode };
  if (!redis) {
    throw new BadRequestException({ code: "NOT_IN_RANGE", message: nearbyMessage });
  }
  const raw = await redis.get(`presence:${playerId}`).catch(() => null);
  if (!raw) {
    throw new BadRequestException({
      code: "NOT_IN_RANGE",
      message: indoorsOnly ? nearbyMessage : "Bạn cần ra phố và đứng gần địa điểm này",
    });
  }
  const presence = parsePresence(raw);
  if (presence && inRange(presence, range, outdoorsOnly, indoorsOnly, exactPlacement)) return;
  throw new BadRequestException({ code: "NOT_IN_RANGE", message: nearbyMessage });
}

/** Người chơi khác có đang đứng trong vùng POI theo presence (cùng luật với assertNearPoi); thiếu presence → false. */
export async function isPresentNearPoi(redis: Redis, playerId: string, poiCode: string): Promise<boolean> {
  const raw = redis ? await redis.get(`presence:${playerId}`).catch(() => null) : null;
  const presence = parsePresence(raw);
  return !!presence && inRange(presence, { codes: [poiCode] }, false, false, false);
}
