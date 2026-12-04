import { describe, expect, it, vi } from "vitest";
import { applyLedger, type PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  LIVESTOCK_CONFIG,
  QuestEvents,
  type AnimalState,
} from "@avoria/game-config";
import { addInventoryItem } from "../src/common/inventory";
import { grantXp, lockPlayer } from "../src/common/player-state";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { LivestockService } from "../src/modules/livestock/livestock.service";
import type { QuestService } from "../src/modules/quest/quest.service";
import { recordCollection } from "../src/modules/retention/retention.service";

vi.mock("@avoria/database", async (original) => ({
  ...(await original<typeof import("@avoria/database")>()),
  applyLedger: vi.fn(),
}));
vi.mock("../src/common/inventory", () => ({ addInventoryItem: vi.fn() }));
vi.mock("../src/common/player-state", () => ({
  lockPlayer: vi.fn(),
  grantXp: vi.fn(),
}));
vi.mock("../src/modules/retention/retention.service", () => ({
  recordCollection: vi.fn(),
}));

const now = new Date("2026-12-05T12:00:00Z");
const previous = {
  ...LIVESTOCK_CONFIG,
  FISH: {
    ...LIVESTOCK_CONFIG.FISH,
    kind: "PRODUCE",
    cycleMinutes: 60,
    xpPerCycle: 50,
    product: { code: "prod_fish", name: "Cá Tươi", sellXu: 60, quantity: 1 },
  },
};

function setup(
  type: "CHICKEN" | "FISH",
  initial: AnimalState[],
  feedPortions = 0,
) {
  vi.clearAllMocks();
  const player = { id: "player", level: 17 };
  vi.mocked(lockPlayer).mockResolvedValue(
    player as Awaited<ReturnType<typeof lockPlayer>>,
  );
  vi.mocked(grantXp).mockResolvedValue({ player } as Awaited<
    ReturnType<typeof grantXp>
  >);

  let animals = initial;
  let receipt: { result: unknown } | undefined;
  const barn = { id: "barn", type, tier: 1, feedPortions };
  const tx = {
    home: { findUnique: vi.fn().mockResolvedValue({ id: "home" }) },
    barn: { findUnique: vi.fn().mockResolvedValue(barn), update: vi.fn() },
    livestockButcherReceipt: {
      findUnique: vi.fn(() => receipt),
      create: vi.fn(({ data }: { data: { result: unknown } }) => {
        receipt = { result: data.result };
      }),
    },
    animal: {
      findMany: vi.fn(() => animals),
      deleteMany: vi.fn(({ where }: { where: { id: { in: string[] } } }) => {
        animals = animals.filter((a) => !where.id.in.includes(a.id));
      }),
      updateMany: vi.fn(),
    },
  };
  const prisma = {
    $transaction: vi.fn((run: (arg: typeof tx) => unknown) => run(tx)),
  };
  const config = {
    get: vi.fn(
      (domain: keyof typeof DEFAULT_GAMEPLAY_CONFIG, version?: number) => ({
        version: version ?? 2,
        data:
          domain === "livestock" && version === 1
            ? previous
            : DEFAULT_GAMEPLAY_CONFIG[domain],
      }),
    ),
  };
  const keys = new Map<string, string>();
  const redis = {
    set: vi.fn((key: string, value: string, _ttl: number, nx?: boolean) => {
      if (nx && keys.has(key)) return false;
      keys.set(key, value);
      return true;
    }),
    get: vi.fn((key: string) => keys.get(key)),
    del: vi.fn((key: string) => keys.delete(key)),
  };
  const quest = { track: vi.fn() };
  const service = new LivestockService(
    prisma as unknown as PrismaClient,
    config as unknown as GameConfigService,
    redis as unknown as RedisTokenService,
    quest as unknown as QuestService,
  );
  return { service, tx, quest, prisma, clearRedis: () => keys.clear() };
}

function animal(
  species: AnimalState["species"],
  state: Partial<AnimalState> = {},
): AnimalState {
  return {
    id: species,
    species,
    pendingCycles: 0,
    cyclesDone: 0,
    cycleStartedAt: null,
    configVersion: 2,
    ...state,
  };
}

