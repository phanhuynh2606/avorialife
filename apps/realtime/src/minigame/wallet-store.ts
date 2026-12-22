import { createHash } from "node:crypto";
import {
  addWeeklyScore,
  applyLedger,
  earnedTicketsToday,
  InsufficientBalanceError,
  type PrismaClient,
} from "@avoria/database";
import { rewardFor, ticketRewardFor, wagerPayout, type GameResult } from "@avoria/domain";
import type { LakeView } from "@avoria/contracts";
import { WALKING_STOPS, DAY_MS, getGameDayStart, WEEKLY_BOARDS, type MinigameConfig } from "@avoria/game-config";

export function quickTickets(
  config: MinigameConfig,
  score: number,
  max: number,
  count: number,
  earned: number,
) {
  if (count >= config.quick.paidRounds) return 0;
  return Math.max(
    0,
    Math.min(
      config.economy.ticket.dailyCap - earned,
      Math.floor((score * config.quick.maxTickets) / max),
    ),
  );
}

type EconomyCfg = MinigameConfig["economy"];
export type XuEconomy = "xu_reward" | "xu_wager";
export type WagerBlock = "LEVEL" | "BALANCE" | "DAILY_CAP" | "PAIR_LIMIT" | "SAME_IP" | "ACTIVE_WAGER";
export type WagerCheck = { ok: true } | { ok: false; playerId: string; reason: WagerBlock };

export const WAGER_BLOCK_MESSAGE: Record<WagerBlock, string> = {
  LEVEL: "Chưa đủ cấp để vào bàn cược Xu",
  BALANCE: "Không đủ Xu để đặt mức cược này",
  DAILY_CAP: "Mức cược có thể vượt trần lãi Xu hôm nay. Hãy chọn mức cược thấp hơn hoặc chơi bàn vui.",
  PAIR_LIMIT: "Hai người đã đấu đủ số ván Xu hôm nay",
  SAME_IP: "Hai tài khoản cùng mạng không được ngồi chung bàn Xu",
  ACTIVE_WAGER: "Cần chốt ván cược Xu trước khi mở ván tiếp theo",
};

export class WagerBlockedError extends Error {
  constructor(public readonly playerId: string, public readonly reason: WagerBlock) {
    super(WAGER_BLOCK_MESSAGE[reason]);
  }
}

export interface MatchSeat {
  playerId: string;
  seat: number;
  ip: string;
}

export interface MinigameWalletStore {
  checkWager(
    players: { playerId: string; ip: string }[],
    stake: number,
    cfg: EconomyCfg["xu_wager"],
    now?: Date,
  ): Promise<WagerCheck>;
  /** Mở ván Xu; xu_wager trừ cược mọi người trong cùng 1 transaction (thiếu 1 người là huỷ cả). */
  openMatch(input: {
    tableId: string;
    game: string;
    venue: string;
    economy: XuEconomy;
    stake: number;
    players: MatchSeat[];
    wagerRules?: EconomyCfg["xu_wager"];
  }): Promise<{ matchId: string }>;
  /** Quyết toán đúng 1 lần dù gọi lại/gọi song song; trả Xu thay đổi ròng theo playerId. */
  settle(
    matchId: string,
    result: GameResult,
    durationSec: number,
    forfeited: boolean,
    cfg: EconomyCfg,
    now?: Date,
  ): Promise<{ deltas: Record<string, number> }>;
  /** Gọi lúc realtime khởi động: ván còn PLAYING là ván mất theo process cũ, hoàn cược hết. */
  recoverOpenMatches(): Promise<number>;
  checkin?(playerId: string, stop: string, config: MinigameConfig, now: Date): Promise<LakeView>;
  awardQuick?(
    playerId: string,
    roundId: string,
    score: number,
    max: number,
    config: MinigameConfig,
    now: Date,
  ): Promise<number>;
  /** Thưởng Phiếu Giải Trí sau ván đối kháng PvP (không có bot), idempotent và khóa trần 30 phiếu/ngày. */
  awardTickets?(input: {
    matchKey: string;
    game: string;
    result: GameResult;
    players: { playerId: string; seat: number }[];
    cfg: EconomyCfg["ticket"];
    now?: Date;
  }): Promise<Record<string, number>>;
}

// Không lưu IP thô; chỉ cần so trùng giữa các ghế
export const hashIp = (ip: string) => createHash("sha256").update(ip).digest("hex");

const ledgerKey = (matchId: string, playerId: string, kind: string) =>
  `minigame:${matchId}:${playerId}:${kind}`;
