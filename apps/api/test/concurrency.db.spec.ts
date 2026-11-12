import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getDatabaseClient } from "@avoria/database";
import { LivestockService } from "../src/modules/livestock/livestock.service";
import { ShopService } from "../src/modules/shop/shop.service";
import { GameConfigService } from "../src/modules/game-config/game-config.service";

// Test với Postgres thật cho các luồng đồng thời (khóa dòng, UNIQUE). Chạy: RUN_DB_TESTS=1 pnpm test
const RUN = !!process.env["RUN_DB_TESTS"];

describe.skipIf(!RUN)("DB concurrency", () => {
  const p = getDatabaseClient();
  const config = new GameConfigService(p);
  const livestock = new LivestockService(p, config);
  const shop = new ShopService(p, config);
  const tag = "itest" + Date.now();
  let playerId = "";
  let accountId = "";

  beforeAll(async () => {
    await config.seedDefaults();
    const acc = await p.account.create({
      data: { email: `${tag}@t.dev`, passwordHash: "x" },
    });
    const pl = await p.player.create({
      data: {
        accountId: acc.id,
        username: tag,
        displayName: tag,
        level: 14,
        energy: 1,
      },
    });
    await p.wallet.create({ data: { playerId: pl.id, gold: 100000n } });
    await p.home.create({ data: { playerId: pl.id } });
    accountId = acc.id;
    playerId = pl.id;
  });

  afterAll(async () => {
    // Dọn dữ liệu test: tạm tắt trigger append-only của sổ cái
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`,
    );
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`,
    );
    await p.$executeRaw`DELETE FROM ledger_entries WHERE transaction_id IN (SELECT id FROM ledger_transactions WHERE player_id=${playerId})`;
    await p.$executeRaw`DELETE FROM ledger_transactions WHERE player_id=${playerId}`;
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`,
    );
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`,
    );
    await p.account.delete({ where: { id: accountId } });
  });

  const gold = async () =>
    (await p.wallet.findUniqueOrThrow({ where: { playerId } })).gold;

  it("same idempotency key sent twice at once charges only once", async () => {
    const before = await gold();
    const r = await Promise.allSettled([
      livestock.buyFeed(playerId, "CHICKEN", 1, "same-key"),
      livestock.buyFeed(playerId, "CHICKEN", 1, "same-key"),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(before - (await gold())).toBe(50n);
  }, 30_000);

  it("filling two barns at once with 1 energy never goes negative", async () => {
    await livestock.build(playerId, "CHICKEN", "b1");
    await livestock.build(playerId, "COW", "b2");
    await livestock.buyFeed(playerId, "COW", 1, "f2");
    const r = await Promise.allSettled([
      livestock.fill(playerId, "CHICKEN", false),
      livestock.fill(playerId, "COW", false),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const pl = await p.player.findUniqueOrThrow({ where: { id: playerId } });
    expect(pl.energy).toBe(0);
  }, 30_000);

  it("parallel purchases never collide on the same bag slot", async () => {
    const r = await Promise.allSettled(
      ["seed_wheat", "seed_carrot", "seed_corn", "seed_tomato"].map((code, i) =>
        shop.buyItem(
          playerId,
          { itemCode: code, quantity: 1, currencyType: "GOLD" },
          `seed-${i}`,
        ),
      ),
    );
    expect(r.every((x) => x.status === "fulfilled")).toBe(true);
    const slots = await p.inventoryItem.findMany({ where: { playerId } });
    expect(new Set(slots.map((s) => s.slotIndex)).size).toBe(slots.length);
  }, 30_000);
});
