import "reflect-metadata";
import { GUARDS_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import {
  AnalyticsEventSchema,
  AdminAnalyticsQuerySchema,
} from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";
import { describe, expect, it, vi } from "vitest";
import { AdminAnalyticsController } from "../src/modules/admin/admin-analytics.controller";
import { AdminGuard, adminJwtSecret } from "../src/modules/admin/admin-rbac";
import {
  recordEvent,
  withAnalyticsTransaction,
} from "../src/modules/analytics/record-event";

const session = { name: "session_start", payload: {} } as const;

describe("analytics events", () => {
  it("accepts only allowlisted names and exact payloads", () => {
    expect(
      AnalyticsEventSchema.safeParse({
        name: "tutorial_step",
        payload: { n: 11 },
      }).success,
    ).toBe(true);
    expect(
      AnalyticsEventSchema.safeParse({
        name: "tutorial_step",
        payload: { n: 12 },
      }).success,
    ).toBe(false);
    expect(
      AnalyticsEventSchema.safeParse({
        name: "session_start",
        payload: { email: "private" },
      }).success,
    ).toBe(false);
    expect(
      AnalyticsEventSchema.safeParse({ name: "unknown", payload: {} }).success,
    ).toBe(false);
  });

  it("writes only after commit and ignores analytics database failures", async () => {
    const create = vi
      .fn()
      .mockRejectedValue(new Error("analytics unavailable"));
    const db = {
      $transaction: (run: (tx: object) => unknown) => run({}),
      analyticsEvent: { create },
    } as unknown as PrismaClient;
    await expect(
      withAnalyticsTransaction(db, async (tx) => {
        recordEvent(tx, "a", session);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(create).not.toHaveBeenCalled();

    await expect(
      withAnalyticsTransaction(db, async (tx) => {
        recordEvent(tx, "a", session);
        expect(create).not.toHaveBeenCalled();
        return "committed";
      }),
    ).resolves.toBe("committed");
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          playerId: "a",
          eventName: "session_start",
          payload: {},
        }),
      }),
    );
  });
});

describe("Admin analytics protection", () => {
  it("requires a live Admin OWNER role on the overview handler", async () => {
    const handler = AdminAnalyticsController.prototype.overview;
    expect(
      Reflect.getMetadata(PATH_METADATA, AdminAnalyticsController),
    ).toEqual(["admin/v1", "admin"]);
    expect(
      Reflect.getMetadata(GUARDS_METADATA, AdminAnalyticsController),
    ).toContain(AdminGuard);
    const jwt = new JwtService({});
    const sign = (sub: string, typ: string) =>
      jwt.signAsync({ sub, typ, role: "OWNER" }, { secret: adminJwtSecret() });
    const ctx = (token = "") =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ headers: { authorization: `Bearer ${token}` } }),
        }),
        getHandler: () => handler,
      }) as ExecutionContext;
    const prisma = {
      adminUser: {
        findUnique: async ({ where }: { where: { id: string } }) => ({
          role: where.id === "support" ? "SUPPORT" : "OWNER",
          disabled: where.id === "disabled",
        }),
      },
    } as unknown as PrismaClient;
    const guard = new AdminGuard(jwt, new Reflector(), prisma);
    await expect(guard.canActivate(ctx())).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      guard.canActivate(ctx(await sign("player", "player"))),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      guard.canActivate(ctx(await sign("disabled", "admin"))),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      guard.canActivate(ctx(await sign("support", "admin"))),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      guard.canActivate(ctx(await sign("owner", "admin"))),
    ).resolves.toBe(true);
  });

  it("bounds the report window and defaults to 30 days", () => {
    expect(AdminAnalyticsQuerySchema.parse({})).toEqual({ days: 30 });
    expect(AdminAnalyticsQuerySchema.parse({ days: "7" })).toEqual({ days: 7 });
    for (const days of ["0", "-1", "1.5", "91", "garbage", ["7", "30"]])
      expect(AdminAnalyticsQuerySchema.safeParse({ days }).success).toBe(false);
  });
});
