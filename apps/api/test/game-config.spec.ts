import { describe, it, expect, vi } from "vitest";
import { CONFIG_DOMAINS, DEFAULT_GAMEPLAY_CONFIG } from "@avoria/game-config";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { ShopService } from "../src/modules/shop/shop.service";

// Bảng config_versions giả trong bộ nhớ, đủ cho seed/get/publish
function fakePrisma() {
  const rows: any[] = [];
  // Hỗ trợ đủ toán tử service dùng: bằng, { in }, { lte }
  const match = (r: any, where: any) =>
    Object.entries(where).every(([k, v]: [string, any]) =>
      v?.in ? v.in.includes(r[k]) : v?.lte ? r[k] <= v.lte : r[k] === v,
    );
  const configVersion = {
    count: vi.fn(
      async ({ where }: any) => rows.filter((r) => match(r, where)).length,
    ),
    create: vi.fn(async ({ data }: any) => {
      if (
        rows.some((r) => r.domain === data.domain && r.version === data.version)
      )
        throw Object.assign(new Error("dup"), { code: "P2002" });
      const row = { ...data };
      rows.push(row);
      return row;
    }),
    findFirst: vi.fn(async ({ where, orderBy }: any) => {
      const found = rows.filter((r) => match(r, where));
      if (orderBy)
        found.sort((a, b) =>
          orderBy.version === "asc"
            ? a.version - b.version
            : b.version - a.version,
        );
      return found[0] ?? null;
    }),
    findUnique: vi.fn(
      async ({ where }: any) =>
        rows.find(
          (r) =>
            r.domain === where.domain_version.domain &&
            r.version === where.domain_version.version,
        ) ?? null,
    ),
    updateMany: vi.fn(async ({ where, data }: any) => {
      rows
        .filter((r) => match(r, where))
        .forEach((r) => Object.assign(r, data));
      return { count: 1 };
    }),
  };
  const prisma: any = { configVersion };
  prisma.$transaction = (cb: any) => cb(prisma);
  return { prisma, rows };
}

function fakeRedis() {
  const store = new Map<string, string>();
  return {
    store,
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    set: vi.fn(async (k: string, v: string, _ttl: number, nx = false) => {
      if (!nx || !store.has(k)) store.set(k, v);
    }),
    del: vi.fn(async (k: string) => void store.delete(k)),
  };
}

async function setup() {
  const { prisma, rows } = fakePrisma();
  const redis = fakeRedis();
  const service = new GameConfigService(prisma, redis as any);
  await service.seedDefaults();
  return { service, rows, redis };
}

