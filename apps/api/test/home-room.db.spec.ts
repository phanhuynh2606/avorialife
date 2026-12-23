import { expect, it } from "vitest";
import { getDatabaseClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  testConfigReader,
  START_ROOM,
} from "@avoria/game-config";
import { DecorService } from "../src/modules/home/decor.service";

it.skipIf(!process.env["RUN_DB_TESTS"])(
  "Phòng mặc định, sở hữu, thanh toán, nâng cấp và quyền xem",
  async () => {
    const db = getDatabaseClient();
    const service = new DecorService(
      db,
      testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as never,
    );
    const username = "room" + Date.now();
    const account = await db.account.create({
      data: { email: username + "@t.dev", passwordHash: "x" },
    });
    try {
      const { id } = await db.player.create({
        data: {
          accountId: account.id,
          username,
          displayName: username,
          home: { create: {} },
          wallet: { create: { gold: 30000 } },
        },
      });
      expect((await service.room(id)).placed).toEqual(START_ROOM);
      expect(
        await db.$queryRaw`select room from homes where player_id=${id}`,
      ).toEqual([{ room: null }]);
      const piece = { code: "mat", x: 0, z: 7, rot: 0 };
      await expect(
        service.changeRoom(id, { action: "place", ...piece }, "foreign"),
      ).rejects.toThrow("Chưa sở hữu");
      const buy = () =>
        service.changeRoom(id, { action: "buy", code: "mat" }, "purchase");
      await expect(buy()).rejects.toThrow("Chưa đủ cấp");
      await db.player.update({ where: { id }, data: { level: 21 } });
      expect(
        (await Promise.allSettled([buy(), buy()])).filter(
          (r) => r.status === "fulfilled",
        ),
      ).toHaveLength(1);
      expect(
        (await db.wallet.findUniqueOrThrow({ where: { playerId: id } })).gold,
      ).toBe(25600n);
      await service.changeRoom(id, { action: "place", ...piece }, "place");
      await expect(service.changeRoom(id, { action: "place", ...piece, floor: 1 }, "no-floor")).rejects.toThrow("Tầng này chưa có");
      await db.home.update({
        where: { playerId: id },
        data: { houseLevel: 3 },
      });
      expect(await service.room("guest", username)).toMatchObject({
        level: 3,
        owned: [],
        placed: [...START_ROOM, piece],
      });
      const upstairs = { ...piece, x: 1, z: 1, floor: 1 };
      await service.changeRoom(id, { action: "place", ...upstairs }, "upstairs");
      expect((await service.room(id)).placed).toContainEqual(upstairs);
      await expect(service.changeRoom(id, { action: "place", ...upstairs, x: 12 }, "stairs")).rejects.toThrow();
      await db.player.update({
        where: { id },
        data: { profileVisibility: "PRIVATE" },
      });
      await expect(service.room("guest", username)).rejects.toThrow(
        "Không thể thăm",
      );
      expect(
        (
          await service.changeRoom(
            id,
            { action: "store", code: "mat" },
            "store",
          )
        ).placed,
      ).toEqual(START_ROOM);
    } finally {
      const player = { accountId: account.id };
      await db.$transaction([
        db.$executeRaw`ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`,
        db.$executeRaw`ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`,
        db.ledgerEntry.deleteMany({ where: { transaction: { player } } }),
        db.ledgerTransaction.deleteMany({ where: { player } }),
        db.$executeRaw`ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`,
        db.$executeRaw`ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`,
        db.account.delete({ where: { id: account.id } }),
      ]);
    }
  },
  30000,
);
