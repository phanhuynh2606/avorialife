import "reflect-metadata";
import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import {
  AdminPublishResponseSchema,
  AdminWikiMarkdownSchema,
  OpsAnnouncementWriteSchema,
} from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";
import { describe, it, expect, vi } from "vitest";
import { CONFIG_DOMAINS, DEFAULT_GAMEPLAY_CONFIG } from "@avoria/game-config";
import { AdminController } from "../src/modules/admin/admin.controller";
import { generateTotpSecret, totp } from "../src/modules/admin/admin-crypto";
import { AdminOpsController } from "../src/modules/admin/admin-ops.controller";
import { AdminOpsService } from "../src/modules/admin/admin-ops.service";
import { AdminGuard, adminJwtSecret, type AdminPayload } from "../src/modules/admin/admin-rbac";
import { AdminService } from "../src/modules/admin/admin.service";
import type { AdminEventSchedulesService } from "../src/modules/admin/admin-event-schedules.service";
import type { GiftcodeService } from "../src/modules/giftcode/giftcode.service";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import type { OpsStatusService } from "../src/modules/ops/ops-status.service";
import { ShopService } from "../src/modules/shop/shop.service";

it("compares live values and detects vehicles inherited from code without writing", async () => {
  const { prisma, rows } = fakePrisma();
  const config = new GameConfigService(prisma);
  await config.seedDefaults();
  const row = rows.find((r) => r.domain === "vehicles");
  row.payload = structuredClone(row.payload);
  delete row.payload.fullsize_suv;
  const key = Object.keys(row.payload)[0]!;
  row.payload[key].speed += 1;
  const admin = new AdminService(
    prisma,
    config,
    {} as GiftcodeService,
    new JwtService(),
  );
  const result = await admin.configCode("vehicles");
  expect(result.version).toBe(1);
  expect(result.missing).toContainEqual(["fullsize_suv"]);
  expect(result.changes).toContainEqual({
    keys: [key, "speed"],
    from: row.payload[key].speed,
    to: row.payload[key].speed - 1,
  });
  expect(row.payload.fullsize_suv).toBeUndefined();
  const preview = await admin.validateConfig(
    "vehicles",
    (await config.get("vehicles")).data,
  );
  expect(preview.changes).toContainEqual(
    expect.objectContaining({ path: "fullsize_suv" }),
  );
  await expect(admin.configCode("invalid")).rejects.toThrow();
  const secret = generateTotpSecret();
  prisma.adminUser = {
    findUniqueOrThrow: async () => ({ totpSecret: secret }),
  };
  prisma.auditLog = { create: vi.fn() };
  const me: AdminPayload = {
    sub: "admin-1",
    email: "admin@test.test",
    role: "OWNER",
    typ: "admin",
  };
  const live = (await config.get("vehicles")).data;
  const published = await admin.publishConfig(
    me,
    "vehicles",
    live,
    totp(secret),
    "Lưu xe kế thừa",
  );
  expect(published.version).toBe(2);
  expect(prisma.auditLog.create).toHaveBeenCalledOnce();
  expect((await admin.configCode("vehicles")).missing).toEqual([]);
  await expect(
    admin.publishConfig(me, "vehicles", live, undefined, "Lặp lại"),
  ).rejects.toMatchObject({ status: 400 });
});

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

  it("publishes and reads from PostgreSQL when Redis is unavailable", async () => {
    const { service, redis } = await setup();
    redis.get.mockRejectedValue(new Error("Redis unavailable"));
    redis.set.mockRejectedValue(new Error("Redis unavailable"));
    const energy = { ...DEFAULT_GAMEPLAY_CONFIG.energy, HARVEST_COST: 7 };
    await expect(service.publish("energy", energy)).resolves.toMatchObject({ version: 2 });
    await expect(service.get("energy")).resolves.toEqual({ version: 2, data: energy });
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

describe("Admin editorial workflow", () => {
  it("returns the draft from the previous Published row and audits the edited announcement", async () => {
    const { prisma, rows } = fakePrisma();
    const db: PrismaClient = prisma;
    const redis = fakeRedis();
    const config = new GameConfigService(db, redis as unknown as ConstructorParameters<typeof GameConfigService>[1]);
    await config.seedDefaults();
    const current = { ...DEFAULT_GAMEPLAY_CONFIG.energy, HARVEST_COST: 4 };
    await config.publish("energy", current);
    // Redis đang có bản cũ, DB còn một nháp mới hơn. Không bản nào là mốc so sánh.
    redis.store.set("config:published:energy", JSON.stringify({ version: 1, data: DEFAULT_GAMEPLAY_CONFIG.energy }));
    rows.push({ domain: "energy", version: 3, status: "DRAFT", payload: current });

    const totpSecret = generateTotpSecret();
    const role = vi.fn<() => Promise<{ role: AdminPayload["role"]; disabled: boolean }>>();
    const createAudit = vi.fn();
    const createAnnouncement = vi.fn(async ({ data }: { data: object }) => ({ id: "announcement-1", ...data }));
    prisma.adminUser = { findUniqueOrThrow: async () => ({ totpSecret }), findUnique: role };
    prisma.auditLog = { create: createAudit };
    prisma.announcement = { create: createAnnouncement };
    const invalidate = vi.fn(async () => {});
    const jwt = new JwtService();
    const controller = new AdminController(new AdminService(db, config, {} as GiftcodeService, jwt));
    const ops = new AdminOpsController(
      {} as AdminEventSchedulesService,
      new AdminOpsService(db, { invalidate } as unknown as OpsStatusService, config),
    );
    const me: AdminPayload = { sub: "admin-1", email: "admin@test.test", role: "OWNER", typ: "admin" };
    const token = await jwt.signAsync(me, { secret: adminJwtSecret() });
    const guard = new AdminGuard(jwt, new Reflector(), db);
    const context = (handler: object) => ({
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: `Bearer ${token}` } }) }),
    }) as ExecutionContext;

    role.mockResolvedValue({ role: "OPERATOR", disabled: false });
    await expect(guard.canActivate(context(controller.publish))).rejects.toMatchObject({ status: 403 });
    role.mockResolvedValue({ role: "SUPPORT", disabled: false });
    await expect(guard.canActivate(context(ops.createAnnouncement))).rejects.toMatchObject({ status: 403 });
    role.mockResolvedValue({ role: "OWNER", disabled: false });
    await expect(guard.canActivate(context(controller.publish))).resolves.toBe(true);
    const published = AdminPublishResponseSchema.parse(await controller.publish(me, "energy", {
      payload: { ...current, HARVEST_COST: 8 },
      totp: totp(totpSecret),
      reason: "Cân bằng mùa vụ",
    }));
    expect(published).toMatchObject({ version: 4, patchNotes: { previousVersion: 2 } });
    expect(published.patchNotes.body).toContain("Thể lực khi thu hoạch: 4 → 8");
    await expect(controller.publish(me, "energy", {
      payload: { ...current, HARVEST_COST: 8 },
      reason: "Không có thay đổi",
    })).rejects.toMatchObject({ status: 400 });
    expect(rows.filter((row) => row.domain === "energy")).toHaveLength(4);
    expect(createAudit).toHaveBeenCalledWith({ data: expect.objectContaining({
      action: "config.publish", targetId: "energy@4", before: expect.objectContaining({ version: 2 }),
    }) });
    const wiki = AdminWikiMarkdownSchema.parse(await controller.configWikiMarkdown());
    expect(wiki.configVersion).toContain("energy@4");
    expect(wiki.markdown).toContain("−8 Thể lực");

    await expect(guard.canActivate(context(ops.createAnnouncement))).resolves.toBe(true);
    const edited = OpsAnnouncementWriteSchema.parse({
      title: published.patchNotes.title,
      body: "Từ hôm nay, thu hoạch tốn 8 Thể lực.",
      enabled: true,
      startsAt: "2026-11-25T10:00:00Z",
      endsAt: "2026-11-26T10:00:00Z",
      reason: "Thông báo đổi số thu hoạch",
    });
    await ops.createAnnouncement(me, edited);
    expect(createAnnouncement).toHaveBeenCalledWith({ data: expect.objectContaining({
      body: edited.body, createdBy: me.sub, enabled: true,
    }) });
    expect(createAudit).toHaveBeenCalledWith({ data: expect.objectContaining({
      actorId: me.sub, action: "ops.announcement.create", targetId: "announcement-1",
      reason: edited.reason, after: expect.objectContaining({ body: edited.body }),
    }) });
    expect(invalidate).toHaveBeenCalledOnce();
  });
});

