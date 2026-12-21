import { afterEach, describe, expect, it, vi } from "vitest";
import { applyLedger, type PrismaClient } from "@avoria/database";
import {
  DAY_MS,
  DEFAULT_GAMEPLAY_CONFIG,
  testConfigReader,
} from "@avoria/game-config";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { StealService } from "../src/modules/social/steal.service";

const config = testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as GameConfigService;
const NOW = new Date("2026-12-21T04:00:00.000Z");
const cfg = DEFAULT_GAMEPLAY_CONFIG;

vi.mock("@avoria/database", async (original) => ({
  ...(await original<typeof import("@avoria/database")>()),
  applyLedger: vi.fn(),
}));
vi.mock("../src/common/inventory", async (original) => ({
  ...(await original<typeof import("../src/common/inventory")>()),
  addInventoryItem: vi.fn(),
}));

afterEach(() => vi.useRealTimers());

const theft = {
  id: "log-1",
  ownerId: "owner",
  actorId: "thief",
  kind: "STEAL",
  response: null,
  createdAt: new Date("2026-12-20T04:00:00.000Z"),
  detail: { itemCode: "crop_potato", quantity: 1 },
};
const owner = {
  id: "owner",
  displayName: "Chủ vườn",
  level: 20,
  currentXp: 0n,
  createdAt: new Date("2026-01-01"),
};

/** Dựng StealService với transaction giả; `row` là dòng nhật ký mà respond() đọc. */
function rig(row: unknown) {
  const tx = {
    $queryRaw: vi.fn(),
    farmInteraction: {
      findUnique: vi.fn().mockResolvedValue(row),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      update: vi.fn(),
    },
    player: {
      findUnique: vi.fn().mockResolvedValue(owner),
      update: vi
        .fn()
        .mockImplementation(async ({ data }: { data: object }) => ({
          ...owner,
          ...data,
        })),
    },
    mail: { upsert: vi.fn().mockResolvedValue({ id: "mail-1" }) },
  };
  const prisma = {
    $transaction: (run: (t: typeof tx) => unknown) => run(tx),
  } as unknown as PrismaClient;
  return { tx, steal: new StealService(prisma, config) };
}

/** Chó bắt luôn (`chance` 1) hoặc không bao giờ bắt (`chance` 0); kẻ trộm cấp 11 → phạt gốc 105 Xu. */
function stealRig(chance: number) {
  const reader = testConfigReader({
    ...cfg,
    steal: {
      ...cfg.steal,
      dog: {
        ...cfg.steal.dog,
        tiers: cfg.steal.dog.tiers.map((tier) => ({
          ...tier,
          catchChance: chance,
        })),
      },
    },
  }) as GameConfigService;
  const tx = {
    $queryRaw: vi.fn(),
    player: {
      findUnique: vi.fn().mockResolvedValue({
        id: "thief",
        level: 11,
        energy: 100,
        maxEnergy: 100,
        energyUpdatedAt: NOW,
      }),
      update: vi.fn(),
    },
    playerBlock: { findFirst: vi.fn().mockResolvedValue(null) },
    farmInteraction: {
      count: vi.fn(({ where }: { where: { kind: string } }) =>
        where.kind === "STEAL_CAUGHT" ? cfg.steal.ownerXpCatchesPerDay : 0,
      ),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "caught" }),
    },
    treeSlot: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ readyAt: new Date(0), stolenCount: 0 }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    pet: {
      findFirst: vi.fn().mockResolvedValue({
        tier: 1,
        fedUntil: new Date("2099-01-01T00:00:00Z"),
      }),
    },
    wallet: { findUniqueOrThrow: vi.fn().mockResolvedValue({ gold: 1000n }) },
  };
  const prisma = {
    $transaction: (run: (t: typeof tx) => unknown) => run(tx),
    player: {
      findUnique: vi.fn().mockResolvedValue({ id: "owner", level: 11 }),
    },
    analyticsEvent: { create: vi.fn() },
  } as unknown as PrismaClient;
  return { tx, steal: new StealService(prisma, reader) };
}

it("không vặt được cây héo dù đã qua giờ chín", async () => {
  const { tx, steal } = stealRig(0);
  tx.treeSlot.findUnique.mockResolvedValue({ readyAt: new Date(0), stolenCount: 0, wilted: true });
  const tree = cfg.trees.trees.find(t => t.stealable)!;
  await expect(steal.stealFrom("thief", "chu-vuon", { treeCode: tree.code })).rejects.toThrow("chưa có quả");
  expect(tx.treeSlot.updateMany).not.toHaveBeenCalled();
});

