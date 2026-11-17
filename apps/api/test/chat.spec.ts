import { describe, it, expect, vi } from "vitest";
import { JwtService } from "@nestjs/jwt";
import { Reflector } from "@nestjs/core";
import {
  AdminModerateRequestSchema,
  AdminResolveReportSchema,
} from "@avoria/contracts";
import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";
import { AdminService } from "../src/modules/admin/admin.service";
import { AdminGuard, adminJwtSecret } from "../src/modules/admin/admin-rbac";
import {
  BANNED_WORDS_CACHE_KEY,
  BANNED_WORDS_CHANNEL,
  MODERATION_EVENTS_CHANNEL,
  ModerationService,
} from "../src/modules/admin/moderation.service";
import { ChatService } from "../src/modules/chat/chat.service";

const cfg = testConfigReader(DEFAULT_GAMEPLAY_CONFIG);
const adminUser = {
  sub: "admin_1",
  email: "mod@avoria.dev",
  role: "OWNER" as const,
  typ: "admin" as const,
};

function makeFakeStore() {
  const players = new Map<
    string,
    {
      id: string;
      accountId: string;
      username: string;
      displayName: string;
      chatMutedUntil: Date | null;
      account: { id: string; status: "ACTIVE" | "BANNED" | "SUSPENDED" };
    }
  >();
  players.set("p_target", {
    id: "p_target",
    accountId: "acc_target",
    username: "target",
    displayName: "Target",
    chatMutedUntil: null,
    account: { id: "acc_target", status: "ACTIVE" },
  });
  const logs = new Map<string, any>();
  const reports: any[] = [];
  const actions: any[] = [];
  const audits: any[] = [];
  const bannedWords: any[] = [];

  const redisStore = new Map<string, string>();
  const published: { ch: string; msg: string }[] = [];
  const redis: any = {
    get: vi.fn(async (k: string) => redisStore.get(k) ?? null),
    set: vi.fn(async (k: string, v: string) => {
      redisStore.set(k, v);
      return true;
    }),
    del: vi.fn(async (k: string) => void redisStore.delete(k)),
    revokeRefreshToken: vi.fn(async () => undefined),
    publish: vi.fn(async (ch: string, msg: string) => {
      published.push({ ch, msg });
      return 1;
    }),
  };

  const prisma: any = {
    $queryRaw: vi.fn(async () => [{ id: "p_target" }]),
    player: {
      findUnique: vi.fn(
        async ({ where }: any) => players.get(where.id) ?? null,
      ),
      update: vi.fn(async ({ where, data }: any) => {
        const p = players.get(where.id)!;
        Object.assign(p, data);
        return p;
      }),
    },
    account: {
      update: vi.fn(async ({ where, data }: any) => {
        for (const p of players.values()) {
          if (p.accountId === where.id) p.account.status = data.status;
        }
      }),
    },
    chatLog: {
      findUnique: vi.fn(async ({ where }: any) => logs.get(where.id) ?? null),
      findMany: vi.fn(async () => [...logs.values()]),
    },
    chatReport: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          reports.find(
            (r) =>
              (!where.reporterId || r.reporterId === where.reporterId) &&
              (!where.targetId || r.targetId === where.targetId) &&
              (where.chatLogId === undefined ||
                r.chatLogId === where.chatLogId) &&
              (!where.state || r.state === where.state) &&
              (!where.createdAt?.gte || r.createdAt >= where.createdAt.gte),
          ) ?? null
        );
      }),
      findUnique: vi.fn(
        async ({ where }: any) =>
          reports.find((r) => r.id === where.id) ?? null,
      ),
      findMany: vi.fn(async ({ where, distinct, include, take, skip }: any) => {
        let rows = reports.filter(
          (r) =>
            (!where?.targetId || r.targetId === where.targetId) &&
            (!where?.state || r.state === where.state) &&
            (!where?.createdAt?.gte || r.createdAt >= where.createdAt.gte),
        );
        if (distinct?.includes("reporterId")) {
          const seen = new Set<string>();
          rows = rows.filter((r) => {
            if (seen.has(r.reporterId)) return false;
            seen.add(r.reporterId);
            return true;
          });
        }
        if (skip !== undefined || take !== undefined) {
          rows = rows.slice(skip ?? 0, (skip ?? 0) + (take ?? rows.length));
        }
        if (include) {
          return rows.map((r) => ({
            ...r,
            reporter: {
              id: r.reporterId,
              username: r.reporterId,
              displayName: r.reporterId,
            },
            target: players.get(r.targetId)!,
            chatLog: r.chatLogId ? (logs.get(r.chatLogId) ?? null) : null,
          }));
        }
        return rows;
      }),
      count: vi.fn(
        async ({ where }: any) =>
          reports.filter((r) => !where?.state || r.state === where.state)
            .length,
      ),
      create: vi.fn(async ({ data }: any) => {
        if (
          data.chatLogId &&
          reports.some(
            (r) =>
              r.reporterId === data.reporterId &&
              r.chatLogId === data.chatLogId,
          )
        ) {
          throw Object.assign(new Error("dup"), { code: "P2002" });
        }
        const row = { id: `rep_${reports.length + 1}`, ...data };
        reports.push(row);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const hit = reports.filter(
          (r) =>
            r.id === where.id &&
            (!where.state?.in || where.state.in.includes(r.state)),
        );
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
    },
    moderationAction: {
      findFirst: vi.fn(async ({ where }: any) => {
        const rows = actions
          .filter(
            (a) =>
              a.playerId === where.playerId &&
              (!where.kind?.in || where.kind.in.includes(a.kind)),
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return rows[0] ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `act_${actions.length + 1}`, ...data };
        actions.push(row);
        return row;
      }),
    },
    auditLog: {
      create: vi.fn(async ({ data }: any) => {
        audits.push(data);
        return data;
      }),
    },
    chatBannedWord: {
      findMany: vi.fn(async () => [...bannedWords]),
      create: vi.fn(async ({ data }: any) => {
        if (bannedWords.some((w) => w.word === data.word)) {
          throw Object.assign(new Error("dup"), { code: "P2002" });
        }
        const row = { ...data, createdAt: new Date() };
        bannedWords.push(row);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const idx = bannedWords.findIndex((w) => w.word === where.word);
        if (idx === -1) return { count: 0 };
        bannedWords.splice(idx, 1);
        return { count: 1 };
      }),
    },
  };
  prisma.$transaction = vi.fn(async (cb: any) => cb(prisma));
  return {
    prisma,
    players,
    logs,
    reports,
    actions,
    audits,
    bannedWords,
    redis,
    redisStore,
    published,
  };
}