const gold = (n: number) => [{ currency: "GOLD" as const, delta: BigInt(n) }];
const ref = (matchId: string) => ({ type: "minigame_match", id: matchId });

export function isShortWager(economy: string, durationSec: number, rules: EconomyCfg["xu_wager"]) {
  return economy === "xu_wager" && durationSec < rules.minMatchSec;
}

async function checkWager(
  db: Pick<PrismaClient, "player" | "minigameMatchPlayer" | "$queryRaw">,
  players: Parameters<MinigameWalletStore["checkWager"]>[0],
  stake: number,
  cfg: EconomyCfg["xu_wager"],
  now: Date,
): Promise<WagerCheck> {
  // Máy dev chỉ có 1 IP nên cho tắt để test 2 tài khoản; production luôn chặn
  const devSameIp = process.env.NODE_ENV !== "production" && process.env.MINIGAME_DEV_ALLOW_SAME_IP === "1";
  if (cfg.blockSameIp && !devSameIp) {
    const seen = new Set<string>();
    for (const p of players) {
      if (seen.has(p.ip)) return { ok: false, playerId: p.playerId, reason: "SAME_IP" };
      seen.add(p.ip);
    }
  }
  const ids = players.map((p) => p.playerId);
  const rows = await db.player.findMany({
    where: { id: { in: ids } },
    select: { id: true, level: true, wallet: { select: { gold: true } } },
  });
  for (const id of ids) {
    const row = rows.find((r) => r.id === id);
    if (!row || row.level < cfg.minLevel) return { ok: false, playerId: id, reason: "LEVEL" };
    if ((row.wallet?.gold ?? 0n) < BigInt(stake))
      return { ok: false, playerId: id, reason: "BALANCE" };
  }
  const day = getGameDayStart(now);
  const nextDay = new Date(day.getTime() + DAY_MS);
  const won = await db.minigameMatchPlayer.groupBy({
    by: ["playerId"],
    where: { playerId: { in: ids }, match: { economy: "xu_wager", endedAt: { gte: day, lt: nextDay } } },
    _sum: { netXu: true },
  });
  // Giữ nguyên chia pot: chỉ mở mức cược có thể trả đủ cho người thắng.
  const maxWin = wagerPayout(stake, ids.length, { winners: [0], draw: false }, cfg.rakePercent).net[0] ?? 0;
  const capped = ids.find((id) => maxWin + Math.max(0, won.find((w) => w.playerId === id)?._sum.netXu ?? 0) > cfg.dailyNetWinCap);
  if (capped) return { ok: false, playerId: capped, reason: "DAILY_CAP" };
  // Đếm số ván Xu hôm nay của từng cặp: chặn nick phụ ngồi lì 1 bàn thua cho nick chính
  const pairs = await db.$queryRaw<{ pb: string; n: bigint }[]>`
    SELECT b.player_id AS pb, COUNT(*) AS n
    FROM minigame_match_players a
    JOIN minigame_match_players b ON a.match_id = b.match_id AND a.player_id < b.player_id
    JOIN minigame_matches m ON m.id = a.match_id
    WHERE a.player_id = ANY(${ids}::text[]) AND b.player_id = ANY(${ids}::text[])
        AND a.started_at >= ${day} AND a.started_at < ${nextDay}
        AND m.economy = 'xu_wager' AND m.status <> 'REFUNDED'
    GROUP BY a.player_id, b.player_id`;
  const full = pairs.find((p) => Number(p.n) >= cfg.maxPairMatchesPerDay);
  if (full) return { ok: false, playerId: full.pb, reason: "PAIR_LIMIT" };
  return { ok: true };
}

