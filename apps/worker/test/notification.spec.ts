import { randomUUID } from "node:crypto";
import { getDatabaseClient } from "@avoria/database";
import { describe, expect, it, vi } from "vitest";
import {
  claimNotification,
  isQuietHour,
  runNotificationScan,
} from "../src/notification.worker";

describe("giờ yên lặng theo Việt Nam", () => {
  it.each([
    ["2026-11-30T14:59:00Z", false],
    ["2026-11-30T15:00:00Z", true],
    ["2026-11-30T23:59:00Z", true],
    ["2026-12-01T00:00:00Z", false],
  ])("%s báo giờ yên lặng = %s", (utc, quiet) => {
    expect(isQuietHour(new Date(utc))).toBe(quiet);
  });
});

it("bỏ qua người chơi vừa xóa tài khoản thay vì làm hỏng cả lượt quét", async () => {
  const gone = Object.assign(new Error("fk"), { code: "P2003" });
  const db = { $transaction: vi.fn().mockRejectedValue(gone) };
  await expect(
    claimNotification(
      db as never,
      { playerId: "p", kind: "BUILD_DONE", dedupeKey: "build:x" } as never,
      new Date(),
      true,
    ),
  ).resolves.toEqual([]);
  db.$transaction.mockRejectedValue(new Error("db down"));
  await expect(
    claimNotification(db as never, { playerId: "p", kind: "BUILD_DONE", dedupeKey: "k" } as never, new Date(), true),
  ).rejects.toThrow("db down");
});

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "notification scan trên PostgreSQL",
  () => {
    const db = getDatabaseClient();

    async function makePlayer(lastActiveAt: Date) {
      const id = randomUUID();
      return db.account.create({
        data: {
          email: `${id}@notif.test`,
          passwordHash: "test",
          player: {
            create: {
              username: id,
              displayName: id,
              lastActiveAt,
              home: { create: {} },
            },
          },
        },
        include: { player: { include: { home: true } } },
      });
    }

    async function subscribe(playerId: string) {
      await db.pushSubscription.create({
        data: {
          playerId,
          endpoint: `https://fcm.googleapis.com/fcm/send/${playerId}`,
          p256dh: "test",
          auth: "test",
        },
      });
    }

    it("gộp cây, giữ max due, chống trùng, giới hạn 3 Web Push/ngày VN và chỉ đọc gameplay", async () => {
      const now = new Date("2026-11-30T03:00:00Z");
      const account = await makePlayer(now);
      const player = account.player!;
      const home = player.home!;
      const send = vi.fn(async () => {});
      try {
        await subscribe(player.id);
        const earliest = new Date(now.getTime() - 60_000);
        await db.farmPlot.createMany({
          data: [
            {
              homeId: home.id,
              plotIndex: 0,
              cropKey: "seed_carrot",
              status: "GROWING",
              plantedAt: new Date(now.getTime() - 900_000),
              harvestDueAt: earliest,
            },
            {
              homeId: home.id,
              plotIndex: 1,
              cropKey: "seed_wheat",
              status: "GROWING",
              plantedAt: new Date(now.getTime() - 90_000),
              harvestDueAt: now,
            },
          ],
        });
        const build = await db.buildJob.create({
          data: {
            playerId: player.id,
            target: "HOUSE",
            toLevel: 2,
            finishAt: now,
          },
        });
        const dog = await db.pet.create({
          data: { ownerId: player.id, species: "shiba", name: "Cậu Vàng", role: "guard", fedUntil: now },
        });
        const plots = await db.farmPlot.findMany({
          where: { homeId: home.id },
          orderBy: { plotIndex: "asc" },
        });
        const firstBatch = `crop:${player.id}:${now.toISOString()}`;

        await Promise.all([
          runNotificationScan(db, send, now),
          runNotificationScan(db, send, now),
        ]);
        expect(send.mock.calls).toHaveLength(3);
        const first = await db.notificationLog.findUniqueOrThrow({
          where: { dedupeKey: firstBatch },
        });
        expect(first.body).toContain("Cà Rốt");
        expect(
          await db.farmPlot.findMany({
            where: { homeId: home.id },
            orderBy: { plotIndex: "asc" },
          }),
        ).toEqual(plots);
        expect(
          await db.buildJob.findUnique({ where: { id: build.id } }),
        ).toEqual(build);
        expect(
          await db.pet.findUnique({ where: { id: dog.id } }),
        ).toEqual(dog);

        await db.farmPlot.deleteMany({
          where: { homeId: home.id, plotIndex: 1 },
        });
        await runNotificationScan(db, send, now);
        expect(send).toHaveBeenCalledTimes(3);

        for (let i = 1; i <= 3; i++) {
          const due = new Date(now.getTime() + i * 60_000);
          await db.farmPlot.create({
            data: {
              homeId: home.id,
              plotIndex: i,
              status: "GROWING",
              harvestDueAt: due,
            },
          });
          await runNotificationScan(db, send, due);
        }
        expect(
          await db.notificationLog.count({
            where: {
              playerId: player.id,
              kind: "CROP_READY",
              channel: "IN_APP",
            },
          }),
        ).toBe(4);
        expect(
          await db.notificationLog.count({
            where: {
              playerId: player.id,
              kind: "CROP_READY",
              channel: "WEB_PUSH",
            },
          }),
        ).toBe(3);

        // 00:00 VN sang ngày mới. Tắt giờ yên lặng để kiểm riêng việc reset cap.
        const nextDay = new Date("2026-11-30T17:00:00Z");
        await db.notificationPreference.create({
          data: { playerId: player.id, quietHoursEnabled: false },
        });
        await db.farmPlot.create({
          data: {
            homeId: home.id,
            plotIndex: 4,
            status: "GROWING",
            harvestDueAt: nextDay,
          },
        });
        await runNotificationScan(db, send, nextDay);
        expect(
          await db.notificationLog.count({
            where: {
              playerId: player.id,
              kind: "CROP_READY",
              channel: "WEB_PUSH",
            },
          }),
        ).toBe(4);
      } finally {
        await db.account.delete({ where: { id: account.id } });
      }
    });

    it("kiểm cap khi các batch khác nhau chạy song song và vào DB không theo thứ tự thời gian", async () => {
      const now = new Date("2026-11-30T03:00:00Z");
      const account = await makePlayer(now);
      const playerId = account.player!.id;
      try {
        await subscribe(playerId);
        const claim = (index: number) =>
          claimNotification(
            db,
            {
              playerId,
              dedupeKey: `crop:${playerId}:race:${index}`,
              kind: "CROP_READY",
              title: "Cây chín",
              body: "Ghé vườn",
            },
            new Date(now.getTime() - index * 60_000),
            true,
          );
        await claim(0);
        await claim(1);
        const attempts = await Promise.all([claim(2), claim(3)]);
        expect(attempts.flat()).toHaveLength(1);
        expect(
          await db.notificationLog.count({
            where: { playerId, channel: "WEB_PUSH" },
          }),
        ).toBe(3);
      } finally {
        await db.account.delete({ where: { id: account.id } });
      }
    });

    it("gửi in-app sự kiện cho player active trong giờ yên lặng, giữ nguyên lịch", async () => {
      const now = new Date("2026-11-30T15:00:00Z");
      const accounts = await Promise.all([
        makePlayer(now),
        makePlayer(new Date("2026-10-01T00:00:00Z")),
      ]);
      const active = accounts[0]!.player!.id;
      const inactive = accounts[1]!.player!.id;
      const schedule = await db.eventSchedule.create({
        data: {
          eventCode: "notif_test",
          status: "LIVE",
          startsAt: now,
          endsAt: new Date(now.getTime() + 60_000),
          claimEndsAt: new Date(now.getTime() + 120_000),
          enabledComponents: {},
          communityGoalTargets: {},
        },
      });
      const send = vi.fn(async () => {});
      try {
        await subscribe(active);
        await runNotificationScan(db, send, now);
        expect(send).not.toHaveBeenCalled();
        expect(
          await db.notificationLog.findUnique({
            where: { dedupeKey: `event:${schedule.id}:${active}` },
          }),
        ).toMatchObject({ channel: "IN_APP", kind: "EVENT_START" });
        expect(
          await db.notificationLog.findUnique({
            where: { dedupeKey: `event:${schedule.id}:${inactive}` },
          }),
        ).toBeNull();
        expect(
          await db.eventSchedule.findUnique({ where: { id: schedule.id } }),
        ).toEqual(schedule);
      } finally {
        await db.eventSchedule.delete({ where: { id: schedule.id } });
        await db.account.deleteMany({
          where: { id: { in: accounts.map(({ id }) => id) } },
        });
      }
    });
  },
);
