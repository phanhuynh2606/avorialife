import { describe, it, expect, vi } from "vitest";
import { DEFAULT_GAMEPLAY_CONFIG } from "@avoria/game-config";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { ShopService } from "../src/modules/shop/shop.service";

// Bảng config_versions giả trong bộ nhớ, đủ cho seed/get/publish
function fakePrisma() {
  const rows: any[] = [];
  const match = (r: any, where: any) =>
    Object.entries(where).every(([k, v]) => r[k] === v);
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
      if (orderBy) found.sort((a, b) => b.version - a.version);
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
    set: vi.fn(async (k: string, v: string) => void store.set(k, v)),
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
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.version === 1 && r.status === "PUBLISHED")).toBe(
      true,
    );
    expect((await service.get("crops")).data).toEqual(
      DEFAULT_GAMEPLAY_CONFIG.crops,
    );
  });

  it("publish archives the old version, clears cache and new actions use the new numbers", async () => {
    const { service, rows, redis } = await setup();
    await service.get("crops"); // nạp cache
    const crops = structuredClone(DEFAULT_GAMEPLAY_CONFIG.crops);
    crops.seed_wheat!.seedCostXu = 7;

    const res = await service.publish("crops", crops, "admin_1");
    expect(res.version).toBe(2);
    expect(redis.del).toHaveBeenCalledWith("config:published:crops");
    const cropRows = rows.filter((r) => r.domain === "crops");
    expect(cropRows.map((r) => r.status)).toEqual(["ARCHIVED", "PUBLISHED"]);

    const items = await new ShopService({} as any, service).getAvailableItems();
    expect(items.find((i) => i.code === "seed_wheat")!.priceXu).toBe(7);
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

  it("snapshot returns every domain with a combined CONFIG_VERSION", async () => {
    const { service } = await setup();
    const snap = await service.snapshot();
    expect(snap.configVersion).toBe(
      "crops@1.energy@1.inventory@1.shop@1.quest@1.livestock@1",
    );
    expect(snap.config.shop.mealsDailyLimit).toBe(3);
  });
});
