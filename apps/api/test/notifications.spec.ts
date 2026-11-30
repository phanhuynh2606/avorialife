import "reflect-metadata";
import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { RequestMethod } from "@nestjs/common";
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from "@nestjs/common/constants";
import {
  NotificationRoutes,
  type NotificationPreferencesInput,
} from "@avoria/contracts";
import { getDatabaseClient } from "@avoria/database";
import { describe, expect, it, vi } from "vitest";
import { settleBuildJobs } from "../src/common/build-jobs";
import { JwtAuthGuard } from "../src/modules/auth/guards/jwt-auth.guard";
import { NotificationsController } from "../src/modules/notifications/notifications.controller";
import { NotificationsService } from "../src/modules/notifications/notifications.service";

const endpoint = "https://fcm.googleapis.com/fcm/send/test";
const keys = {
  p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
  auth: randomBytes(16).toString("base64url"),
};
const prefs: NotificationPreferencesInput = {
  cropsReady: true,
  buildDone: true,
  eventStart: true,
  dogHungry: true,
  quietHoursEnabled: true,
};

function validateBody(handler: keyof NotificationsController, body: unknown) {
  const args: Record<
    string,
    {
      pipes: Array<{
        transform: (value: unknown, metadata: object) => unknown;
      }>;
    }
  > = Reflect.getMetadata(
    ROUTE_ARGS_METADATA,
    NotificationsController,
    handler,
  );
  const pipe = Object.values(args).flatMap((arg) => arg.pipes)[0]!;
  return pipe.transform(body, { type: "body" });
}

