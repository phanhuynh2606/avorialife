import { describe, expect, it, vi } from "vitest";
import { JwtService } from "@nestjs/jwt";
import type { Request, Response } from "express";
import {
  ChangePasswordRequestSchema,
  AdminResetPasswordRequestSchema,
} from "@avoria/contracts";
import {
  PLAYER_LOGIN_FAIL_WINDOW_SECONDS,
  PLAYER_LOGIN_MAX_FAILS,
} from "../src/common/constants";
import { AdminController } from "../src/modules/admin/admin.controller";
import { AdminService } from "../src/modules/admin/admin.service";
import { AuthController } from "../src/modules/auth/auth.controller";
import { AuthService } from "../src/modules/auth/auth.service";
import { BcryptPasswordHasher } from "../src/modules/auth/services/bcrypt-password.hasher";
import {
  JwtStrategy,
  sessionKey,
  type JwtPayload,
} from "../src/modules/auth/strategies/jwt.strategy";

const ACCOUNT_ID = "account";
const PLAYER_ID = "f606fd96-eb29-4898-b8f9-bc049aa92f61";
const EMAIL = "player@x.vn";
const OLD_PASSWORD = "mat-khau-cu";
const NEW_PASSWORD = "mat-khau-moi";
const FAIL_KEY = `auth:pw:fail:${ACCOUNT_ID}`;
const dto = { currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD };
const admin = {
  sub: "admin",
  email: "admin@x.vn",
  role: "OWNER",
  typ: "admin",
} as const;

async function setup() {
  const hasher = new BcryptPasswordHasher();
  const account = {
    id: ACCOUNT_ID,
    email: EMAIL,
    status: "ACTIVE",
    passwordHash: await hasher.hash(OLD_PASSWORD),
    player: { id: PLAYER_ID, username: "tu", currentXp: 0n },
  };
  const keys = new Map<string, string>();
  const refreshTokens = new Map<string, string>();
  const redis = {
    incr: vi.fn(async (key: string, _ttl: number) => {
      const count = Number(keys.get(key) ?? 0) + 1;
      keys.set(key, String(count));
      return count;
    }),
    get: async (key: string) => keys.get(key) ?? null,
    set: async (key: string, value: string) => (keys.set(key, value), true),
    del: async (key: string) => {
      keys.delete(key);
    },
    storeRefreshToken: async (id: string, token: string, sid: string) => {
      refreshTokens.set(id, token);
      keys.set(sessionKey(id), sid);
    },
    validateRefreshToken: async (id: string, token: string) =>
      refreshTokens.get(id) === token,
    revokeRefreshToken: async (id: string) => {
      refreshTokens.delete(id);
    },
    rotateRefreshToken: vi.fn(
      async (id: string, sid: string, previous: string, next: string) => {
        if (
          keys.get(sessionKey(id)) !== sid ||
          refreshTokens.get(id) !== previous
        )
          return false;
        refreshTokens.set(id, next);
        return true;
      },
    ),
  };
  const tx = {
    $queryRaw: vi.fn(async () => [
      { passwordHash: account.passwordHash, status: account.status },
    ]),
    account: {
      findUnique: async () => ({ ...account }),
      update: async ({ data }: { data: { passwordHash: string } }) => {
        account.passwordHash = data.passwordHash;
        return { id: account.id };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { passwordHash: string };
        data: { passwordHash: string };
      }) => {
        if (where.passwordHash !== account.passwordHash) return { count: 0 };
        account.passwordHash = data.passwordHash;
        return { count: 1 };
      },
    },
    player: { findUnique: async () => ({ accountId: account.id }) },
    auditLog: { create: vi.fn(async (_entry: { data: unknown }) => undefined) },
  };
  const db = {
    ...tx,
    $transaction: vi.fn(async (run: (client: typeof tx) => Promise<string>) =>
      run(tx),
    ),
  } as unknown as ConstructorParameters<typeof AuthService>[0];
  const jwt = new JwtService();
  const tokenService = redis as unknown as NonNullable<
    ConstructorParameters<typeof JwtStrategy>[0]
  >;
  const auth = new AuthService(
    db,
    jwt,
    {} as ConstructorParameters<typeof AuthService>[2],
    hasher,
    tokenService,
    { assertLoginAllowed: async () => undefined },
  );
  const adminService = new AdminService(
    db,
    {} as ConstructorParameters<typeof AdminService>[1],
    {} as ConstructorParameters<typeof AdminService>[2],
    jwt,
    tokenService,
    undefined,
    hasher,
  );
  return {
    auth,
    redis,
    account,
    adminService,
    strategy: new JwtStrategy(tokenService),
    login: (password = OLD_PASSWORD) => auth.login({ email: EMAIL, password }),
    decode: (token: string) => jwt.decode<JwtPayload>(token),
    audit: tx.auditLog.create,
    lockedCredentials: tx.$queryRaw,
  };
}

