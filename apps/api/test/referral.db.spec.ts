import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { RegisterRequestSchema } from "@avoria/contracts";
import { applyLedger, createDatabaseClient } from "@avoria/database";
import {
  InvalidReferralCodeError,
  RegisterPlayerUseCase,
} from "@avoria/domain";
import { getGameDayStart, REFERRAL_CONFIG } from "@avoria/game-config";
import { PrismaPlayerOnboardingRepository } from "../src/modules/auth/repositories/prisma-player-onboarding.repository";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { ReferralService } from "../src/modules/social/referral.service";

describe.skipIf(!process.env.RUN_DB_TESTS)("Mời bạn trên PostgreSQL", () => {
  const db = createDatabaseClient();
  const config = new GameConfigService(db);
  const rules = { ...REFERRAL_CONFIG, enabled: true, dailyClaimLimit: 1 };
  const published = vi
    .spyOn(config, "get")
    .mockResolvedValue({ version: 1, data: rules });
  const referral = new ReferralService(db, config);
  const register = new RegisterPlayerUseCase(
    new PrismaPlayerOnboardingRepository(db),
    { hash: async () => "unused" },
  );
  const tag = `ref${randomUUID().slice(0, 7)}`;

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

  it("kiểm tra Cấp, quyền sở hữu, trần UTC+7 và idempotency khi nhận song song", async () => {
    const { player: owner, wallet } = await signup("owner");
    const { player: earlier } = await signup("old", owner.username);
    const { player: first } = await signup("first", owner.username);
    const { player: second } = await signup("second", owner.username);
    await expect(referral.claim(first.id, second.id)).rejects.toThrow(
      "Không tìm thấy lượt mời",
    );
    await expect(referral.claim(owner.id, first.id)).rejects.toThrow(
      `Cấp ${rules.targetLevel}`,
    );

    await db.player.updateMany({
      where: { id: { in: [earlier.id, first.id, second.id] } },
      data: { level: rules.targetLevel },
    });
    published.mockResolvedValueOnce({ version: 1, data: REFERRAL_CONFIG });
    await expect(referral.claim(owner.id, first.id)).rejects.toThrow(
      "Thưởng mời bạn chưa mở",
    );

    const yesterday = new Date(getGameDayStart(new Date()).getTime() - 1);
    await db.$transaction(async (tx) => {
      await applyLedger(
        tx,
        owner.id,
        [{ currency: rules.rewardCurrency, delta: BigInt(rules.rewardAmount) }],
        "REFERRAL_REWARD",
        { type: "referral", id: earlier.id },
        `referral:${earlier.id}`,
        yesterday,
      );
      await tx.playerReferral.update({
        where: { inviteeId: earlier.id },
        data: { rewardedAt: yesterday },
      });
    });

    await Promise.all([
      referral.claim(owner.id, first.id),
      referral.claim(owner.id, first.id),
    ]);
    await expect(referral.claim(owner.id, second.id)).rejects.toThrow(
      "Đã hết lượt nhận hôm nay",
    );
    const overview = await referral.overview(owner.id);
    expect(overview.reward?.claimedToday).toBe(1);
    expect(overview.invitees).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: first.id, claimed: true }),
        expect.objectContaining({ id: second.id, claimed: false }),
      ]),
    );
    const after = await db.wallet.findUniqueOrThrow({
      where: { playerId: owner.id },
    });
    expect(after.gold).toBe(wallet.gold + 2n * BigInt(rules.rewardAmount));
    expect(
      await db.ledgerTransaction.count({
        where: { playerId: owner.id, reason: "REFERRAL_REWARD" },
      }),
    ).toBe(2);
  });

  it("hai lượt khác nhau tranh lượt cuối, chỉ một giao dịch được ghi", async () => {
    const { player: owner } = await signup("race");
    const { player: first } = await signup("race1", owner.username);
    const { player: second } = await signup("race2", owner.username);
    await db.player.updateMany({
      where: { id: { in: [first.id, second.id] } },
      data: { level: rules.targetLevel },
    });
    const results = await Promise.allSettled([
      referral.claim(owner.id, first.id),
      referral.claim(owner.id, second.id),
    ]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );
    expect(results.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { message: expect.stringContaining("Đã hết lượt nhận hôm nay") },
    });
    expect(
      await db.ledgerTransaction.count({
        where: { playerId: owner.id, reason: "REFERRAL_REWARD" },
      }),
    ).toBe(1);
  });
});
