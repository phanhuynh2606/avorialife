import { describe, it, expect } from "vitest";
import { JwtService } from "@nestjs/jwt";
import { AuthService } from "../src/modules/auth/auth.service";
import { AuthController } from "../src/modules/auth/auth.controller";

// Giả lập 1 tài khoản: mật khẩu đúng là "dung-mat-khau"
const accounts: Record<string, { status: string }> = {
  "a@x.vn": { status: "ACTIVE" },
  "ban@x.vn": { status: "BANNED" },
  "tam@x.vn": { status: "SUSPENDED" },
};
const prisma = {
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
    findUnique: async ({ where }: any) =>
      where.username === "batu" ? { id: "p" } : null,
  },
} as any;
const hasher = { compare: async (p: string) => p === "dung-mat-khau" } as any;
const redis = { storeRefreshToken: async () => {} } as any;
const auth = new AuthService(
  prisma,
  new JwtService({}),
  {} as any,
  hasher,
  redis,
);

describe("Đăng nhập & tên đăng nhập", () => {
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

  it("kiểm tra tên: sai luật nêu lý do, trùng không phân biệt hoa thường, còn trống thì available", async () => {
    expect(await auth.usernameAvailable("ab")).toEqual({
      available: false,
      reason: "Tên đăng nhập cần ít nhất 3 ký tự",
    });
    expect((await auth.usernameAvailable("npc_ba")).available).toBe(false);
    expect(await auth.usernameAvailable("BaTu")).toEqual({
      available: false,
      reason: "Tên này đã có người dùng",
    });
    expect(await auth.usernameAvailable("tu_moi")).toEqual({ available: true });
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
});
