import { getGameDayStart } from "@avoria/game-config";

export function marriagePair(a: string, b: string) {
  return a < b
    ? { playerAId: a, playerBId: b }
    : { playerAId: b, playerBId: a };
}

export function addIntimacy(
  current: { intimacyDay: Date | null; intimacyToday: number },
  amount: number,
  cap: number,
  now: Date,
) {
  const intimacyDay = getGameDayStart(now);
  const today =
    current.intimacyDay &&
    +getGameDayStart(current.intimacyDay) === +intimacyDay
      ? current.intimacyToday
      : 0;
  const earned = Math.min(amount, Math.max(0, cap - today));
  return { intimacyDay, intimacyToday: today + earned, earned };
}

export function coupleXp(base: number, bonusPct: number) {
  return Math.round(base * (1 + bonusPct / 100));
}

export function coupleCareXp(base: number, bonusPct: number, count: number) {
  const hundredths = base * bonusPct;
  // XP là số nguyên. Cộng phần lẻ dồn theo lượt trong ngày để XP gốc thấp vẫn có buff.
  return (
    base +
    Math.floor((hundredths * count) / 100) -
    Math.floor((hundredths * (count - 1)) / 100)
  );
}
