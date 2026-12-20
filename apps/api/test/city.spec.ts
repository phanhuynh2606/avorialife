import { RequestMethod } from "@nestjs/common";
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { ApiRoutes, CityRestStartRequestSchema, TeaMenuCodeSchema, VehiclePlateRequestSchema } from "@avoria/contracts";
import { describe, it, expect, vi } from "vitest";
import {
  LAKE_RAINBOW_SPOT,
  DEFAULT_GAMEPLAY_CONFIG,
  FUEL_CONFIG,
  FISHING_CONFIG,
  NGOC_SON_TEMPLE,
  NGOC_SON_TEMPLE_AT,
  REST_CONFIG,
  TEA_GREETINGS,
  TEA_MENU,
  TEMPLE_BLESSINGS,
  getGameDayStart,
  VEHICLES,
  POIS,
  POI_SERVICE,
  testConfigReader,
} from "@avoria/game-config";
import { templeBlessingFor } from "@avoria/domain";
import { assertNearPoi } from "../src/common/poi-range";
import { CityService } from "../src/modules/city/city.service";
import { CityController } from "../src/modules/city/city.controller";
import { JwtAuthGuard } from "../src/modules/auth/guards/jwt-auth.guard";
import { VehicleService } from "../src/modules/city/vehicle.service";
import { TicketService } from "../src/modules/city/ticket.service";
import { MarketService } from "../src/modules/market/market.service";
import { ShopService } from "../src/modules/shop/shop.service";
import { PetsService } from "../src/modules/pets/pets.service";

const cfg = testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as any;
const now = new Date("2026-11-12T03:00:00Z");

function fakeRedis(presence?: { zoneId: string | null; x: number; y: number; indoors?: boolean } | null) {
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
    incr: vi.fn(async (k: string) => {
      const n = Number(store.get(k) ?? 0) + 1;
      store.set(k, String(n));
      return n;
    }),
    publish: vi.fn(async () => 1),
  };
}

function fakeTx(player: Record<string, unknown> = {}, gold = 2000n, gems = 0, tickets = 0) {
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
    activeVehicle: null as string | null,
    unlockedEmotes: [] as string[],
    ...player,
  };
  const vehicles: { playerId: string; kind: string; fuelM: number }[] = [];
  const byKey = (w: any) =>
    vehicles.find((v) => v.kind === w.playerId_kind.kind) ?? null;
  const wallet = { gold, gems, tickets };
  const dog: Record<string, any> = { id: "d1", ownerId: "p_1", species: "shiba", role: "guard", tier: 1, fedUntil: null };
  return {
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn().mockResolvedValue(1),
    player: {
      findUnique: vi.fn(async () => ({ ...p })),
      findUniqueOrThrow: vi.fn(async () => ({ ...p, vehicles: [...vehicles] })),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(async ({ data }: any) => Object.assign(p, data)),
    },
    wallet: {
      findUniqueOrThrow: vi.fn(async () => ({ ...wallet })),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const f = data.gold ? "gold" : data.gems ? "gems" : "tickets";
        if (where[f]?.gte !== undefined && wallet[f] < where[f].gte) return { count: 0 };
        (wallet as any)[f] += data[f].increment ?? -data[f].decrement;
        return { count: 1 };
      }),
    },
    friendship: { findMany: vi.fn().mockResolvedValue([]) },
    marriage: { findFirst: vi.fn().mockResolvedValue(null) },
    playerVehicle: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(async ({ where }: any) => byKey(where)),
      findUniqueOrThrow: vi.fn(async ({ where }: any) => byKey(where)!),
      create: vi.fn(async ({ data }: any) => vehicles.push(data)),
      update: vi.fn(async ({ where, data }: any) => Object.assign(byKey(where)!, data)),
    },
    shipperOrder: { findFirst: vi.fn().mockResolvedValue(null) },
    drivingExamAttempt: { findFirst: vi.fn().mockResolvedValue(null) },
    ledgerTransaction: { create: vi.fn().mockResolvedValue({ id: "t1" }) },
    ledgerEntry: { create: vi.fn() },
    npcAffinity: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn() },
    pet: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn(async () => (p.hasDog === false ? null : { ...dog })),
      create: vi.fn(async ({ data }: any) => ({ ...dog, ...data })),
      update: vi.fn(async ({ data }: any) => Object.assign(dog, data)),
    },
  };
}

const poi = (code: string) => POIS.find((p) => p.code === code)!;

