import { randomUUID } from "node:crypto";
import { createDatabaseClient, recordHanoiDiscovery } from "@avoria/database";
import {
  HANOI_DISCOVERIES,
  HANOI_EXPLORER_STOPS,
  HANOI_EXPLORER_TITLE,
} from "@avoria/game-config";
import { expect, it } from "vitest";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { RetentionService } from "../src/modules/retention/retention.service";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://localhost");
const run =
  process.env.RUN_DB_TESTS === "1" &&
  ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);

it.skipIf(!run)(
  "ghi dấu một lần, trao và chọn danh hiệu khi hai điểm cuối đến đồng thời",
  async () => {
    const db = createDatabaseClient();
    const config = new GameConfigService(db);
    const service = new RetentionService(db, config);
    const username = "book" + randomUUID().slice(0, 8);
    const account = await db.account.create({
      data: {
        email: username + "@test.local",
        passwordHash: "test",
        player: { create: { username, displayName: username } },
      },
      include: { player: true },
    });
    try {
      await config.seedDefaults();
      const id = account.player!.id;
      const title = HANOI_EXPLORER_TITLE.code;
      const codes = HANOI_DISCOVERIES.map((stop) => stop.code);
      const visit = (code: string) => recordHanoiDiscovery(db, id, code);
      expect(() => visit("invalid")).toThrow();
      const extras = codes.filter(
        (code) => !HANOI_EXPLORER_STOPS.includes(code),
      );
      for (const code of extras)
        expect((await visit(code))?.completed).toBe(false);
      for (const code of HANOI_EXPLORER_STOPS.slice(0, -2)) await visit(code);
      await expect(service.setActiveTitle(id, title)).rejects.toThrow();
      const results = await Promise.all(
        [...HANOI_EXPLORER_STOPS.slice(-2), ...HANOI_EXPLORER_STOPS].map(visit),
      );
      expect(results.filter(Boolean)).toHaveLength(2);
      expect(results.filter((r) => r?.completed)).toHaveLength(1);
      expect((await service.collection(id)).discoveries).toEqual(codes);
      expect(
        (await service.titles(id)).titles.filter((t) => t.code === title),
      ).toEqual([{ ...HANOI_EXPLORER_TITLE, owned: true }]);
      expect(await service.setActiveTitle(id, title)).toEqual({
        active: title,
      });
    } finally {
      await db.account.delete({ where: { id: account.id } });
      await db.$disconnect();
    }
  },
  30000,
);
