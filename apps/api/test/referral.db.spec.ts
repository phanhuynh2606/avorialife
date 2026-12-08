import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  REFERRAL_MILESTONE_STATUS,
  RegisterRequestSchema,
} from "@avoria/contracts";
import { createDatabaseClient } from "@avoria/database";
import {
  InvalidReferralCodeError,
  RegisterPlayerUseCase,
} from "@avoria/domain";
import { REFERRAL_CONFIG } from "@avoria/game-config";
import { PrismaPlayerOnboardingRepository } from "../src/modules/auth/repositories/prisma-player-onboarding.repository";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { ReferralService } from "../src/modules/social/referral.service";

describe.skipIf(!process.env.RUN_DB_TESTS)("Mời bạn trên PostgreSQL", () => {
  const db = createDatabaseClient();
  const config = new GameConfigService(db);
  const published = vi
    .spyOn(config, "get")
    .mockResolvedValue({ version: 1, data: REFERRAL_CONFIG });
  const referral = new ReferralService(db, config);
  const register = new RegisterPlayerUseCase(
    new PrismaPlayerOnboardingRepository(db),
    { hash: async () => "unused" },
  );
  const tag = `ref${randomUUID().slice(0, 7)}`;

  afterEach(() => vi.useRealTimers());

  function signup(suffix: string, code?: string) {
    return register.execute({
      request: RegisterRequestSchema.parse({
        email: `${tag}-${suffix}@test.local`,
        displayName: `${tag}${suffix}`,
        password: "test-pass",
        referralCode: code,
      }),
    });
  }

  afterAll(async () => {
    try {
      await db.$transaction(async (tx) => {
        const email = { startsWith: `${tag}-` };
        const ledger = await tx.ledgerTransaction.findMany({
          where: { player: { account: { email } } },
          select: { id: true },
        });
        const keys = { in: ledger.map(({ id }) => id) };
        await tx.$executeRaw`ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`;
        await tx.$executeRaw`ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`;
        await tx.ledgerEntry.deleteMany({ where: { transactionId: keys } });
        await tx.ledgerTransaction.deleteMany({ where: { id: keys } });
        await tx.$executeRaw`ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`;
        await tx.$executeRaw`ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`;
        await tx.account.deleteMany({ where: { email } });
      });
    } finally {
      await db.$disconnect();
    }
  });

  it("gắn đúng một người mời khi đăng ký, chặn tự mời và mã không hợp lệ", async () => {
    const { player: a } = await signup("a");
    const { player: original } = await signup("b");
    const b = await db.player.update({
      where: { id: original.id },
      data: { username: original.username.toUpperCase() },
    });
    const { player: legacy } = await signup("legacy", b.username);
    expect(
      await db.playerReferral.findUnique({ where: { inviteeId: legacy.id } }),
    ).toMatchObject({ inviterId: b.id });
    const results = await Promise.allSettled([
      signup("c", a.username),
      signup("c", b.username),
    ]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );
    const account = await db.account.findUniqueOrThrow({
      where: { email: `${tag}-c@test.local` },
      include: { player: { include: { referralReceived: true } } },
    });
    const received = account.player!.referralReceived!;
    expect([a.id, b.id]).toContain(received.inviterId);
    await expect(signup("a", a.username)).rejects.toThrow(
      "Email đã được sử dụng",
    );
    await expect(signup("d", "ma_khong_ton_tai")).rejects.toBeInstanceOf(
      InvalidReferralCodeError,
    );
    expect(
      await db.account.findUnique({ where: { email: `${tag}-d@test.local` } }),
    ).toBeNull();
    await expect(
      db.playerReferral.create({
        data: { inviteeId: received.inviteeId, inviterId: b.id },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
    await expect(
      db.playerReferral.create({
        data: { inviteeId: a.id, inviterId: a.id },
      }),
    ).rejects.toThrow("player_referrals_no_self_invite");
  });

  it("nhận riêng mốc Cấp 5 và 15, mỗi mốc chỉ trả một lần", async () => {
    const { player: owner, wallet } = await signup("owner");
    const { player: friend } = await signup("first", owner.username);
    const status = REFERRAL_MILESTONE_STATUS;
    await expect(referral.claim(friend.id, friend.id, 5)).rejects.toThrow(
      "Không tìm thấy lượt mời",
    );
    await expect(referral.claim(owner.id, friend.id, 10)).rejects.toThrow(
      "Không tìm thấy mốc thưởng",
    );
    await expect(referral.claim(owner.id, friend.id, 5)).rejects.toThrow(
      "Cấp 5",
    );

    await db.player.update({ where: { id: friend.id }, data: { level: 5 } });
    published.mockResolvedValueOnce({
      version: 1,
      data: { ...REFERRAL_CONFIG, enabled: false },
    });
    await expect(referral.claim(owner.id, friend.id, 5)).rejects.toThrow(
      "Thưởng mời bạn chưa mở",
    );
    expect(
      (await referral.overview(owner.id)).invitees[0]?.milestones.map(
        (m) => m.status,
      ),
    ).toEqual([status.AVAILABLE, status.LOCKED]);
    await Promise.all([
      referral.claim(owner.id, friend.id, 5),
      referral.claim(owner.id, friend.id, 5),
    ]);
    expect(
      (await db.wallet.findUniqueOrThrow({ where: { playerId: owner.id } }))
        .gold,
    ).toBe(wallet.gold + 300n);
    await expect(referral.claim(owner.id, friend.id, 15)).rejects.toThrow(
      "Cấp 15",
    );

    await db.player.update({ where: { id: friend.id }, data: { level: 15 } });
    await referral.claim(owner.id, friend.id, 15);
    const overview = await referral.overview(owner.id);
    expect(overview.reward).toEqual({ dailyLimit: 3, claimedToday: 2 });
    expect(overview.invitees[0]?.milestones.map((m) => m.status)).toEqual([
      status.CLAIMED,
      status.CLAIMED,
    ]);
    const after = await db.wallet.findUniqueOrThrow({
      where: { playerId: owner.id },
    });
    expect(after.gold).toBe(wallet.gold + 2_300n);
    expect(
      await db.ledgerTransaction.findMany({
        where: { playerId: owner.id, reason: "REFERRAL_REWARD" },
        orderBy: { idempotencyKey: "asc" },
        select: { idempotencyKey: true },
      }),
    ).toEqual([
      { idempotencyKey: `referral:${friend.id}:15` },
      { idempotencyKey: `referral:${friend.id}:5` },
    ]);
  });

  it("hai mốc tranh lượt thứ ba, lượt còn chờ nhận được sau nửa đêm UTC+7", async () => {
    const { player: owner } = await signup("race");
    const { player: first } = await signup("race1", owner.username);
    const { player: second } = await signup("race2", owner.username);
    await db.player.updateMany({
      where: { id: { in: [first.id, second.id] } },
      data: { level: 15 },
    });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T16:59:59.999Z"));
    await referral.claim(owner.id, first.id, 5);
    await referral.claim(owner.id, first.id, 15);
    const pending = [5, 15];
    const results = await Promise.allSettled([
      referral.claim(owner.id, second.id, pending[0]!),
      referral.claim(owner.id, second.id, pending[1]!),
    ]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );
    expect(results.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { message: expect.stringContaining("Đã hết lượt nhận hôm nay") },
    });
    const remaining =
      pending[results.findIndex(({ status }) => status === "rejected")]!;
    const before = await referral.overview(owner.id);
    expect(before.reward?.claimedToday).toBe(3);
    expect(
      before.invitees.find(({ id }) => id === second.id)?.milestones,
    ).toContainEqual(
      expect.objectContaining({
        level: remaining,
        status: REFERRAL_MILESTONE_STATUS.AVAILABLE,
      }),
    );

    vi.setSystemTime(new Date("2026-12-08T17:00:00.000Z"));
    expect((await referral.overview(owner.id)).reward?.claimedToday).toBe(0);
    await referral.claim(owner.id, second.id, remaining);
    expect((await referral.overview(owner.id)).reward?.claimedToday).toBe(1);
    expect(
      await db.ledgerTransaction.count({
        where: { playerId: owner.id, reason: "REFERRAL_REWARD" },
      }),
    ).toBe(4);
  });
});
