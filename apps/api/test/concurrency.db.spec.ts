import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { getDatabaseClient } from "@avoria/database";
import { LivestockService } from "../src/modules/livestock/livestock.service";
import { HomeService } from "../src/modules/home/home.service";
import { InventoryService } from "../src/modules/inventory/inventory.service";
import { ShopService } from "../src/modules/shop/shop.service";
import { KitchenService } from "../src/modules/kitchen/kitchen.service";
import { MailService, sendMail } from "../src/modules/mail/mail.service";
import {
  addInventoryItem,
  countInventoryItem,
  inventoryRoom,
  removeInventoryItem,
} from "../src/common/inventory";
import { GiftcodeService } from "../src/modules/giftcode/giftcode.service";
import { JwtService } from "@nestjs/jwt";
import { AdminAuthService } from "../src/modules/admin/admin-auth.service";
import { AdminService } from "../src/modules/admin/admin.service";
import {
  generateTotpSecret,
  hashPassword,
  totp,
} from "../src/modules/admin/admin-crypto";
import { SocialService } from "../src/modules/social/social.service";
import { StealService } from "../src/modules/social/steal.service";
import { TreesService } from "../src/modules/trees/trees.service";
import { MarketService } from "../src/modules/market/market.service";
import { PrismaFarmingRepository } from "../src/modules/farming/repositories/prisma-farming.repository";
import {
  RetentionService,
  recordCollection,
} from "../src/modules/retention/retention.service";
import { QuestService } from "../src/modules/quest/quest.service";
import { OrdersService } from "../src/modules/orders/orders.service";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { HarvestCropUseCase, RegisterPlayerUseCase, resolveWeatherAt } from "@avoria/domain";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  STARTING_STATE,
  getGameDayStart,
  orderGoods,
  POIS,
  WEATHER,
} from "@avoria/game-config";
import { PrismaPlayerOnboardingRepository } from "../src/modules/auth/repositories/prisma-player-onboarding.repository";

// Test với Postgres thật cho các luồng đồng thời (khóa dòng, UNIQUE). Chạy: RUN_DB_TESTS=1 pnpm test
const RUN = !!process.env["RUN_DB_TESTS"];

