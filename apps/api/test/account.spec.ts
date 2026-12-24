import { GUARDS_METADATA } from "@nestjs/common/constants";
import {
  AccountOverviewSchema,
  AccountOverviewQuerySchema,
  GUILD_ROLE,
} from "@avoria/contracts";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  getRequiredXpForLevel,
} from "@avoria/game-config";
import { describe, expect, it, vi } from "vitest";
import { AccountController } from "../src/modules/account/account.controller";
import { AccountService } from "../src/modules/account/account.service";
import { JwtAuthGuard } from "../src/modules/auth/guards/jwt-auth.guard";
import { JwtStrategy } from "../src/modules/auth/strategies/jwt.strategy";

const user = {
  sub: "owned-account",
  playerId: "owned-player",
  username: "tu",
  sid: "session",
};
const row = {
  displayName: "Bà Tư",
  username: "tu",
  preset: "female_01",
  email: "nha.vuon@example.com",
  titleCode: "title_1",
  publishedTitle: "Nhà vườn",
  level: 12,
  currentXp: "745",
  energy: 85,
  maxEnergy: 100,
  gold: "9007199254740993",
  energyUpdatedAt: new Date("2026-12-04T07:00:00Z"),
  restUntil: null,
  hunger: 100,
  gems: 5,
  houseLevel: 2,
  plots: 18,
  activeVehicle: "bicycle",
  vehicles: [{ kind: "bicycle", fuelM: 0 }],
  pets: [{ id: "pet", name: "Đốm", species: "shiba" }],
  barns: [{ type: "CHICKEN", count: 3 }],
  guild: { name: "Hội Xóm Vườn", role: GUILD_ROLE.MEMBER },
  spouse: "Anh Năm",
  friends: 12,
  passwordHash: "must-never-return",
  refreshToken: "must-never-return",
};

function setup(rows: unknown[]) {
  const query = vi
    .fn<(...params: unknown[]) => Promise<unknown[]>>()
    .mockResolvedValue(rows);
  const db = { $queryRaw: query } as unknown as ConstructorParameters<
    typeof AccountService
  >[0];
  return { controller: new AccountController(new AccountService(db)), query };
}

describe("Tổng quan tài khoản", () => {
  it("gộp dữ liệu bằng một SELECT có điều kiện cả accountId và playerId, chỉ trả DTO", async () => {
    const { controller, query } = setup([row]);
    expect(Reflect.getMetadata(GUARDS_METADATA, AccountController)).toContain(
      JwtAuthGuard,
    );
    const response = await controller.overview(user, {});
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0]?.slice(1)).toEqual([user.playerId, user.sub]);
    const result = AccountOverviewSchema.parse(response);
    expect(result).toMatchObject({
      maskedEmail: "n•••n@example.com",
      xpToNextLevel: getRequiredXpForLevel(row.level),
      activeTitleName: row.publishedTitle,
      gold: row.gold,
      vehicles: [
        { kind: "bicycle", name: "Xe đạp", fuelType: null, fuelPercent: null },
      ],
      pets: row.pets,
      barns: row.barns,
      guild: row.guild,
      spouse: row.spouse,
      friends: row.friends,
    });
    expect(response).not.toHaveProperty("email");
    expect(response).not.toHaveProperty("passwordHash");
    expect(response).not.toHaveProperty("refreshToken");
  });

  it("tính thể lực hồi tự nhiên và phần trăm pin từ config publish trong cùng snapshot", async () => {
    const { vehicles, energy } = DEFAULT_GAMEPLAY_CONFIG;
    const query = vi.fn().mockResolvedValue([
      {
        ...row,
        energyConfig: { ...energy, NATURAL_RECOVER_MINUTES: 5 },
        vehiclesConfig: {
          ...vehicles,
          ebike: { ...vehicles.ebike, name: "Xe điện thử", rangeM: 5000 },
        },
        vehicles: [{ kind: "ebike", fuelM: 2500 }],
      },
    ]);
    const db = { $queryRaw: query } as unknown as ConstructorParameters<
      typeof AccountService
    >[0];
    const result = await new AccountService(db).overview(
      user,
      new Date("2026-12-04T07:10:00Z"),
    );
    expect(result.energy).toBe(87);
    expect(result.vehicles).toEqual([
      {
        kind: "ebike",
        name: "Xe điện thử",
        fuelType: "electric",
        fuelPercent: 50,
      },
    ]);
    expect(query).toHaveBeenCalledOnce();
  });

  it("trả riêng tên và preset cho header, không nhận view tùy ý", async () => {
    const { controller, query } = setup([row]);
    expect(
      AccountOverviewQuerySchema.safeParse({ view: "other" }).success,
    ).toBe(false);
    expect(await controller.overview(user, { view: "identity" })).toEqual({
      displayName: row.displayName,
      preset: row.preset,
    });
    expect(query).toHaveBeenCalledOnce();
    const sql = query.mock.calls[0]?.[0] as TemplateStringsArray;
    expect(sql.join("")).not.toMatch(/accounts|wallets|pets/);
  });

  it("trả 404 khi không có hồ sơ thuộc phiên hiện tại", async () => {
    const { controller } = setup([]);
    await expect(controller.overview(user, {})).rejects.toMatchObject({
      status: 404,
    });
  });

  it("guard vẫn xác thực sid nhưng không ghi lastActiveAt khi đọc tài khoản", async () => {
    const updateMany = vi.fn();
    const configGet = vi.fn();
    const redis = {
      get: async (key: string) =>
        key.startsWith("auth:sid:") ? user.sid : null,
      set: async () => true,
    };
    const strategy = new JwtStrategy(
      redis as unknown as ConstructorParameters<typeof JwtStrategy>[0],
      { player: { updateMany } } as unknown as ConstructorParameters<
        typeof JwtStrategy
      >[1],
      { get: configGet } as unknown as ConstructorParameters<
        typeof JwtStrategy
      >[2],
    );
    await expect(
      strategy.validate({ method: "GET", path: "/v1/account/overview" }, user),
    ).resolves.toBe(user);
    await expect(
      strategy.validate({ method: "GET", path: "/v1/support" }, user),
    ).resolves.toBe(user);
    await expect(
      strategy.validate(
        { method: "GET", path: "/v1/account/overview" },
        { ...user, sid: "old" },
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(configGet).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });
});
