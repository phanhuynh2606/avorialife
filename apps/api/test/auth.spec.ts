import { describe, it, expect, vi } from "vitest";
import { ServiceUnavailableException } from "@nestjs/common";
import { PIPES_METADATA, ROUTE_ARGS_METADATA } from "@nestjs/common/constants";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum";
import { JwtService } from "@nestjs/jwt";
import { AuthService } from "../src/modules/auth/auth.service";
import { AuthController } from "../src/modules/auth/auth.controller";
import { PLAYER_LOGIN_MAX_FAILS } from "../src/common/constants";
import { ZodValidationPipe } from "../src/common/pipes/zod-validation.pipe";

// Giả lập 1 tài khoản: mật khẩu đúng là "dung-mat-khau"
const accounts: Record<string, { status: string }> = {
  "a@x.vn": { status: "ACTIVE" },
  "ban@x.vn": { status: "BANNED" },
  "tam@x.vn": { status: "SUSPENDED" },
};
const prisma = {
  $transaction: async (run: (tx: unknown) => Promise<unknown>) =>
    run({ $queryRaw: async () => [{ passwordHash: "h", status: "ACTIVE" }] }),
  account: {
    findUnique: async ({ where }: any) =>
      accounts[where.email]
        ? {
            id: where.email,
            email: where.email,
            status: accounts[where.email]!.status,
            passwordHash: "h",
            player: {
              id: "p",
              username: "tu",
              displayName: "Tư",
              level: 1,
              currentXp: 0n,
              energy: 100,
              maxEnergy: 100,
              reputation: 0,
              character: null,
              wallet: null,
            },
          }
        : null,
  },
  player: {
    findFirst: async ({ where }: any) =>
      where.displayName.equals.toLowerCase() === "bà tư" ? { id: "p" } : null,
  },
} as any;
const hasher = { compare: async (p: string) => p === "dung-mat-khau" } as any;
const validateRefreshToken = vi.fn();
const counters = new Map<string, number>();
const redis = {
  storeRefreshToken: async () => {},
  validateRefreshToken,
  incr: async (k: string) => counters.set(k, (counters.get(k) ?? 0) + 1).get(k)!,
  del: async (k: string) => void counters.delete(k),
  get: async () => null,
  set: async () => true,
} as any;
const assertLoginAllowed = vi
  .fn<() => Promise<void>>()
  .mockResolvedValue(undefined);
const auth = new AuthService(
  prisma,
  new JwtService({}),
  {} as any,
  hasher,
  redis,
  { assertLoginAllowed },
);