describe.skipIf(!RUN)("DB concurrency", () => {
  const p = getDatabaseClient();
  const config = new GameConfigService(p);
  const livestock = new LivestockService(p, config);
  const shop = new ShopService(p, config);
  const home = new HomeService(p, config);
  const inventory = new InventoryService(p, config);
  const kitchen = new KitchenService(p, config);
  const orders = new OrdersService(p, config);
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
      livestock.fill(playerId, "CHICKEN", false, "fill-1"),
      livestock.fill(playerId, "COW", false, "fill-2"),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const pl = await p.player.findUniqueOrThrow({ where: { id: playerId } });
    expect(pl.energy).toBe(0);
  }, 30_000);

  it("chuồng gà có vịt: nhận song song chỉ 1 lần, mỗi loài ra đúng sản phẩm của mình", async () => {
    const t0 = new Date();
    const later = new Date(t0.getTime() + 60 * 60_000);
    // DB còn livestock bản cũ (chưa có vịt) thì publish bản mặc định, như khi ra mắt task 44
    if (!(await config.get("livestock")).data.DUCK)
      await config.publish("livestock", DEFAULT_GAMEPLAY_CONFIG.livestock);
    const home = await p.home.findUniqueOrThrow({ where: { playerId } });
    await p.barn.update({
      where: { homeId_type: { homeId: home.id, type: "CHICKEN" } },
      data: { feedPortions: 8 },
    });
    await p.animal.deleteMany({ where: { barn: { homeId: home.id } } });
    await livestock.buyAnimal(playerId, "CHICKEN", "a-ga", t0);
    await livestock.buyAnimal(playerId, "DUCK", "a-vit", t0);

    const r = await Promise.allSettled([
      livestock.collect(playerId, "CHICKEN", "WHOLE", "c1", later),
      livestock.collect(playerId, "CHICKEN", "WHOLE", "c2", later),
    ]);
    const ok = r.filter((x) => x.status === "fulfilled");
    expect(ok).toHaveLength(1);
    // 60 phút: gà (20') và vịt (25') mỗi con tích tối đa 2 chu kỳ; XP = 2×15 + 2×18
    expect((ok[0] as PromiseFulfilledResult<any>).value).toMatchObject({
      collectedCycles: 4,
      xpGained: 66,
    });
    const qty = async (code: string) =>
      (
        await p.inventoryItem.aggregate({
          where: { playerId, itemDefinition: { code } },
          _sum: { quantity: true },
        })
      )._sum.quantity;
    expect(await qty("prod_egg")).toBe(2);
    expect(await qty("prod_duck_egg")).toBe(2);
  }, 30_000);

  it("parallel purchases never collide on the same bag slot", async () => {
    const r = await Promise.allSettled(
      ["seed_wheat", "seed_carrot", "seed_corn", "seed_tomato"].map((code, i) =>
        shop.buyItem(playerId, { offerId: code, quantity: 1 }, `seed-${i}`),
      ),
    );
    expect(r.filter((x) => x.status === "rejected")).toEqual([]);
    const slots = await p.inventoryItem.findMany({ where: { playerId } });
    expect(new Set(slots.map((s) => s.slotIndex)).size).toBe(slots.length);
  }, 30_000);

  it("two harvests of the same ripe plot at once give the crop only once", async () => {
    await p.player.update({
      where: { id: playerId },
      data: { energy: 100, energyUpdatedAt: new Date() },
    });
    const home = await p.home.findUniqueOrThrow({ where: { playerId } });
    await p.farmPlot.create({
      data: {
        homeId: home.id,
        plotIndex: 0,
        cropKey: "seed_wheat",
        status: "GROWING",
        plantedAt: new Date(Date.now() - 600_000),
        harvestDueAt: new Date(Date.now() - 1000),
        configVersion: 1,
      },
    });
    const harvest = new HarvestCropUseCase(
      new PrismaFarmingRepository(p, config),
      config,
    );
    const r = await Promise.allSettled([
      harvest.execute({ playerId, plotIndex: 0 }),
      harvest.execute({ playerId, plotIndex: 0 }),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const wheat = await p.inventoryItem.aggregate({
      where: { playerId, itemDefinition: { code: "crop_wheat" } },
      _sum: { quantity: true },
    });
    expect(wheat._sum.quantity).toBe(2);
  }, 30_000);

  it("nâng nhà: trừ Xu, xây 2 giờ, chốt 1 lần khi tới giờ, 1 job mỗi công trình", async () => {
    const t0 = new Date();
    const h = (n: number) => new Date(t0.getTime() + n * 3600_000);
    const before = await gold();

    expect(await home.upgradeHouse(playerId, "house-1", t0)).toMatchObject({
      level: 1,
      building: { toLevel: 2, finishAt: h(2) },
    });
    expect(before - (await gold())).toBe(2000n);
    await expect(home.upgradeHouse(playerId, "house-2", t0)).rejects.toThrow(
      /đang được xây/,
    );
    expect((await home.getHouse(playerId, h(1))).level).toBe(1);

    // Tới giờ: đọc 2 lần song song vẫn chỉ chốt 1 lần
    const [a, b] = await Promise.all([
      home.getHouse(playerId, h(2)),
      home.getHouse(playerId, h(2)),
    ]);
    expect(a).toMatchObject({
      level: 2,
      chestSlots: 40,
      unlocks: ["chest"],
      building: null,
    });
    expect(b.level).toBe(2);
    const jobs = await p.buildJob.findMany({ where: { playerId } });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.completedAt).toEqual(h(2));

    // Nhà cấp 3 cần Lv 15 (người chơi test đang Lv 14)
    await expect(home.upgradeHouse(playerId, "house-3", h(2))).rejects.toThrow(
      /Cấp 15/,
    );
  }, 30_000);

  it("nâng túi theo mốc: trừ Xu, +5 ô mỗi lần, mốc Lv 16 bị chặn khi mới Lv 14", async () => {
    if (!(await config.get("inventory")).data.bagUpgrades.length)
      await config.publish("inventory", DEFAULT_GAMEPLAY_CONFIG.inventory);
    const before = await gold();
    for (const [i, slots] of [35, 40, 45].entries())
      expect(await inventory.upgradeBag(playerId, `bag-${i}`)).toMatchObject({
        capacity: slots,
      });
    expect(before - (await gold())).toBe(5000n);
    await expect(inventory.upgradeBag(playerId, "bag-3")).rejects.toThrow(
      /Cấp 16/,
    );
  }, 30_000);

  it("chuyển đồ sang rương: chỉ trong sức chứa rương, khác loại thì đổi chỗ", async () => {
    await p.home.update({ where: { playerId }, data: { houseLevel: 2 } });
    const bag = (await inventory.list(playerId)).bag.items;
    // 2 món khác loại để chắc chắn là đổi chỗ, không phải gộp chồng
    const a = bag[0]!;
    const b = bag.find((i) => i.code !== a.code)!;
    const move = (item: typeof a, target: number, targetItemId: string | null, key: string) =>
      inventory.moveItem(
        playerId,
        {
          sourceStorage: "INVENTORY",
          sourceSlot: item.slot,
          sourceItemId: item.id,
          targetStorage: "CHEST",
          targetSlot: target,
          targetItemId,
        },
        key,
      );

    await expect(move(a, 40, null, "mv-0")).rejects.toThrow(/40 ô/);
    await move(a, 0, null, "mv-1");
    expect(await move(b, 0, a.id, "mv-2")).toMatchObject({ swapped: true });
    const after = await inventory.list(playerId);
    expect(after.chest).toMatchObject({ capacity: 40 });
    expect(after.chest.items).toEqual([
      expect.objectContaining({ slot: 0, code: b.code }),
    ]);
    expect(after.bag.items).toContainEqual(
      expect.objectContaining({ slot: b.slot, code: a.code }),
    );
  }, 30_000);

  it("túi đầy: thu hoạch bị từ chối, cây vẫn nằm trên ô và không mất Thể lực", async () => {
    // Sức chứa 0: không còn ô trống nào (cà rốt chưa có chồng sẵn trong túi để gộp)
    await p.player.update({
      where: { id: playerId },
      data: {
        inventoryCapacity: 0,
        energy: 100,
        energyUpdatedAt: new Date(),
      },
    });
    const homeRow = await p.home.findUniqueOrThrow({ where: { playerId } });
    await p.farmPlot.create({
      data: {
        homeId: homeRow.id,
        plotIndex: 1,
        cropKey: "seed_carrot",
        status: "GROWING",
        plantedAt: new Date(Date.now() - 600_000),
        harvestDueAt: new Date(Date.now() - 1000),
        configVersion: 1,
      },
    });
    const harvest = new HarvestCropUseCase(
      new PrismaFarmingRepository(p, config),
      config,
    );
    await expect(harvest.execute({ playerId, plotIndex: 1 })).rejects.toThrow(
      /Túi đồ đã đầy/,
    );
    const plot = await p.farmPlot.findFirstOrThrow({
      where: { homeId: homeRow.id, plotIndex: 1 },
    });
    expect(plot).toMatchObject({ status: "GROWING", cropKey: "seed_carrot" });
    const pl = await p.player.findUniqueOrThrow({ where: { id: playerId } });
    expect(pl.energy).toBe(100);
  }, 30_000);

  it("database chỉ cho 1 job đang xây mỗi công trình", async () => {
    const job = { playerId, target: "HOUSE", toLevel: 3, finishAt: new Date() };
    await p.buildJob.create({ data: job });
    await expect(p.buildJob.create({ data: job })).rejects.toThrow();
    await p.buildJob.deleteMany({ where: { playerId, completedAt: null } });
  });

  it("database allows only one PUBLISHED config per domain", async () => {
    const domain = `itest_${tag}`;
    const row = (version: number) => ({
      domain,
      version,
      status: "PUBLISHED" as const,
      payload: {},
    });
    try {
      await p.configVersion.create({ data: row(1) });
      await expect(p.configVersion.create({ data: row(2) })).rejects.toThrow();
    } finally {
      await p.configVersion.deleteMany({ where: { domain } });
    }
  }, 30_000);

  it("bếp: cấp 2 có một lò và nhà cấp 3 có hai lò; nấu trừ nguyên liệu, hủy trả đủ", async () => {
    await p.player.update({
      where: { id: playerId },
      data: { level: 1, inventoryCapacity: 100 },
    });
    const inv = (await config.get("inventory")).data;
    const crops = (await config.get("crops")).data;
    const ls = (await config.get("livestock")).data;
    await p.$transaction(async (tx) => {
      await addInventoryItem(tx, playerId, { code: "crop_wheat", name: "Lúa mì", type: "CROP" }, 3, inv);
      // Giá lấy đúng từ config để không ghi đè giá thật trong item_definitions
      for (const [code, type, price] of [
        ["prod_duck_egg", "MATERIAL", ls.DUCK!.product!.sellXu],
        ["crop_carrot", "CROP", crops.seed_carrot.sellXuPerUnit],
        ["crop_corn", "CROP", crops.seed_corn.sellXuPerUnit],
      ] as const)
        await addInventoryItem(
          tx,
          playerId,
          { code, name: code, type, sellPriceGold: price },
          2,
          inv,
        );
    });
    const count = (code: string) =>
      p.inventoryItem
        .aggregate({
          where: { playerId, itemDefinition: { code } },
          _sum: { quantity: true },
        })
        .then((r) => r._sum.quantity ?? 0);

    // Bỏ trứng gà còn từ test chuồng để nhóm "Trứng" phải lấy trứng vịt
    await p.inventoryItem.deleteMany({
      where: { playerId, itemDefinition: { code: "prod_egg" } },
    });
    await p.home.update({ where: { playerId }, data: { houseLevel: 1 } });
    expect(await kitchen.getKitchen(playerId)).toMatchObject({ unlocked: false, stoves: [] });
    await expect(
      kitchen.cook(playerId, "dish_banh_mi_nuong", "ck-locked"),
    ).rejects.toThrow(/Bếp mở ở Cấp 2/);
    await p.player.update({ where: { id: playerId }, data: { level: 2 } });
    expect(await kitchen.getKitchen(playerId)).toMatchObject({ unlocked: true, stoves: [{ stove: 0, cooking: null }] });
    const first = await kitchen.cook(playerId, "dish_banh_mi_nuong", "ck-first");
    expect(first.stove).toBe(0);
    await p.home.update({ where: { playerId }, data: { houseLevel: 2 } });
    expect((await kitchen.getKitchen(playerId)).stoves).toHaveLength(1);
    await expect(kitchen.cook(playerId, "dish_banh_mi_nuong", "ck-blocked")).rejects.toThrow(/lò thứ hai/);
    await p.player.update({ where: { id: playerId }, data: { level: 15 } });
    await p.home.update({ where: { playerId }, data: { houseLevel: 3 } });
    expect((await kitchen.getKitchen(playerId)).stoves).toHaveLength(2);

    const [egg0, carrot0] = [
      await count("prod_duck_egg"),
      await count("crop_carrot"),
    ];
    const started = await kitchen.cook(playerId, "dish_egg_carrot", "ck-1");
    expect(started).toMatchObject({
      stove: 1,
      consumed: { prod_duck_egg: 1, crop_carrot: 1 },
    });
    expect(await count("prod_duck_egg")).toBe(egg0 - 1);
    await kitchen.cancel(playerId, started, "cc-1");
    await kitchen.cancel(playerId, first, "cc-first");
    expect(await count("prod_duck_egg")).toBe(egg0);
    expect(await count("crop_carrot")).toBe(carrot0);
  }, 30_000);

  it("bếp: túi đầy thì món nằm lại trong lò; nhận được món + XP; ăn món qua eatFood", async () => {
    const t0 = new Date();
    const started = await kitchen.cook(playerId, "dish_grilled_corn", "ck-2", t0);
    const done = new Date(t0.getTime() + 61_000);
    await expect(kitchen.collect(playerId, started, "cl-0", t0)).rejects.toThrow(
      /chưa chín/,
    );
    await p.player.update({
      where: { id: playerId },
      data: { inventoryCapacity: 0 },
    });
    await expect(kitchen.collect(playerId, started, "cl-1", done)).rejects.toThrow(
      /Túi đồ đã đầy/,
    );
    expect(await p.cookingJob.count({ where: { playerId } })).toBe(1);

    await p.player.update({
      where: { id: playerId },
      data: { inventoryCapacity: 100, energy: 10, energyUpdatedAt: new Date() },
    });
    const before = await p.player.findUniqueOrThrow({
      where: { id: playerId },
    });
    expect(await kitchen.collect(playerId, started, "cl-2", done)).toMatchObject({
      dish: "dish_grilled_corn",
      xpGained: 15,
    });
    const after = await p.player.findUniqueOrThrow({ where: { id: playerId } });
    expect(
      after.currentXp !== before.currentXp || after.level > before.level,
    ).toBe(true);
    expect(await p.cookingJob.count({ where: { playerId } })).toBe(0);

    await inventory.eatItem(playerId, "dish_grilled_corn", "eat-dish");
    const fed = await p.player.findUniqueOrThrow({ where: { id: playerId } });
    expect(fed.energy).toBeGreaterThan(10);
  }, 30_000);

  it("nhiệm vụ cốt truyện: 2 sự kiện song song cộng đủ steps bằng SQL thật; bộ ngày ghi 4 dòng", async () => {
    const quest = new QuestService(p, config);
    const story = (await config.get("quest")).data.story;
    const s07 = story.findIndex((s) => s.code === "S07");
    await p.questProgress.createMany({
      data: story.slice(0, s07).map((s) => ({
        playerId,
        questCode: s.code,
        periodKey: "once",
        state: "CLAIMED" as const,
        claimedAt: new Date(),
      })),
    });
    await quest.acceptStory(playerId, "S07");
    await Promise.all([
      quest.track(playerId, "animal_collect", 2, "prod_egg"),
      quest.track(playerId, "animal_collect", 2, "prod_egg"),
      quest.track(playerId, "animal_collect", 5, "prod_milk"),
    ]);
    const view = await quest.list(playerId);
    expect(view.story).toMatchObject({ code: "S07", status: "ACTIVE" });
    expect(view.story!.objectives.map((o) => o.progress)).toEqual([0, 4]);
    expect(view.daily.quests).toHaveLength(4);
  });

  it("hộp thư: nhận Xu qua ledger MAIL_CLAIM 1 lần; túi thiếu chỗ nhận một phần, phần dư nằm lại trong thư", async () => {
    const mail = new MailService(p, config);
    const { data: cfg } = await config.get("mail");
    const { data: inv } = await config.get("inventory");
    const room = await inventoryRoom(p as any, playerId, "crop_wheat", inv);
    const before = await gold();
    const m = await sendMail(
      p,
      playerId,
      {
        kind: "SYSTEM",
        title: "Quà",
        attachments: {
          xu: 30,
          items: [
            {
              code: "crop_wheat",
              name: "Lúa Mì",
              type: "CROP",
              sellPriceGold: 5,
              quantity: room + 5,
            },
          ],
        },
      },
      cfg,
    );
    const first = await mail.claim(playerId, m.id);
    expect(first).toMatchObject({ xu: 30, complete: false });
    expect(first.remaining[0]!.quantity).toBe(5);
    expect(await gold()).toBe(before + 30n);
    // Đã nhận dở thì không hết hạn nữa
    const later = new Date(Date.now() + 365 * 86_400_000);
    expect((await mail.list(playerId, later)).some((x) => x.id === m.id)).toBe(
      true,
    );
    // Lần 2 chỉ còn đồ, Xu không cộng lại; túi vẫn đầy → báo túi đầy
    await expect(mail.claim(playerId, m.id)).rejects.toThrow(/đầy/);
    expect(await gold()).toBe(before + 30n);
    await removeInventoryItem(p as any, playerId, "crop_wheat", 10);
    expect(await mail.claim(playerId, m.id)).toMatchObject({ complete: true });
    await expect(mail.claim(playerId, m.id)).rejects.toThrow(/đã nhận/);
    await removeInventoryItem(p as any, playerId, "crop_wheat", room - 5);
  }, 30_000);

  it("hộp thư: nhận tất cả lần lượt thư cũ trước; giá trong thư cũ không đè giá vật phẩm hiện hành", async () => {
    const mail = new MailService(p, config);
    const { data: cfg } = await config.get("mail");
    const price = async () =>
      (
        await p.itemDefinition.findUniqueOrThrow({
          where: { code: "crop_wheat" },
        })
      ).sellPriceGold;
    const before = await price();
    const stale = {
      code: "crop_wheat",
      name: "Lúa Mì",
      type: "CROP" as const,
      sellPriceGold: 999,
    };
    await sendMail(
      p,
      playerId,
      {
        kind: "SYSTEM",
        title: "A",
        attachments: { xu: 1, items: [{ ...stale, quantity: 1 }] },
      },
      cfg,
    );
    await sendMail(
      p,
      playerId,
      { kind: "ADMIN", title: "B", attachments: { xu: 2 } },
      cfg,
    );
    const res = await mail.claimAll(playerId);
    // Người chơi test đã đủ cấp nhận thư mời Shipper (0 Xu, mở từ Lv10) nên chỉ xét thư có Xu.
    expect(res.mails.map((m) => m.xu).filter(Boolean)).toEqual([1, 2]);
    expect(res.mails.every((m) => m.complete)).toBe(true);
    expect(await price()).toBe(before);
    await expect(
      sendMail(
        p,
        playerId,
        { kind: "SYSTEM", title: "x", attachments: { xu: -5 } },
        cfg,
      ),
    ).rejects.toThrow(/không hợp lệ/);
    await removeInventoryItem(p as any, playerId, "crop_wheat", 1);
  }, 30_000);

  it("giftcode: đổi 1 lần/người, quà vào Hộp thư; bấm nhận thì Xu ghi ledger GIFTCODE + đồ vào túi; hết lượt/hết hạn bị từ chối", async () => {
    const gift = new GiftcodeService(p, config);
    const mail = new MailService(p, config);
    const code = `T${Date.now()}`;
    await gift.create({
      code,
      rewards: {
        xu: 50,
        items: [
          {
            code: "seed_carrot",
            name: "Hạt Cà Rốt",
            type: "SEED",
            quantity: 3,
          },
        ],
      },
      maxUses: 10,
    });
    const before = await gold();
    const seeds = await countInventoryItem(p as any, playerId, "seed_carrot");
    const res = await gift.redeem(playerId, ` ${code.toLowerCase()} `);
    expect(await gold()).toBe(before);
    await expect(gift.redeem(playerId, code)).rejects.toThrow(/đã dùng/);
    await mail.claim(playerId, res.mailId);
    expect(await gold()).toBe(before + 50n);
    expect(await countInventoryItem(p as any, playerId, "seed_carrot")).toBe(
      seeds + 3,
    );
    const tx = await p.ledgerTransaction.findFirstOrThrow({
      where: { playerId, idempotencyKey: `mail:${res.mailId}` },
    });
    expect(tx.reason).toBe("GIFTCODE");
    await removeInventoryItem(p as any, playerId, "seed_carrot", 3);

    await gift.create({ code: `${code}F`, rewards: { xu: 1 }, maxUses: 0 });
    await expect(gift.redeem(playerId, `${code}F`)).rejects.toThrow(
      /hết lượt/,
    );
    await gift.create({
      code: `${code}E`,
      rewards: { xu: 1 },
      endsAt: new Date(Date.now() - 1000),
    });
    await expect(gift.redeem(playerId, `${code}E`)).rejects.toThrow(
      /hết hạn/,
    );
    // Tạo mã: thưởng âm bị từ chối ngay, trùng mã → 409
    await expect(
      gift.create({ code: `${code}N`, rewards: { xu: -1 } }),
    ).rejects.toThrow(/không hợp lệ/);
    await expect(gift.create({ code, rewards: { xu: 1 } })).rejects.toThrow(
      /đã tồn tại/,
    );

    // Lượt cuối: 2 người đổi cùng lúc chỉ 1 người được
    const acc2 = await p.account.create({
      data: { email: `${code}@t.dev`, passwordHash: "x" },
    });
    const p2 = await p.player.create({
      data: { accountId: acc2.id, username: `${code}b`, displayName: `${code}b` },
    });
    await gift.create({ code: `${code}L`, rewards: { xu: 1 }, maxUses: 1 });
    const results = await Promise.allSettled([
      gift.redeem(playerId, `${code}L`),
      gift.redeem(p2.id, `${code}L`),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await p.account.delete({ where: { id: acc2.id } });
    await p.giftCode.deleteMany({ where: { code: { startsWith: code } } });
  }, 30_000);

  it("admin: đăng nhập cần TOTP; điều chỉnh 2 bước (cộng qua Hộp thư ADMIN, trừ qua ledger); ban + validate/publish config đều có audit", async () => {
    const jwt = new JwtService({});
    const auth = new AdminAuthService(p, jwt);
    const admin = new AdminService(
      p,
      config,
      new GiftcodeService(p, config),
      jwt,
    );
    const email = `${tag}-admin@t.dev`;
    const secret = generateTotpSecret();
    const row = await p.adminUser.create({
      data: {
        email,
        passwordHash: await hashPassword("mat-khau-admin-dai"),
        totpSecret: secret,
      },
    });
    await expect(
      auth.login(email, "mat-khau-admin-dai", "000000"),
    ).rejects.toThrow(/không đúng/);
    const { accessToken } = await auth.login(
      email,
      "mat-khau-admin-dai",
      totp(secret),
    );
    expect(accessToken).toBeTruthy();
    const me = {
      sub: row.id,
      email,
      role: "OWNER" as const,
      typ: "admin" as const,
    };

    // Bước 1 chỉ xem trước, chưa đổi gì; token không khớp nội dung bị từ chối
    const before = await gold();
    const req = { xu: 70, items: [], reason: "Bồi thường lỗi máy chủ" };
    const step1 = (await admin.adjust(me, playerId, req)) as {
      confirmToken: string;
    };
    expect(await gold()).toBe(before);
    await expect(
      admin.adjust(me, playerId, {
        ...req,
        xu: 700,
        confirmToken: step1.confirmToken,
      }),
    ).rejects.toThrow(/Token xác nhận/);
    const done = (await admin.adjust(me, playerId, {
      ...req,
      confirmToken: step1.confirmToken,
    })) as { mailId: string };
    const mail = new MailService(p, config);
    await mail.claim(playerId, done.mailId);
    expect(await gold()).toBe(before + 70n);
    const claimTx = await p.ledgerTransaction.findFirstOrThrow({
      where: { playerId, idempotencyKey: `mail:${done.mailId}` },
    });
    expect(claimTx.reason).toBe("ADMIN_ADJUST");

    // Trừ Xu đi thẳng ledger
    const minus = { xu: -20, items: [], reason: "Thu hồi do lỗi nhân đôi" };
    const s1 = (await admin.adjust(me, playerId, minus)) as {
      confirmToken: string;
    };
    await admin.adjust(me, playerId, {
      ...minus,
      confirmToken: s1.confirmToken,
    });
    expect(await gold()).toBe(before + 50n);

    // Validate báo khác biệt, payload sai bị 400; publish cần TOTP
    const { data: mailCfg } = await config.get("mail");
    const v = await admin.validateConfig("mail", {
      ...mailCfg,
      expireDays: mailCfg.expireDays + 1,
    });
    expect(v.changes).toEqual([
      {
        path: "expireDays",
        from: mailCfg.expireDays,
        to: mailCfg.expireDays + 1,
      },
    ]);
    await expect(
      admin.validateConfig("mail", { expireDays: -1 }),
    ).rejects.toThrow();
    await expect(
      admin.publishConfig(me, "mail", mailCfg, totp(secret), "không đổi gì"),
    ).rejects.toThrow(/Không có thay đổi/);
    const changedMail = { ...mailCfg, expireDays: mailCfg.expireDays + 1 };
    await expect(
      admin.publishConfig(me, "mail", changedMail, "000000", "thử publish"),
    ).rejects.toThrow(/xác thực/);
    await admin.publishConfig(
      me,
      "mail",
      changedMail,
      totp(secret),
      "Publish bản đổi hạn thư để kiểm thử",
    );

    await admin.moderate(me, playerId, {
      action: "BAN",
      reason: "Kiểm thử ban",
    });
    expect(
      (await p.account.findUniqueOrThrow({ where: { id: accountId } })).status,
    ).toBe("BANNED");
    await admin.moderate(me, playerId, {
      action: "UNBAN",
      reason: "Kiểm thử gỡ ban",
    });

    const logs = await p.auditLog.findMany({ where: { actorId: row.id } });
    expect(logs.map((l) => l.action).sort()).toEqual(
      [
        "auth.login",
        "config.publish",
        "players.adjust",
        "players.adjust",
        "players.ban",
        "players.unban",
      ].sort(),
    );
    // Tắt rồi bật lại giftcode: cả 2 có audit, id không có → 404
    const g = await admin.createGiftcode(me, {
      code: `${tag}G`.slice(0, 32),
      xu: 1,
      items: [],
      maxUses: null,
      startsAt: null,
      endsAt: null,
      reason: "Kiểm thử bật tắt mã",
    });
    await admin.setGiftcodeDisabled(me, g.id, true, "Tắt nhầm mã sự kiện");
    await admin.setGiftcodeDisabled(me, g.id, false, "Bật lại mã tắt nhầm");
    expect(
      (await p.giftCode.findUniqueOrThrow({ where: { id: g.id } })).disabled,
    ).toBe(false);
    await expect(
      admin.setGiftcodeDisabled(
        me,
        "00000000-0000-0000-0000-000000000000",
        true,
        "khong co",
      ),
    ).rejects.toThrow(/Không tìm thấy/);
    expect(
      (
        await p.auditLog.findMany({
          where: { actorId: row.id, targetId: g.id },
        })
      )
        .map((l) => l.action)
        .sort(),
    ).toEqual(["giftcodes.create", "giftcodes.disable", "giftcodes.enable"]);
    await p.giftCode.delete({ where: { id: g.id } });
    await p.auditLog.deleteMany({ where: { actorId: row.id } });
    await p.adminUser.delete({ where: { id: row.id } });
  }, 60_000);

  it("xã hội: kết bạn, chặn, thăm, giúp vườn (chăm ô của bạn, người giúp trả TL + nhận XP), giới hạn ngày, tặng quà qua Hộp thư", async () => {
    // Mưa làm đất ướt nên WATER bị từ chối: chạy ở giờ không mưa để test không đỏ theo thời tiết lúc CI chạy
    let dryNow = Date.now();
    const rainy = (t: number) => resolveWeatherAt(new Date(t)).code === WEATHER.RAINY;
    while (rainy(dryNow) || rainy(dryNow - 3600_000)) dryNow += 3600_000;
    vi.useFakeTimers({ toFake: ["Date"], now: dryNow });
    try {
    const social = new SocialService(
      p,
      config,
      new QuestService(p, config),
      new PrismaFarmingRepository(p, config),
    );
    const mail = new MailService(p, config);
    const me = await p.player.findUniqueOrThrow({ where: { id: playerId } });
    const acc2 = await p.account.create({
      data: { email: `${tag}-f@t.dev`, passwordHash: "x" },
    });
    const friend = await p.player.create({
      data: {
        accountId: acc2.id,
        username: `${tag}f`.slice(0, 24),
        displayName: `Bạn ${tag}`,
        level: 5,
      },
    });
    const home2 = await p.home.create({ data: { playerId: friend.id } });
    await p.farmPlot.create({
      data: {
        homeId: home2.id,
        plotIndex: 0,
        // Ngô 600 giây gieo 400 giây trước: đất đã khô (mốc 300 giây) nên tưới được
        cropKey: "seed_corn",
        status: "GROWING",
        plantedAt: new Date(Date.now() - 400_000),
        harvestDueAt: new Date(Date.now() + 3600_000),
      },
    });

    // Chưa là bạn: không giúp được; mời → bên kia chấp nhận
    await expect(
      social.help(playerId, friend.username, 0, "WATER"),
    ).rejects.toThrow(/bạn bè/);
    expect(await social.request(playerId, friend.username)).toEqual({
      state: "PENDING",
    });
    expect(await social.respond(friend.id, playerId, true)).toEqual({
      state: "ACCEPTED",
    });
    expect((await social.friends(playerId)).friends.map((f) => f.id)).toEqual([
      friend.id,
    ]);

    const visit = await social.visit(playerId, friend.username);
    expect(visit.plots).toHaveLength(1);
    expect(visit).not.toHaveProperty("owner.gold");

    const xpBefore = (
      await p.player.findUniqueOrThrow({ where: { id: playerId } })
    ).currentXp;
    const res = await social.help(playerId, friend.username, 0, "WATER");
    expect(res.xpGained).toBe(5);
    expect(
      (await p.farmPlot.findFirstOrThrow({ where: { homeId: home2.id } }))
        .hasWater,
    ).toBe(true);
    expect(
      (await p.player.findUniqueOrThrow({ where: { id: playerId } })).currentXp,
    ).toBeGreaterThan(xpBefore);
    // Tưới lại ô đã tưới: lỗi, lượt giúp được trả lại
    await expect(
      social.help(playerId, friend.username, 0, "WATER"),
    ).rejects.toThrow();
    expect(
      await p.farmInteraction.count({
        where: { actorId: playerId, kind: "HELP" },
      }),
    ).toBe(1);

    await social.heart(playerId, friend.username);
    await expect(social.heart(playerId, friend.username)).rejects.toThrow(
      /giới hạn/,
    );

    // Tặng 2 Lúa Mì: trừ túi người gửi, người nhận nhận qua Hộp thư
    const { data: inv } = await config.get("inventory");
    await addInventoryItem(
      p as any,
      playerId,
      { code: "crop_wheat", name: "Lúa Mì", type: "CROP", sellPriceGold: 5 },
      2,
      inv,
    );
    await expect(
      social.gift(playerId, friend.username, "seed_wheat", 1),
    ).rejects.toThrow(/nông sản thô/);
    await social.gift(playerId, friend.username, "crop_wheat", 2);
    const box = await mail.list(friend.id);
    expect(box[0]).toMatchObject({ kind: "GIFT" });

    // Chặn: mất bạn, không thăm được nữa
    await social.block(friend.id, me.username);
    expect((await social.friends(playerId)).friends).toHaveLength(0);
    await expect(social.visit(playerId, friend.username)).rejects.toThrow(
      /tương tác/,
    );

    // Vườn Bà Tư: không làm S04 thì không giúp được
    await expect(
      social.help(playerId, "npc_ba_tu", 0, "WATER"),
    ).rejects.toThrow(/Chưa có việc/);
    await p.account.delete({ where: { id: acc2.id } });
    } finally {
      vi.useRealTimers();
    }
  }, 60_000);

  it("vặt trộm: chỉ ô đã chín, trần theo sản lượng, 1 lần/ô/vụ, thu hoạch bị trừ; chó canh bắt thì phạt chia đôi", async () => {
    const steal = new StealService(p, config);
    await p.player.update({
      where: { id: playerId },
      data: { energy: 100, energyUpdatedAt: new Date() },
    });
    const acc2 = await p.account.create({
      data: { email: `${tag}-s@t.dev`, passwordHash: "x" },
    });
    const owner = await p.player.create({
      data: {
        accountId: acc2.id,
        username: `${tag}s`.slice(0, 24),
        displayName: `Chủ vườn ${tag}`,
        level: 11,
      },
    });
    await p.wallet.create({ data: { playerId: owner.id, gold: 0n } });
    const h = await p.home.create({ data: { playerId: owner.id } });
    const ripe = (plotIndex: number, cropKey: string) =>
      p.farmPlot.create({
        data: {
          homeId: h.id,
          plotIndex,
          cropKey,
          status: "GROWING",
          plantedAt: new Date(Date.now() - 7200_000),
          harvestDueAt: new Date(Date.now() - 60_000),
          hasWater: true,
        },
      });
    await ripe(0, "seed_potato"); // sản lượng 3 → trộm tối đa 1
    await ripe(1, "seed_wheat"); // sản lượng 2 → không trộm được
    await p.farmPlot.create({
      data: {
        homeId: h.id,
        plotIndex: 2,
        cropKey: "seed_potato",
        status: "GROWING",
        plantedAt: new Date(),
        harvestDueAt: new Date(Date.now() + 3600_000),
      },
    });

    expect(
      await steal.stealFrom(playerId, owner.username, { plotIndex: 0 }),
    ).toEqual({
      caught: false,
      itemCode: "crop_potato",
      quantity: 1,
    });
    await expect(
      steal.stealFrom(playerId, owner.username, { plotIndex: 0 }),
    ).rejects.toThrow(/không còn gì|rồi/i);
    await expect(
      steal.stealFrom(playerId, owner.username, { plotIndex: 1 }),
    ).rejects.toThrow(/không còn gì/i);
    await expect(
      steal.stealFrom(playerId, owner.username, { plotIndex: 2 }),
    ).rejects.toThrow(/chưa có nông sản chín/);
    const harvest = new HarvestCropUseCase(
      new PrismaFarmingRepository(p, config),
      config,
    );
    const got = await harvest.execute({ playerId: owner.id, plotIndex: 0 });
    expect(got.harvestedCrop.quantity).toBe(2);
    expect((await steal.log(owner.id))[0]).toMatchObject({ kind: "STEAL" });

    // Chó đã cho ăn: kết quả cố định theo hash; bị bắt thì chủ vườn nhận nửa tiền phạt
    await p.pet.create({
      data: { ownerId: owner.id, species: "shiba", name: "Cậu Vàng", role: "guard", fedUntil: new Date(Date.now() + 3600_000) },
    });
    await ripe(3, "seed_potato");
    const before = await gold();
    const r = await steal.stealFrom(playerId, owner.username, { plotIndex: 3 });
    if (r.caught) {
      const { level } = await p.player.findUniqueOrThrow({
        where: { id: playerId },
      });
      const fine = BigInt(Math.min(50 + 5 * level, 200));
      expect(before - (await gold())).toBe(fine);
      expect(
        (await p.wallet.findUniqueOrThrow({ where: { playerId: owner.id } }))
          .gold,
      ).toBe(fine / 2n);
    } else expect(r.quantity).toBe(1);

    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`,
    );
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`,
    );
    await p.$executeRaw`DELETE FROM ledger_entries WHERE transaction_id IN (SELECT id FROM ledger_transactions WHERE player_id=${owner.id})`;
    await p.$executeRaw`DELETE FROM ledger_transactions WHERE player_id=${owner.id}`;
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`,
    );
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`,
    );
    await p.account.delete({ where: { id: acc2.id } });
  }, 60_000);

  it("cây ăn quả: Khế có sẵn từ Lv 5 và chín ngay, hái 2 TL, lứa sau sau chu kỳ; Táo cần Lv 15; trộm cây trừ sản lượng", async () => {
    const trees = new TreesService(p, config, new QuestService(p, config));
    await p.player.update({
      where: { id: playerId },
      data: { level: 14, energy: 100, energyUpdatedAt: new Date() },
    });
    const view = await trees.list(playerId);
    expect(view.trees.find((t) => t.code === "tree_starfruit")).toMatchObject({
      owned: true,
      ripe: true,
    });
    await expect(
      trees.plant(playerId, "tree_apple", "apple-1"),
    ).rejects.toThrow(/Cấp 15/);

    // Một kẻ trộm khác vặt 1 quả trước
    const acc2 = await p.account.create({
      data: { email: `${tag}-t@t.dev`, passwordHash: "x" },
    });
    const thief = await p.player.create({
      data: {
        accountId: acc2.id,
        username: `${tag}t`.slice(0, 24),
        displayName: `Kẻ trộm ${tag}`,
        level: 11,
      },
    });
    await p.wallet.create({ data: { playerId: thief.id } });
    await p.home.create({ data: { playerId: thief.id } });
    const me = await p.player.findUniqueOrThrow({ where: { id: playerId } });
    expect(
      await new StealService(p, config).stealFrom(thief.id, me.username, {
        treeCode: "tree_starfruit",
      }),
    ).toMatchObject({ caught: false, itemCode: "crop_starfruit" });

    const now = new Date();
    const r = await trees.harvest(playerId, "tree_starfruit", now);
    expect(r.quantity).toBe(5);
    await expect(
      trees.harvest(playerId, "tree_starfruit", now),
    ).rejects.toThrow(/chưa chín/);
    const slot = await p.treeSlot.findUniqueOrThrow({
      where: {
        playerId_treeCode: { playerId, treeCode: "tree_starfruit" },
      },
    });
    expect(slot.readyAt.getTime() - now.getTime()).toBe(4 * 3600_000);
    expect(slot.stolenCount).toBe(0);
    await removeInventoryItem(p as any, playerId, "crop_starfruit", 5);
    await p.account.delete({ where: { id: acc2.id } });
  }, 60_000);

  it("chợ trời: giá trong khung sàn/trần, mua một phần trừ phí 5% người bán, không mua của mình, hủy trả đồ qua Hộp thư; Quầy Bác Ba giới hạn/người", async () => {
    // Mua/bán Chợ Trời phải đứng ở POI cho_troi (presence Redis); Redis giả trong bộ nhớ cho test
    const choTroi = POIS.find((poi) => poi.code === "cho_troi")!;
    const kv = new Map<string, string>();
    const fakeRedis = {
      get: async (k: string) =>
        k.startsWith("presence:")
          ? JSON.stringify({ zoneId: choTroi.zoneId, x: choTroi.at.x, y: choTroi.at.y })
          : (kv.get(k) ?? null),
      set: async (k: string, v: string, _ttl?: number, nx?: boolean) => {
        if (nx && kv.has(k)) return false;
        kv.set(k, v);
        return true;
      },
      del: async (k: string) => void kv.delete(k),
    };
    const market = new MarketService(p, config, new QuestService(p, config), fakeRedis as never);
    const { data: inv } = await config.get("inventory");
    const wheat = {
      code: "crop_wheat",
      name: "Lúa Mì",
      type: "CROP" as const,
      sellPriceGold: 5,
    };
    await addInventoryItem(p as any, playerId, wheat, 10, inv);
    const wheatBefore = await countInventoryItem(
      p as any,
      playerId,
      "crop_wheat",
    );
    await expect(
      market.list(
        playerId,
        { itemCode: "crop_wheat", quantity: 10, unitPrice: 11 },
        "ml-0",
      ),
    ).rejects.toThrow(/từ 5 đến 10/);
    const l = await market.list(
      playerId,
      { itemCode: "crop_wheat", quantity: 10, unitPrice: 10 },
      "ml-1",
    );
    expect(await countInventoryItem(p as any, playerId, "crop_wheat")).toBe(
      wheatBefore - 10,
    );
    await expect(market.buy(playerId, l.id, 1, "mb-self")).rejects.toThrow(
      /chính mình/,
    );

    const acc2 = await p.account.create({
      data: { email: `${tag}-m@t.dev`, passwordHash: "x" },
    });
    const buyer = await p.player.create({
      data: {
        accountId: acc2.id,
        username: `${tag}m`.slice(0, 24),
        displayName: `Người mua ${tag}`,
        level: 8,
      },
    });
    await p.wallet.create({ data: { playerId: buyer.id, gold: 1000n } });
    const sellerBefore = await gold();
    expect(await market.buy(buyer.id, l.id, 4, "mb-1")).toEqual({
      itemCode: "crop_wheat",
      quantity: 4,
      paid: 40,
    });
    expect((await gold()) - sellerBefore).toBe(38n); // 40 − phí ceil(2)
    await expect(market.buy(buyer.id, l.id, 7, "mb-2")).rejects.toThrow(
      /không còn đủ/,
    );
    await market.cancel(playerId, l.id);
    const box = await new MailService(p, config).list(playerId);
    expect(box[0]).toMatchObject({ kind: "MARKET" });

    const stall = await market.npcStall(buyer.id);
    expect(stall).toHaveLength(5);
    const item = stall[0]!;
    await market.npcBuy(buyer.id, item.code, 5, "npc-1");
    await expect(
      market.npcBuy(buyer.id, item.code, 1, "npc-2"),
    ).rejects.toThrow(/tối đa 5/);

    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_entries DISABLE TRIGGER ledger_entries_append_only`,
    );
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only`,
    );
    await p.$executeRaw`DELETE FROM ledger_entries WHERE transaction_id IN (SELECT id FROM ledger_transactions WHERE player_id=${buyer.id})`;
    await p.$executeRaw`DELETE FROM ledger_transactions WHERE player_id=${buyer.id}`;
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_entries ENABLE TRIGGER ledger_entries_append_only`,
    );
    await p.$executeRawUnsafe(
      `ALTER TABLE ledger_transactions ENABLE TRIGGER ledger_transactions_append_only`,
    );
    await p.marketTrade.deleteMany({ where: { buyerId: buyer.id } });
    await p.account.delete({ where: { id: acc2.id } });
  }, 60_000);

  it("nhiệm vụ tuần: 3 nhiệm vụ/tuần, Rương Tuần không Xu; ngày đã qua chưa đủ nhiệm vụ ngày tự dùng Phiếu Nghỉ", async () => {
    const quest = new QuestService(p, config);
    const wed = new Date("2026-12-02T03:00:00Z"); // thứ Tư, tuần 2026-W49
    // Phiếu Nghỉ chỉ áp cho ngày từ lúc tạo tài khoản: đặt tài khoản test có từ trước tuần này
    await p.player.update({ where: { id: playerId }, data: { createdAt: new Date("2026-11-20T00:00:00Z") } });
    const { data: inv } = await config.get("inventory");
    const ticket = {
      code: "rest_ticket",
      name: "Phiếu Nghỉ",
      type: "MATERIAL" as const,
      isTradeable: false,
    };
    await addInventoryItem(p as any, playerId, ticket, 1, inv);

    const view = await quest.weekly(playerId, wed);
    expect(view.week).toBe("2026-W49");
    expect(view.quests).toHaveLength(3);
    // Thứ Hai chưa xong nhiệm vụ ngày → dùng phiếu; thứ Ba hết phiếu
    expect(view.attendance.points).toBe(1);
    expect(view.attendance.days[0]).toMatchObject({ rested: true });
    expect(view.restTickets).toBe(0);
    expect((await quest.weekly(playerId, wed)).attendance.points).toBe(1);

    const first = view.quests[0]!;
    await expect(quest.claimWeekly(playerId, first.code, wed)).rejects.toThrow(
      /Chưa hoàn thành/,
    );
    await p.questProgress.update({
      where: {
        playerId_questCode_periodKey: {
          playerId,
          questCode: first.code,
          periodKey: view.week,
        },
      },
      data: { progress: first.target },
    });
    const before = await gold();
    const r = await quest.claimWeekly(playerId, first.code, wed);
    expect([...r.items, ...r.mailed]).toEqual([
      expect.objectContaining({ code: "fert_premium", quantity: 3 }),
    ]);
    expect(await gold()).toBe(before);
    await expect(quest.claimWeekly(playerId, first.code, wed)).rejects.toThrow(
      /Đã nhận/,
    );
    await removeInventoryItem(
      p as any,
      playerId,
      "fert_premium",
      r.items.length ? 3 : 0,
    );

    // Phiếu Nghỉ qua Hộp thư cũng bị chặn ở mức tối đa 3: đang giữ 2 thì thư 2 phiếu chỉ nhận 1
    await addInventoryItem(p as any, playerId, ticket, 2, inv);
    const mailSvc = new MailService(p, config);
    const { data: mailCfg } = await config.get("mail");
    const m = await sendMail(
      p as any,
      playerId,
      {
        kind: "SYSTEM",
        title: "Phiếu",
        attachments: { items: [{ ...ticket, quantity: 2 }] },
      },
      mailCfg,
    );
    const got = await mailSvc.claim(playerId, m.id);
    expect(got.items).toEqual([{ code: "rest_ticket", quantity: 1 }]);
    expect(got.remaining[0]?.quantity).toBe(1);
    await removeInventoryItem(p as any, playerId, "rest_ticket", 3);
  }, 60_000);

  it("giữ chân: quà đăng nhập 1 lần/ngày, cộng dồn; hồi hương ≥ 7 ngày gửi thư + dọn cây héo, 1 lần/14 ngày; sổ sưu tập trao danh hiệu", async () => {
    const r = new RetentionService(p, config);
    const day1 = new Date("2026-12-01T03:00:00Z");
    const before = await gold();
    const c1 = await r.claimLogin(playerId, day1);
    expect(c1).toMatchObject({ day: 1, xu: 50 });
    expect(await gold()).toBe(before + 50n);
    await expect(r.claimLogin(playerId, day1)).rejects.toThrow(/đã nhận/);
    // Nghỉ 3 ngày vẫn nhận tiếp ngày 2 (không đứt chuỗi)
    const c2 = await r.claimLogin(playerId, new Date("2026-12-04T03:00:00Z"));
    expect(c2.day).toBe(2);
    expect(c2.items[0]).toMatchObject({ code: "fert_basic", quantity: 5 });
    await removeInventoryItem(p as any, playerId, "fert_basic", 5);

    // Vắng 8 ngày: thư Bà Tư (dài) + cây héo được dọn
    const home = await p.home.findUniqueOrThrow({ where: { playerId } });
    await p.farmPlot.upsert({
      where: { homeId_plotIndex: { homeId: home.id, plotIndex: 40 } },
      create: {
        homeId: home.id,
        plotIndex: 40,
        cropKey: "seed_wheat",
        status: "GROWING",
        plantedAt: new Date(0),
        harvestDueAt: new Date(0),
      },
      update: {
        cropKey: "seed_wheat",
        status: "GROWING",
        plantedAt: new Date(0),
        harvestDueAt: new Date(0),
      },
    });
    await p.player.update({
      where: { id: playerId },
      data: {
        lastActiveAt: new Date(Date.now() - 8 * 86_400_000),
        lastComebackAt: null,
      },
    });
    const st = await r.status(playerId);
    expect(st.comeback).toMatchObject({ long: true });
    expect(
      (
        await p.farmPlot.findUniqueOrThrow({
          where: { homeId_plotIndex: { homeId: home.id, plotIndex: 40 } },
        })
      ).status,
    ).toBe("EMPTY");
    const letter = await p.mail.findUniqueOrThrow({
      where: { id: st.comeback!.mailId },
    });
    expect(letter).toMatchObject({ kind: "COMEBACK", title: "Thư của Bà Tư" });
    await p.player.update({
      where: { id: playerId },
      data: { lastActiveAt: new Date(Date.now() - 8 * 86_400_000) },
    });
    expect((await r.status(playerId)).comeback).toBeNull();
    await p.farmPlot.delete({
      where: { homeId_plotIndex: { homeId: home.id, plotIndex: 40 } },
    });

    // 5 nông sản khác nhau → danh hiệu Tay Cuốc Mới, chọn hiển thị được
    for (const code of [
      "crop_wheat",
      "crop_carrot",
      "crop_corn",
      "crop_tomato",
      "crop_strawberry",
    ])
      await recordCollection(p, playerId, code, 2);
    const col = await r.collection(playerId);
    expect(col.milestones.find((m) => m.title === "tay_cuoc_moi")!.done).toBe(
      true,
    );
    await expect(r.setActiveTitle(playerId, "phu_nong")).rejects.toThrow(
      /Chưa có/,
    );
    expect(await r.setActiveTitle(playerId, "tay_cuoc_moi")).toEqual({
      active: "tay_cuoc_moi",
    });
  }, 60_000);

  it("đơn hàng: 6 đơn chốt trong ngày; đổi tối đa 2 lần; giao trừ hàng + cộng Xu ORDER_REWARD + XP, giao lại bị từ chối", async () => {
    await p.player.update({
      where: { id: playerId },
      data: { level: 15, inventoryCapacity: 100 },
    });
    const yesterday = new Date(Date.now() - 86_400_000);
    await orders.getBoard(playerId, yesterday);
    const board = await orders.getBoard(playerId);
    expect(
      await p.dailyOrder.count({
        where: { playerId, day: { lt: getGameDayStart() } },
      }),
    ).toBe(0);
    expect(board).toMatchObject({ unlocked: true, rerollsLeft: 2 });
    expect(board.orders).toHaveLength(6);
    expect(await orders.getBoard(playerId)).toEqual(board);

    await orders.reroll(playerId, 1, "or-1");
    await orders.reroll(playerId, 1, "or-2");
    await expect(orders.reroll(playerId, 2, "or-3")).rejects.toThrow(
      /Hết lượt đổi/,
    );

    const o = board.orders[0]!;
    await expect(orders.deliver(playerId, 0, "od-0")).rejects.toThrow(
      /Chưa đủ/,
    );
    const inv = (await config.get("inventory")).data;
    const goods = orderGoods(
      15,
      (await config.get("crops")).data,
      (await config.get("livestock")).data,
      (await config.get("cooking")).data,
    );
    await p.$transaction(async (tx) => {
      // Giá lấy từ config để không ghi giá sai vào item_definitions dùng chung
      for (const it of o.items)
        await addInventoryItem(
          tx,
          playerId,
          {
            code: it.code,
            name: it.name,
            type: it.code.startsWith("crop_") ? "CROP" : "MATERIAL",
            sellPriceGold: goods.normal.find((g) => g.code === it.code)!.sellXu,
          },
          it.quantity,
          inv,
        );
    });
    const before = await gold();
    expect(await orders.deliver(playerId, 0, "od-1")).toMatchObject({
      rewardXu: o.rewardXu,
    });
    expect((await gold()) - before).toBe(BigInt(o.rewardXu));
    await expect(orders.deliver(playerId, 0, "od-2")).rejects.toThrow(
      /đã giao/,
    );
  }, 30_000);
});

describe.skipIf(!RUN)("DB đăng ký", () => {
  const p = getDatabaseClient();
  const tag = "ireg" + Date.now();
  let playerId = "";

  afterAll(async () => {
    if (!playerId) return;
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
    await p.account.deleteMany({ where: { email: `${tag}@t.dev` } });
  });

  it("tài khoản mới có đúng Xu và quà khởi đầu trong túi", async () => {
    const reg = new RegisterPlayerUseCase(
      new PrismaPlayerOnboardingRepository(p),
      { hash: async () => "x" },
    );
    const r = await reg.execute({
      request: {
        email: `${tag}@t.dev`,
        password: "Passw0rd!",
        username: tag,
        displayName: tag,
      },
    });
    playerId = r.player.id;

    const wallet = await p.wallet.findUniqueOrThrow({ where: { playerId } });
    expect(wallet.gold).toBe(BigInt(STARTING_STATE.GOLD));
    const bag = await p.inventoryItem.findMany({
      where: { playerId },
      include: { itemDefinition: true },
    });
    expect(
      bag.map((i) => ({
        code: i.itemDefinition.code,
        type: i.itemDefinition.type,
        quantity: i.quantity,
      })),
    ).toEqual(
      STARTING_STATE.ITEMS.map(({ code, type, quantity }) => ({
        code,
        type,
        quantity,
      })),
    );
  });
});