describe("UPG-06 Tha thứ / Trả đũa trong nhật ký vườn", () => {
  it("tha thứ: chủ vườn +10 EXP, kẻ trộm nhận thư, ghi nguồn XP; chọn lần 2 thì 409", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const { tx, steal } = rig(theft);
    await expect(
      steal.respond("owner", "log-1", "FORGIVE", "k1"),
    ).resolves.toEqual({
      response: "FORGIVE",
      respondedAt: NOW.toISOString(),
      xpGained: 10,
    });
    // updateMany có điều kiện response IS NULL và đúng chủ vườn, còn hạn 3 ngày
    expect(tx.farmInteraction.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        id: "log-1",
        ownerId: "owner",
        kind: "STEAL",
        response: null,
        createdAt: { gt: new Date(NOW.getTime() - 3 * DAY_MS) },
      },
      data: { response: "FORGIVE", respondedAt: NOW },
    });
    expect(tx.player.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: "owner" },
      data: { level: 20, currentXp: 10n, reputation: { increment: 0 } },
    });
    expect(tx.farmInteraction.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: "log-1" },
      data: { detail: { itemCode: "crop_potato", quantity: 1, forgiveXp: 10 } },
    });
    expect(tx.mail.upsert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        where: { dedupeKey: "steal-forgive:log-1" },
        create: expect.objectContaining({
          playerId: "thief",
          kind: "SYSTEM",
          title: "Chủ vườn đã tha thứ cho bạn",
        }),
      }),
    );

    // Đã chọn rồi (kể cả đổi khóa, đổi lựa chọn) thì không cộng EXP, không gửi thư lần hai
    tx.farmInteraction.findUnique.mockResolvedValue({
      ...theft,
      response: "FORGIVE",
    });
    await expect(
      steal.respond("owner", "log-1", "RETALIATE", "k2"),
    ).rejects.toMatchObject({ status: 409, message: "Bạn đã chọn rồi" });
    expect(tx.mail.upsert).toHaveBeenCalledTimes(1);
    expect(tx.player.update).toHaveBeenCalledTimes(1);
  });

  it("hai lần bấm song song: updateMany chỉ cho một lần ghi, lần kia 409", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const { tx, steal } = rig(theft);
    tx.farmInteraction.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    await expect(
      steal.respond("owner", "log-1", "FORGIVE", "a"),
    ).resolves.toMatchObject({ xpGained: 10 });
    await expect(
      steal.respond("owner", "log-1", "FORGIVE", "b"),
    ).rejects.toMatchObject({ status: 409 });
    expect(tx.mail.upsert).toHaveBeenCalledTimes(1);
    expect(tx.player.update).toHaveBeenCalledTimes(1);
  });

  it("không phải chủ vườn, hoặc không phải dòng trộm, thì 404 và không ghi gì", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const { tx, steal } = rig(theft);
    await expect(
      steal.respond("other", "log-1", "FORGIVE", "k"),
    ).rejects.toMatchObject({ status: 404 });
    // Kẻ trộm không tự tha thứ cho dòng trộm của mình
    await expect(
      steal.respond("thief", "log-1", "FORGIVE", "k"),
    ).rejects.toMatchObject({ status: 404 });
    // Dòng "bị chó bắt" không có nút chọn
    tx.farmInteraction.findUnique.mockResolvedValue({
      ...theft,
      kind: "STEAL_CAUGHT",
    });
    await expect(
      steal.respond("owner", "log-1", "FORGIVE", "k"),
    ).rejects.toMatchObject({ status: 404 });
    expect(tx.farmInteraction.updateMany).not.toHaveBeenCalled();
    expect(tx.player.update).not.toHaveBeenCalled();
    expect(tx.mail.upsert).not.toHaveBeenCalled();
  });

  it("quá 3 ngày thì 409 STEAL_RESPONSE_EXPIRED; trả đũa giữ hiệu lực 3 ngày kể từ lúc chọn và không cộng EXP", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const { tx, steal } = rig({
      ...theft,
      createdAt: new Date("2026-12-18T04:00:00.000Z"),
    });
    await expect(
      steal.respond("owner", "log-1", "FORGIVE", "k"),
    ).rejects.toMatchObject({
      status: 409,
      message: "Đã quá 3 ngày để chọn Tha thứ hoặc Trả đũa",
      response: expect.objectContaining({ code: "STEAL_RESPONSE_EXPIRED" }),
    });
    expect(tx.farmInteraction.updateMany).not.toHaveBeenCalled();
    expect(tx.player.update).not.toHaveBeenCalled();

    tx.farmInteraction.findUnique.mockResolvedValue({
      ...theft,
      createdAt: new Date("2026-12-18T04:00:00.001Z"),
    });
    await expect(
      steal.respond("owner", "log-1", "RETALIATE", "k"),
    ).resolves.toEqual({
      response: "RETALIATE",
      respondedAt: NOW.toISOString(),
      retaliateUntil: "2026-12-24T04:00:00.000Z",
    });
    expect(tx.farmInteraction.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        id: "log-1",
        ownerId: "owner",
        kind: "STEAL",
        response: null,
        createdAt: { gt: new Date("2026-12-18T04:00:00.000Z") },
      },
      data: { response: "RETALIATE", respondedAt: NOW },
    });
    expect(tx.player.update).not.toHaveBeenCalled();
    expect(tx.mail.upsert).not.toHaveBeenCalled();
  });

  it("bị chó bắt khi nạn nhân đang Trả đũa: phạt ×2 với đúng người trộm đó, trong 3 ngày kể từ lúc trả đũa", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.mocked(applyLedger).mockClear();
    const tree = cfg.trees.trees.find((entry) => entry.stealable)!;
    const { tx, steal } = stealRig(1);
    // Lượt 1 findFirst là kiểm "đã vặt chỗ này vụ này rồi", lượt 2 tìm Trả đũa còn hiệu lực
    tx.farmInteraction.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "retaliation" });
    await expect(
      steal.stealFrom("thief", "chu-vuon", { treeCode: tree.code }),
    ).resolves.toEqual({ caught: true, fine: 210 });
    expect(tx.farmInteraction.findFirst).toHaveBeenLastCalledWith({
      where: {
        ownerId: "owner",
        actorId: "thief",
        kind: "STEAL",
        response: "RETALIATE",
        respondedAt: { gt: new Date(NOW.getTime() - 3 * DAY_MS) },
      },
      select: { id: true },
    });
    expect(tx.farmInteraction.create).toHaveBeenCalledExactlyOnceWith({
      data: expect.objectContaining({
        ownerId: "owner",
        actorId: "thief",
        kind: "STEAL_CAUGHT",
        detail: {
          spot: `tree:${tree.code}`,
          cycle: new Date(0).toISOString(),
          fine: 210,
          retaliated: 2,
        },
      }),
    });
    // Phạt 210 chia theo tỉ lệ cũ: nửa cho chủ vườn, nửa đốt
    expect(applyLedger).toHaveBeenCalledWith(
      tx,
      "owner",
      [{ currency: "GOLD", delta: 105n }],
      "THIEF_FINE_IN",
      expect.anything(),
      expect.any(String),
    );
    expect(applyLedger).toHaveBeenCalledWith(
      tx,
      "thief",
      [{ currency: "GOLD", delta: -105n }],
      "THIEF_FINE_IN",
      expect.anything(),
      expect.any(String),
    );
    expect(applyLedger).toHaveBeenCalledWith(
      tx,
      "thief",
      [{ currency: "GOLD", delta: -105n }],
      "THIEF_FINE_BURN",
      expect.anything(),
      expect.any(String),
    );
    // Bị bắt không cộng Tai tiếng
    expect(tx.player.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { notoriety: { increment: 1 } } }),
    );

    // Không có Trả đũa (chưa chọn, đã quá 3 ngày hoặc là người trộm khác): phạt như cũ ×1
    const plain = stealRig(1);
    await expect(
      plain.steal.stealFrom("thief", "chu-vuon", { treeCode: tree.code }),
    ).resolves.toEqual({ caught: true, fine: 105 });
    expect(plain.tx.farmInteraction.create).toHaveBeenCalledExactlyOnceWith({
      data: expect.objectContaining({
        detail: {
          spot: `tree:${tree.code}`,
          cycle: new Date(0).toISOString(),
          fine: 105,
        },
      }),
    });
  });

  it("trộm thành công thì +1 Tai tiếng cho kẻ trộm", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const tree = cfg.trees.trees.find((entry) => entry.stealable)!;
    const { tx, steal } = stealRig(0);
    await expect(
      steal.stealFrom("thief", "chu-vuon", { treeCode: tree.code }),
    ).resolves.toMatchObject({ caught: false });
    expect(tx.player.update).toHaveBeenCalledWith({
      where: { id: "thief" },
      data: { notoriety: { increment: 1 } },
    });
  });
});
