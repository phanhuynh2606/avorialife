import { describe, it, expect } from "vitest";
import { JwtService } from "@nestjs/jwt";
import { Reflector } from "@nestjs/core";
import { AdminGuard, adminJwtSecret } from "../src/modules/admin/admin-rbac";

const jwt = new JwtService({});
const ctx = (token: string, action?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization: `Bearer ${token}` } }),
    }),
    getHandler: () => action,
  }) as any;
const reflector = {
  get: (_: string, handler: string) => handler,
} as unknown as Reflector;
// Guard đọc lại role/disabled từ DB: giả lập bảng admin_users
const admins: Record<string, { role: string; disabled: boolean }> = {
  x: { role: "SUPPORT", disabled: false },
  owner: { role: "OWNER", disabled: false },
  operator: { role: "OPERATOR", disabled: false },
  off: { role: "OWNER", disabled: true },
};
const prisma = {
  adminUser: { findUnique: async ({ where }: any) => admins[where.id] ?? null },
} as any;
const guard = new AdminGuard(jwt, reflector, prisma);

describe("AdminGuard", () => {
  it("lịch sử trực tuyến yêu cầu phiên Admin đang hoạt động", async () => {
    const { AdminController } = await import("../src/modules/admin/admin.controller");
    const realGuard = new AdminGuard(jwt, new Reflector(), prisma);
    await expect(realGuard.canActivate({
      ...ctx(""),
      getHandler: () => AdminController.prototype.presenceHistory,
    })).rejects.toMatchObject({ status: 401 });
  });
  it.each(["market", "jobs", "guilds", "games"] as const)(
    "chỉ OWNER gọi được trang theo dõi %s",
    async (endpoint) => {
      const { AdminObservationsController } = await import("../src/modules/admin/admin-observations.controller");
      const realGuard = new AdminGuard(jwt, new Reflector(), prisma);
      for (const [id, status] of [["owner", 200], ["operator", 403], ["x", 403], ["off", 401]] as const) {
        const token = await jwt.signAsync(
          { sub: id, role: "OWNER", typ: "admin" },
          { secret: adminJwtSecret() },
        );
        const result = realGuard.canActivate({
          ...ctx(token),
          getHandler: () => AdminObservationsController.prototype[endpoint],
        });
        if (status === 200) await expect(result).resolves.toBe(true);
        else await expect(result).rejects.toMatchObject({ status });
      }
    },
  );
  it.each([["owner", true], ["operator", true], ["x", false]])(
    "kiểm quyền đặt lại mật khẩu theo vai trò DB của %s",
    async (adminId, allowed) => {
      const { AdminController } = await import("../src/modules/admin/admin.controller");
      const realGuard = new AdminGuard(jwt, new Reflector(), prisma);
      const token = await jwt.signAsync(
        { sub: adminId, email: "a@x.vn", role: "OWNER", typ: "admin" },
        { secret: adminJwtSecret() },
      );
      const context = {
        ...ctx(token),
        getHandler: () => AdminController.prototype.resetPassword,
      };
      const result = realGuard.canActivate(context);
      if (allowed) await expect(result).resolves.toBe(true);
      else await expect(result).rejects.toMatchObject({ status: 403 });
    },
  );
  it("token người chơi (secret khác) không gọi được API Admin", async () => {
    const playerToken = await jwt.signAsync(
      { sub: "a", playerId: "p" },
      { secret: "dev-insecure-jwt-secret-replace-in-production" },
    );
    await expect(
      guard.canActivate(ctx(playerToken, "players.read")),
    ).rejects.toThrow(/đăng nhập Admin/);
  });

  it("SUPPORT đọc được người chơi nhưng không điều chỉnh Xu; endpoint thiếu action bị chặn", async () => {
    const t = await jwt.signAsync(
      { sub: "x", email: "s@x", role: "SUPPORT", typ: "admin" },
      { secret: adminJwtSecret() },
    );
    expect(await guard.canActivate(ctx(t, "players.read"))).toBe(true);
    await expect(guard.canActivate(ctx(t, "players.adjust"))).rejects.toThrow(
      /quyền/,
    );
    await expect(guard.canActivate(ctx(t, undefined))).rejects.toThrow(/quyền/);
  });

  it("token cũ ghi OWNER nhưng DB đã hạ xuống SUPPORT thì theo DB; Admin bị khóa bị chặn ngay", async () => {
    const stale = await jwt.signAsync(
      { sub: "x", email: "s@x", role: "OWNER", typ: "admin" },
      { secret: adminJwtSecret() },
    );
    await expect(
      guard.canActivate(ctx(stale, "players.adjust")),
    ).rejects.toThrow(/quyền/);
    const off = await jwt.signAsync(
      { sub: "off", email: "o@x", role: "OWNER", typ: "admin" },
      { secret: adminJwtSecret() },
    );
    await expect(guard.canActivate(ctx(off, "players.read"))).rejects.toThrow(
      /khóa/,
    );
  });
});

