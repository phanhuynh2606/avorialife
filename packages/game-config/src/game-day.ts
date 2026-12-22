// Ngày game theo giờ Việt Nam (UTC+7); tách riêng để các module con không import vòng qua index
export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
export const DAYS_PER_WEEK = 7;
export const GAME_DAY_OFFSET_MS = 7 * HOUR_MS;

export function getGameDayStart(now = new Date()): Date {
  const day = 24 * 3600 * 1000;
  const local = now.getTime() + GAME_DAY_OFFSET_MS;
  return new Date(local - (local % day) - GAME_DAY_OFFSET_MS);
}

/** 00:00 thứ Hai (giờ VN) của tuần chứa `now`: mốc đổi nhiệm vụ tuần (PD-22). */
export function getGameWeekStart(now = new Date()): Date {
  const dayStart = getGameDayStart(now);
  const weekday = new Date(dayStart.getTime() + GAME_DAY_OFFSET_MS).getUTCDay();
  const sinceMonday = (weekday + 6) % 7;
  return new Date(dayStart.getTime() - sinceMonday * 24 * 3600 * 1000);
}

/** Tuần ISO theo giờ VN, dạng YYYY-Www (năm ISO lấy theo thứ Năm của tuần). */
export function getGameWeekKey(now = new Date()): string {
  const monday = new Date(getGameWeekStart(now).getTime() + GAME_DAY_OFFSET_MS);
  const thursday = new Date(monday.getTime() + 3 * 24 * 3600 * 1000);
  const year = thursday.getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  const week =
    Math.floor((thursday.getTime() - jan1) / (7 * 24 * 3600 * 1000)) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Cửa sổ tuần game hiện hành: bắt đầu 00:00 thứ Hai giờ VN; `previous` là tuần vừa qua. */
export function getGameWeekWindow(now = new Date()) {
  const start = getGameWeekStart(now);
  const span = DAY_MS * DAYS_PER_WEEK;
  return { start, end: new Date(+start + span), previous: new Date(+start - span) };
}
