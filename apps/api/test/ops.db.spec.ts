import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  OPS_CACHE_KEY,
  OPS_EVENT_STATUS,
  OPS_MAINTENANCE_MODE,
} from "@avoria/contracts";
import { getDatabaseClient } from "@avoria/database";
import { EVENT_DEFINITIONS } from "@avoria/game-config";
import {
  AdminEventSchedulesService,
  EventCreateSchema,
  EventEditSchema,
} from "../src/modules/admin/admin-event-schedules.service";
import { AdminOpsService } from "../src/modules/admin/admin-ops.service";
import type { AdminPayload } from "../src/modules/admin/admin-rbac";
import { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import { GameConfigService } from "../src/modules/game-config/game-config.service";
import { OpsStatusService } from "../src/modules/ops/ops-status.service";

const DAY_MS = 86_400_000;
const reason = "Kiểm tra vận hành";
const enabledComponents = {
  quests: true,
  shop: true,
  communityGoal: true,
  minigame: false,
  cityDecor: false,
  loginBonus: false,
};

describe.skipIf(!process.env.RUN_OPS_DB_TESTS)(
  "Ops on PostgreSQL and Redis",
  () => {
    const db = getDatabaseClient();
    const redis = new RedisTokenService();
    const inspector = new Redis(process.env.REDIS_URL!, { lazyConnect: true });
    const status = new OpsStatusService(db, redis);
    const config = new GameConfigService(db);
    const ops = new AdminOpsService(db, status, config);
    const events = new AdminEventSchedulesService(db);
    let admin: AdminPayload;

    beforeAll(async () => {
      const user = await db.adminUser.create({
        data: {
          email: `ops-${randomUUID()}@t.dev`,
          passwordHash: "x",
          totpSecret: "x",
        },
      });
      admin = {
        sub: user.id,
        email: user.email,
        role: user.role,
        typ: "admin",
      };
    });

    afterAll(async () => {
      if (admin) {
        await db.auditLog.deleteMany({ where: { actorId: admin.sub } });
        await db.eventSchedule.deleteMany({ where: { createdBy: admin.sub } });
        await db.announcement.deleteMany({ where: { createdBy: admin.sub } });
        await db.maintenanceWindow.deleteMany({
          where: { createdBy: admin.sub },
        });
        await db.mailBroadcast.deleteMany({ where: { createdBy: admin.sub } });
        await db.configVersion.deleteMany({ where: { createdBy: admin.sub } });
        await db.adminUser.delete({ where: { id: admin.sub } });
        await status.invalidate();
      }
      inspector.disconnect();
      await redis.onModuleDestroy();
      await db.$disconnect();
    });

    function createEvent(
      startsAt: number,
      endsAt: number,
      claimEndsAt: number,
      eventCode = "khai_truong",
    ) {
      return events.create(
        admin,
        EventCreateSchema.parse({
          eventCode,
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
          claimEndsAt: new Date(claimEndsAt).toISOString(),
          communityGoalTargets: [10, 20, 30],
          enabledComponents,
          configOverride: null,
          reason,
        }),
      );
    }

    it("schedules one overlapping draft and writes before/after audit for the winner", async () => {
      const startsAt = Date.UTC(2041, 0, 1);
      const [a, b] = await Promise.all([
        createEvent(startsAt, startsAt + DAY_MS, startsAt + 3 * DAY_MS),
        createEvent(
          startsAt + 3 * DAY_MS,
          startsAt + 4 * DAY_MS,
          startsAt + 5 * DAY_MS,
        ),
      ]);
      await expect(events.schedule(admin, a.id, reason, new Date(0))).rejects.toThrow("Bản nháp đã thay đổi");
      const results = await Promise.allSettled([
        events.schedule(admin, a.id, reason, a.updatedAt),
        events.schedule(admin, b.id, reason, b.updatedAt),
      ]);
      expect(
        results.filter((result) => result.status === "fulfilled"),
      ).toHaveLength(1);
      expect(results.filter((result) => result.status === "rejected")).toEqual([
        expect.objectContaining({
          reason: expect.objectContaining({ status: 409 }),
        }),
      ]);
      const audits = await db.auditLog.findMany({
        where: { actorId: admin.sub, action: "ops.event.schedule" },
      });
      expect(audits).toEqual([
        expect.objectContaining({
          targetId: expect.stringMatching(new RegExp(`^(${a.id}|${b.id})$`)),
          reason,
          before: expect.objectContaining({ status: OPS_EVENT_STATUS.DRAFT }),
          after: expect.objectContaining({
            status: OPS_EVENT_STATUS.SCHEDULED,
          }),
        }),
      ]);
    });

    it("freezes LIVE fields, accepts a 7-day extension and prevents late shortening", async () => {
      const now = Date.now();
      const endsAt = now + 23 * 3_600_000;
      const code = `ops_${admin.sub.replaceAll("-", "")}`;
      const opening = EVENT_DEFINITIONS.khai_truong;
      await db.configVersion.create({
        data: {
          domain: "events",
          version: 1_000_000_000,
          status: "ARCHIVED",
          createdBy: admin.sub,
          publishedAt: new Date(now - DAY_MS),
          payload: {
            ...EVENT_DEFINITIONS,
            [code]: { ...opening, currency: { ...opening.currency, code } },
          },
        },
      });
      const row = await createEvent(
        now - 60_000,
        endsAt,
        now + 20 * DAY_MS,
        code,
      );
      await db.eventSchedule.update({
        where: { id: row.id },
        data: { status: OPS_EVENT_STATUS.LIVE },
      });
      const editDate = (field: "startsAt" | "endsAt", value: number) =>
        events.edit(
          admin,
          row.id,
          EventEditSchema.parse({
            reason,
            [field]: new Date(value).toISOString(),
          }),
        );
      await expect(editDate("startsAt", now)).rejects.toMatchObject({
        status: 409,
      });
      await expect(
        events.edit(
          admin,
          row.id,
          EventEditSchema.parse({
            reason,
            eventCode: "khai_truong",
          }),
        ),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        events.edit(
          admin,
          row.id,
          EventEditSchema.parse({
            reason,
            communityGoalTargets: [20, 30, 40],
          }),
        ),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        events.edit(
          admin,
          row.id,
          EventEditSchema.parse({
            reason,
            configOverride: { name: "Mới" },
          }),
        ),
      ).rejects.toMatchObject({ status: 409 });
      await expect(editDate("endsAt", endsAt - 1000)).rejects.toMatchObject({
        status: 400,
      });
      await expect(
        editDate("endsAt", endsAt + 7 * DAY_MS + 1),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        editDate("endsAt", endsAt + 7 * DAY_MS),
      ).resolves.toMatchObject({
        endsAt: new Date(endsAt + 7 * DAY_MS),
      });
      const after = await events.toggle(admin, row.id, reason, {
        ...enabledComponents,
        shop: false,
      });
      expect(after.enabledComponents).toMatchObject({ shop: false });
    });

    it("caches for 60s, invalidates on writes, honors time boundaries and falls back to DB", async () => {
      const key = OPS_CACHE_KEY.STATUS;
      await status.invalidate();
      const now = Date.now();
      const startsAt = new Date(now + 30_000).toISOString();
      const endsAt = new Date(now + 120_000).toISOString();
      await status.get(new Date(now));
      expect(await inspector.ttl(key)).toBeGreaterThanOrEqual(59);
      expect(await inspector.ttl(key)).toBeLessThanOrEqual(60);

      const announcement = await ops.saveAnnouncement(admin, {
        title: "Thông báo test",
        body: "Nội dung test",
        reason,
        startsAt,
        endsAt,
        enabled: true,
      });

      expect(await inspector.exists(key)).toBe(0);
      const warning = await ops.createMaintenance(admin, {
        reason,
        startsAt: new Date(now - 5000).toISOString(),
        endsAt,
        mode: OPS_MAINTENANCE_MODE.WARN_ONLY,
        message: "Cảnh báo",
      });
      const blocking = await ops.createMaintenance(admin, {
        reason,
        startsAt,
        endsAt,
        mode: OPS_MAINTENANCE_MODE.BLOCK_LOGIN,
        message: "Đang bảo trì",
      });
      await expect(status.get(new Date(now))).resolves.toMatchObject({
        announcements: [],
        maintenance: { id: warning.id, active: true },
      });
      await expect(status.get(new Date(startsAt))).resolves.toMatchObject({
        announcements: [{ id: announcement.id }],
        maintenance: { id: blocking.id, active: true },
      });
      const fallback = vi
        .spyOn(redis, "get")
        .mockRejectedValue(new Error("Redis unavailable"));
      try {
        await ops.editMaintenance(admin, blocking.id, {
          reason,
          startsAt: new Date(now - 5000).toISOString(),
          endsAt,
          mode: OPS_MAINTENANCE_MODE.BLOCK_LOGIN,
          message: "Đang bảo trì",
        });
        await expect(status.assertLoginAllowed()).rejects.toMatchObject({
          status: 503,
        });
        await ops.cancelMaintenance(admin, blocking.id, reason);
        await expect(status.assertLoginAllowed()).resolves.toBeUndefined();
      } finally {
        fallback.mockRestore();
      }
      await ops.cancelMaintenance(admin, warning.id, reason);
      await status.invalidate();
      expect(await inspector.set(key, "inflight", "EX", 60)).toBe("OK");
      await status.invalidate();
      await redis.replaceCacheValue(key, "inflight", "stale", 60);
      expect(await inspector.get(key)).toBeNull();
    });

    it("rejects a reward requiring six inventory stacks before queuing or writing audit", async () => {
      const { data } = await config.get("inventory");
      await expect(
        ops.createBroadcast(admin, {
          title: "Thư thử nghiệm",
          body: "Nội dung",
          targetFilter: {},
          rewardXu: 0,
          rewardItems: [
            { code: "test_item", quantity: 5 * data.MAX_STACK + 1 },
          ],
          reason,
        }),
      ).rejects.toThrow(/5 ngăn/);
      expect(
        await db.auditLog.count({
          where: { actorId: admin.sub, action: "ops.broadcast.create" },
        }),
      ).toBe(0);
    });
  },
);
