import { describe, expect, it, vi } from "vitest";
import { applyLedger, type PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  getGameDayStart,
  testConfigReader,
} from "@avoria/game-config";
import type { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import type { QuestService } from "../src/modules/quest/quest.service";
import { SocialService } from "../src/modules/social/social.service";
import { StealService } from "../src/modules/social/steal.service";
import type { TreesService } from "../src/modules/trees/trees.service";

const config = testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as GameConfigService;

vi.mock("@avoria/database", async (original) => ({
  ...(await original<typeof import("@avoria/database")>()),
  applyLedger: vi.fn(),
}));

describe("Giao dịch bạn bè", () => {
  it("thử lại cùng lần tặng chỉ trừ túi và ghi một thư", async () => {
    const sender = { id: "sender", level: 40, displayName: "Người gửi" };
    const recipient = { id: "recipient", level: 40, username: "ban-be" };
    const itemCode = Object.values(DEFAULT_GAMEPLAY_CONFIG.crops)[0]!
      .productCode;
    const def = {
      code: itemCode,
      name: "Nông sản",
      type: "CROP",
      sellPriceGold: 5n,
      isTradeable: true,
    };
    let receipt: { id: string } | undefined;
    const create = vi.fn();
    const readStack = vi.fn().mockResolvedValue([{ id: "stack", quantity: 5 }]);
    const updateStack = vi.fn();
    const tx = {
      $queryRaw: vi.fn(),
      playerBlock: { findFirst: vi.fn().mockResolvedValue(null) },
      friendship: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ state: "ACCEPTED", intimacyEarnedToday: 0 }),
        update: vi.fn(),
      },
      farmInteraction: { count: vi.fn().mockResolvedValue(0), create },
      player: { findUniqueOrThrow: vi.fn().mockResolvedValue(sender) },
      itemDefinition: {
        findUnique: vi.fn().mockResolvedValue(def),
        findUniqueOrThrow: vi.fn().mockResolvedValue(def),
      },
      inventoryItem: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 5 } }),
        findMany: readStack,
        update: updateStack,
      },
      mail: {
        findUnique: vi.fn(() => receipt),
        create: vi.fn(),
        upsert: vi.fn(() => {
          receipt = { id: "receipt" };
          return receipt;
        }),
      },
    };
    const prisma = {
      $transaction: (run: (transaction: typeof tx) => unknown) => run(tx),
      player: {
        findUnique: vi
          .fn()
          .mockImplementation(({ where }) => (where.id ? sender : recipient)),
      },
    } as unknown as PrismaClient;
    const quest = { track: vi.fn() } as unknown as QuestService;
    const social = new SocialService(
      prisma,
      config,
      quest,
      {} as PrismaFarmingRepository,
    );

    await expect(
      social.gift(sender.id, recipient.username, itemCode, 2, "retry"),
    ).resolves.toEqual({ ok: true });
    await expect(
      social.gift(sender.id, recipient.username, itemCode, 2, "retry"),
    ).resolves.toEqual({ ok: true });
    expect(updateStack).toHaveBeenCalledTimes(1);
    expect(tx.mail.upsert).toHaveBeenCalledTimes(1);
    expect(tx.mail.create).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    const loggedAt = create.mock.calls[0]?.[0].data.createdAt;
    expect(loggedAt).toBeInstanceOf(Date);
    expect(tx.farmInteraction.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: { gte: getGameDayStart(loggedAt) },
        }),
      }),
    );
  });

  it("thăm vườn nhận đúng trạng thái cây của chủ và không khởi tạo cây thay chủ", async () => {
    const sender = { id: "sender", level: 40 };
    const recipient = { id: "recipient", level: 40, username: "ban-be", profileVisibility: "PUBLIC" };
    const expected = {
      code: "tree_apple",
      owned: true,
      readyAt: new Date(),
      cycleSeconds: 123,
    };
    const list = vi.fn().mockResolvedValue({ trees: [expected], inscription: "Vườn Mây" });
    const repo = {
      getPlayerWithHomeAndPlots: vi
        .fn()
        .mockResolvedValue({
          home: { houseLevel: 1 },
          player: recipient,
          plots: [],
        }),
    } as unknown as PrismaFarmingRepository;
    const tx = {
      player: { findUniqueOrThrow: vi.fn().mockResolvedValue(recipient) },
      $queryRaw: vi.fn(),
      playerBlock: { findFirst: vi.fn().mockResolvedValue(null) },
      farmInteraction: {
        findFirst: vi.fn().mockResolvedValue({ id: "already-visited" }),
      },
    };
    const prisma = {
      ...tx,
      $transaction: (run: (transaction: typeof tx) => unknown) => run(tx),
      player: {
        findUnique: vi
          .fn()
          .mockImplementation(({ where }) => (where.id ? sender : recipient)),
      },
      pet: { findMany: vi.fn().mockResolvedValue([]) },
      friendship: { findUnique: vi.fn().mockResolvedValue({ state: "ACCEPTED" }) },
      gardenPlaque: { findUnique: vi.fn().mockResolvedValue({ inscription: "Vườn Mây" }) },
      decorPlacement: { findMany: vi.fn().mockResolvedValue([]) },
      marriage: { findFirst: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaClient;
    const social = new SocialService(
      prisma,
      config,
      {} as QuestService,
      repo,
      undefined,
      { list } as unknown as TreesService,
    );

    await expect(
      social.visit(sender.id, recipient.username),
    ).resolves.toMatchObject({ trees: [expected] });
    expect(list).toHaveBeenCalledExactlyOnceWith(
      recipient.id,
      expect.any(Date),
      false,
    );
  });

  it("từ chối giúp nhầm vụ mới trước khi chạm vào ô", async () => {
    const sender = { id: "sender", level: 40 };
    const recipient = { id: "recipient", level: 40, username: "ban-be" };
    const carePlot = vi.fn();
    const tx = {
      $queryRaw: vi.fn(),
      playerBlock: { findFirst: vi.fn().mockResolvedValue(null) },
      friendship: {
        findUnique: vi.fn().mockResolvedValue({ state: "ACCEPTED" }),
      },
      farmInteraction: { count: vi.fn().mockResolvedValue(0) },
      marriage: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const prisma = {
      $transaction: (run: (transaction: typeof tx) => unknown) => run(tx),
      player: {
        findUnique: vi
          .fn()
          .mockImplementation(({ where }) => (where.id ? sender : recipient)),
      },
    } as unknown as PrismaClient;
    const repo = {
      getPlot: vi
        .fn()
        .mockResolvedValue({
          plot: { plantedAt: new Date("2026-12-05T17:00:00Z") },
        }),
      carePlot,
    } as unknown as PrismaFarmingRepository;
    const social = new SocialService(prisma, config, {} as QuestService, repo);

    await expect(
      social.help(
        sender.id,
        recipient.username,
        0,
        "WATER",
        "2026-12-05T16:00:00Z",
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(carePlot).not.toHaveBeenCalled();
  });

  it("đếm giới hạn sau lúc lấy khóa và từ chối vặt nhầm lứa cây", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-05T16:59:59Z"));
      const nextDay = new Date("2026-12-05T17:00:01Z");
      const player = { id: "actor", level: 40 };
      const owner = { id: "owner", level: 40 };
      const tree = DEFAULT_GAMEPLAY_CONFIG.trees.trees.find(
        (entry) => entry.stealable,
      )!;
      const take = vi.fn();
      const tx = {
        $queryRaw: vi.fn(() => vi.setSystemTime(nextDay)),
        player: {
          findUnique: vi.fn().mockResolvedValue(player),
          update: vi.fn(),
        },
        playerBlock: { findFirst: vi.fn().mockResolvedValue(null) },
        farmInteraction: { count: vi.fn().mockResolvedValue(0) },
        treeSlot: {
          findUnique: vi
            .fn()
            .mockResolvedValue({
              id: "slot",
              readyAt: nextDay,
              stolenCount: 0,
            }),
          updateMany: take,
        },
      };
      const prisma = {
        $transaction: (run: (transaction: typeof tx) => unknown) => run(tx),
        player: { findUnique: vi.fn().mockResolvedValue(owner) },
      } as unknown as PrismaClient;
      const steal = new StealService(prisma, config);

      await expect(
        steal.stealFrom(
          player.id,
          "chu-vuon",
          { treeCode: tree.code },
          "2026-12-05T16:00:00Z",
        ),
      ).rejects.toMatchObject({ status: 409 });
      expect(tx.farmInteraction.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            createdAt: { gte: getGameDayStart(nextDay) },
          }),
        }),
      );
      expect(tx.player.update).not.toHaveBeenCalled();
      expect(take).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("chia Xu phạt theo toàn bộ độ chính xác của tỉ lệ đã publish", async () => {
    const player = {
      id: "actor",
      level: 40,
      energy: 100,
      maxEnergy: 100,
      energyUpdatedAt: new Date(),
    };
    const owner = { id: "owner", level: 40 };
    const cfg = DEFAULT_GAMEPLAY_CONFIG;
    const tree = cfg.trees.trees.find((entry) => entry.stealable)!;
    const reader = testConfigReader({
      ...cfg,
      steal: {
        ...cfg.steal,
        fineToOwnerRatio: 0.335,
        dog: {
          ...cfg.steal.dog,
          tiers: cfg.steal.dog.tiers.map((tier) => ({
            ...tier,
            catchChance: 1,
          })),
        },
      },
    }) as GameConfigService;
    const tx = {
      $queryRaw: vi.fn(),
      player: {
        findUnique: vi.fn().mockResolvedValue(player),
        update: vi.fn(),
      },
      playerBlock: { findFirst: vi.fn().mockResolvedValue(null) },
      farmInteraction: {
        count: vi.fn(({ where }) =>
          where.kind === "STEAL_CAUGHT" ? cfg.steal.ownerXpCatchesPerDay : 0,
        ),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "caught" }),
      },
      treeSlot: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ readyAt: new Date(0), stolenCount: 0 }),
      },
      pet: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ tier: 1, fedUntil: new Date("2099-01-01Z") }),
      },
      wallet: { findUniqueOrThrow: vi.fn().mockResolvedValue({ gold: 200n }) },
    };
    const prisma = {
      $transaction: (run: (transaction: typeof tx) => unknown) => run(tx),
      player: { findUnique: vi.fn().mockResolvedValue(owner) },
      analyticsEvent: { create: vi.fn() },
    } as unknown as PrismaClient;

    await expect(
      new StealService(prisma, reader).stealFrom(player.id, "chu-vuon", {
        treeCode: tree.code,
      }),
    ).resolves.toEqual({ caught: true, fine: 200 });
    expect(applyLedger).toHaveBeenCalledWith(
      tx,
      owner.id,
      [{ currency: "GOLD", delta: 67n }],
      "THIEF_FINE_IN",
      expect.anything(),
      expect.any(String),
    );
    expect(applyLedger).toHaveBeenCalledWith(
      tx,
      player.id,
      [{ currency: "GOLD", delta: -133n }],
      "THIEF_FINE_BURN",
      expect.anything(),
      expect.any(String),
    );
  });
});