describe("Task 55: Kiểm khoảng cách NOT_IN_RANGE", () => {
  it("mở bảng phường không tính là gặp Cô Hòa trong hoặc ngoài giờ đứng phố", async () => {
    const ward = POIS.find((poi) => poi.services?.includes(POI_SERVICE.WARD_OFFICE))!;
    const transaction = vi.fn();
    const track = vi.fn();
    type CityDeps = ConstructorParameters<typeof CityService>;
    const service = new CityService(
      { $transaction: transaction } as unknown as CityDeps[0],
      cfg,
      fakeRedis({ zoneId: ward.zoneId, ...ward.at }) as unknown as CityDeps[2],
      { track } as unknown as CityDeps[3],
    );
    await expect(service.talkNpc("p_1", ward.code, now)).resolves.toEqual({ npcs: [] });
    await expect(service.talkNpc("p_1", ward.code, new Date("2026-11-12T19:00:00Z"))).resolves.toEqual({ npcs: [] });
    expect(transaction).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });
  it("ghi tiến độ và Độ thân của cuộc nói chuyện trong cùng transaction", async () => {
    const { at, zoneId } = poi("tra_da_ba_tu");
    const tx = fakeTx();
    const track = vi.fn();
    const prisma = { ...tx, $transaction: vi.fn((run) => run(tx)) };
    type CityDeps = ConstructorParameters<typeof CityService>;
    const service = new CityService(
      prisma as unknown as CityDeps[0],
      cfg,
      fakeRedis({ zoneId, ...at }) as unknown as CityDeps[2],
      { track } as unknown as CityDeps[3],
    );

    await expect(service.talkNpc("p_1", "tra_da_ba_tu", now)).resolves.toEqual({ npcs: ["npc_ba_tu"] });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("p_1", "npc_talk", 1, "ba_tu", tx, now);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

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

  it("cho phép câu ở cả hai bờ, vẫn chặn presence trong nhà", async () => {
    const fishingPois = [FISHING_CONFIG.poi, FISHING_CONFIG.eastPoi] as const;
    for (const code of fishingPois) {
      const { at, zoneId } = poi(code);
      const check = (indoors: boolean) =>
        assertNearPoi(fakeRedis({ zoneId, ...at, indoors }), "p_1", fishingPois, { outdoorsOnly: true });
      await expect(check(false)).resolves.toBeUndefined();
      await expect(check(true)).rejects.toMatchObject({ response: { code: "NOT_IN_RANGE" } });
    }
  });

  it("NPC mua cá hiếm đúng giá nhưng Chợ Trời từ chối", async () => {
    const { code, sellXu } = FISHING_CONFIG.rareDefault;
    const fish = { code, type: "MATERIAL", sellPriceGold: BigInt(sellXu), isTradeable: false };
    const tx = {
      ...fakeTx({ level: FISHING_CONFIG.rareUnlockLevel }),
      marketListing: { findMany: async () => [], count: async () => 0 },
      itemDefinition: { findUnique: async () => fish },
      inventoryItem: {
        findFirst: async () => ({ id: "fish", quantity: 2, itemDefinition: fish }),
        update: vi.fn(),
      },
    };
    const db = { $transaction: vi.fn((cb) => cb(tx)) } as unknown as ConstructorParameters<typeof ShopService>[0];
    const { zoneId, at } = POIS.find((poi) => poi.code === "cho_troi")!;
    const redis = fakeRedis({ zoneId, ...at }) as unknown as ConstructorParameters<typeof ShopService>[2];
    const quest = { track: vi.fn() } as unknown as ConstructorParameters<typeof MarketService>[2];
    const shop = new ShopService(db, cfg, redis, quest);
    await expect(shop.sellItem("p_1", { inventoryItemId: "fish", quantity: 1 }, "sale", true))
      .resolves.toMatchObject({ goldEarned: sellXu });
    const market = new MarketService(db, cfg, quest, redis);
    await expect(market.list("p_1", { itemCode: code, quantity: 1, unitPrice: sellXu }, "list"))
      .rejects.toThrow("Món này không bán ở chợ được");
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
    const shop = new ShopService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, fakeRedis(null) as any, { track: vi.fn() } as any);
    await expect(shop.buyItem("p_1", { offerId: "seed_wheat", quantity: 1 }, "k1")).resolves.toMatchObject({ itemCode: "seed_wheat" });
    await expect(shop.sellItem("p_1", { inventoryItemId: "i1", quantity: 1 }, "k2")).resolves.toMatchObject({ goldEarned: 5 });
  });

  it("Chợ Trời chặn mua và đăng bán khi ở xa, vẫn cho xem giá", async () => {
    const prisma: any = {
      marketListing: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
      marketTrade: { count: vi.fn() },
    };
    const market = new MarketService(prisma, cfg, { track: vi.fn() } as any, fakeRedis({ zoneId: "z1_xom_cho", x: 10, y: 10 }) as any, { track: vi.fn() } as any);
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
    const pets = new PetsService({ pet: tx.pet, $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, far as any);
    await expect(pets.dogAction("p_1", "buy", "k1")).rejects.toMatchObject({ response: { code: "NOT_IN_RANGE" } });
    await expect(pets.dogAction("p_1", "upgrade", "k2")).rejects.toMatchObject({ response: { code: "NOT_IN_RANGE" } });
    await expect(pets.dogAction("p_1", "feed", "k3")).resolves.toBeDefined();
  });
});

describe("Task 55: Ngồi nghỉ 10 phút & Xe đạp", () => {
  it("Trà Đá trừ 5 Xu, ghi khối 10 phút và chặn vượt trần 60 phút/ngày", async () => {
    const td = poi("tra_da_ba_tu").at;
    const tx = fakeTx({ restMinutesToday: 60, restDay: new Date("2026-11-11T17:00:00Z") });
    const svc = new CityService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, fakeRedis({ zoneId: "z1_xom_cho", x: td.x, y: td.y }) as any, { track: vi.fn() } as any);
    await expect(svc.startRest("p_1", "tra_da_ba_tu", "k1", now)).rejects.toThrow(/60 phút/);

    const tx2 = fakeTx({ restMinutesToday: 0 });
    const svc2 = new CityService({ $transaction: vi.fn((cb) => cb(tx2)) } as any, cfg, fakeRedis({ zoneId: "z1_xom_cho", x: td.x, y: td.y }) as any, { track: vi.fn() } as any);
    const res = await svc2.startRest("p_1", "tra_da_ba_tu", "k2", now);
    expect(res.restMinutesToday).toBe(10);
    expect(res.remainingGold).toBe(1995);
  });

  it("Công Viên miễn phí nhưng yêu cầu Lv 13", async () => {
    const pk = poi("cong_vien").at;
    const tx = fakeTx({ level: 10 });
    const svc = new CityService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, fakeRedis({ zoneId: "z2_ben_sen", x: pk.x, y: pk.y }) as any, { track: vi.fn() } as any);
    await expect(svc.startRest("p_1", "cong_vien", "k1", now)).rejects.toThrow(/Cấp 13/);
  });

  it("Trà Đá từ chối khi Thể lực đang đầy và không trừ Xu", async () => {
    const td = poi("tra_da_ba_tu").at;
    const tx = fakeTx({ energy: 100 });
    const svc = new CityService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, fakeRedis({ zoneId: "z1_xom_cho", x: td.x, y: td.y }) as any, { track: vi.fn() } as any);
    await expect(svc.startRest("p_1", "tra_da_ba_tu", "k1", now)).rejects.toThrow(/đầy/);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });

  it("Nhận xe đạp miễn phí Lv 5, mua xe máy trừ Xu, không mua trùng, chặn khi chưa đủ cấp", async () => {
    const xd = poi("tiem_xe_dap").at;
    const tx = fakeTx({ level: 16 }, 30000n);
    const redis = fakeRedis({ zoneId: "z1_xom_cho", x: xd.x, y: xd.y });
    const svc = new VehicleService({ $transaction: vi.fn((cb) => cb(tx)) } as any, redis as any, cfg);
    const bike = await svc.buy("p_1", "bicycle", "k1");
    expect(bike.remainingGold).toBeNull();
    expect(bike.active).toBe("bicycle");
    const moto = await svc.buy("p_1", "motorbike", "k2");
    expect(moto.remainingGold).toBe(10000);
    expect(VehiclePlateRequestSchema.safeParse({ kind: "motorbike", playerId: "p_2", plate: "88888" }).success).toBe(false);
    expect(bike.vehicles[0]?.plate).toBeUndefined();
    expect(moto.vehicles.find((v) => v.kind === "motorbike")?.plate).toMatch(/^29-H1 \d{3}\.\d{2}$/);
    await expect(svc.registerPlate("p_1", "bicycle")).rejects.toThrow(/không cần/);
    await expect(svc.registerPlate("p_1", "ebike")).rejects.toThrow(/chưa sở hữu/);
    const registered = await svc.registerPlate("p_1", "motorbike");
    expect(registered.vehicles.find((v) => v.kind === "motorbike")?.plate).toMatch(/^29-H1 \d{3}\.\d{2}$/);
    expect(await svc.registerPlate("p_1", "motorbike")).toEqual(registered);
    expect(registered.vehicles).toEqual(moto.vehicles);
    expect(tx.playerVehicle.update).not.toHaveBeenCalled();
    // Mua xe mới không giành xe đang chọn; xe giao đầy bình
    expect(moto.active).toBe("bicycle");
    expect(moto.vehicles.find((v) => v.kind === "motorbike")?.fuelM).toBe(VEHICLES.motorbike.rangeM);
    await expect(svc.buy("p_1", "motorbike", "k3")).rejects.toThrow(/đã có/);
    // ô tô chỉ bán ở Showroom Anh Khoa: đứng ở tiệm Chú Bảy thì không mua được
    await expect(svc.buy("p_1", "car", "k4")).rejects.toThrow(/đứng gần/);
    const sr = poi("showroom_oto").at;
    const atShowroom = new VehicleService({ $transaction: vi.fn((cb) => cb(tx)) } as any, fakeRedis({ zoneId: "z1_xom_cho", x: sr.x, y: sr.y }) as any, cfg);
    await expect(atShowroom.buy("p_1", "car", "k5")).rejects.toThrow(/Cấp 25/);
    expect(redis.publish).toHaveBeenCalledWith("vehicle:changed", "p_1");
  });

  it("Mua bằng Kim cương trừ gems; xe Huyền thoại không bán Kim cương; mã xe lạ bị từ chối", async () => {
    const sr = poi("showroom_oto").at;
    const tx = fakeTx({ level: 45 }, 0n, 1000);
    const svc = new VehicleService({ $transaction: vi.fn((cb) => cb(tx)) } as any, fakeRedis({ zoneId: "z1_xom_cho", x: sr.x, y: sr.y }) as any, cfg);
    // Hatchback 55 Kim cương, không đụng Xu (ví 0 Xu vẫn mua được)
    const res = await svc.buy("p_1", "car", "g1", "GEMS");
    expect(res.vehicles[0]?.plate).toMatch(/^30A \d{3}\.\d{2}$/);
    expect(res.remainingGems).toBe(945);
    expect(res.remainingGold).toBe(0);
    await expect(svc.buy("p_1", "classic", "g2", "GEMS")).rejects.toThrow(/không bán bằng Kim cương/);
    await expect(svc.buy("p_1", "khong_co", "g3")).rejects.toThrow(/Không có mẫu xe/);
  });

  it("nhận xe đầu tiên vào kho mà không tự chọn khi có lượt sát hạch", async () => {
    const { at, zoneId } = poi("tiem_xe_dap");
    const tx = fakeTx();
    tx.drivingExamAttempt.findFirst.mockResolvedValue({ id: "exam" });
    const svc = new VehicleService(
      { $transaction: async (callback: (client: typeof tx) => unknown) => callback(tx) } as unknown as ConstructorParameters<typeof VehicleService>[0],
      fakeRedis({ zoneId, ...at }) as unknown as ConstructorParameters<typeof VehicleService>[1],
      cfg,
    );
    await expect(svc.buy("p_1", "bicycle", "b1")).resolves.toMatchObject({
      active: null,
      vehicles: [{ kind: "bicycle" }],
    });
  });

  it("Nạp xăng đúng trạm: tính Xu theo phần thiếu, sai loại trạm hoặc đầy bình thì từ chối", async () => {
    const tx = fakeTx({ level: 16, activeVehicle: "motorbike" });
    tx.playerVehicle.create({ data: { playerId: "p_1", kind: "motorbike", fuelM: 2500 } });
    const at = (code: string) => fakeRedis({ zoneId: "z1_xom_cho", ...poi(code).at });
    const svc = (code: string) =>
      new VehicleService({ $transaction: vi.fn((cb) => cb(tx)) } as any, at(code) as any, cfg);
    await expect(svc("tram_sac_1").refuel("p_1", "tram_sac_1", "k1")).rejects.toThrow(/cây xăng/);
    const res = await svc("cay_xang_1").refuel("p_1", "cay_xang_1", "k2");
    // Phần thiếu tính theo m/Xu của xăng
    const missing = VEHICLES.motorbike.rangeM - 2500;
    expect(res.cost).toBe(Math.ceil(missing / FUEL_CONFIG.metersPerXu.petrol));
    expect(res.fuelM).toBe(VEHICLES.motorbike.rangeM);
    await expect(svc("cay_xang_1").refuel("p_1", "cay_xang_1", "k3")).rejects.toThrow(/đầy/);
  });

  it("FIX-01: cứu hộ khi cạn xăng — lượt đầu trong ngày miễn phí, sau đó trả Xu; còn xăng thì không cứu", async () => {
    const tx = fakeTx({ level: 16, activeVehicle: "motorbike" });
    tx.playerVehicle.create({ data: { playerId: "p_1", kind: "motorbike", fuelM: 0 } });
    const svc = new VehicleService({ $transaction: vi.fn((cb) => cb(tx)) } as any, fakeRedis() as any, cfg);
    const free = await svc.rescue("p_1", "r1", now);
    expect(free).toMatchObject({ cost: 0, fuelM: FUEL_CONFIG.rescue.fuelM, freeLeft: 0 });
    await expect(svc.rescue("p_1", "r2", now)).rejects.toThrow(/còn xăng/);
    await tx.playerVehicle.update({ where: { playerId_kind: { playerId: "p_1", kind: "motorbike" } }, data: { fuelM: 0 } });
    const paid = await svc.rescue("p_1", "r3", now);
    expect(paid.cost).toBe(FUEL_CONFIG.rescue.priceXu);
  });

  it("hai lượt cứu hộ qua hai xe chỉ được miễn phí một lượt", async () => {
    const tx = fakeTx({ activeVehicle: "motorbike" });
    await tx.playerVehicle.create({ data: { playerId: "p_1", kind: "motorbike", fuelM: 0 } });
    await tx.playerVehicle.create({ data: { playerId: "p_1", kind: "scooter_ev", fuelM: 0 } });
    let playerLock: Promise<unknown> = Promise.resolve();
    const redis = fakeRedis();
    const prisma = {
      $transaction: <TResult>(run: (client: typeof tx) => Promise<TResult>) => {
        const queued = playerLock.then(run.bind(null, tx));
        playerLock = queued.catch(() => undefined);
        return queued;
      },
    };
    const svc = new VehicleService(
      prisma as unknown as ConstructorParameters<typeof VehicleService>[0],
      redis as unknown as ConstructorParameters<typeof VehicleService>[1],
      cfg,
    );
    const first = svc.rescue("p_1", "first", now);
    // Đổi xe đi qua khóa Player trước khi lượt cứu hộ kế tiếp lấy trạng thái.
    const changed = Promise.resolve().then(() =>
      prisma.$transaction(async () => tx.player.update({ data: { activeVehicle: "scooter_ev" } })),
    );
    const second = svc.rescue("p_1", "second", now);
    const [free, paid] = await Promise.all([first, second, changed]);
    expect(free).toMatchObject({ kind: "motorbike", cost: 0 });
    expect(paid).toMatchObject({ kind: "scooter_ev", cost: FUEL_CONFIG.rescue.priceXu });
  });

  it("Sạc điện phải chờ: đặt chargeUntil theo phần pin thiếu, đang sạc thì không sạc lại", async () => {
    const tx = fakeTx({ level: 10, activeVehicle: "ebike" });
    tx.playerVehicle.create({ data: { playerId: "p_1", kind: "ebike", fuelM: VEHICLES.ebike.rangeM / 2 } });
    const svc = new VehicleService(
      { $transaction: vi.fn((cb) => cb(tx)) } as any,
      fakeRedis({ zoneId: "z1_xom_cho", ...poi("tram_sac_1").at }) as any,
      cfg,
    );
    const res = await svc.refuel("p_1", "tram_sac_1", "k1", now);
    // Thiếu nửa pin → 45/90 giây
    expect(res.chargeUntil).toBe(new Date(now.getTime() + 45_000).toISOString());
    await expect(svc.refuel("p_1", "tram_sac_1", "k2", now)).rejects.toThrow(/đang sạc/);
    // Sạc nhanh sau 5 giây: còn 40 giây, 15 giây/Xu → 3 Xu, sạc xong ngay
    const fast = await svc.fastCharge("p_1", "k3", new Date(now.getTime() + 5_000));
    expect(fast.cost).toBe(3);
    await expect(svc.fastCharge("p_1", "k4", now)).rejects.toThrow(/không đang sạc/);
  });

  it("Task 62: Quầy Đổi Quà hiển thị trần đã publish và trạng thái danh hiệu", async () => {
    const config = structuredClone(DEFAULT_GAMEPLAY_CONFIG);
    config.minigame.economy.ticket.dailyCap = 19;
    const prisma = {
      wallet: { findUnique: vi.fn().mockResolvedValue({ tickets: 150 }) },
      player: { findUnique: vi.fn().mockResolvedValue({ activeTitle: "ky_thu_pho", unlockedEmotes: [] }) },
      playerTitle: { findMany: vi.fn().mockResolvedValue([{ titleCode: "ky_thu_pho" }]) },
      ledgerEntry: { aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 17n } }) },
      cleanStreetContribution: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { points: 0 } }),
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };
    const svc = new TicketService(
      prisma as unknown as ConstructorParameters<typeof TicketService>[0],
      testConfigReader(config) as ConstructorParameters<typeof TicketService>[1],
      fakeRedis() as unknown as ConstructorParameters<typeof TicketService>[2],
    );
    await expect(svc.overview("p_1", now)).resolves.toMatchObject({
      earnedToday: 17,
      dailyCap: 19,
      activeTitle: "ky_thu_pho",
      items: expect.arrayContaining([expect.objectContaining({ titleCode: "ky_thu_pho", owned: true })]),
    });
  });

  it("Task 62: Quầy Đổi Quà kiểm vị trí, trừ Phiếu Giải Trí, mở khóa danh hiệu/emote 1 lần và thưởng Phố Sạch tuần", async () => {
    const titles = new Set<string>();
    let csServer = 50;
    let csRow: { points: number; claimedAt: Date | null } | null = { points: 1, claimedAt: null };
    const tx: any = {
      ...fakeTx({}, 0n, 0, 400),
      playerTitle: {
        findUnique: vi.fn(async ({ where }: any) =>
          titles.has(where.playerId_titleCode.titleCode) ? { titleCode: where.playerId_titleCode.titleCode } : null,
        ),
        create: vi.fn(async ({ data }: any) => void titles.add(data.titleCode)),
      },
      cleanStreetContribution: {
        aggregate: vi.fn(async () => ({ _sum: { points: csServer } })),
        updateMany: vi.fn(async () => {
          if (!csRow || csRow.points < 1 || csRow.claimedAt) return { count: 0 };
          csRow.claimedAt = now;
          return { count: 1 };
        }),
        findUnique: vi.fn(async () => csRow),
      },
    };
    const origUpdate = tx.player.update;
    tx.player.update = vi.fn(async ({ data }: any) => {
      if (data.unlockedEmotes?.push) {
        const cur = (await tx.player.findUnique()).unlockedEmotes;
        return origUpdate({ data: { unlockedEmotes: [...cur, data.unlockedEmotes.push] } });
      }
      return origUpdate({ data });
    });

    const atHall = fakeRedis({ zoneId: "z2_ben_sen", ...poi("khu_tro_choi").at });
    const svc = new TicketService({ $transaction: vi.fn((cb) => cb(tx)) } as any, cfg, atHall as any);

    // Đổi danh hiệu Kỳ Thủ Phố (150 phiếu) thành công, đổi lần 2 bị chặn
    const tRes = await svc.redeem("p_1", "title_ky_thu_pho", "r1");
    expect(tRes.tickets).toBe(250);
    await expect(svc.redeem("p_1", "title_ky_thu_pho", "r2")).rejects.toThrow(/đã sở hữu/);

    // Đổi biểu cảm Đắc thắng (200 phiếu) thành công, đổi lần 2 bị chặn
    const eRes = await svc.redeem("p_1", "emote_triumph", "r3");
    expect(eRes.tickets).toBe(50);
    await expect(svc.redeem("p_1", "emote_triumph", "r4")).rejects.toThrow(/đã mở khoá/);

    // Phố Sạch chưa đạt 100 điểm bị chặn; đạt 100 điểm thì nhận +20 phiếu, nhận lần 2 bị chặn
    await expect(svc.claimCleanStreet("p_1", "c1", now)).rejects.toThrow(/50\/100/);
    csServer = 100;
    const cRes = await svc.claimCleanStreet("p_1", "c2", now);
    expect(cRes.rewardTickets).toBe(20);
    expect(cRes.tickets).toBe(70);
    await expect(svc.claimCleanStreet("p_1", "c3", now)).rejects.toThrow(/đã nhận/);
  });
});

