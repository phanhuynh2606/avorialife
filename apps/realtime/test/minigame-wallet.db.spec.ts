import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDatabaseClient, weeklyStandingOf } from "@avoria/database";
import { getGameWeekWindow, JOBS_CONFIG, MINIGAME_CONFIG, WEEKLY_BOARDS } from "@avoria/game-config";
import { createPrismaJobStore } from "../src/jobs/store";
import {
  createPrismaMinigameWallet,
  WagerBlockedError,
} from "../src/minigame/wallet-store";

// Postgres thật (khoá dòng, UNIQUE idempotency). Chạy: RUN_DB_TESTS=1 pnpm --filter @avoria/realtime test
const RUN = !!process.env["RUN_DB_TESTS"];
const cfg = MINIGAME_CONFIG.economy;

describe.skipIf(!RUN)("Ví Khu Trò Chơi (DB)", () => {
  const db = getDatabaseClient();
  const wallet = createPrismaMinigameWallet(db);
  const tag = "mgtest" + Date.now();
  const ids: string[] = [];

  // Người chơi tạm có Xu và cấp tuỳ chọn; xoá sạch ở afterAll
  const makePlayer = async (i: number, gold = 1000, level = 10) => {
    const acc = await db.account.create({
      data: {
        email: `${tag}-${i}@test.local`,
        passwordHash: "x",
        player: {
          create: {
            username: `${tag}_${i}`,
            displayName: `${tag}_${i}`,
            level,
            wallet: { create: { gold: BigInt(gold) } },
          },
        },
      },
      include: { player: true },
    });
    ids.push(acc.player!.id);
    return acc.player!.id;
  };
  const goldOf = async (id: string) =>
    Number((await db.wallet.findUniqueOrThrow({ where: { playerId: id } })).gold);

  let a = "";
  let b = "";
  beforeAll(async () => {
    a = await makePlayer(1);
    b = await makePlayer(2);
  });

  afterAll(async () => {
    const matchIds = (
      await db.minigameMatchPlayer.findMany({ where: { playerId: { in: ids } } })
    ).map((r) => r.matchId);
    await db.minigameMatch.deleteMany({ where: { id: { in: matchIds } } });
    // Sổ cái append-only: tạm tắt trigger để dọn dữ liệu test (giống apps/api/test/concurrency.db.spec.ts)
    await db.$executeRawUnsafe(`ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`);
    await db.$executeRawUnsafe(`ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`);
    try {
      const txs = await db.ledgerTransaction.findMany({ where: { playerId: { in: ids } } });
      await db.ledgerEntry.deleteMany({ where: { transactionId: { in: txs.map((t) => t.id) } } });
      await db.ledgerTransaction.deleteMany({ where: { playerId: { in: ids } } });
    } finally {
      await db.$executeRawUnsafe(`ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`);
      await db.$executeRawUnsafe(`ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`);
    }
    await db.account.deleteMany({ where: { email: { startsWith: tag } } });
  });

  const seats = () => [
    { playerId: a, seat: 0, ip: "1.1.1.1" },
    { playerId: b, seat: 1, ip: "2.2.2.2" },
  ];
  const openMatch = (input: Parameters<typeof wallet.openMatch>[0]) =>
    wallet.openMatch({ wagerRules: cfg.xu_wager, ...input });

  it("counts rewards settled after 00:00 UTC+7 even when the match started yesterday", async () => {
    const capped = { ...cfg, xu_reward: { ...cfg.xu_reward, dailyCap: cfg.xu_reward.win, lose: 0 } };
    const midnight = "2026-12-04T00:00:00+07:00";
    const before = await goldOf(a);
    const settleMatch = async (startedAt: Date, endedAt: Date) => {
      const { matchId } = await openMatch({
        tableId: "midnight", game: "caro", venue: "cong_vien", economy: "xu_reward", stake: 0, players: seats(),
      });
      await db.minigameMatch.update({
        where: { id: matchId },
        data: { startedAt, players: { updateMany: { where: {}, data: { startedAt } } } },
      });
      return wallet.settle(matchId, { winners: [0], draw: false }, 120, false, capped, endedAt);
    };
    const start = new Date("2026-12-03T23:59:00+07:00");
    const yesterday = await settleMatch(start, new Date("2026-12-03T23:59:59+07:00"));
    const crossing = await settleMatch(start, new Date(midnight));
    const today = await settleMatch(new Date(midnight), new Date("2026-12-04T00:02:00+07:00"));
    expect([yesterday.deltas[a], crossing.deltas[a], today.deltas[a]]).toEqual([
      capped.xu_reward.win, capped.xu_reward.win, 0,
    ]);
    expect(await goldOf(a)).toBe(before + 2 * capped.xu_reward.win);
  });

  it("settle gọi song song chỉ trả thưởng 1 lần", async () => {
    const before = [await goldOf(a), await goldOf(b)];
    const { matchId } = await openMatch({
      tableId: "T1", game: "caro", venue: "cong_vien", economy: "xu_wager", stake: 100, players: seats(),
    });
    expect([await goldOf(a), await goldOf(b)]).toEqual([before[0]! - 100, before[1]! - 100]);
    const res = { winners: [0], draw: false };
    const [r1, r2] = await Promise.all([
      wallet.settle(matchId, res, 120, false, cfg),
      wallet.settle(matchId, res, 120, false, cfg),
    ]);
    expect(r1.deltas).toEqual(r2.deltas);
    // Pot 200, phí 5% = 10: người thắng ròng +90, người thua −100
    expect([await goldOf(a), await goldOf(b)]).toEqual([before[0]! + 90, before[1]! - 100]);
  });

  it("hai ván thưởng Xu chốt đồng thời không cùng dùng phần trần còn lại", async () => {
    const now = new Date("2026-12-05T12:00:00Z");
    const capped = { ...cfg, xu_reward: { ...cfg.xu_reward, dailyCap: cfg.xu_reward.win, lose: 0 } };
    const before = await goldOf(a);
    const matches = await Promise.all(Array.from({ length: 5 }, () => openMatch({
      tableId: "parallel-reward", game: "caro", venue: "cong_vien", economy: "xu_reward", stake: 0, players: seats(),
    })));
    const results = await Promise.all(matches.map(({ matchId }) => wallet.settle(
      matchId, { winners: [0], draw: false }, 120, false, capped, now,
    )));
    expect(results.reduce((sum, result) => sum + result.deltas[a]!, 0)).toBe(capped.xu_reward.win);
    expect(await goldOf(a)).toBe(before + capped.xu_reward.win);
  });

  it("recoverOpenMatches hoàn cược", async () => {
    const before = await goldOf(a);
    await openMatch({
      tableId: "T2", game: "caro", venue: "cong_vien", economy: "xu_wager", stake: 50, players: seats(),
    });
    expect(await goldOf(a)).toBe(before - 50);
    expect(await wallet.recoverOpenMatches()).toBeGreaterThanOrEqual(1);
    expect(await goldOf(a)).toBe(before);
  });

  it("đầu hàng quá sớm thì hoàn hết và gắn cờ", async () => {
    const before = await goldOf(b);
    const { matchId } = await openMatch({
      tableId: "T3", game: "caro", venue: "cong_vien", economy: "xu_wager", stake: 50, players: seats(),
    });
    await wallet.settle(matchId, { winners: [0], draw: false }, 3, true, cfg);
    expect(await goldOf(b)).toBe(before);
    expect((await db.minigameMatch.findUniqueOrThrow({ where: { id: matchId } })).status).toBe("FLAGGED");
  });

  it("chặn bắt đầu nếu tiền thắng có thể vượt trần lãi ròng", async () => {
    const players = await Promise.all([makePlayer(9), makePlayer(10)]);
    const seats = players.map((playerId, seat) => ({ playerId, seat, ip: `7.7.7.${seat + 1}` }));
    const limited = { ...cfg.xu_wager, dailyNetWinCap: 89 };
    await expect(wallet.checkWager(seats, 100, limited)).resolves.toMatchObject({ ok: false, reason: "DAILY_CAP" });
    await expect(openMatch({ tableId: "cap", game: "caro", venue: "cong_vien", economy: "xu_wager", stake: 100, players: seats, wagerRules: limited })).rejects.toMatchObject({ reason: "DAILY_CAP" });
  });

  it("hai ván cược cùng người mở đồng thời chỉ trừ một lượt và hoàn cọc ván quá ngắn dù kết thúc bình thường", async () => {
    const players = await Promise.all([makePlayer(11), makePlayer(12)]);
    const seats = players.map((playerId, seat) => ({ playerId, seat, ip: `8.8.8.${seat + 1}` }));
    const open = (tableId: string) => openMatch({ tableId, game: "caro", venue: "cong_vien", economy: "xu_wager", stake: 100, players: seats });
    const [a, b] = await Promise.allSettled([open("first"), open("second")]);
    const success = a.status === "fulfilled" ? a : b;
    const rejected = a.status === "rejected" ? a : b;
    expect(success.status).toBe("fulfilled");
    expect(rejected).toMatchObject({ status: "rejected", reason: { reason: "ACTIVE_WAGER" } });
    if (success.status !== "fulfilled") throw success.reason;
    expect(await Promise.all(players.map(goldOf))).toEqual([900, 900]);
    await wallet.settle(success.value.matchId, { winners: [0], draw: false }, cfg.xu_wager.minMatchSec - 1, false, cfg);
    expect(await Promise.all(players.map(goldOf))).toEqual([1000, 1000]);
  });

  it("cặp đã đủ số ván trong ngày thì PAIR_LIMIT", async () => {
    const players = await Promise.all([makePlayer(13), makePlayer(14)]);
    const pair = players.map((playerId, seat) => ({ playerId, seat, ip: `9.9.8.${seat + 1}` }));
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-07T16:59:59.000Z"));
      for (let i = 0; i < cfg.xu_wager.maxPairMatchesPerDay; i++) {
        const { matchId } = await openMatch({
          tableId: `P${i}`, game: "caro", venue: "cong_vien", economy: "xu_wager", stake: 50, players: pair,
        });
        await wallet.settle(matchId, { winners: [], draw: true }, 60, false, cfg);
      }
      await expect(wallet.checkWager(pair, 50, cfg.xu_wager)).resolves.toMatchObject({ ok: false, reason: "PAIR_LIMIT" });
      vi.setSystemTime(new Date("2026-12-07T17:00:00.000Z"));
      await expect(wallet.checkWager(pair, 50, cfg.xu_wager)).resolves.toEqual({ ok: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("cùng IP thì SAME_IP, cấp thấp thì LEVEL, thiếu Xu thì BALANCE", async () => {
    const low = await makePlayer(3, 1000, cfg.xu_wager.minLevel - 1);
    const poor = await makePlayer(4, 10);
    const c = await makePlayer(5);
    expect(
      await wallet.checkWager([{ playerId: c, ip: "9.9.9.9" }, { playerId: poor, ip: "9.9.9.9" }], 50, cfg.xu_wager),
    ).toMatchObject({ ok: false, reason: "SAME_IP" });
    expect(
      await wallet.checkWager([{ playerId: c, ip: "3.3.3.3" }, { playerId: low, ip: "4.4.4.4" }], 50, cfg.xu_wager),
    ).toMatchObject({ ok: false, playerId: low, reason: "LEVEL" });
    expect(
      await wallet.checkWager([{ playerId: c, ip: "3.3.3.3" }, { playerId: poor, ip: "4.4.4.4" }], 50, cfg.xu_wager),
    ).toMatchObject({ ok: false, playerId: poor, reason: "BALANCE" });
    await expect(
      openMatch({
        tableId: "T9", game: "caro", venue: "cong_vien", economy: "xu_wager", stake: 50,
        players: [{ playerId: c, seat: 0, ip: "3.3.3.3" }, { playerId: poor, seat: 1, ip: "4.4.4.4" }],
      }),
    ).rejects.toBeInstanceOf(WagerBlockedError);
    // Mở ván thất bại không được trừ cược của người đủ Xu
    expect(await goldOf(c)).toBe(1000);
  });

  it("xu_reward thưởng theo kết quả, không trừ gì lúc mở", async () => {
    const c = await makePlayer(6);
    const d = await makePlayer(7);
    const { matchId } = await openMatch({
      tableId: "R1", game: "caro", venue: "cong_vien", economy: "xu_reward", stake: 0,
      players: [{ playerId: c, seat: 0, ip: "5.5.5.5" }, { playerId: d, seat: 1, ip: "6.6.6.6" }],
    });
    expect(await goldOf(c)).toBe(1000);
    await wallet.settle(matchId, { winners: [1], draw: false }, 60, false, cfg);
    expect([await goldOf(c), await goldOf(d)]).toEqual([1000 + cfg.xu_reward.lose, 1000 + cfg.xu_reward.win]);
  });

  it("UPG-04: ván thắng cộng điểm BXH Cung Giải Trí đúng một lần; ván quá ngắn và ván hoà không cộng", async () => {
    const [w, l] = await Promise.all([makePlayer(21), makePlayer(22)]);
    const pair = [{ playerId: w, seat: 0, ip: "10.0.0.1" }, { playerId: l, seat: 1, ip: "10.0.0.2" }];
    const now = new Date("2026-12-10T12:00:00Z");
    const week = getGameWeekWindow(now).start;
    const standing = (playerId: string) => weeklyStandingOf(db, WEEKLY_BOARDS.ARCADE, playerId, week);
    const won = await openMatch({ tableId: "BXH1", game: "caro", venue: "cong_vien", economy: "xu_reward", stake: 0, players: pair });
    // settle gọi lại song song (retry) vẫn chỉ cộng một lần cho ghế thắng
    await Promise.all([
      wallet.settle(won.matchId, { winners: [1], draw: false }, 120, false, cfg, now),
      wallet.settle(won.matchId, { winners: [1], draw: false }, 120, false, cfg, now),
    ]);
    expect(await standing(l)).toEqual({ rank: 1, score: 1 });
    expect(await standing(w)).toBeNull();
    const short = await openMatch({ tableId: "BXH2", game: "caro", venue: "cong_vien", economy: "xu_wager", stake: 50, players: pair });
    await wallet.settle(short.matchId, { winners: [1], draw: false }, cfg.xu_wager.minMatchSec - 1, false, cfg, now);
    expect((await db.minigameMatch.findUniqueOrThrow({ where: { id: short.matchId } })).status).toBe("FLAGGED");
    const draw = await openMatch({ tableId: "BXH3", game: "caro", venue: "cong_vien", economy: "xu_reward", stake: 0, players: pair });
    await wallet.settle(draw.matchId, { winners: [], draw: true }, 120, false, cfg, now);
    expect(await standing(l)).toEqual({ rank: 1, score: 1 });
    expect(await db.weeklyScore.count({ where: { playerId: { in: [w, l] } } })).toBe(1);
  });

  it("khóa trần chung khi nhiều ca và ván PvP trả thưởng đồng thời", async () => {
    const playerId = await makePlayer(8, 0);
    const jobs = createPrismaJobStore(db, { get: async () => MINIGAME_CONFIG });
    const now = new Date();
    const pay = (index: number) => index % 2 === 0
      ? jobs.pay(playerId, "paper", JOBS_CONFIG.paper.xuMax, `${tag}-${index}`, now)
      : jobs.pay(playerId, "stall", JOBS_CONFIG.stall.xuMax, `${tag}-${index}`, now);
    await pay(0);
    await pay(1);

    const award = (index: number) => wallet.awardTickets!({
      matchKey: `${tag}-match-${index}`,
      game: "caro",
      result: { winners: [0], draw: false },
      players: [{ playerId, seat: 0 }],
      cfg: cfg.ticket,
      now,
    });
    const [shifts] = await Promise.all([
      Promise.all([pay(2), pay(3), pay(4), pay(5)]),
      award(1),
      award(2),
    ]);

    expect(shifts.filter(({ paid }) => paid > 0)).toHaveLength(1);
    expect(await jobs.today(playerId, now)).toEqual({
      shifts: JOBS_CONFIG.shiftsPerDay,
      xu: JOBS_CONFIG.dailyXuCap,
      tickets: cfg.ticket.dailyCap,
    });
    const saved = await db.wallet.findUniqueOrThrow({ where: { playerId } });
    expect(saved.gold).toBe(BigInt(JOBS_CONFIG.dailyXuCap));
    expect(saved.tickets).toBe(cfg.ticket.dailyCap);
  });
});