describe("routes notifications", () => {
  it("gắn JWT guard và đăng ký đủ sáu endpoint v1", () => {
    expect(Reflect.getMetadata(PATH_METADATA, NotificationsController)).toBe(
      NotificationRoutes.BASE,
    );
    expect(
      Reflect.getMetadata(GUARDS_METADATA, NotificationsController),
    ).toContain(JwtAuthGuard);
    const routes = [
      ["getPreferences", RequestMethod.GET, "preferences"],
      ["setPreferences", RequestMethod.PUT, "preferences"],
      ["subscribe", RequestMethod.POST, "push/subscribe"],
      ["unsubscribe", RequestMethod.DELETE, "push/subscribe"],
      ["feed", RequestMethod.GET, "feed"],
      ["markRead", RequestMethod.POST, "read"],
    ] as const;
    for (const [name, method, path] of routes) {
      const handler = NotificationsController.prototype[name];
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(method);
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
    }
  });

  it("đưa playerId từ JWT vào service cho mọi route", () => {
    const spy = vi.fn();
    const service = {
      getPreferences: spy,
      setPreferences: spy,
      subscribe: spy,
      unsubscribe: spy,
      feed: spy,
      markRead: spy,
    } as unknown as NotificationsService;
    const controller = new NotificationsController(service);
    const user = {
      playerId: "signed-player",
      sub: "account",
      username: "test",
    };
    const payload = { endpoint, keys };
    const read = { ids: [randomUUID()] };
    controller.getPreferences(user);
    controller.setPreferences(user, prefs);
    controller.subscribe(user, payload);
    controller.unsubscribe(user, { endpoint });
    controller.feed(user);
    controller.markRead(user, read);
    expect(spy.mock.calls).toEqual([
      [user.playerId],
      [user.playerId, prefs],
      [user.playerId, payload],
      [user.playerId, endpoint],
      [user.playerId],
      [user.playerId, read],
    ]);
  });

  it("đi qua Zod pipe của controller và từ chối payload không hợp lệ", () => {
    expect(validateBody("setPreferences", prefs)).toEqual(prefs);
    expect(validateBody("subscribe", { endpoint, keys })).toEqual({
      endpoint,
      keys,
    });
    expect(validateBody("unsubscribe", { endpoint })).toEqual({ endpoint });
    expect(validateBody("markRead", { ids: [randomUUID()] })).toHaveProperty(
      "ids",
    );
    expect(() =>
      validateBody("setPreferences", { ...prefs, dogHungry: "false" }),
    ).toThrow();
    expect(() =>
      validateBody("subscribe", {
        endpoint: endpoint.replace("https:", "http:"),
        keys,
      }),
    ).toThrow();
    expect(() =>
      validateBody("subscribe", { endpoint: "https://127.0.0.1/secret", keys }),
    ).toThrow();
    expect(() =>
      validateBody("subscribe", { endpoint, keys: { ...keys, auth: "bad" } }),
    ).toThrow();
    expect(() =>
      validateBody("unsubscribe", { endpoint, playerId: randomUUID() }),
    ).toThrow();
    expect(() => validateBody("markRead", { ids: ["invalid"] })).toThrow();
  });
});

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "notifications API trên PostgreSQL",
  () => {
    const db = getDatabaseClient();
    const service = new NotificationsService(db);
    async function player() {
      const id = randomUUID();
      return db.account.create({
        data: {
          email: `${id}@notif.test`,
          passwordHash: "test",
          player: { create: { username: id, displayName: id } },
        },
        include: { player: true },
      });
    }

    it("ghi một thông báo in-app khi API chốt công trình trước worker", async () => {
      const account = await player();
      const playerId = account.player!.id;
      try {
        const now = new Date();
        await db.home.create({ data: { playerId } });
        const job = await db.buildJob.create({
          data: { playerId, target: "HOUSE", toLevel: 2, finishAt: now },
        });
        await Promise.all(
          [1, 2].map(() =>
            db.$transaction((tx) => settleBuildJobs(tx, playerId, now)),
          ),
        );
        expect(
          await db.buildJob.findUnique({ where: { id: job.id } }),
        ).toMatchObject({ completedAt: now });
        expect(await db.home.findUnique({ where: { playerId } })).toMatchObject(
          { houseLevel: 2 },
        );
        expect(await service.feed(playerId)).toMatchObject({
          unreadCount: 1,
          items: [{ kind: "BUILD_DONE", title: "Xây xong rồi!" }],
        });
        await service.setPreferences(playerId, { ...prefs, buildDone: false });
        await db.buildJob.create({
          data: { playerId, target: "HOUSE", toLevel: 3, finishAt: now },
        });
        await db.$transaction((tx) => settleBuildJobs(tx, playerId, now));
        expect(await db.home.findUnique({ where: { playerId } })).toMatchObject(
          { houseLevel: 3 },
        );
        expect(await service.feed(playerId)).toMatchObject({ unreadCount: 1 });
      } finally {
        await db.account.delete({ where: { id: account.id } });
      }
    });

    it("lưu preferences, subscription và read marker theo quyền sở hữu", async () => {
      const [account, otherAccount] = await Promise.all([player(), player()]);
      const id = account!.player!.id;
      const other = otherAccount!.player!.id;
      const browser = { endpoint: `${endpoint}/${id}`, keys };
      const entries = ["IN_APP", "WEB_PUSH"] as const;
      try {
        vi.stubEnv("VAPID_PUBLIC_KEY", undefined);
        expect(await service.getPreferences(id)).toEqual({
          ...prefs,
          vapidPublicKey: null,
        });
        vi.stubEnv("VAPID_PUBLIC_KEY", "test-public");
        expect(
          await service.setPreferences(id, { ...prefs, cropsReady: false }),
        ).toMatchObject({
          cropsReady: false,
          vapidPublicKey: "test-public",
        });

        await Promise.all([
          service.subscribe(id, browser),
          service.subscribe(id, browser),
        ]);
        await expect(
          service.subscribe(other, {
            ...browser,
            keys: { ...keys, auth: randomBytes(16).toString("base64url") },
          }),
        ).rejects.toMatchObject({ status: 409 });
        await expect(
          service.subscribe(id, {
            ...browser,
            keys: { ...keys, p256dh: "B" + "A".repeat(86) },
          }),
        ).rejects.toMatchObject({ status: 400 });
        await service.unsubscribe(other, browser.endpoint);
        expect(
          await db.pushSubscription.findUnique({
            where: { endpoint: browser.endpoint },
          }),
        ).toMatchObject({ playerId: id });
        await service.unsubscribe(id, browser.endpoint);
        expect(
          await db.pushSubscription.findUnique({
            where: { endpoint: browser.endpoint },
          }),
        ).toBeNull();

        const logs = await Promise.all(
          entries.map((channel) =>
            db.notificationLog.create({
              data: {
                playerId: id,
                kind: "BUILD_DONE",
                channel,
                dedupeKey: randomUUID(),
                title: "Test",
                body: "Test",
              },
            }),
          ),
        );
        const [inApp, push] = logs;
        const read = { ids: [inApp!.id, push!.id] };
        expect(await service.feed(id)).toMatchObject({
          unreadCount: 1,
          items: [{ id: inApp!.id, readAt: null }],
        });
        expect(await service.markRead(other, read)).toEqual({ markedCount: 0 });
        expect(await service.markRead(id, read)).toEqual({ markedCount: 1 });
        expect(await service.markRead(id, read)).toEqual({ markedCount: 0 });
        expect(await service.feed(id)).toMatchObject({ unreadCount: 0 });
        expect(
          await db.notificationLog.findUnique({ where: { id: push!.id } }),
        ).toMatchObject({ readAt: null });
      } finally {
        vi.unstubAllEnvs();
        await db.account.deleteMany({
          where: { id: { in: [account!.id, otherAccount!.id] } },
        });
      }
    });
  },
);