describe("Mật khẩu người chơi", () => {
  it("dùng cùng luật đăng ký và bắt nhập lý do đặt lại", () => {
    for (const newPassword of ["a".repeat(7), "a".repeat(129)]) {
      expect(
        ChangePasswordRequestSchema.safeParse({ ...dto, newPassword }).success,
      ).toBe(false);
    }
    expect(
      ChangePasswordRequestSchema.safeParse({ ...dto, currentPassword: "" })
        .success,
    ).toBe(false);
    expect(
      AdminResetPasswordRequestSchema.safeParse({ reason: "  ab " }).success,
    ).toBe(false);
    expect(
      AdminResetPasswordRequestSchema.safeParse({ reason: "a".repeat(501) })
        .success,
    ).toBe(false);
  });

  it("đổi mật khẩu, giữ phiên mới bằng cookie và từ chối mật khẩu lẫn token cũ", async () => {
    const { auth, redis, login, decode, strategy } = await setup();
    const old = await login();
    const payload = decode(old.accessToken);
    const controller = new AuthController(auth);
    const cookie = vi.fn();
    const result = await controller.changePassword(
      payload,
      dto,
      { cookie } as unknown as Response,
      "",
    );

    expect(result).not.toHaveProperty("refreshToken");
    expect(cookie).toHaveBeenCalledWith(
      "avoria_rt",
      expect.any(String),
      expect.objectContaining({
        httpOnly: true,
        sameSite: "strict",
        path: "/v1/auth",
      }),
    );
    expect(await redis.get(FAIL_KEY)).toBeNull();
    await expect(
      strategy.validate(null, decode(result.accessToken)),
    ).resolves.toMatchObject({ sub: ACCOUNT_ID });
    await expect(strategy.validate(null, payload)).rejects.toMatchObject({
      response: { code: "SESSION_REPLACED" },
    });
    await expect(auth.refreshToken(old.refreshToken)).rejects.toMatchObject({
      status: 401,
    });
    const freshRequest = {
      cookies: { avoria_rt: cookie.mock.calls[0]?.[1] },
    } as Request;
    await expect(
      controller.refresh(freshRequest, { cookie } as unknown as Response),
    ).resolves.toHaveProperty("accessToken");
    await expect(login(OLD_PASSWORD)).rejects.toMatchObject({ status: 401 });
    await expect(login(NEW_PASSWORD)).resolves.toHaveProperty("accessToken");
  });

  it("giới hạn theo tài khoản, kể cả khi đổi IP", async () => {
    const { auth, redis, login, decode } = await setup();
    const user = decode((await login()).accessToken);
    for (let i = 0; i < PLAYER_LOGIN_MAX_FAILS; i++) {
      await expect(
        auth.changePassword(
          user,
          { ...dto, currentPassword: "sai" },
          String(i),
        ),
      ).rejects.toMatchObject({
        status: 400,
        message: "Mật khẩu hiện tại không đúng",
      });
    }
    expect(redis.incr).toHaveBeenCalledWith(
      FAIL_KEY,
      PLAYER_LOGIN_FAIL_WINDOW_SECONDS,
    );
    await expect(auth.changePassword(user, dto, "khác")).rejects.toMatchObject({
      status: 429,
    });
  });

  it("từ chối mật khẩu mới trùng cũ", async () => {
    const { auth, login, decode } = await setup();
    await expect(
      auth.changePassword(
        decode((await login()).accessToken),
        {
          ...dto,
          newPassword: OLD_PASSWORD,
        },
        "",
      ),
    ).rejects.toMatchObject({
      status: 400,
      message: "Mật khẩu mới phải khác mật khẩu hiện tại",
    });
  });

  it("từ chối cấp phiên nếu mật khẩu đổi trong lúc yêu cầu đăng nhập đang chạy", async () => {
    const { login, redis, lockedCredentials } = await setup();
    lockedCredentials.mockResolvedValueOnce([
      { passwordHash: "hash mới", status: "ACTIVE" },
    ]);
    await expect(login()).rejects.toMatchObject({ status: 401 });
    expect(await redis.get(sessionKey(ACCOUNT_ID))).toBeNull();
  });

  it("Admin đặt lại mật khẩu, audit bỏ bí mật và thu hồi cả hai token cũ", async () => {
    const {
      auth,
      login,
      decode,
      strategy,
      redis,
      adminService,
      audit,
      account,
    } = await setup();
    const old = await login();
    const result = await new AdminController(adminService).resetPassword(
      admin,
      PLAYER_ID,
      { reason: "Phiếu hỗ trợ" },
    );
    expect(result).toEqual({
      tempPassword: expect.stringMatching(
        /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/,
      ),
      sessionsRevoked: true,
    });
    expect(audit).toHaveBeenCalledOnce();
    const entry = audit.mock.calls[0]?.[0].data;
    expect(entry).toEqual({
      actorType: "ADMIN",
      actorId: admin.sub,
      action: "players.reset_password",
      targetType: "player",
      targetId: PLAYER_ID,
      reason: "Phiếu hỗ trợ",
      before: undefined,
      after: undefined,
      correlationId: undefined,
    });
    expect(JSON.stringify(entry)).not.toContain(result.tempPassword);
    expect(JSON.stringify(entry)).not.toContain(account.passwordHash);
    expect(await redis.get(sessionKey(ACCOUNT_ID))).toBeNull();
    await expect(
      strategy.validate(null, decode(old.accessToken)),
    ).rejects.toMatchObject({ status: 401 });
    await expect(auth.refreshToken(old.refreshToken)).rejects.toMatchObject({
      status: 401,
    });
    await expect(login(OLD_PASSWORD)).rejects.toMatchObject({ status: 401 });
    await expect(login(result.tempPassword)).resolves.toHaveProperty(
      "accessToken",
    );
  });
});