describe("cache config Shipper từ API cũ", () => {
  it("điền mặc định tuyến động khi Redis còn bản thiếu routeMeters", async () => {
    const { service, redis } = await setup();
    const { routeMeters: _m, maintenanceNoPenalty: _n, ...old } = DEFAULT_GAMEPLAY_CONFIG.shipper;
    const legacy = {
      ...old,
      rules: Object.fromEntries(
        Object.entries(old.rules).map(([k, { baseXu: _b, pickupPois: _p, ...r }]) => [k, r]),
      ),
    };
    await redis.set("config:published:shipper", JSON.stringify({ version: 1, data: legacy }), 300, true);
    const { data } = await service.get("shipper");
    expect(data.routeMeters).toEqual({ min: 300, max: 1500 });
    expect(data.rules.AGRI.pickupPois).toEqual([]);
  });
  it("mọi domain: bản Redis thiếu trường mới (care.plotExpand) được điền mặc định", async () => {
    const { service, redis } = await setup();
    const { plotExpand: _p, ...old } = DEFAULT_GAMEPLAY_CONFIG.care;
    await redis.set("config:published:care", JSON.stringify({ version: 1, data: old }), 300, true);
    expect((await service.get("care")).data.plotExpand).toEqual(DEFAULT_GAMEPLAY_CONFIG.care.plotExpand);
  });
});
