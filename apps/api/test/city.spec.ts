import { describe, it, expect, vi } from "vitest";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  POIS,
  testConfigReader,
} from "@avoria/game-config";
import { assertNearPoi } from "../src/common/poi-range";
import { CityService } from "../src/modules/city/city.service";
import { MarketService } from "../src/modules/market/market.service";
import { ShopService } from "../src/modules/shop/shop.service";
import { StealService } from "../src/modules/social/steal.service";

const cfg = testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as any;
const now = new Date("2026-11-12T03:00:00Z");

function fakeRedis(presence?: { zoneId: string | null; x: number; y: number } | null) {
  const store = new Map<string, string>();
  if (presence) store.set("presence:p_1", JSON.stringify(presence));
  return {
    store,
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    set: vi.fn(async (k: string, v: string, _ttl: number, nx = false) => {
      if (nx && store.has(k)) return false;
      store.set(k, v);
      return true;
    }),
    del: vi.fn(async (k: string) => void store.delete(k)),
  };
}

function fakeTx(player: Record<string, unknown> = {}, gold = 2000n) {
  const p = {
    id: "p_1",
    level: 10,
    energy: 50,
    maxEnergy: 100,
    inventoryCapacity: 30,
    energyUpdatedAt: now,
    restUntil: null,
    restMinutesToday: 0,
    restDay: null,
    bicycleAt: null,
    ...player,
  };
  const wallet = { gold, gems: 0 };
  const dog: Record<string, any> = { id: "d1", playerId: "p_1", tier: 1, fedUntil: null };
  return {
    $queryRaw: vi.fn(),
    player: {
      findUnique: vi.fn(async () => ({ ...p })),
      findUniqueOrThrow: vi.fn(async () => ({ ...p })),
      update: vi.fn(async ({ data }: any) => Object.assign(p, data)),
    },
    wallet: {
      findUniqueOrThrow: vi.fn(async () => ({ ...wallet })),
      updateMany: vi.fn(async ({ where, data }: any) => {
        if (where.gold?.gte !== undefined && wallet.gold < where.gold.gte) return { count: 0 };
        wallet.gold += data.gold.increment ?? -data.gold.decrement;
        return { count: 1 };
      }),
    },
    ledgerTransaction: { create: vi.fn().mockResolvedValue({ id: "t1" }) },
    ledgerEntry: { create: vi.fn() },
    guardDog: {
      findUnique: vi.fn(async () => (p.hasDog === false ? null : { ...dog })),
      create: vi.fn(async ({ data }: any) => ({ ...dog, ...data })),
      update: vi.fn(async ({ data }: any) => Object.assign(dog, data)),
    },
  };
}

const poi = (code: string) => POIS.find((p) => p.code === code)!;

