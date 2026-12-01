import {
  DAY_MS,
  DAYS_PER_WEEK,
  GAME_DAY_OFFSET_MS,
  getGameDayKey,
  getGameWeekKey,
} from "@avoria/game-config";

const BPS = 10_000;

export function guildPeriods(now: Date) {
  const day = getGameDayKey(now);
  return { day, weekly: getGameWeekKey(now), monthly: day.slice(0, 7) };
}

export function guildPeriodStart(
  period: "weekly" | "monthly",
  key: string,
): Date | null {
  if (period === "monthly") {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) return null;
    return new Date(new Date(`${key}-01`).getTime() - GAME_DAY_OFFSET_MS);
  }
  const match = /^(\d{4})-W(0[1-9]|[1-4]\d|5[0-3])$/.exec(key);
  if (!match) return null;
  const jan4 = new Date(`${match[1]}-01-04`);
  const firstMonday = jan4.getTime() - ((jan4.getUTCDay() || 7) - 1) * DAY_MS;
  const start = new Date(
    firstMonday +
      (Number(match[2]) - 1) * DAYS_PER_WEEK * DAY_MS -
      GAME_DAY_OFFSET_MS,
  );
  return guildPeriods(start).weekly === key ? start : null;
}

export function guildPreviousPeriods(now: Date) {
  const local = new Date(now.getTime() + GAME_DAY_OFFSET_MS);
  return {
    weekly: getGameWeekKey(new Date(now.getTime() - DAYS_PER_WEEK * DAY_MS)),
    monthly: new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 0))
      .toISOString()
      .slice(0, 7),
  };
}

export function guildHarvestShares(
  xu: number,
  fundPercent: number,
  contributions: { playerId: string; points: number | bigint }[],
) {
  if (contributions.length === 0) return { fund: xu, shares: [] };

  const fund = Math.floor((xu * fundPercent) / 100);
  const toDistribute = xu - fund;
  const totalPoints = contributions.reduce(
    (sum, row) => sum + BigInt(row.points),
    0n,
  );
  const weighted = contributions.map(({ playerId, points }) => {
    const numerator = BigInt(toDistribute) * BigInt(points);
    return {
      playerId,
      xu: Number(numerator / totalPoints),
      remainder: numerator % totalPoints,
    };
  });
  weighted.sort((a, b) =>
    a.remainder === b.remainder
      ? a.playerId.localeCompare(b.playerId)
      : a.remainder > b.remainder
        ? -1
        : 1,
  );
  const leftover =
    toDistribute - weighted.reduce((sum, row) => sum + row.xu, 0);
  return {
    fund,
    shares: weighted.map(({ playerId, xu: share }, index) => ({
      playerId,
      xu: share + Number(index < leftover),
    })),
  };
}

export function guildMarketFee(
  total: bigint,
  feeRatio: number,
  discountBps: number,
) {
  // Trừ ở đơn vị basis point để các mức như 5% - 2% không bị làm tròn lên sai.
  const rate = Math.max(0, feeRatio * BPS - discountBps);
  if (Number.isInteger(rate))
    return (total * BigInt(rate) + BigInt(BPS - 1)) / BigInt(BPS);
  return BigInt(Math.ceil(Number(total) * (rate / BPS)));
}

export function guildFarmXp(baseXp: number, bonusBps: number) {
  return Math.floor((baseXp * bonusBps) / BPS);
}