describe("LivestockService", () => {
  it("làm thịt cả gà và vịt già, giữ trứng còn tồn và replay cùng key", async () => {
    const { service, tx, quest, prisma, clearRedis } = setup("CHICKEN", [
      animal("CHICKEN", { cyclesDone: 6, pendingCycles: 2 }),
      animal("DUCK", { cyclesDone: 6 }),
      animal("CHICKEN", { id: "young" }),
    ]);
    const first = await service.butcher("player", "CHICKEN", "retry", now);
    expect(await service.butcher("player", "CHICKEN", "retry", now)).toEqual(
      first,
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    clearRedis();
    expect(await service.butcher("player", "CHICKEN", "retry", now)).toEqual(
      first,
    );
    expect(tx.livestockButcherReceipt.create).toHaveBeenCalledTimes(1);
    expect(first).toMatchObject({
      collectedCycles: 2,
      xpGained: 30,
      animals: [{ id: "young", old: false, cyclesDone: 0 }],
    });
    expect(tx.animal.deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: { in: ["CHICKEN", "DUCK"] } },
    });
    expect(
      vi
        .mocked(addInventoryItem)
        .mock.calls.map((call) => [call[2].code, call[3]]),
    ).toEqual([
      ["prod_egg", 2],
      ["meat_chicken", 1],
      ["meat_duck", 1],
    ]);
    expect(recordCollection).toHaveBeenCalledWith(
      tx,
      "player",
      "meat_chicken",
      1,
    );
    expect(quest.track).toHaveBeenCalledWith(
      "player",
      QuestEvents.ANIMAL_SELL,
      1,
      "DUCK",
      tx,
    );
  });

  it("trả 400 khi chưa có con già", async () => {
    const { service, tx } = setup("CHICKEN", [
      animal("CHICKEN", { cyclesDone: 5 }),
    ]);
    await expect(
      service.butcher("player", "CHICKEN", "key", now),
    ).rejects.toMatchObject({
      status: 400,
      message: "Chưa có con nào già",
    });
    expect(addInventoryItem).not.toHaveBeenCalled();
    expect(tx.animal.deleteMany).not.toHaveBeenCalled();
  });

  it("con già vẫn chiếm chỗ khi mua giống", async () => {
    const { service } = setup(
      "CHICKEN",
      Array.from({ length: 4 }, (_, i) =>
        animal("CHICKEN", { id: `old-${i}`, cyclesDone: 6 }),
      ),
    );
    await expect(
      service.buyAnimal("player", "CHICKEN", "buy", now),
    ).rejects.toMatchObject({
      status: 400,
      message: "Chuồng đã đầy (4 con), hãy nâng cấp",
    });
    expect(applyLedger).not.toHaveBeenCalled();
  });

  it.each(["CUT", "WHOLE"] as const)(
    "cá mới thu cả mẻ theo chế độ %s",
    async (mode) => {
      const { service, tx, quest } = setup("FISH", [
        animal("FISH", { pendingCycles: 1, cyclesDone: 1 }),
      ]);
      const result = await service.collect(
        "player",
        "FISH",
        mode,
        "batch",
        now,
      );
      const meat = LIVESTOCK_CONFIG.FISH.meat!;
      expect(result).toMatchObject({
        animals: [],
        collectedCycles: 1,
        goldEarned: mode === "WHOLE" ? meat.wholeXu : 0,
      });
      expect(quest.track).toHaveBeenCalledWith(
        "player",
        QuestEvents.ANIMAL_SELL,
        1,
        "FISH",
        tx,
      );
      if (mode === "CUT") {
        expect(addInventoryItem).toHaveBeenCalledExactlyOnceWith(
          tx,
          "player",
          expect.objectContaining({ code: meat.cut.code }),
          meat.cut.quantity,
          expect.anything(),
        );
      } else {
        expect(addInventoryItem).not.toHaveBeenCalled();
        expect(applyLedger).toHaveBeenCalledExactlyOnceWith(
          tx,
          "player",
          [{ currency: "GOLD", delta: BigInt(meat.wholeXu) }],
          "ANIMAL_SELL",
          { type: "barn", id: "barn" },
          "barn-collect:batch",
        );
      }
    },
  );

  it("trả lứa cá đã tích và lứa cũ đang chạy rồi mới bắt đầu mẻ mới", async () => {
    const { service, tx, quest } = setup(
      "FISH",
      [
        animal("FISH", {
          pendingCycles: 1,
          configVersion: 1,
          cycleStartedAt: new Date(now.getTime() - 60 * 60_000),
        }),
      ],
      4,
    );
    const result = await service.collect(
      "player",
      "FISH",
      "WHOLE",
      "legacy",
      now,
    );
    expect(result).toMatchObject({
      collectedCycles: 2,
      xpGained: 100,
      goldEarned: 0,
      feedPortions: 2,
      animals: [
        {
          id: "FISH",
          pendingCycles: 0,
          old: false,
          cyclesDone: 1,
          readyAt: new Date(now.getTime() + 120 * 60_000),
        },
      ],
    });
    expect(tx.animal.updateMany).toHaveBeenCalledWith({
      where: { id: "FISH" },
      data: {
        pendingCycles: 0,
        cyclesDone: 1,
        cycleStartedAt: now,
        configVersion: 2,
      },
    });
    expect(addInventoryItem).toHaveBeenCalledExactlyOnceWith(
      tx,
      "player",
      expect.objectContaining({ code: "prod_fish" }),
      2,
      expect.anything(),
    );
    expect(quest.track).toHaveBeenCalledWith(
      "player",
      QuestEvents.ANIMAL_COLLECT,
      2,
      "prod_fish",
      tx,
    );
    expect(tx.animal.deleteMany).not.toHaveBeenCalled();
  });
});
