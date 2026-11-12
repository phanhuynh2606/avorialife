// Ngày game theo giờ Việt Nam (UTC+7); tách riêng để các module con không import vòng qua index
export const GAME_DAY_OFFSET_MS = 7 * 3600 * 1000;

export function getGameDayStart(now = new Date()): Date {
  const day = 24 * 3600 * 1000;
  const local = now.getTime() + GAME_DAY_OFFSET_MS;
  return new Date(local - (local % day) - GAME_DAY_OFFSET_MS);
}