describe("rainbow check-in", () => {
  const noon = new Date("2026-12-04T05:00:00Z");
  function setup(distance = 0) {
    const redis = fakeRedis({ zoneId: "z1_xom_cho", ...LAKE_RAINBOW_SPOT, x: LAKE_RAINBOW_SPOT.x + distance });
    const tx = {
      $queryRaw: vi.fn(),
      player: { updateMany: vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 }) },
      itemDefinition: { upsert: vi.fn().mockResolvedValue({ id: "card", maxStack: 99 }) },
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([{ id: "stack", quantity: 4 }]),
        update: vi.fn(),
        aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 5 } }),
      },
      playerTitle: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    const db = { $transaction: (run: (client: typeof tx) => unknown) => run(tx) };
    const city = new CityService(db as never, cfg, redis as never, {} as never);
    return { tx, claim: (key: string, at = noon) => city.claimRainbow("p_1", key, at) };
  }

  it("rejects expired windows", async () => {
    await expect(setup().claim("expired", new Date(+noon + 600_000))).rejects.toMatchObject({ status: 400 });
  });
  it("rejects players outside the lake radius", async () => {
    await expect(setup(31).claim("far")).rejects.toMatchObject({ response: { code: "NOT_IN_RANGE" } });
  });
  it("replays the receipt and rejects a second key for the same window", async () => {
    const { claim, tx } = setup(29);
    const receipt = await claim("first");
    expect(receipt).toEqual({ cards: 5, unlocked: true });
    expect(await claim("first")).toEqual(receipt);
    await expect(claim("second")).rejects.toMatchObject({ status: 409 });
    expect(tx.player.updateMany).toHaveBeenCalledWith({
      where: { id: "p_1", OR: [{ lastRainbowStart: null }, { lastRainbowStart: { lt: noon } }] },
      data: { lastRainbowStart: noon },
    });
    expect(tx.inventoryItem.update).toHaveBeenCalledTimes(1);
    expect(tx.playerTitle.createMany).toHaveBeenCalledTimes(1);
  });
});