describe("Chat Moderation & Reports (Task 54 / R1, R2, R5, R6)", () => {
  it("MUTE yêu cầu minutes hợp lệ qua discriminated union schema", () => {
    expect(
      AdminModerateRequestSchema.safeParse({
        action: "MUTE",
        reason: "spam trong chat",
      }).success,
    ).toBe(false);
    expect(
      AdminResolveReportSchema.safeParse({
        action: "MUTE",
        reason: "spam trong chat",
      }).success,
    ).toBe(false);
    expect(
      AdminResolveReportSchema.safeParse({
        action: "MUTE",
        minutes: 30,
        reason: "spam trong chat",
      }).success,
    ).toBe(true);
  });

  it("chặn tự báo cáo, chặn trùng chatLogId và tự mute 10 phút khi đủ 3 người khác nhau", async () => {
    const { prisma, players, logs, actions, redis, published } =
      makeFakeStore();
    const logId = "11111111-1111-1111-1111-111111111111";
    logs.set(logId, {
      id: logId,
      playerId: "p_target",
      zoneId: "z1_xom_cho",
      channel: "zone",
      username: "target",
      message: "nói bậy",
      createdAt: new Date("2026-11-17T10:00:00Z"),
    });

    const mod = new ModerationService(redis);
    const svc = new ChatService(prisma, cfg as any, mod);
    const t0 = new Date("2026-11-17T10:01:00Z");

    await expect(
      svc.createReport(
        "p_target",
        { targetId: "p_target", reason: "tự báo" },
        t0,
      ),
    ).rejects.toThrow(/chính mình/);

    const r1 = await svc.createReport(
      "rep_1",
      { targetId: "p_target", chatLogId: logId, reason: "xúc phạm" },
      t0,
    );
    expect(r1.autoMuted).toBe(false);
    // Báo cáo trùng cùng tin nhắn -> 409
    await expect(
      svc.createReport(
        "rep_1",
        { targetId: "p_target", chatLogId: logId, reason: "xúc phạm" },
        t0,
      ),
    ).rejects.toThrow(/đã báo cáo/);

    const r2 = await svc.createReport(
      "rep_2",
      { targetId: "p_target", chatLogId: logId, reason: "xúc phạm" },
      new Date(t0.getTime() + 10_000),
    );
    expect(r2.autoMuted).toBe(false);

    const r3 = await svc.createReport(
      "rep_3",
      { targetId: "p_target", chatLogId: logId, reason: "xúc phạm" },
      new Date(t0.getTime() + 20_000),
    );
    expect(r3.autoMuted).toBe(true);
    expect(players.get("p_target")!.chatMutedUntil).toEqual(
      new Date(t0.getTime() + 20_000 + 10 * 60_000),
    );
    expect(actions.filter((a) => a.kind === "AUTO_MUTE")).toHaveLength(1);
    expect(published.some((p) => p.ch === MODERATION_EVENTS_CHANNEL)).toBe(
      true,
    );

    // Report thứ 4 trong cùng 10 phút KHÔNG gia hạn liên tục hoặc tạo thêm AUTO_MUTE
    const r4 = await svc.createReport(
      "rep_4",
      { targetId: "p_target", chatLogId: logId, reason: "spam nữa" },
      new Date(t0.getTime() + 120_000),
    );
    expect(r4.autoMuted).toBe(false);
    expect(actions.filter((a) => a.kind === "AUTO_MUTE")).toHaveLength(1);
  });

  it("Admin UNMUTE xóa hiệu lực report cũ và không rút ngắn án mute 24h", async () => {
    const { prisma, players, actions, redis } = makeFakeStore();
    const mod = new ModerationService(redis);
    const chatSvc = new ChatService(prisma, cfg as any, mod);
    const adminSvc = new AdminService(
      prisma,
      cfg as any,
      {} as any,
      new JwtService({}),
      redis,
      mod,
    );
    const t0 = new Date("2026-11-17T10:00:00Z");

    // Admin mute 24h trước
    await adminSvc.moderate(adminUser, "p_target", {
      action: "MUTE",
      minutes: 24 * 60,
      reason: "vi phạm nặng nhiều lần",
    });
    const longUntil = players.get("p_target")!.chatMutedUntil!;

    // 3 người report: giữ nguyên án 24h, không rút ngắn xuống 10p
    await chatSvc.createReport(
      "u1",
      { targetId: "p_target", reason: "lỗi a" },
      t0,
    );
    await chatSvc.createReport(
      "u2",
      { targetId: "p_target", reason: "lỗi b" },
      t0,
    );
    await chatSvc.createReport(
      "u3",
      { targetId: "p_target", reason: "lỗi c" },
      t0,
    );
    expect(
      players.get("p_target")!.chatMutedUntil!.getTime(),
    ).toBeGreaterThanOrEqual(longUntil.getTime());

    // Admin UNMUTE lúc t0 + 1p -> 1 report mới sau UNMUTE không bị report cũ tái kích hoạt auto-mute
    const t1 = new Date(t0.getTime() + 60_000);
    await prisma.$transaction((tx: any) =>
      mod.applyInTx(tx, {
        targetId: "p_target",
        kind: "UNMUTE",
        reason: "đã kiểm tra lại",
        admin: adminUser,
        now: t1,
      }),
    );
    const afterUnmute = await chatSvc.createReport(
      "u4",
      { targetId: "p_target", reason: "thử lại" },
      new Date(t1.getTime() + 5_000),
    );
    expect(afterUnmute.autoMuted).toBe(false);
    expect(actions.some((a) => a.kind === "UNMUTE")).toBe(true);
  });

  it("resolveReport kiểm transition có điều kiện, hỗ trợ evidenceExpired và CRUD banned-words", async () => {
    const { prisma, reports, actions, audits, redisStore, published } =
      makeFakeStore();
    reports.push({
      id: "rep_expired",
      reporterId: "u1",
      targetId: "p_target",
      chatLogId: null, // đã bị xóa sau 30 ngày
      reason: "chửi bậy",
      state: "PENDING",
      createdAt: new Date(),
    });

    const mod = new ModerationService({
      ...makeFakeStore().redis,
      set: async (k: string, v: string) => redisStore.set(k, v),
      del: async (k: string) => redisStore.delete(k),
      revokeRefreshToken: async () => undefined,
      publish: async (ch: string, msg: string) => published.push({ ch, msg }),
    } as any);
    const adminSvc = new AdminService(
      prisma,
      cfg as any,
      {} as any,
      new JwtService({}),
      {
        del: async (k: string) => redisStore.delete(k),
        publish: async (ch: string, msg: string) => published.push({ ch, msg }),
      } as any,
      mod,
    );

    const listed = await adminSvc.listReports({
      state: "PENDING",
      limit: 20,
      offset: 0,
    });
    expect(listed.items[0]!.evidenceExpired).toBe(true);
    expect(listed.items[0]!.contextLogs).toEqual([]);

    const resolved = await adminSvc.resolveReport(adminUser, "rep_expired", {
      action: "BAN",
      reason: "khóa vĩnh viễn do tái phạm",
    });
    expect(resolved.state).toBe("RESOLVED");
    expect(redisStore.get("banned:acc_target")).toBe("1");

    // Gọi resolve lần 2 bị chặn 409 và không tạo thêm action/audit
    const beforeAct = actions.length;
    const beforeAud = audits.length;
    await expect(
      adminSvc.resolveReport(adminUser, "rep_expired", {
        action: "DISMISS",
        reason: "thử lại lần hai",
      }),
    ).rejects.toThrow(/xử lý/);
    expect(actions).toHaveLength(beforeAct);
    expect(audits).toHaveLength(beforeAud);

    // Từ cấm CRUD + xóa cache
    await adminSvc.addBannedWord(adminUser, {
      word: "Từ Xấu",
      reason: "bổ sung từ cấm",
    });
    expect((await adminSvc.listBannedWords()).map((w) => w.word)).toEqual([
      "từ xấu",
    ]);
    await adminSvc.deleteBannedWord(
      adminUser,
      encodeURIComponent("từ xấu"),
      "xóa từ thử nghiệm",
    );
    expect(await adminSvc.listBannedWords()).toEqual([]);
    expect(
      published.some(
        (p) =>
          p.ch === BANNED_WORDS_CHANNEL && BANNED_WORDS_CACHE_KEY.length > 0,
      ),
    ).toBe(true);
  });

  it("RBAC: Player token và SUPPORT bị chặn khỏi reports.resolve và chat.banned_words", async () => {
    const jwt = new JwtService({});
    const reflector = {
      get: (_: string, h: string) => h,
    } as unknown as Reflector;
    const guard = new AdminGuard(jwt, reflector, {
      adminUser: {
        findUnique: async () => ({ role: "SUPPORT", disabled: false }),
      },
    } as any);
    const ctx = (tok: string, action: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ headers: { authorization: `Bearer ${tok}` } }),
        }),
        getHandler: () => action,
      }) as any;

    const playerTok = await jwt.signAsync(
      { sub: "a", playerId: "p", username: "u" },
      { secret: "dev-insecure-jwt-secret-replace-in-production" },
    );
    await expect(
      guard.canActivate(ctx(playerTok, "reports.read")),
    ).rejects.toThrow(/đăng nhập Admin/);

    const supportTok = await jwt.signAsync(
      { sub: "s1", email: "s@x", role: "SUPPORT", typ: "admin" },
      { secret: adminJwtSecret() },
    );
    expect(await guard.canActivate(ctx(supportTok, "reports.read"))).toBe(true);
    await expect(
      guard.canActivate(ctx(supportTok, "reports.resolve")),
    ).rejects.toThrow(/quyền/);
    await expect(
      guard.canActivate(ctx(supportTok, "chat.banned_words")),
    ).rejects.toThrow(/quyền/);
  });

  it("AdminService.listReports phân trang đúng khi có > 50 báo cáo và syncAfterCommit retry khi Redis lỗi tạm thời", async () => {
    const { prisma, reports } = makeFakeStore();
    for (let i = 0; i < 65; i++) {
      reports.push({
        id: `rep_${i}`,
        reporterId: `u_${i}`,
        targetId: "p_target",
        chatLogId: null,
        reason: `lý do ${i}`,
        state: "PENDING",
        createdAt: new Date(Date.now() - i * 1000),
      });
    }
    const adminSvc = new AdminService(
      prisma,
      cfg as any,
      {} as any,
      new JwtService({}),
    );
    const page1 = await adminSvc.listReports({
      state: "PENDING",
      limit: 50,
      offset: 0,
    });
    expect(page1.total).toBe(65);
    expect(page1.items).toHaveLength(50);

    const page2 = await adminSvc.listReports({
      state: "PENDING",
      limit: 50,
      offset: 50,
    });
    expect(page2.total).toBe(65);
    expect(page2.items).toHaveLength(15);
    expect(page2.items[0]!.id).toBe("rep_50");

    // syncAfterCommit retry khi Redis lỗi 1 lần rồi thành công
    let calls = 0;
    const flakyRedis: any = {
      revokeRefreshToken: vi.fn(async () => {
        if (++calls === 1) throw new Error("transient redis error");
      }),
      set: vi.fn(async () => true),
      del: vi.fn(async () => undefined),
      publish: vi.fn(async () => 1),
    };
    const mod = new ModerationService(flakyRedis);
    await mod.syncAfterCommit({
      playerId: "p_target",
      accountId: "acc_target",
      kind: "BAN",
      chatMutedUntil: null,
      accountStatus: "BANNED",
    });
    expect(flakyRedis.revokeRefreshToken).toHaveBeenCalledTimes(2);
    expect(flakyRedis.publish).toHaveBeenCalledTimes(1);
  });
});