describe("GameConfigService", () => {
  it("seeds v1 PUBLISHED for every domain once, from packages/game-config", async () => {
    const { service, rows } = await setup();
    await service.seedDefaults();
    expect(rows).toHaveLength(CONFIG_DOMAINS.length);
    expect(rows.every((r) => r.version === 1 && r.status === "PUBLISHED")).toBe(
      true,
    );
    expect((await service.get("crops")).data).toEqual(
      DEFAULT_GAMEPLAY_CONFIG.crops,
    );
  });

  it("publish archives the old version, refreshes cache and new actions use the new numbers", async () => {
    const { service, rows, redis } = await setup();
    await service.get("crops"); // nạp cache
    const crops = structuredClone(DEFAULT_GAMEPLAY_CONFIG.crops);
    crops.seed_wheat!.seedCostXu = 7;

    const res = await service.publish("crops", crops, "admin_1");
    expect(res.version).toBe(2);
    expect(JSON.parse(redis.store.get("config:published:crops")!).version).toBe(
      2,
    );
    const cropRows = rows.filter((r) => r.domain === "crops");
    expect(cropRows.map((r) => r.status)).toEqual(["ARCHIVED", "PUBLISHED"]);

    const items = await new ShopService({} as any, service).getAvailableItems();
    expect(items.find((i) => i.code === "seed_wheat")!.price).toBe(7);
    // Bản cũ vẫn đọc được cho chu kỳ đang chạy
    expect((await service.get("crops", 1)).data.seed_wheat!.seedCostXu).toBe(5);
  });

  it("rejects a payload that breaks the schema and keeps the published version", async () => {
    const { service, rows } = await setup();
    const bad = structuredClone(DEFAULT_GAMEPLAY_CONFIG.energy) as any;
    bad.NATURAL_RECOVER_MINUTES = 0;
    await expect(service.publish("energy", bad)).rejects.toThrow(
      /NATURAL_RECOVER_MINUTES/,
    );
    expect(rows.filter((r) => r.domain === "energy")).toHaveLength(1);
    expect((await service.get("energy")).version).toBe(1);
  });

  it("refuses a shop offer whose id clashes with a seed code", async () => {
    const { service, rows } = await setup();
    const shop = {
      ...DEFAULT_GAMEPLAY_CONFIG.shop,
      offers: {
        seed_wheat: {
          id: "seed_wheat",
          itemCode: "seed_wheat",
          name: "Lúa Mì Lượng",
          itemType: "SEED",
          currency: "GEMS",
          price: 3,
        },
      },
    };
    await expect(service.publish("shop", shop)).rejects.toThrow(/seed_wheat/);
    expect(rows.filter((r) => r.domain === "shop")).toHaveLength(1);
  });

  it("refuses a livestock version that drops a species already open", async () => {
    const { service } = await setup();
    const { DUCK: _duck, ...noDuck } = DEFAULT_GAMEPLAY_CONFIG.livestock;
    await expect(service.publish("livestock", noDuck)).rejects.toThrow(/DUCK/);
    expect((await service.get("livestock")).version).toBe(1);
  });

  it("refuses a recipe that uses an ingredient nobody can produce", async () => {
    const { service } = await setup();
    const c = DEFAULT_GAMEPLAY_CONFIG.cooking;
    const bad = {
      ...c,
      recipes: {
        ...c.recipes,
        dish_grilled_corn: {
          ...c.recipes.dish_grilled_corn,
          ingredients: [{ codes: ["crop_banana"], quantity: 1 }],
        },
      },
    };
    await expect(service.publish("cooking", bad)).rejects.toThrow(
      /crop_banana/,
    );
  });

  it("snapshot returns every domain with a combined CONFIG_VERSION", async () => {
    const { service } = await setup();
    const snap = await service.snapshot();
    expect(snap.configVersion).toBe(
      CONFIG_DOMAINS.map((d) => `${d}@1`).join("."),
    );
    expect(snap.config.shop.mealsDailyLimit).toBe(3);
  });

  it("publish overwrites the cache so a slow reader cannot put the old version back", async () => {
    const { service, redis } = await setup();
    const crops = structuredClone(DEFAULT_GAMEPLAY_CONFIG.crops);
    crops.seed_wheat!.seedCostXu = 7;
    await service.publish("crops", crops);
    // Request chậm đọc bản v1 từ DB trước khi publish rồi mới ghi cache (NX → bị bỏ qua)
    await redis.set("config:published:crops", '{"version":1}', 300, true);
    expect((await service.get("crops")).version).toBe(2);
  });

  it("daily quests keep the version that was live at the start of the game day", async () => {
    const { service, rows } = await setup();
    const dayStart = new Date("2026-11-12T17:00:00Z");
    rows.forEach((r) => (r.publishedAt = new Date("2026-11-10T00:00:00Z")));
    const quest = structuredClone(DEFAULT_GAMEPLAY_CONFIG.quest);
    quest.dailyBonusBaseXu = 999;
    await service.publish("quest", quest); // publish "bây giờ", sau mốc đầu ngày
    rows.find((r) => r.domain === "quest" && r.version === 2).publishedAt =
      new Date(dayStart.getTime() + 3600_000);
    expect((await service.getAt("quest", dayStart)).version).toBe(1);
    expect(
      (await service.getAt("quest", new Date(dayStart.getTime() + 86400_000)))
        .version,
    ).toBe(2);
  });

  it("rejects a crop whose code does not match its key", async () => {
    const { service } = await setup();
    const crops = structuredClone(DEFAULT_GAMEPLAY_CONFIG.crops);
    crops.seed_wheat!.code = "seed_wheet";
    await expect(service.publish("crops", crops)).rejects.toThrow(
      /seed_wheat.code/,
    );
  });
});
