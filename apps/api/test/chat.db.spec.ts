import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { JwtService } from "@nestjs/jwt";
import { getDatabaseClient } from "@avoria/database";
import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";
import { AdminService } from "../src/modules/admin/admin.service";
import { ModerationService } from "../src/modules/admin/moderation.service";
import { ChatService } from "../src/modules/chat/chat.service";

// Test concurrency & retention trên PostgreSQL thật (R1, R5). Chạy: RUN_DB_TESTS=1 DATABASE_URL=... pnpm vitest run apps/api/test/chat.db.spec.ts
const RUN = !!process.env["RUN_DB_TESTS"];

describe.skipIf(!RUN)(
  "Chat & Moderation DB concurrency (PostgreSQL thật)",
  () => {
    const db = getDatabaseClient();
    const cfg = testConfigReader(DEFAULT_GAMEPLAY_CONFIG);
    const tag = `chatdb_${Date.now()}`;
    const adminUser = {
      sub: "",
      email: `${tag}_admin@t.dev`,
      role: "OWNER" as const,
      typ: "admin" as const,
    };

    let targetId = "";
    const reporterIds: string[] = [];
    const accountIds: string[] = [];

    beforeAll(async () => {
      const admin = await db.adminUser.create({
        data: {
          email: adminUser.email,
          passwordHash: "x",
          totpSecret: "x",
          role: "OWNER",
        },
      });
      adminUser.sub = admin.id;

      for (const suffix of ["target", "r1", "r2", "r3", "r4", "r5"]) {
        const acc = await db.account.create({
          data: { email: `${tag}_${suffix}@t.dev`, passwordHash: "x" },
        });
        accountIds.push(acc.id);
        const pl = await db.player.create({
          data: {
            accountId: acc.id,
            username: `${tag}_${suffix}`,
            displayName: `${tag}_${suffix}`,
          },
        });
        if (suffix === "target") targetId = pl.id;
        else reporterIds.push(pl.id);
      }
    });

    afterAll(async () => {
      await db.auditLog.deleteMany({ where: { actorId: adminUser.sub } });
      await db.account.deleteMany({ where: { id: { in: accountIds } } });
      if (adminUser.sub) {
        await db.adminUser.deleteMany({ where: { id: adminUser.sub } });
      }
    });

    it("3 reporter đồng thời đạt ngưỡng auto-mute; duplicate đồng thời chỉ tạo 1 report", async () => {
      const log = await db.chatLog.create({
        data: {
          zoneId: "z1_xom_cho",
          channel: "zone",
          playerId: targetId,
          username: `${tag}_target`,
          message: "tin nhắn thử concurrency",
        },
      });
      const mod = new ModerationService();
      const chatSvc = new ChatService(db, cfg as any, mod);
      const now = new Date();

      // r1 gửi 2 report trùng đồng thời cho cùng chatLogId -> 1 thành công, 1 409
      const dupRes = await Promise.allSettled([
        chatSvc.createReport(
          reporterIds[0]!,
          { targetId, chatLogId: log.id, reason: "trùng 1" },
          now,
        ),
        chatSvc.createReport(
          reporterIds[0]!,
          { targetId, chatLogId: log.id, reason: "trùng 2" },
          now,
        ),
      ]);
      expect(dupRes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(dupRes.filter((r) => r.status === "rejected")).toHaveLength(1);

      // r2 và r3 gửi đồng thời -> chạm ngưỡng 3 người khác nhau, chỉ tạo 1 AUTO_MUTE
      const concRes = await Promise.all([
        chatSvc.createReport(
          reporterIds[1]!,
          { targetId, chatLogId: log.id, reason: "báo 2" },
          now,
        ),
        chatSvc.createReport(
          reporterIds[2]!,
          { targetId, chatLogId: log.id, reason: "báo 3" },
          now,
        ),
      ]);
      expect(concRes.filter((r) => r.autoMuted)).toHaveLength(1);

      const target = await db.player.findUniqueOrThrow({
        where: { id: targetId },
      });
      expect(target.chatMutedUntil).not.toBeNull();
      const autoMutes = await db.moderationAction.findMany({
        where: { playerId: targetId, kind: "AUTO_MUTE" },
      });
      expect(autoMutes).toHaveLength(1);
    });

    it("2 resolveReport đồng thời chỉ 1 thành công; xóa chat_logs 30d & chat_reports 180d không lỗi FK", async () => {
      const adminSvc = new AdminService(
        db,
        cfg as any,
        {} as any,
        new JwtService({}),
        undefined,
        new ModerationService(),
      );

      const oldLog = await db.chatLog.create({
        data: {
          zoneId: "z1_xom_cho",
          channel: "zone",
          playerId: targetId,
          username: `${tag}_target`,
          message: "tin cũ 40 ngày",
          createdAt: new Date(Date.now() - 40 * 86_400_000),
        },
      });

      const rep = await db.chatReport.create({
        data: {
          reporterId: reporterIds[3]!,
          targetId,
          chatLogId: oldLog.id,
          reason: "test resolve đồng thời",
          createdAt: new Date(Date.now() - 200 * 86_400_000),
        },
      });

      const [a, b] = await Promise.allSettled([
        adminSvc.resolveReport(adminUser, rep.id, {
          action: "MUTE",
          minutes: 1440,
          reason: "xử lý lần 1",
        }),
        adminSvc.resolveReport(adminUser, rep.id, {
          action: "DISMISS",
          reason: "xử lý lần 2",
        }),
      ]);
      expect([a.status, b.status].sort()).toEqual(["fulfilled", "rejected"]);

      const actions = await db.moderationAction.findMany({
        where: { reportId: rep.id },
      });
      expect(actions).toHaveLength(1);

      // Xóa chat_logs cũ (>30 ngày) -> chat_reports.chat_log_id về NULL, report còn nguyên
      await db.chatLog.delete({ where: { id: oldLog.id } });
      const repAfterLogDel = await db.chatReport.findUniqueOrThrow({
        where: { id: rep.id },
      });
      expect(repAfterLogDel.chatLogId).toBeNull();

      // Xóa chat_reports cũ (>180 ngày) -> moderation_actions.report_id về NULL, action còn nguyên
      await db.chatReport.delete({ where: { id: rep.id } });
      const actAfterRepDel = await db.moderationAction.findUniqueOrThrow({
        where: { id: actions[0]!.id },
      });
      expect(actAfterRepDel.reportId).toBeNull();
    });
  },
);
