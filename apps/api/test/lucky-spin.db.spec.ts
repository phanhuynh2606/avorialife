import { randomUUID } from "node:crypto";
import { PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  GOLDEN_HAND,
  testConfigReader,
} from "@avoria/game-config";
import { expect, it, vi } from "vitest";
import { RetentionController } from "../src/modules/retention/retention.controller";
import { RetentionService } from "../src/modules/retention/retention.service";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";

const roll = vi.hoisted(() => vi.fn());
vi.mock("node:crypto", async (load) => ({
  ...(await load<typeof import("node:crypto")>()),
  randomInt: roll,
}));

const url = process.env.SPIN_TEST_DATABASE_URL;

it.skipIf(!url)(
  "chặn cấp thấp và túi đầy trước khi quay, chỉ ghi một lượt khi tranh chấp",
  async () => {
    const db = new PrismaClient({ datasourceUrl: url });
    const service = new RetentionService(
      db,
      testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as GameConfigService,
    );
    const name = "spin" + randomUUID().slice(0, 10);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T16:59:59Z"));
    try {
      const player = await db.player.create({
        data: {
          username: name,
          displayName: name,
          level: 4,
          inventoryCapacity: 0,
          account: {
            create: {
              email: name + "@example.invalid",
              passwordHash: "fixture",
            },
          },
          wallet: { create: {} },
        },
      });
      const id = player.id;
      const controller = new RetentionController(service);
      const user = { playerId: id, username: name, sub: player.accountId };
      await expect(controller.spin(user)).rejects.toThrow(/cấp 5/);
      await expect(
        service.setActiveTitle(id, GOLDEN_HAND.code),
      ).rejects.toThrow(/Chưa có/);
      await db.player.update({ where: { id }, data: { level: 5 } });
      await expect(controller.spin(user)).rejects.toThrow(/Túi đầy/);
      expect((await controller.spinStatus(user)).played).toBe(false);
      await db.player.update({ where: { id }, data: { inventoryCapacity: 1 } });
      expect(roll).not.toHaveBeenCalled();
      roll.mockReturnValue(99);
      const results = await Promise.allSettled([
        controller.spin(user),
        controller.spin(user),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      await expect(controller.spin(user)).rejects.toThrow(/đã quay/);
      expect((await controller.spinStatus(user)).played).toBe(true);
      expect(
        await db.ledgerTransaction.count({ where: { playerId: id } }),
      ).toBe(1);
      expect(roll).toHaveBeenCalledTimes(1);
      await service.setActiveTitle(id, GOLDEN_HAND.code);
      expect((await service.titles(id)).active).toBe(GOLDEN_HAND.code);
      await service.setActiveTitle(id, null);
      vi.setSystemTime(new Date("2026-12-21T17:00:00Z"));
      expect((await controller.spin(user)).result).toBe("500 Xu");
      expect(await db.playerTitle.count({ where: { playerId: id } })).toBe(1);
      vi.setSystemTime(new Date("2026-12-22T17:00:00Z"));
      roll.mockReturnValue(30);
      await controller.spin(user);
      expect(
        await db.wallet.findUnique({ where: { playerId: id } }),
      ).toMatchObject({ gold: 1000n, tickets: 5 });
      vi.setSystemTime(new Date("2026-12-23T17:00:00Z"));
      roll.mockReturnValueOnce(50).mockReturnValueOnce(0);
      await controller.spin(user);
      expect(
        await db.inventoryItem.findFirst({ where: { playerId: id } }),
      ).toMatchObject({ quantity: 3 });
    } finally {
      vi.useRealTimers();
      await db.$disconnect();
    }
  },
);