describe("UPG-09 · Xin lời chúc ở sân Đền Ngọc Sơn", () => {
  const temple = NGOC_SON_TEMPLE_AT;
  // 23:59 và 00:01 giờ Việt Nam nằm về hai ngày game khác nhau
  const lateNight = new Date("2026-12-21T16:59:00Z");
  const nextDay = new Date("2026-12-21T17:01:00Z");
  const today = new Date("2026-12-21T00:00:00.000Z");

  function setup(player: Record<string, unknown> = {}, distance = 0, indoors = false) {
    const tx = fakeTx({ energyUpdatedAt: lateNight, ...player });
    const saved = { day: (player.lastTempleBlessingDay as Date | null) ?? null };
    const findUnique = tx.player.findUnique;
    tx.player.findUnique = vi.fn(async () => ({ ...(await findUnique()), lastTempleBlessingDay: saved.day }));
    tx.player.updateMany = vi.fn(async ({ where, data }: any) => {
      if (!where.OR || !(saved.day === null || saved.day < data.lastTempleBlessingDay)) return { count: 0 };
      saved.day = data.lastTempleBlessingDay;
      return { count: 1 };
    });
    type CityDeps = ConstructorParameters<typeof CityService>;
    const prisma = { ...tx, $transaction: vi.fn((run: (client: typeof tx) => unknown) => run(tx)) };
    const service = new CityService(
      prisma as unknown as CityDeps[0],
      cfg,
      fakeRedis({ zoneId: "z1_xom_cho", x: temple.x + distance, y: temple.y, indoors }) as unknown as CityDeps[2],
      {} as unknown as CityDeps[3],
    );
    return { tx, service };
  }

  it("cho nhận lúc 23:59 VN, chặn nhận lại trong ngày, nhận được ngày mới từ 00:01 VN", async () => {
    const { service, tx } = setup({ energy: 50 });
    await expect(service.templeBlessing("p_1", lateNight)).resolves.toEqual({
      claimedToday: false, dayKey: "2026-12-21", blessing: null,
    });
    const first = await service.claimTempleBlessing("p_1", "k1", lateNight);
    expect(first).toEqual({ blessing: templeBlessingFor("p_1", "2026-12-21"), energy: 60, dayKey: "2026-12-21" });
    expect(TEMPLE_BLESSINGS).toContain(first.blessing);
    expect(tx.player.updateMany).toHaveBeenCalledWith({
      where: { id: "p_1", OR: [{ lastTempleBlessingDay: null }, { lastTempleBlessingDay: { lt: today } }] },
      data: { lastTempleBlessingDay: today },
    });
    // Cùng key gửi lại thì trả đúng biên nhận; key khác trong cùng ngày thì 409
    expect(await service.claimTempleBlessing("p_1", "k1", lateNight)).toEqual(first);
    await expect(service.claimTempleBlessing("p_1", "k2", lateNight)).rejects.toMatchObject({ status: 409 });
    await expect(service.templeBlessing("p_1", lateNight)).resolves.toEqual({
      claimedToday: true, dayKey: "2026-12-21", blessing: first.blessing,
    });
    const second = await service.claimTempleBlessing("p_1", "k3", nextDay);
    expect(second).toMatchObject({ energy: 70, dayKey: "2026-12-22", blessing: templeBlessingFor("p_1", "2026-12-22") });
    // k1 chạy 1 lần, k1 gửi lại trả biên nhận, k2 chặn (0 dòng), k3 của ngày mới chạy
    expect(tx.player.updateMany).toHaveBeenCalledTimes(3);
  });

  it("đang có sẵn ngày hôm nay (tải lại trang) thì trạng thái trả lại đúng câu và nhận lại bị 409", async () => {
    const { service } = setup({ lastTempleBlessingDay: today });
    const status = await service.templeBlessing("p_1", lateNight);
    expect(status).toEqual({ claimedToday: true, dayKey: "2026-12-21", blessing: templeBlessingFor("p_1", "2026-12-21") });
    await expect(service.claimTempleBlessing("p_1", "k1", lateNight)).rejects.toMatchObject({ status: 409 });
  });

  it("đứng ngoài bán kính 18 m hoặc đang trong nhà thì bị chặn, không ghi gì", async () => {
    const far = setup({}, 18.5);
    await expect(far.service.claimTempleBlessing("p_1", "k1", lateNight)).rejects.toMatchObject({ response: { code: "NOT_IN_RANGE" } });
    expect(far.tx.player.updateMany).not.toHaveBeenCalled();
    await expect(setup({}, 0, true).service.claimTempleBlessing("p_1", "k2", lateNight)).rejects.toMatchObject({ response: { code: "NOT_IN_RANGE" } });
    await expect(setup({}, 18).service.claimTempleBlessing("p_1", "k3", lateNight)).resolves.toMatchObject({ energy: 60 });
    expect(NGOC_SON_TEMPLE.radius).toBe(18);
  });

  it("Thể lực cộng thêm 10 nhưng không vượt trần; không đụng ví hay Phiếu", async () => {
    const { service, tx } = setup({ energy: 95 });
    await expect(service.claimTempleBlessing("p_1", "k1", lateNight)).resolves.toMatchObject({ energy: 100 });
    expect(tx.player.update).toHaveBeenLastCalledWith({ where: { id: "p_1" }, data: { energy: 100, energyUpdatedAt: lateNight } });
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
    expect(tx.ledgerTransaction.create).not.toHaveBeenCalled();
  });

  it("khách (không có phiên đăng nhập) không gọi được hai endpoint lời chúc", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, CityController)).toContain(JwtAuthGuard);
    expect(Reflect.getMetadata(PATH_METADATA, CityController.prototype.templeBlessing)).toBe(ApiRoutes.CITY.TEMPLE_BLESSING);
    expect(Reflect.getMetadata(METHOD_METADATA, CityController.prototype.templeBlessing)).toBe(RequestMethod.GET);
    expect(Reflect.getMetadata(PATH_METADATA, CityController.prototype.claimTempleBlessing)).toBe(ApiRoutes.CITY.TEMPLE_BLESSING_CLAIM);
    expect(Reflect.getMetadata(METHOD_METADATA, CityController.prototype.claimTempleBlessing)).toBe(RequestMethod.POST);
    expect(`${ApiRoutes.CITY.BASE}/${ApiRoutes.CITY.TEMPLE_BLESSING_CLAIM}`).toBe("v1/city/temple/blessing/claim");
  });
});

