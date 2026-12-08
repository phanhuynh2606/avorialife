import { NotFoundException } from "@nestjs/common";
import type { Prisma } from "@avoria/database";
import {
  DAY_MS,
  DAYS_PER_WEEK,
  getGameDayKey,
  getGameDayStart,
  getGameWeekKey,
  getGameWeekStart,
  hashUnit,
  type QuestConfig,
} from "@avoria/game-config";
import {
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";
import { lockPlayer } from "../../common/player-state";

type Tx = Prisma.TransactionClient;

// Ngày được tính Chuyên Cần nhờ Phiếu Nghỉ (period = ngày); mốc Chuyên Cần nhận theo period = tuần
const REST_CODE = "w_rest";
const ATTEND_CODE = (points: number) => `w_attend_${points}`;

// Bộ tuần ghi xuống lần đầu trong tuần, chọn theo hash(người chơi, tuần) trong các nhiệm vụ đã mở;
// chưa đủ weeklyPerWeek (cấp thấp) thì lên cấp được bù thêm, như nhiệm vụ ngày
export async function ensureWeekly(
  db: Tx,
  playerId: string,
  week: string,
  quest: QuestConfig,
  lockedPlayerLevel?: number,
) {
  const byCode = new Map(quest.weeklyPool.map((q) => [q.code, q]));
  const rows = await db.questProgress.findMany({
    where: {
      playerId,
      periodKey: week,
      questCode: { in: [...byCode.keys()] },
    },
    select: { questCode: true },
  });
  const keep = rows.map((r: { questCode: string }) => byCode.get(r.questCode)!);
  if (keep.length >= quest.weeklyPerWeek) return keep;
  const level = lockedPlayerLevel ?? (await db.player.findUnique({
    where: { id: playerId },
    select: { level: true },
  }))?.level;
  if (level === undefined) throw new NotFoundException("Không tìm thấy người chơi");
  const added = quest.weeklyPool
    .filter(
      (q) =>
        q.enabled &&
        q.minLevel <= level &&
        !keep.some((k) => k.code === q.code),
    )
    .sort(
      (a, b) =>
        hashUnit(`${playerId}:${week}:${a.code}`) -
        hashUnit(`${playerId}:${week}:${b.code}`),
    )
    .slice(0, quest.weeklyPerWeek - keep.length);
  if (!added.length) return keep;
  await db.questProgress.createMany({
    data: added.map((q) => ({
      playerId,
      questCode: q.code,
      periodKey: week,
    })),
    skipDuplicates: true,
  });
  return [...keep, ...added];
}

/**
 * Điểm Chuyên Cần tuần này: mỗi ngày xong đủ nhiệm vụ ngày = 1 điểm. Ngày đã qua mà chưa đủ thì
 * tự dùng 1 Phiếu Nghỉ (nếu có) để vẫn được điểm; hôm nay chưa dùng vì còn kịp làm.
 * Đọc tiến độ cả tuần bằng 1 query; config theo từng ngày lấy từ cache getAt.
 */
async function attendance(
  tx: Tx,
  playerId: string,
  now: Date,
  created: Date,
  quest: QuestConfig,
  questAt: (day: Date) => Promise<QuestConfig>,
) {
  const ticket = quest.weeklyRewards.restTicket.code;
  const today = getGameDayStart(now).getTime();
  const firstDay = getGameDayStart(created).getTime();
  const starts: Date[] = [];
  for (let t = getGameWeekStart(now).getTime(); t <= today; t += DAY_MS)
    starts.push(new Date(t));
  const [configs, rows] = await Promise.all([
    Promise.all(starts.map((d) => questAt(d))),
    tx.questProgress.findMany({
      where: {
        playerId,
        periodKey: { in: starts.map((d) => getGameDayKey(d)) },
      },
      select: { questCode: true, periodKey: true, progress: true },
    }),
  ]);
  let tickets = await countInventoryItem(tx, playerId, ticket);
  const days: { day: string; done: boolean; rested: boolean }[] = [];
  for (const [i, dayStart] of starts.entries()) {
    const day = getGameDayKey(dayStart);
    const cfg = configs[i]!;
    const target = new Map(cfg.dailyPool.map((q) => [q.code, q.target]));
    const daily = rows.filter(
      (r: { periodKey: string; questCode: string }) =>
        r.periodKey === day && target.has(r.questCode),
    );
    const done =
      daily.length >= cfg.dailyPerDay &&
      daily.every(
        (r: { questCode: string; progress: number }) =>
          r.progress >= target.get(r.questCode)!,
      );
    let rested =
      !done &&
      rows.some(
        (r: { periodKey: string; questCode: string }) =>
          r.periodKey === day && r.questCode === REST_CODE,
      );
    const t = dayStart.getTime();
    if (!done && !rested && t < today && t >= firstDay && tickets > 0) {
      await removeInventoryItem(tx, playerId, ticket, 1);
      await tx.questProgress.create({
        data: {
          playerId,
          questCode: REST_CODE,
          periodKey: day,
          state: "CLAIMED",
          claimedAt: now,
        },
      });
      tickets--;
      rested = true;
    }
    days.push({ day, done, rested });
  }
  return {
    points: days.filter((d) => d.done || d.rested).length,
    days,
    tickets,
  };
}

// Dựng bảng tuần trong transaction đã khóa người chơi (dùng chung cho xem và nhận thưởng)
export async function weeklyView(
  tx: Tx,
  playerId: string,
  now: Date,
  quest: QuestConfig,
  questAt: (day: Date) => Promise<QuestConfig>,
) {
  const week = getGameWeekKey(now);
  const player = await lockPlayer(tx, playerId);
  const defs = await ensureWeekly(tx, playerId, week, quest);
  const att = await attendance(
    tx,
    playerId,
    now,
    player.createdAt,
    quest,
    questAt,
  );
  const rows = await tx.questProgress.findMany({
    where: { playerId, periodKey: week },
  });
  const row = (code: string) =>
    rows.find((r: { questCode: string }) => r.questCode === code);
  return {
    week,
    quests: defs.map((q) => {
      const r = row(q.code);
      const progress = Math.min(r?.progress ?? 0, q.target);
      return {
        code: q.code,
        name: q.name,
        progress,
        target: q.target,
        items: quest.weeklyRewards.chest,
        claimable: progress >= q.target && !r?.claimedAt,
        claimed: !!r?.claimedAt,
      };
    }),
    attendance: {
      points: att.points,
      max: DAYS_PER_WEEK,
      days: att.days,
      milestones: quest.weeklyRewards.attendance.map((m) => ({
        code: ATTEND_CODE(m.points),
        points: m.points,
        items: m.items,
        claimable:
          att.points >= m.points && !row(ATTEND_CODE(m.points))?.claimedAt,
        claimed: !!row(ATTEND_CODE(m.points))?.claimedAt,
      })),
    },
    restTickets: att.tickets,
  };
}