export function createPrismaMinigameWallet(db: PrismaClient): MinigameWalletStore {
  return {
    checkWager: (players, stake, cfg, now = new Date()) => checkWager(db, players, stake, cfg, now),

    async openMatch({ tableId, game, venue, economy, stake, players, wagerRules }) {
      try {
        return await db.$transaction(async (tx) => {
          if (economy === "xu_wager") {
            if (!wagerRules) throw new Error("Thiếu cấu hình bàn cược Xu");
            const ids = players.map((p) => p.playerId).sort();
            for (const id of ids)
              await tx.$queryRaw`SELECT id FROM players WHERE id = ${id} FOR UPDATE`;
            const active = await tx.minigameMatchPlayer.findFirst({
              where: { playerId: { in: ids }, match: { economy, status: "PLAYING" } },
              select: { playerId: true },
            });
            if (active) throw new WagerBlockedError(active.playerId, "ACTIVE_WAGER");
            const check = await checkWager(tx, players, stake, wagerRules, new Date());
            if (!check.ok) throw new WagerBlockedError(check.playerId, check.reason);
          }
          const startedAt = new Date();
          const match = await tx.minigameMatch.create({
            data: {
              tableId,
              game,
              venue,
              economy,
              stake: economy === "xu_wager" ? stake : 0,
              startedAt,
              players: {
                create: players.map((p) => ({
                  playerId: p.playerId,
                  seat: p.seat,
                  ipHash: hashIp(p.ip),
                  startedAt,
                })),
              },
            },
          });
          if (economy === "xu_wager")
            for (const p of players)
              await applyLedger(
                tx,
                p.playerId,
                gold(-stake),
                "MINIGAME_STAKE",
                ref(match.id),
                ledgerKey(match.id, p.playerId, "stake"),
              );
          return { matchId: match.id };
        });
      } catch (e) {
        if (e instanceof InsufficientBalanceError) {
          const poor = await db.wallet.findFirst({
            where: { playerId: { in: players.map((p) => p.playerId) }, gold: { lt: BigInt(stake) } },
            select: { playerId: true },
          });
          throw new WagerBlockedError(poor?.playerId ?? players[0]!.playerId, "BALANCE");
        }
        throw e;
      }
    },

    async settle(matchId, result, durationSec, _forfeited, cfg, now = new Date()) {
      return db.$transaction(async (tx) => {
        const match = await tx.minigameMatch.findUniqueOrThrow({
          where: { id: matchId },
          include: { players: true },
        });
        const flagged = isShortWager(match.economy, durationSec, cfg.xu_wager);
        // Chốt trạng thái có điều kiện: lần gọi thứ 2 (retry/song song) không qua được và chỉ đọc lại kết quả
        const claimed = await tx.minigameMatch.updateMany({
          where: { id: matchId, status: "PLAYING" },
          data: { status: flagged ? "FLAGGED" : "SETTLED", endedAt: now },
        });
        if (claimed.count === 0) {
          const rows = await tx.minigameMatchPlayer.findMany({ where: { matchId } });
          return { deltas: Object.fromEntries(rows.map((r) => [r.playerId, r.netXu + r.rewardXu])) };
        }
        const deltas: Record<string, number> = {};
        if (match.economy === "xu_wager") {
          const seats = Math.max(...match.players.map((p) => p.seat)) + 1;
          const { net } = flagged
            ? { net: Array<number>(seats).fill(0) }
            : wagerPayout(match.stake, seats, result, cfg.xu_wager.rakePercent);
          for (const p of match.players) {
            const delta = net[p.seat] ?? -match.stake;
            const back = match.stake + delta;
            if (back > 0)
              await applyLedger(
                tx,
                p.playerId,
                gold(back),
                delta > 0 ? "MINIGAME_WIN" : "MINIGAME_REFUND",
                ref(matchId),
                ledgerKey(matchId, p.playerId, "payout"),
              );
            await tx.minigameMatchPlayer.update({
              where: { matchId_playerId: { matchId, playerId: p.playerId } },
              data: { netXu: delta },
            });
            deltas[p.playerId] = delta;
          }
        } else {
          // Hai ván của cùng người phải đọc trần Xu nối tiếp nhau, kể cả khi retry đồng thời.
          for (const id of match.players.map((p) => p.playerId).sort())
            await tx.$queryRaw`SELECT id FROM players WHERE id = ${id} FOR UPDATE`;
          const day = getGameDayStart(now);
          const nextDay = new Date(day.getTime() + DAY_MS);
          for (const p of match.players) {
            const earned = await tx.minigameMatchPlayer.aggregate({
              where: {
                playerId: p.playerId,
                match: { endedAt: { gte: day, lt: nextDay } },
                NOT: { matchId },
              },
              _sum: { rewardXu: true },
            });
            const amount = rewardFor(cfg.xu_reward, result, p.seat, earned._sum.rewardXu ?? 0);
            if (amount > 0)
              await applyLedger(
                tx,
                p.playerId,
                gold(amount),
                "MINIGAME_REWARD",
                ref(matchId),
                ledgerKey(matchId, p.playerId, "reward"),
                now,
              );
            await tx.minigameMatchPlayer.update({
              where: { matchId_playerId: { matchId, playerId: p.playerId } },
              data: { rewardXu: amount },
            });
            deltas[p.playerId] = amount;
          }
        }
        // Ván thắng cho BXH "Cao thủ Cung Giải Trí" (UPG-04): ván quá ngắn bị gắn cờ và ván hoà không tính.
        if (!flagged && !result.draw)
          for (const p of match.players)
            if (result.winners.includes(p.seat))
              await addWeeklyScore(tx, p.playerId, WEEKLY_BOARDS.ARCADE, now);
        return { deltas };
      });
    },

    async recoverOpenMatches() {
      const open = await db.minigameMatch.findMany({
        where: { status: "PLAYING" },
        include: { players: true },
      });
      let refunded = 0;
      for (const m of open) {
        await db.$transaction(async (tx) => {
          const claimed = await tx.minigameMatch.updateMany({
            where: { id: m.id, status: "PLAYING" },
            data: { status: "REFUNDED", endedAt: new Date() },
          });
          if (claimed.count === 0 || m.economy !== "xu_wager") return;
          for (const p of m.players)
            await applyLedger(
              tx,
              p.playerId,
              gold(m.stake),
              "MINIGAME_REFUND",
              ref(m.id),
              ledgerKey(m.id, p.playerId, "payout"),
            );
          refunded++;
        });
      }
      return refunded;
    },

    async checkin(playerId, stop, config, now) {
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
        const day = getGameDayStart(now);
        const { lakeDay, lakeStops } = await tx.player.findUniqueOrThrow({
          where: { id: playerId },
          select: { lakeDay: true, lakeStops: true },
        });
        if (lakeDay && lakeDay > day)
          throw new Error("Ngày check-in đã kết thúc");
        const stops = lakeDay?.getTime() === day.getTime() ? lakeStops : [];
        const result: LakeView = { ok: true, stops, tickets: 0 };
        if (stops.includes(stop)) return result;
        stops.push(stop);
        await tx.player.update({
          where: { id: playerId },
          data: { lakeDay: day, lakeStops: stops },
        });
        if (!WALKING_STOPS.every((p) => stops.includes(p.code))) return result;
        const earned = await earnedTicketsToday(tx, playerId, day);
        result.tickets = Math.max(
          0,
          Math.min(
            config.quick.lakeTickets,
            config.economy.ticket.dailyCap - earned,
          ),
        );
        const key = `lake:${playerId}:${day.getTime()}`;
        if (result.tickets)
          await applyLedger(
            tx,
            playerId,
            [{ currency: "TICKET", delta: BigInt(result.tickets) }],
            "TICKET_REWARD",
            { type: "lake_checkin", id: day.toISOString() },
            key,
            now,
          );
        return result;
      });
    },
    async awardQuick(playerId, roundId, score, max, config, now) {
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
        const idempotencyKey = `quick:${roundId}`;
        if (
          await tx.ledgerTransaction.findUnique({
            where: { playerId_idempotencyKey: { playerId, idempotencyKey } },
          })
        )
          return 0;
        const start = getGameDayStart(now);
        const count = await tx.ledgerTransaction.count({
          where: {
            playerId,
            referenceType: "arcade_quick",
            createdAt: { gte: start, lt: new Date(start.getTime() + DAY_MS) },
          },
        });
        const earned = await earnedTicketsToday(tx, playerId, start);
        const amount = quickTickets(config, score, max, count, earned);
        if (!amount) return 0;
        await applyLedger(
          tx,
          playerId,
          [{ currency: "TICKET", delta: BigInt(amount) }],
          "TICKET_REWARD",
          { type: "arcade_quick", id: roundId },
          idempotencyKey,
          now,
        );
        if (score * 100 >= max * config.quick.weeklyPercent)
          await addWeeklyScore(tx, playerId, WEEKLY_BOARDS.ARCADE, now);
        return amount;
      });
    },
    async awardTickets({ matchKey, game, result, players, cfg, now = new Date() }) {
      const out: Record<string, number> = {};
      const dayStart = getGameDayStart(now);
      for (const p of players) {
        const awarded = await db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM players WHERE id = ${p.playerId} FOR UPDATE`;
          const idempotencyKey = `minigame-ticket:${matchKey}:${p.playerId}`;
          const paid = await tx.ledgerTransaction.findUnique({
            where: { playerId_idempotencyKey: { playerId: p.playerId, idempotencyKey } },
            select: { id: true },
          });
          if (paid) return 0;
          const earned = await earnedTicketsToday(tx, p.playerId, dayStart);
          const amount = ticketRewardFor(cfg, game, result, p.seat, earned);
          if (amount <= 0) return 0;
          await applyLedger(
            tx,
            p.playerId,
            [{ currency: "TICKET", delta: BigInt(amount) }],
            "TICKET_REWARD",
            { type: "minigame_ticket", id: matchKey },
            idempotencyKey,
            now,
          );
          return amount;
        });
        out[p.playerId] = awarded;
      }
      return out;
    },
  };
}