describe("UPG-08 · Gọi món ở quán Trà Đá Bà Tư", () => {
  const shop = { zoneId: "z1_xom_cho", ...poi("tra_da_ba_tu").at };
  const restUntil = new Date(now.getTime() + REST_CONFIG.blockMinutes * 60_000);

  /** Dựng quán Bà Tư với người gọi đứng trong vùng quán; bạn/vợ chồng đang nghỉ thêm qua friends/spouses/resting. */
  function setup(player: Record<string, unknown> = {}, gold = 2000n) {
    const tx = fakeTx(player, gold);
    const friends: { playerAId: string; playerBId: string; state: string }[] = [];
    const spouses: { playerAId: string; playerBId: string }[] = [];
    const resting = new Map<string, Date | null>();
    const relates = (p: { playerAId: string; playerBId: string }) => p.playerAId === "p_1" || p.playerBId === "p_1";
    tx.friendship.findMany.mockImplementation(async ({ where }: { where: { state?: string } }) =>
      friends.filter((f) => (!where.state || f.state === where.state) && relates(f)),
    );
    tx.marriage.findFirst.mockImplementation(async () => spouses.find(relates) ?? null);
    tx.player.findMany.mockImplementation(async ({ where }: { where: { id: { in: string[] }; restUntil: { gt: Date } } }) =>
      [...resting]
        .filter(([id, until]) => where.id.in.includes(id) && !!until && until > where.restUntil.gt)
        .map(([id]) => ({ id, displayName: `Tên ${id}` })),
    );
    const redis = fakeRedis(shop);
    const service = new CityService(
      { ...tx, $transaction: vi.fn((run: (client: typeof tx) => unknown) => run(tx)) } as any,
      cfg,
      redis as any,
      { track: vi.fn() } as any,
    );
    return { tx, redis, service, friends, spouses, resting };
  }

  it("ba món trừ đúng giá Xu (REST_BUY); món có thưởng cộng ngay Thể lực sau lượt chốt nghỉ và không vượt trần", async () => {
    expect(Object.values(TEA_MENU).map((m) => [m.priceXu, m.energy])).toEqual([[5, 0], [10, 3], [15, 6]]);
    expect(REST_CONFIG.companionEnergy).toBe(3);
    expect(new Set(TEA_GREETINGS).size).toBe(4);
    for (const [item, left, energy] of [["tra_da", 1995, 50], ["tra_chanh", 1990, 53], ["huong_duong", 1985, 56]] as const) {
      const { tx, service } = setup();
      await expect(service.startRest("p_1", "tra_da_ba_tu", `k-${item}`, now, item)).resolves.toMatchObject({
        restUntil, restMinutesToday: 10, remainingGold: left, companion: null,
      });
      expect(tx.ledgerTransaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ reason: "REST_BUY", idempotencyKey: `city-rest-tra_da_ba_tu:k-${item}` }),
      });
      expect(tx.ledgerEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ currency: "GOLD", direction: "DEBIT", amount: BigInt(TEA_MENU[item].priceXu), balanceAfter: BigInt(left) }),
      });
      expect(await tx.player.findUnique()).toMatchObject({ energy, energyUpdatedAt: now, restUntil, restMinutesToday: 10 });
      // Lượt nghỉ ghi trước; phần thưởng cộng sau bằng một lần ghi riêng chỉ đụng Thể lực
      const writes = tx.player.update.mock.calls.map(([args]) => args.data);
      expect(writes[0]).toMatchObject({ energy: 50, restUntil });
      expect(writes.slice(1)).toEqual(TEA_MENU[item].energy ? [{ energy, energyUpdatedAt: now }] : []);
    }
    const cap = setup({ energy: 97 });
    await cap.service.startRest("p_1", "tra_da_ba_tu", "k-cap", now, "huong_duong");
    expect(await cap.tx.player.findUnique()).toMatchObject({ energy: 100, energyUpdatedAt: now, restUntil });
  });

  it("item lạ bị zod từ chối, mã món khớp TEA_MENU; ghế đá Công Viên không bán món", async () => {
    expect(CityRestStartRequestSchema.safeParse({ poiCode: "tra_da_ba_tu", item: "tra_sua" }).success).toBe(false);
    expect(CityRestStartRequestSchema.safeParse({ poiCode: "tra_da_ba_tu" }).success).toBe(true);
    expect([...TeaMenuCodeSchema.options]).toEqual(Object.keys(TEA_MENU));
    expect(Reflect.getMetadata(PATH_METADATA, CityController.prototype.startRest)).toBe(ApiRoutes.CITY.REST_START);
    const park = setup({ level: 20 });
    const pk = poi("cong_vien").at;
    park.redis.store.set("presence:p_1", JSON.stringify({ zoneId: "z2_ben_sen", x: pk.x, y: pk.y }));
    await expect(park.service.startRest("p_1", "cong_vien", "k1", now, "tra_chanh")).rejects.toThrow(/Trà Đá Bà Tư/);
    expect(park.tx.wallet.updateMany).not.toHaveBeenCalled();
    await expect(park.service.startRest("p_1", "cong_vien", "k2", now)).resolves.toMatchObject({ remainingGold: undefined, companion: null });
  });

  it("không gửi item thì vẫn là Trà đá như trước: 5 Xu, một lần ghi lượt nghỉ, không cộng thêm", async () => {
    const { tx, service } = setup();
    await expect(service.startRest("p_1", "tra_da_ba_tu", "k1", now)).resolves.toMatchObject({ remainingGold: 1995, companion: null });
    expect(tx.player.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: "p_1" },
      data: { energy: 50, energyUpdatedAt: now, restUntil, restMinutesToday: 10, restDay: getGameDayStart(now) },
    });
  });

  it("bạn bè đã chấp nhận hoặc vợ/chồng đang nghỉ ở quán thì người gọi +3 Thể lực; người kia không bị ghi gì", async () => {
    const friend = setup();
    friend.friends.push({ playerAId: "p_2", playerBId: "p_1", state: "ACCEPTED" });
    friend.resting.set("p_2", new Date(now.getTime() + 60_000));
    friend.redis.store.set("presence:p_2", JSON.stringify(shop));
    const first = await friend.service.startRest("p_1", "tra_da_ba_tu", "k1", now, "tra_chanh");
    expect(first.companion).toEqual({ name: "Tên p_2" });
    expect(await friend.tx.player.findUnique()).toMatchObject({ energy: 56 });
    expect(friend.tx.player.update.mock.calls.every(([args]) => args.where.id === "p_1")).toBe(true);
    expect(friend.tx.wallet.updateMany).toHaveBeenCalledTimes(1);
    expect(friend.tx.ledgerEntry.create).toHaveBeenCalledTimes(1);
    // Gửi lại cùng key trả đúng biên nhận, không cộng lần hai
    await expect(friend.service.startRest("p_1", "tra_da_ba_tu", "k1", now, "tra_chanh")).resolves.toMatchObject({
      companion: { name: "Tên p_2" }, remainingGold: 1990,
    });
    expect(friend.tx.player.update).toHaveBeenCalledTimes(2);
    expect(await friend.tx.player.findUnique()).toMatchObject({ energy: 56 });

    const spouse = setup();
    spouse.spouses.push({ playerAId: "p_1", playerBId: "p_9" });
    spouse.resting.set("p_9", new Date(now.getTime() + 60_000));
    spouse.redis.store.set("presence:p_9", JSON.stringify(shop));
    await expect(spouse.service.startRest("p_1", "tra_da_ba_tu", "k2", now)).resolves.toMatchObject({ companion: { name: "Tên p_9" } });
    expect(await spouse.tx.player.findUnique()).toMatchObject({ energy: 53 });
  });

  it("không cộng khi người kia ở quán khác, đứng xa quán, đã hết lượt nghỉ, chưa chấp nhận kết bạn hoặc không có mặt ngoài phố", async () => {
    const snack = poi("quan_an_vat").at;
    const later = new Date(now.getTime() + 60_000);
    const cases = [
      { name: "ở quán khác", state: "ACCEPTED", until: later, presence: { zoneId: "z1_xom_cho", x: snack.x, y: snack.y } },
      { name: "đứng xa quán", state: "ACCEPTED", until: later, presence: { zoneId: "z1_xom_cho", x: shop.x + 50, y: shop.y } },
      { name: "đã hết lượt nghỉ", state: "ACCEPTED", until: now, presence: shop },
      { name: "chưa chấp nhận kết bạn", state: "PENDING", until: later, presence: shop },
      { name: "không có presence ngoài phố", state: "ACCEPTED", until: later },
      { name: "presence lỗi", state: "ACCEPTED", until: later, raw: "{oops" },
    ];
    for (const c of cases) {
      const { tx, redis, service, friends, resting } = setup();
      friends.push({ playerAId: "p_1", playerBId: "p_2", state: c.state });
      resting.set("p_2", c.until);
      if (c.presence) redis.store.set("presence:p_2", JSON.stringify(c.presence));
      if (c.raw) redis.store.set("presence:p_2", c.raw);
      await expect(service.startRest("p_1", "tra_da_ba_tu", "k", now, "tra_chanh"), c.name).resolves.toMatchObject({ companion: null });
      expect(await tx.player.findUnique(), c.name).toMatchObject({ energy: 53 });
    }
  });

  it("thiếu Xu thì không trừ gì, không mở lượt nghỉ và không cộng Thể lực", async () => {
    const { tx, service } = setup({}, 9n);
    await expect(service.startRest("p_1", "tra_da_ba_tu", "k1", now, "tra_chanh")).rejects.toThrow(/không đủ/);
    expect(tx.ledgerEntry.create).not.toHaveBeenCalled();
    expect(tx.player.update).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(await tx.player.findUnique()).toMatchObject({ energy: 50, restUntil: null });
    expect(await tx.wallet.findUniqueOrThrow()).toMatchObject({ gold: 9n });
    // Đủ 5 Xu thì vẫn gọi được Trà đá
    await expect(service.startRest("p_1", "tra_da_ba_tu", "k2", now)).resolves.toMatchObject({ remainingGold: 4 });
  });
});
