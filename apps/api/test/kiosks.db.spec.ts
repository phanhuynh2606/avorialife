import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { PrismaClient } from "@avoria/database";
import { KioskActionSchema, type KioskAction } from "@avoria/contracts";
import {
  FISHING_CONFIG,
  getGameWeekWindow,
  HOUR_MS,
} from "@avoria/game-config";
import { addInventoryItem, countInventoryItem } from "../src/common/inventory";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { runKiosks } from "../src/modules/guild/kiosks";

it("rejects forged price and guild", () => {
  expect(
    KioskActionSchema.safeParse({
      kind: "rent",
      slot: 1,
      price: 0,
      guildId: "other",
    }).success,
  ).toBe(false);
});
it.skipIf(!process.env.KIOSK_TEST_DATABASE_URL)(
  "serializes leases, stock and returns on isolated PostgreSQL",
  async () => {
    const url = process.env.KIOSK_TEST_DATABASE_URL!;
    if (new URL(url).pathname !== "/kiosk_test")
      throw Error("Requires isolated kiosk_test");
    const db = new PrismaClient({ datasourceUrl: url });
    try {
      const cfg = new GameConfigService(db);
      await cfg.seedDefaults();
      const last = await db.kioskLease.findFirst({ orderBy: { week: "desc" } });
      const { start, end } = getGameWeekWindow(
        getGameWeekWindow(last?.week).end,
      );
      const user = async () => {
        const username = randomUUID().slice(0, 10);
        return (
          await db.player.create({
            data: {
              username,
              displayName: username,
              account: {
                create: {
                  email: username + "@test.invalid",
                  passwordHash: "test",
                },
              },
            },
          })
        ).id;
      };
      const a = await user(),
        b = await user(),
        m = await user();
      for (const id of [a, b])
        await db.guild.create({
          data: {
            name: id.slice(0, 10),
            nameKey: id.slice(0, 10),
            tag: id.slice(0, 5),
            fundXu: 2000,
            members: {
              create: [
                { playerId: id, role: id === a ? "LEADER" : "OFFICER" },
                ...(id === a ? [{ playerId: m, role: "MEMBER" as const }] : []),
              ],
            },
          },
        });
      const act = (
        player: string,
        action: KioskAction,
        key: string = randomUUID(),
        now = start,
      ) => runKiosks(db, cfg, player, { action, key }, now);
      const rent = { kind: "rent", slot: 1 } as const;
      await expect(act(m, rent)).rejects.toThrow("quyền");
      const race = await Promise.allSettled([act(a, rent), act(b, rent)]);
      expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const other = race[0]!.status === "fulfilled" ? b : a;
      await act(other, { ...rent, slot: 2 });
      await expect(act(a, { ...rent, slot: 3 })).rejects.toThrow("hợp đồng");
      const slot = other === a ? 2 : 1;
      const fish = FISHING_CONFIG.common[1]!;
      const stock = {
        kind: "stock",
        slot,
        code: fish.code,
        quantity: 4,
      } as const;
      await expect(act(b, stock)).rejects.toThrow("không thuộc");
      await expect(act(m, stock)).rejects.toThrow("Không đủ");
      const inv = (await cfg.get("inventory")).data;
      await db.$transaction((tx) =>
        addInventoryItem(
          tx,
          m,
          {
            code: fish.code,
            type: "MATERIAL",
            name: fish.name,
            sellPriceGold: fish.sellXu,
          },
          4,
          inv,
        ),
      );
      const late = new Date(+end - HOUR_MS);
      await act(m, stock, "once", late);
      await act(m, stock, "once", late);
      expect(await countInventoryItem(db, m, fish.code)).toBe(0);
      const collect = { kind: "collect", slot } as const;
      await act(a, collect, "cash", new Date(+late + HOUR_MS / 2));
      await runKiosks(db, cfg, m, undefined, end);
      expect(await countInventoryItem(db, m, fish.code)).toBe(2);
      expect(
        (
          await db.guildMember.findUniqueOrThrow({
            where: { playerId: a },
            include: { guild: true },
          })
        ).guild.fundXu,
      ).toBe(1293n);
      await act(a, rent, randomUUID(), end);
      const next = getGameWeekWindow(end).end;
      await act(
        m,
        { ...stock, quantity: 2, slot: 1 },
        randomUUID(),
        new Date(+next - 1),
      );
      await db.player.update({
        where: { id: m },
        data: { inventoryCapacity: 1 },
      });
      const filler = FISHING_CONFIG.common[0]!;
      await db.$transaction((tx) =>
        addInventoryItem(
          tx,
          m,
          {
            code: filler.code,
            type: "MATERIAL",
            name: filler.name,
            sellPriceGold: filler.sellXu,
          },
          1,
          inv,
        ),
      );
      await runKiosks(db, cfg, m, undefined, next);
      await runKiosks(db, cfg, m, undefined, next);
      const letters = await db.mail.findMany({ where: { playerId: m } });
      expect(letters).toHaveLength(1);
      expect(letters[0]?.attachments).toMatchObject({
        items: [{ code: fish.code, quantity: 2 }],
      });
    } finally {
      await db.$disconnect();
    }
  },
  30000,
);