describe("Task 55: Kiểm khoảng cách NOT_IN_RANGE", () => {
  it("từ chối khi thiếu Redis, ở vườn (zoneId null) hoặc ở phố nhưng đứng xa; cho qua khi đứng đúng POI", async () => {
    await expect(assertNearPoi(undefined, "p_1", "tiem_tien_loi")).rejects.toMatchObject({
      response: { code: "NOT_IN_RANGE" },
    });
    const inFarm = fakeRedis({ zoneId: null, x: 160, y: 135 });
    await expect(assertNearPoi(inFarm as any, "p_1", "tiem_tien_loi")).rejects.toMatchObject({
      response: { code: "NOT_IN_RANGE" },
    });
    const far = fakeRedis({ zoneId: "z1_xom_cho", x: 10, y: 10 });
    await expect(assertNearPoi(far as any, "p_1", "tiem_tien_loi")).rejects.toMatchObject({
      response: { code: "NOT_IN_RANGE" },
    });
    const atShop = poi("tiem_tien_loi").at;
    const near = fakeRedis({ zoneId: "z1_xom_cho", x: atShop.x, y: atShop.y });
    await expect(assertNearPoi(near as any, "p_1", "tiem_tien_loi")).resolves.toBeUndefined();
  });

  it("mua hạt/phân & bán nông sản vẫn dùng được từ xa (không cần presence)", async () => {
    const tx: any = {
      ...fakeTx({}, 100n),
      itemDefinition: { upsert: vi.fn().mockResolvedValue({ id: "d1", maxStack: 99 }) },
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue({ id: "i1", quantity: 3, itemDefinition: { sellPriceGold: 5n, isTradeable: true } }),
        aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 0 } }),
        create: vi.fn(),
        update: vi.fn(),
      },
      shopOfferPurchase: { findUnique: vi.fn() },
    };
    const shop = new ShopService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, fakeRedis(null) as any);
    await expect(shop.buyItem("p_1", { offerId: "seed_wheat", quantity: 1 }, "k1")).resolves.toMatchObject({ itemCode: "seed_wheat" });
    await expect(shop.sellItem("p_1", { inventoryItemId: "i1", quantity: 1 }, "k2")).resolves.toMatchObject({ goldEarned: 5 });
  });

  it("Chợ Trời chặn mua và đăng bán khi ở xa, vẫn cho xem giá", async () => {
    const prisma: any = {
      marketListing: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
      marketTrade: { count: vi.fn() },
    };
    const market = new MarketService(prisma, cfg, { track: vi.fn() } as any, fakeRedis({ zoneId: "z1_xom_cho", x: 10, y: 10 }) as any);
    await expect(market.browse({} as any)).resolves.toEqual([]);
    await expect(market.list("p_1", { itemCode: "crop_wheat", quantity: 1, unitPrice: 10 }, "k1")).rejects.toMatchObject({
      response: { code: "NOT_IN_RANGE" },
    });
    await expect(market.buy("p_1", "l1", 1, "k2")).rejects.toMatchObject({
      response: { code: "NOT_IN_RANGE" },
    });
  });

  it("Thú Y: nhận nuôi & nâng bậc kiểm NOT_IN_RANGE tại thu_y; cho ăn làm được từ xa", async () => {
    const tx = fakeTx({ level: 20, hasDog: true });
    const far = fakeRedis({ zoneId: "z1_xom_cho", x: 200, y: 140 });
    const steal = new StealService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, far as any);
    await expect(steal.dogAction("p_1", "buy", "k1")).rejects.toMatchObject({ response: { code: "NOT_IN_RANGE" } });
    await expect(steal.dogAction("p_1", "upgrade", "k2")).rejects.toMatchObject({ response: { code: "NOT_IN_RANGE" } });
    await expect(steal.dogAction("p_1", "feed", "k3")).resolves.toBeDefined();
  });
});

describe("Task 55: Ngồi nghỉ 10 phút & Xe đạp", () => {
  it("Trà Đá trừ 5 Xu, ghi khối 10 phút và chặn vượt trần 60 phút/ngày", async () => {
    const td = poi("tra_da_ba_tu").at;
    const tx = fakeTx({ restMinutesToday: 60, restDay: new Date("2026-11-11T17:00:00Z") });
    const svc = new CityService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, fakeRedis({ zoneId: "z1_xom_cho", x: td.x, y: td.y }) as any);
    await expect(svc.startRest("p_1", "tra_da_ba_tu", "k1", now)).rejects.toThrow(/60 phút/);

    const tx2 = fakeTx({ restMinutesToday: 0 });
    const svc2 = new CityService({ $transaction: vi.fn((cb) => cb(tx2)) } as any, cfg, fakeRedis({ zoneId: "z1_xom_cho", x: td.x, y: td.y }) as any);
    const res = await svc2.startRest("p_1", "tra_da_ba_tu", "k2", now);
    expect(res.restMinutesToday).toBe(10);
    expect(res.remainingGold).toBe(1995);
  });

  it("Công Viên miễn phí nhưng yêu cầu Lv 13", async () => {
    const pk = poi("cong_vien").at;
    const tx = fakeTx({ level: 10 });
    const svc = new CityService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, fakeRedis({ zoneId: "z2_ben_sen", x: pk.x, y: pk.y }) as any);
    await expect(svc.startRest("p_1", "cong_vien", "k1", now)).rejects.toThrow(/Cấp 13/);
  });

  it("Trà Đá từ chối khi Thể lực đang đầy và không trừ Xu", async () => {
    const td = poi("tra_da_ba_tu").at;
    const tx = fakeTx({ energy: 100 });
    const svc = new CityService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, fakeRedis({ zoneId: "z1_xom_cho", x: td.x, y: td.y }) as any);
    await expect(svc.startRest("p_1", "tra_da_ba_tu", "k1", now)).rejects.toThrow(/đầy/);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });

  it("Mua xe đạp 800 Xu ở tiem_xe_dap Lv 6 (1 lần)", async () => {
    const xd = poi("tiem_xe_dap").at;
    const tx = fakeTx({ level: 6 });
    const svc = new CityService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, fakeRedis({ zoneId: "z2_ben_sen", x: xd.x, y: xd.y }) as any);
    const res = await svc.buyBicycle("p_1", "k1", now);
    expect(res.remainingGold).toBe(1200);
    await expect(svc.buyBicycle("p_1", "k2", now)).rejects.toThrow(/đã có xe đạp/);
  });
});