describe("Đăng nhập & tên nhân vật", () => {
  it.each(["register", "login", "changePassword"] as const)(
    "%s chỉ gắn Zod pipe vào Body",
    (route) => {
      const args: Record<string, { pipes: unknown[] }> =
        Reflect.getMetadata(ROUTE_ARGS_METADATA, AuthController, route);
      expect(Reflect.getMetadata(PIPES_METADATA, AuthController.prototype[route])).toBeUndefined();
      expect(Object.entries(args).filter(([, arg]) => arg.pipes.some((p) => p instanceof ZodValidationPipe))
        .map(([key]) => key.split(":")[0])).toEqual([String(RouteParamtypes.BODY)]);
    },
  );

  it("đăng nhập đúng đặt lại số lần sai theo IP, giữ đếm theo email (chặn dò từ nhiều IP)", async () => {
    const input = { email: "a@x.vn", password: "dung-mat-khau" };
    const ip = "3.3.3.3";
    try {
      await expect(auth.login({ ...input, password: "sai" }, ip)).rejects.toMatchObject({ status: 401 });
      await expect(auth.login(input, ip)).resolves.toHaveProperty("accessToken");
      expect(counters.get(`auth:login:fail:${input.email}:${ip}`)).toBeUndefined();
      expect(counters.get(`auth:login:email:${input.email}`)).toBeDefined();
    } finally {
      counters.clear();
    }
  });

  it("kiểm tra bảo trì trước khi xử lý đăng nhập hoặc đăng ký", async () => {
    assertLoginAllowed.mockRejectedValueOnce(
      new ServiceUnavailableException("Bảo trì"),
    );
    await expect(
      auth.login({ email: "a@x.vn", password: "sai" }),
    ).rejects.toMatchObject({ status: 503 });
    assertLoginAllowed.mockRejectedValueOnce(
      new ServiceUnavailableException("Bảo trì"),
    );
    await expect(
      auth.register({
        email: "a@x.vn",
        password: "dung-mat-khau",
        displayName: "Bà Tư",
      }),
    ).rejects.toMatchObject({ status: 503 });
  });
  it("sai mật khẩu thì không lộ tài khoản bị khóa; đúng mật khẩu mới nói rõ cấm hay tạm khóa", async () => {
    await expect(
      auth.login({ email: "ban@x.vn", password: "sai" }),
    ).rejects.toThrow(/Email hoặc mật khẩu không chính xác/);
    await expect(
      auth.login({ email: "ban@x.vn", password: "dung-mat-khau" }),
    ).rejects.toThrow(/bị cấm/);
    await expect(
      auth.login({ email: "tam@x.vn", password: "dung-mat-khau" }),
    ).rejects.toThrow(/tạm khóa/);
  });

  it("sai mật khẩu quá ngưỡng thì 429, kể cả lần sau nhập đúng; IP khác vẫn đăng nhập được", async () => {
    for (let i = 0; i < PLAYER_LOGIN_MAX_FAILS; i++)
      await expect(auth.login({ email: "do@x.vn", password: "sai" }, "1.1.1.1")).rejects.toMatchObject({ status: 401 });
    await expect(auth.login({ email: "do@x.vn", password: "dung-mat-khau" }, "1.1.1.1")).rejects.toMatchObject({ status: 429 });
    await expect(auth.login({ email: "do@x.vn", password: "sai" }, "2.2.2.2")).rejects.toMatchObject({ status: 401 });
  });

  it("kiểm tra tên nhân vật: sai luật nêu lý do, trùng không phân biệt hoa thường, còn trống thì available", async () => {
    expect(await auth.displayNameAvailable(" a ")).toEqual({
      available: false,
      reason: "Tên nhân vật cần ít nhất 3 ký tự",
    });
    expect(await auth.displayNameAvailable("BÀ TƯ")).toEqual({
      available: false,
      reason: "Tên này đã có người dùng",
    });
    expect(await auth.displayNameAvailable("Ông Năm")).toEqual({
      available: true,
    });
  });

  it("đăng nhập: refresh token chỉ vào cookie httpOnly, không nằm trong body (ADR-043)", async () => {
    const cookies: Record<string, { value: string; opts: any }> = {};
    const res = {
      cookie: (k: string, value: string, opts: any) =>
        (cookies[k] = { value, opts }),
    } as any;
    const fake = {
      login: async () => ({
        accessToken: "a",
        refreshToken: "r",
        expiresIn: 900,
      }),
    } as any;
    const body = await new AuthController(fake).login(
      { email: "a@x.vn", password: "x" },
      res,
      "1.2.3.4",
    );
    expect(body).toEqual({ accessToken: "a", expiresIn: 900 });
    expect(cookies["avoria_rt"]).toMatchObject({
      value: "r",
      opts: { httpOnly: true, sameSite: "strict", path: "/v1/auth" },
    });
  });

  it("refresh không có cookie thì 401", async () => {
    await expect(
      new AuthController({} as any).refresh({ cookies: {} } as any, {} as any),
    ).rejects.toThrow(/Phiên đăng nhập đã hết/);
  });

  it("lỗi Redis khi khôi phục phiên được giữ là lỗi hạ tầng", async () => {
    const { refreshToken } = await auth.login({
      email: "a@x.vn",
      password: "dung-mat-khau",
    });
    const outage = new ServiceUnavailableException("Redis không phản hồi");
    validateRefreshToken.mockRejectedValueOnce(outage);
    await expect(auth.refreshToken(refreshToken)).rejects.toBe(outage);
    await expect(auth.refreshToken("invalid")).rejects.toMatchObject({
      status: 401,
    });
  });
});