it("giám sát báo thiếu số liệu nếu Redis ngừng đáp ứng sau PING", async () => {
  const { AdminService } = await import("../src/modules/admin/admin.service");
  const redis = {
    ping: async () => 1,
    scanEntries: async () => { throw new Error("Redis offline"); },
  };
  const db = { $queryRaw: async () => [{ "?column?": 1 }] };
  const service = new AdminService(
    db as unknown as ConstructorParameters<typeof AdminService>[0],
    {} as ConstructorParameters<typeof AdminService>[1],
    {} as ConstructorParameters<typeof AdminService>[2],
    jwt,
    redis as unknown as ConstructorParameters<typeof AdminService>[4],
  );
  await expect(service.live()).resolves.toMatchObject({ online: null });
});

describe("Chống dùng lại mã TOTP & chặn token sau khi ban", () => {
  const fakeRedis = () => {
    const m = new Map<string, string>();
    return {
      get: async (k: string) => m.get(k) ?? null,
      set: async (k: string, v: string, _ttl: number, nx = false) => {
        if (nx && m.has(k)) return false;
        m.set(k, v);
        return true;
      },
    };
  };

  it("cùng 1 mã TOTP chỉ dùng được 1 lần", async () => {
    const { consumeTotp } =
      await import("../src/modules/admin/admin-auth.service");
    const { generateTotpSecret, totp } =
      await import("../src/modules/admin/admin-crypto");
    const redis = fakeRedis() as any;
    const secret = generateTotpSecret();
    const code = totp(secret);
    expect(await consumeTotp(redis, "a1", secret, code)).toBe(true);
    expect(await consumeTotp(redis, "a1", secret, code)).toBe(false);
    expect(await consumeTotp(redis, "a1", secret, "000000")).toBe(false);
  });

  it("JwtStrategy từ chối token của tài khoản vừa bị ban", async () => {
    const { JwtStrategy } =
      await import("../src/modules/auth/strategies/jwt.strategy");
    const redis = fakeRedis();
    const s = new JwtStrategy(redis as any);
    const payload = { sub: "acc1", playerId: "p1", username: "u", sid: "A" };
    await redis.set("auth:sid:acc1", "A", 900);
    expect(await s.validate(null, payload)).toEqual(payload);
    await redis.set("banned:acc1", "1", 900);
    await expect(s.validate(null, payload)).rejects.toThrow(/khóa/);
  });

  it("ghi dấu hoạt động vườn sau xác thực và request vẫn thành công khi ghi Redis lỗi", async () => {
    const { JwtStrategy } = await import("../src/modules/auth/strategies/jwt.strategy");
    const { vi } = await import("vitest");
    const redis = {
      get: async (key: string) => key === "auth:sid:acc1" ? "A" : null,
      set: vi.fn().mockRejectedValue(new Error("Redis offline")),
    };
    const strategy = new JwtStrategy(redis as unknown as ConstructorParameters<typeof JwtStrategy>[0]);
    const payload = { sub: "acc1", playerId: "p1", username: "u", sid: "A" };
    await expect(strategy.validate({ method: "GET", path: "/v1/livestock/barns" }, payload)).resolves.toEqual(payload);
    expect(redis.set).toHaveBeenCalledWith("presence-api:p1", "1", 90);
  });

  it("máy khác đăng nhập (mã phiên mới) thì token máy cũ bị từ chối, token máy mới vẫn qua", async () => {
    const { JwtStrategy, sessionKey } =
      await import("../src/modules/auth/strategies/jwt.strategy");
    const redis = fakeRedis();
    const s = new JwtStrategy(redis as any);
    const oldDevice = { sub: "acc2", playerId: "p2", username: "u", sid: "A" };
    await redis.set(sessionKey("acc2"), "A", 900);
    expect(await s.validate(null, oldDevice)).toEqual(oldDevice);
    await redis.set(sessionKey("acc2"), "B", 900);
    await expect(s.validate(null, oldDevice)).rejects.toMatchObject({
      response: { code: "SESSION_REPLACED" },
    });
    expect(await s.validate(null, { ...oldDevice, sid: "B" })).toBeTruthy();
  });
});
