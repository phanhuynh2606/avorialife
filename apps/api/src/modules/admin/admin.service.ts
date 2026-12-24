import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomBytes } from "node:crypto";
import { cpus, freemem, loadavg, totalmem } from "node:os";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  AdminAdjustRequest,
  AdminBannedWordRequest,
  AdminGiftcodeCreate,
  AdminModerateRequest,
  type AdminLive,
  AdminPresenceSampleSchema,
  AdminPublishResponseSchema,
  AdminReportsQuery,
  AdminResolveReportRequest,
  AdminResetPasswordRequest,
  AdminWikiMarkdownSchema,
} from "@avoria/contracts";
import {
  CONFIG_DOMAINS,
  API_PRESENCE_PREFIX,
  CITY_PRESENCE_PREFIX,
  DEFAULT_GAMEPLAY_CONFIG,
  ConfigDomain,
  diffPaths,
  DAY_MS,
  formatPatchNotes,
  getGameDayStart,
  getRequiredXpForLevel,
  patchNotesTitle,
  PLAYER_PLACES,
  PRESENCE_SAMPLE_MS,
  PRESENCE_SAMPLE_PREFIX,
  playerPlace,
  renderGuideMarkdown,
  WORLD_CONFIG,
  summarizePresence,
} from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService, revokeSessions } from "../auth/services/redis-token.service";
import { BcryptPasswordHasher } from "../auth/services/bcrypt-password.hasher";
import { GiftcodeService } from "../giftcode/giftcode.service";
import { MailItem, sendMail } from "../mail/mail.service";
import { lockPlayerRow } from "../../common/player-state";
import { ADMIN_PERMISSIONS, AdminPayload, adminJwtSecret } from "./admin-rbac";
import { consumeTotp } from "./admin-auth.service";
import { writeAudit } from "./audit";
import {
  BANNED_WORDS_CACHE_KEY,
  BANNED_WORDS_CHANNEL,
  ModerationService,
} from "./moderation.service";

type Tx = Prisma.TransactionClient;
const PAGE = 50;
const TEMP_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
// Token xác nhận bước 2 của điều chỉnh: đủ để đọc lại bản xem trước, không đủ để bị lấy dùng lại lâu
const CONFIRM_TTL_SECONDS = 5 * 60;

const flattenChange = ({ keys, ...values }: ReturnType<typeof diffPaths>[number]) =>
  ({ path: keys.join("."), ...values });

@Injectable()
export class AdminService {
  private readonly moderation: ModerationService;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly giftcodes: GiftcodeService,
    private readonly jwt: JwtService,
    @Optional() private readonly redis?: RedisTokenService,
    @Optional() moderation?: ModerationService,
    private readonly hasher: BcryptPasswordHasher = new BcryptPasswordHasher(),
  ) {
    this.moderation = moderation ?? new ModerationService(redis);
  }

  // ---------------- Sức khỏe hệ thống ----------------

  public async live(): Promise<AdminLive> {
    const timed = async (fn: () => Promise<unknown>) => {
      const start = performance.now();
      try {
        await fn();
        return { ok: true, ms: Math.round(performance.now() - start) };
      } catch {
        return { ok: false, ms: null };
      }
    };
    const db = await timed(() => this.prisma.$queryRaw`SELECT 1`);
    const redis = this.redis
      ? await timed(() => this.redis!.ping())
      : { ok: false, ms: null };
    const presence = this.redis && redis.ok
      ? await Promise.all([
          this.redis.scanEntries(CITY_PRESENCE_PREFIX + "*"),
          this.redis.scanEntries(API_PRESENCE_PREFIX + "*"),
        ]).then(([city, api]) => summarizePresence(new Map([...city, ...api]))).catch(() => null)
      : null;
    return {
      at: new Date().toISOString(),
      db,
      redis,
      online: presence ? { total: presence.total, indoors: presence.indoors } : null,
      // Tiến trình API đang trả lời request này (máy chủ chứa container), không phải cả cụm
      api: {
        uptimeSec: Math.round(process.uptime()),
        rssMb: Math.round(process.memoryUsage().rss / 2 ** 20),
        heapMb: Math.round(process.memoryUsage().heapUsed / 2 ** 20),
        load1: Math.round(loadavg()[0]! * 100) / 100,
        cpus: cpus().length,
        memTotalMb: Math.round(totalmem() / 2 ** 20),
        memFreeMb: Math.round(freemem() / 2 ** 20),
      },
      places: presence?.places ?? PLAYER_PLACES.map((place) => ({ ...place, online: 0 })),
      // Tham số realtime lấy từ game-config để Admin không gõ cứng
      world: {
        walkSpeed: WORLD_CONFIG.walkSpeed,
        runSpeed: WORLD_CONFIG.runSpeed,
        aoiCellSize: WORLD_CONFIG.aoiCellSize,
        zoneSwitchMargin: WORLD_CONFIG.zoneSwitchMargin,
      },
    };
  }

  public async presenceHistory() {
    if (!this.redis) throw new ServiceUnavailableException("Chưa có dữ liệu trực tuyến");
    const now = Date.now();
    const last = Math.floor(now / PRESENCE_SAMPLE_MS) * PRESENCE_SAMPLE_MS;
    const buckets = Array.from({ length: DAY_MS / PRESENCE_SAMPLE_MS }, (_, i) => last - i * PRESENCE_SAMPLE_MS).reverse();
    const raw = await this.redis.getMany(buckets.map((at) => PRESENCE_SAMPLE_PREFIX + at))
      .catch(() => { throw new ServiceUnavailableException("Không tải được lịch sử trực tuyến"); });
    return raw.flatMap((value, index) => {
      if (!value) return [];
      try {
        const sample = AdminPresenceSampleSchema.safeParse(JSON.parse(value));
        return sample.success && sample.data.at === buckets[index] ? [sample.data] : [];
      } catch {
        return [];
      }
    });
  }

  /** Ma trận quyền thật của server + số tài khoản đang bật mỗi vai trò (trang Phân quyền). */
  public async rbac() {
    const counts = await this.prisma.adminUser.groupBy({
      by: ["role"],
      where: { disabled: false },
      _count: true,
    });
    return {
      permissions: ADMIN_PERMISSIONS,
      members: Object.fromEntries(counts.map((c) => [c.role, c._count])),
    };
  }

  /** 20 lượt nhập giftcode gần nhất cho trang Giftcode. */
  public async recentRedemptions() {
    const rows = await this.prisma.giftCodeRedemption.findMany({
      orderBy: { redeemedAt: "desc" },
      take: 20,
      select: {
        redeemedAt: true,
        code: { select: { code: true } },
        player: { select: { id: true, displayName: true } },
      },
    });
    return rows.map((r) => ({
      code: r.code.code,
      playerId: r.player.id,
      player: r.player.displayName,
      redeemedAt: r.redeemedAt.toISOString(),
    }));
  }

  // ---------------- Người chơi ----------------

  // Tìm theo email/username/tên hiển thị để xử lý khiếu nại nhanh (bài học Avatar)
  // skip để Admin "Tải thêm" quá 50 người đầu
  public async searchPlayers(q: string, skip = 0) {
    const term = q.trim();
    return this.prisma.player.findMany({
      where: term
        ? {
            OR: [
              { username: { contains: term, mode: "insensitive" } },
              { displayName: { contains: term, mode: "insensitive" } },
              { account: { email: { contains: term, mode: "insensitive" } } },
              { id: term },
            ],
          }
        : {},
      take: PAGE,
      skip: Math.max(0, Math.floor(skip)),
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        username: true,
        displayName: true,
        level: true,
        currentXp: true,
        energy: true,
        maxEnergy: true,
        createdAt: true,
        chatMutedUntil: true,
        home: {
          select: { houseLevel: true, _count: { select: { plots: true } } },
        },
        account: { select: { email: true, status: true } },
        wallet: { select: { gold: true, gems: true } },
      },
    });
  }

  public async playerDetail(id: string) {
    const player = await this.prisma.player.findUnique({
      where: { id },
      include: {
        account: { select: { email: true, status: true, createdAt: true } },
        wallet: true,
        home: {
          include: {
            plots: { orderBy: { plotIndex: "asc" } },
            barns: { include: { _count: { select: { animals: true } } } },
          },
        },
        inventoryItems: {
          include: { itemDefinition: true },
          orderBy: { slotIndex: "asc" },
        },
        questProgress: { orderBy: { updatedAt: "desc" }, take: PAGE },
        mails: { orderBy: { createdAt: "desc" }, take: PAGE },
        moderationActions: {
          orderBy: { createdAt: "desc" },
          take: PAGE,
          select: {
            kind: true,
            reason: true,
            until: true,
            createdAt: true,
            admin: { select: { email: true } },
          },
        },
      },
    });
    if (!player) throw new NotFoundException("Không tìm thấy người chơi");
    const places = await this.redis?.getMany([CITY_PRESENCE_PREFIX + id, API_PRESENCE_PREFIX + id])
      .catch(() => null);
    return {
      ...player,
      xpToNextLevel: getRequiredXpForLevel(player.level),
      presence: places ? playerPlace(places[0] ?? null, places[1] != null) : null,
    };
  }

  public async resetPassword(admin: AdminPayload, playerId: string, dto: AdminResetPasswordRequest) {
    if (!this.redis) throw new ServiceUnavailableException("Không thể thu hồi phiên đăng nhập");
    // Bảng chữ có 32 ký tự, dùng 5 bit của mỗi byte để chọn đều.
    const tempPassword = Array.from(randomBytes(12), (byte) => TEMP_PASSWORD_ALPHABET[byte & 31]).join("");
    const passwordHash = await this.hasher.hash(tempPassword);
    const accountId = await this.prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({
        where: { id: playerId },
        select: { accountId: true },
      });
      if (!player) throw new NotFoundException("Không tìm thấy người chơi");
      await tx.account.update({
        where: { id: player.accountId },
        data: { passwordHash, resetHash: null, resetExpiresAt: null },
        select: { id: true },
      });
      await writeAudit(tx, {
        admin,
        action: "players.reset_password",
        targetType: "player",
        targetId: playerId,
        reason: dto.reason,
      });
      return player.accountId;
    });

    // Mật khẩu đã đổi trong DB: Redis lỗi vẫn phải trả mật khẩu tạm, chỉ báo phiên cũ chưa thu hồi được
    const sessionsRevoked = await revokeSessions(this.redis, accountId).then(() => true, () => false);
    return { tempPassword, sessionsRevoked };
  }

  public async playerLedger(id: string, cursor?: string) {
    return this.prisma.ledgerTransaction.findMany({
      where: { playerId: id },
      orderBy: { createdAt: "desc" },
      take: PAGE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      include: { entries: true },
    });
  }

  /**
   * ADMIN_ADJUST 2 bước: lần 1 trả bản xem trước + confirmToken; lần 2 gửi lại đúng nội dung kèm token mới thực hiện.
   * Cộng (Xu dương, đồ) gửi qua Hộp thư (PD-06); trừ Xu đi thẳng ledger.
   */
  public async adjust(
    admin: AdminPayload,
    playerId: string,
    req: AdminAdjustRequest,
  ) {
    const { confirmToken, ...body } = req;
    const bodyHash = createHash("sha256")
      .update(JSON.stringify({ playerId, ...body }))
      .digest("hex");
    const wallet = await this.prisma.wallet.findUnique({ where: { playerId } });
    if (!wallet) throw new NotFoundException("Không tìm thấy người chơi");
    const items = await this.resolveItems(body.items);

    if (!confirmToken) {
      return {
        preview: {
          goldBefore: wallet.gold.toString(),
          xu: body.xu,
          items,
          reason: body.reason,
        },
        confirmToken: await this.issueConfirmToken(admin, bodyHash),
      };
    }
    const release = await this.consumeConfirmToken(admin, bodyHash, confirmToken);

    const { data: mailCfg } = await this.config.get("mail");
    // Giao dịch lỗi (vd. thiếu Xu khi trừ) thì trả lại token để Admin sửa và thử lại
    try {
      return await this.prisma.$transaction(async (tx: Tx) => {
        await lockPlayerRow(tx, playerId);
        const before = await tx.wallet.findUniqueOrThrow({
          where: { playerId },
        });
        if (body.xu < 0)
          await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: BigInt(body.xu) }],
            "ADMIN_ADJUST",
            { type: "admin", id: admin.sub },
            `admin-adjust:${bodyHash}:${confirmToken.slice(-16)}`,
          );
        const gift = { xu: Math.max(0, body.xu), items };
        const mail =
          gift.xu > 0 || items.length
            ? await sendMail(
                tx,
                playerId,
                {
                  kind: "ADMIN",
                  title: "Hỗ trợ từ Ban quản trị",
                  body: body.reason,
                  attachments: gift,
                },
                mailCfg,
              )
            : null;
        await writeAudit(tx, {
          admin,
          action: "players.adjust",
          targetType: "player",
          targetId: playerId,
          reason: body.reason,
          before: { gold: before.gold },
          after: { xu: body.xu, items, mailId: mail?.id },
        });
        return { mailId: mail?.id ?? null, xu: body.xu, items };
      });
    } catch (error) {
      await release();
      throw error;
    }
  }

  /** Bước 1 của thao tác cộng tài sản 2 bước (cộng/trừ tài sản, đền bù phiếu): token gắn Admin + hash nội dung. */
  public issueConfirmToken(admin: AdminPayload, bodyHash: string) {
    return this.jwt.signAsync(
      { sub: admin.sub, bodyHash, typ: "admin-confirm" },
      { secret: adminJwtSecret(), expiresIn: CONFIRM_TTL_SECONDS },
    );
  }

  /** Bước 2: kiểm token rồi giữ chỗ dùng 1 lần trong Redis; trả hàm nhả chỗ để gọi khi giao dịch lỗi. */
  public async consumeConfirmToken(
    admin: AdminPayload,
    bodyHash: string,
    confirmToken: string,
  ): Promise<() => Promise<void>> {
    const claim = await this.jwt
      .verifyAsync<{ sub: string; bodyHash: string; typ: string }>(
        confirmToken,
        { secret: adminJwtSecret() },
      )
      .catch(() => null);
    if (
      !claim ||
      claim.typ !== "admin-confirm" ||
      claim.sub !== admin.sub ||
      claim.bodyHash !== bodyHash
    )
      throw new BadRequestException(
        "Token xác nhận sai, hết hạn hoặc nội dung đã đổi; làm lại bước 1",
      );
    // Token dùng 1 lần: gửi lại cùng token không cộng lần 2. Production bắt buộc có Redis để chặn được
    if (!this.redis && process.env["NODE_ENV"] === "production")
      throw new BadRequestException(
        "Thiếu Redis, không xác nhận được thao tác",
      );
    const usedKey = `admin:confirm:${bodyHash}:${confirmToken.slice(-16)}`;
    if (
      this.redis &&
      !(await this.redis.set(usedKey, "1", CONFIRM_TTL_SECONDS, true))
    )
      throw new BadRequestException("Token xác nhận đã được dùng");
    return async () => {
      await this.redis?.del(usedKey);
    };
  }

  // Mute chặn chat công cộng; ban khóa tài khoản và thu hồi phiên (dùng chung ModerationService với resolveReport)
  public async moderate(
    admin: AdminPayload,
    playerId: string,
    req: AdminModerateRequest,
  ) {
    const res = await this.prisma.$transaction((tx: Tx) =>
      this.moderation.applyInTx(tx, {
        targetId: playerId,
        kind: req.action,
        minutes: req.action === "MUTE" ? req.minutes : undefined,
        reason: req.reason,
        admin,
      }),
    );
    await this.moderation.syncAfterCommit(res);
    return { ok: true };
  }

  // ---------------- Báo cáo chat & Từ cấm ----------------

  public async listReports(query: AdminReportsQuery) {
    const where = query.state === "ALL" ? {} : { state: query.state };
    const [rows, total] = await Promise.all([
      this.prisma.chatReport.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.limit,
        skip: query.offset,
        include: {
          reporter: {
            select: { id: true, username: true, displayName: true },
          },
          target: {
            select: {
              id: true,
              username: true,
              displayName: true,
              chatMutedUntil: true,
              account: { select: { status: true } },
            },
          },
          chatLog: true,
        },
      }),
      this.prisma.chatReport.count({ where }),
    ]);

    const recentSince = new Date(Date.now() - 10 * 60_000);
    const items = await Promise.all(
      rows.map(async (r) => {
        let contextLogs: {
          id: string;
          playerId: string;
          username: string;
          message: string;
          createdAt: string;
          isReported: boolean;
        }[] = [];

        if (r.chatLog) {
          const log = r.chatLog;
          const [before, after] = await Promise.all([
            this.prisma.chatLog.findMany({
              where: {
                zoneId: log.zoneId,
                channel: log.channel,
                OR: [
                  { createdAt: { lt: log.createdAt } },
                  { createdAt: log.createdAt, id: { lte: log.id } },
                ],
              },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take: 6,
            }),
            this.prisma.chatLog.findMany({
              where: {
                zoneId: log.zoneId,
                channel: log.channel,
                OR: [
                  { createdAt: { gt: log.createdAt } },
                  { createdAt: log.createdAt, id: { gt: log.id } },
                ],
              },
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              take: 5,
            }),
          ]);
          const combined = [...before.reverse(), ...after];
          contextLogs = combined.map((c) => ({
            id: c.id,
            playerId: c.playerId,
            username: c.username,
            message: c.message,
            createdAt: c.createdAt.toISOString(),
            isReported: c.id === log.id,
          }));
        }

        const recentReporters = await this.prisma.chatReport.findMany({
          where: { targetId: r.targetId, createdAt: { gte: recentSince } },
          distinct: ["reporterId"],
          select: { reporterId: true },
        });

        return {
          id: r.id,
          state: r.state,
          reason: r.reason,
          createdAt: r.createdAt.toISOString(),
          resolvedAt: r.resolvedAt?.toISOString() ?? null,
          resolutionNote: r.resolutionNote ?? null,
          reporter: r.reporter,
          target: {
            id: r.target.id,
            username: r.target.username,
            displayName: r.target.displayName,
            chatMutedUntil: r.target.chatMutedUntil?.toISOString() ?? null,
            accountStatus: r.target.account.status,
          },
          chatLog: r.chatLog
            ? {
                id: r.chatLog.id,
                zoneId: r.chatLog.zoneId,
                channel: r.chatLog.channel,
                message: r.chatLog.message,
                createdAt: r.chatLog.createdAt.toISOString(),
              }
            : null,
          evidenceExpired: !r.chatLog,
          contextLogs,
          recentReportCount: recentReporters.length,
        };
      }),
    );

    return { items, total, limit: query.limit, offset: query.offset };
  }

  public async resolveReport(
    admin: AdminPayload,
    reportId: string,
    req: AdminResolveReportRequest,
    now = new Date(),
  ) {
    const existing = await this.prisma.chatReport.findUnique({
      where: { id: reportId },
      select: { id: true, targetId: true, state: true },
    });
    if (!existing) throw new NotFoundException("Không tìm thấy báo cáo");

    const result = await this.prisma.$transaction(async (tx: Tx) => {
      // Khóa Player trước rồi mới transition ChatReport để đồng bộ thứ tự khóa với createReport & moderate
      await lockPlayerRow(tx, existing.targetId);
      const updated = await tx.chatReport.updateMany({
        where: { id: reportId, state: { in: ["PENDING", "REVIEWING"] } },
        data: {
          state: req.action === "DISMISS" ? "DISMISSED" : "RESOLVED",
          resolvedById: admin.sub,
          resolvedAt: now,
          resolutionNote: req.reason,
        },
      });
      if (updated.count === 0) {
        throw new ConflictException("Báo cáo này đã được xử lý trước đó");
      }

      return this.moderation.applyInTx(tx, {
        targetId: existing.targetId,
        kind: req.action,
        minutes: req.action === "MUTE" ? req.minutes : undefined,
        reason: req.reason,
        admin,
        reportId,
        auditAction: `reports.${req.action.toLowerCase()}`,
        now,
      });
    });

    await this.moderation.syncAfterCommit(result);
    return {
      ok: true,
      reportId,
      state: req.action === "DISMISS" ? "DISMISSED" : "RESOLVED",
    };
  }

  public async listBannedWords() {
    const rows = await this.prisma.chatBannedWord.findMany({
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({
      word: r.word,
      addedBy: r.addedById,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  public async addBannedWord(admin: AdminPayload, req: AdminBannedWordRequest) {
    const word = req.word.trim().toLowerCase();
    if (word.length < 2) {
      throw new BadRequestException("Từ cấm cần ít nhất 2 ký tự");
    }
    const row = await this.prisma.$transaction(async (tx: Tx) => {
      try {
        const created = await tx.chatBannedWord.create({
          data: { word, addedById: admin.sub },
        });
        await writeAudit(tx, {
          admin,
          action: "chat.banned_words.add",
          targetType: "chat_banned_word",
          targetId: word,
          reason: req.reason,
          after: { word },
        });
        return created;
      } catch (err) {
        if ((err as { code?: string }).code === "P2002") {
          throw new ConflictException(`Từ "${word}" đã có trong danh sách`);
        }
        throw err;
      }
    });
    await this.invalidateBannedWordsCache();
    return {
      word: row.word,
      addedBy: row.addedById,
      createdAt: row.createdAt.toISOString(),
    };
  }

  public async deleteBannedWord(
    admin: AdminPayload,
    rawWord: string,
    reason: string,
  ) {
    const word = rawWord.trim().toLowerCase();
    await this.prisma.$transaction(async (tx: Tx) => {
      const res = await tx.chatBannedWord.deleteMany({ where: { word } });
      if (res.count === 0) {
        throw new NotFoundException(`Không tìm thấy từ "${word}"`);
      }
      await writeAudit(tx, {
        admin,
        action: "chat.banned_words.delete",
        targetType: "chat_banned_word",
        targetId: word,
        reason,
        before: { word },
      });
    });
    await this.invalidateBannedWordsCache();
    return { ok: true, word };
  }

  private async invalidateBannedWordsCache() {
    if (!this.redis) return;
    try {
      await this.redis.del(BANNED_WORDS_CACHE_KEY);
      await this.redis.publish(BANNED_WORDS_CHANNEL, "1");
    } catch (error) {
      console.error("[Admin] failed to invalidate banned words cache", error);
    }
  }

  // ---------------- Config ----------------

  private domain(d: string): ConfigDomain {
    if (!CONFIG_DOMAINS.includes(d as ConfigDomain))
      throw new NotFoundException(`Không có domain ${d}`);
    return d as ConfigDomain;
  }

  public async configOverview() {
    return this.config.snapshot();
  }

  public async configWikiMarkdown() {
    const snapshot = await this.config.snapshot();
    return AdminWikiMarkdownSchema.parse({
      configVersion: snapshot.configVersion,
      markdown: renderGuideMarkdown(snapshot),
    });
  }

  private async storedPayload(
    domain: ConfigDomain,
    version: number,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const row = await db.configVersion.findUnique({
      where: { domain_version: { domain, version } },
      select: { payload: true },
    });
    if (!row) throw new NotFoundException("Không tìm thấy phiên bản");
    return row.payload;
  }

  // A legacy row can inherit every missing value and still need a new snapshot.
  private async publishChanges(
    domain: ConfigDomain,
    previous: { version: number; data: unknown } | null,
    next: unknown,
    tx?: Prisma.TransactionClient,
  ) {
    const changes = diffPaths(previous?.data ?? {}, next);
    if (changes.length || !previous) return changes;
    const stored = await this.storedPayload(domain, previous.version, tx);
    return diffPaths(stored, next).filter((c) => c.from === undefined);
  }

  public async configCode(domain: string) {
    const d = this.domain(domain);
    const { version, data } = await this.config.get(d);
    const stored = await this.storedPayload(d, version);
    const code = DEFAULT_GAMEPLAY_CONFIG[d];
    const missing = diffPaths(stored, code)
      .filter((change) => change.from === undefined)
      .map(({ keys }) => keys);
    return {
      version,
      code,
      missing,
      changes: diffPaths(data, code).map((c) => ({ ...c })),
    };
  }

  public async configVersions(domain: string) {
    return this.config.versions(this.domain(domain));
  }

  public async configVersion(domain: string, version: number) {
    return this.config.get(this.domain(domain), version);
  }

  // Kiểm tra nháp như lúc publish + liệt kê khác biệt so với bản đang chạy; không ghi gì
  public async validateConfig(domain: string, payload: unknown) {
    const d = this.domain(domain);
    const [next, current] = await Promise.all([
      this.config.validate(d, payload),
      this.config.get(d),
    ]);
    return {
      valid: true,
      currentVersion: current.version,
      changes: (await this.publishChanges(d, current, next)).map(flattenChange),
    };
  }

  /**
   * Khi nào người chơi thấy bản vừa publish. Phần ngày/tuần của quest ghim bản lúc 00:00 (QuestService.questConfig),
   * guild ghim theo đầu kỳ xếp hạng (claimGuildAward) → nói rõ để Admin khỏi tưởng publish lỗi.
   */
  private publishEffect(d: ConfigDomain, now = new Date()) {
    if (d === "quest") {
      const at = new Date(getGameDayStart(now).getTime() + DAY_MS);
      const day = at.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" });
      return {
        effectiveAt: at.toISOString(),
        effectiveNote: `Nhiệm vụ tân thủ, cốt truyện và mốc khai hoang có hiệu lực ngay. Nhiệm vụ ngày/tuần (danh sách, thưởng, lượt đổi) dùng số mới từ 00:00 ngày ${day} (giờ VN); hôm nay người chơi vẫn thấy số cũ.`,
      };
    }
    if (d === "guild")
      return {
        effectiveAt: now.toISOString(),
        effectiveNote: "Phần thưởng xếp hạng bang chỉ áp dụng cho kỳ xếp hạng bắt đầu sau lúc publish; kỳ đang chạy giữ thưởng cũ.",
      };
    if (d === "shipper")
      return {
        effectiveAt: now.toISOString(),
        effectiveNote: "Realtime cập nhật trong vòng một phút. Đơn đã nhận giữ dữ liệu cước và hạn giao đã chốt. Các trường trong nhóm Dữ liệu tương thích chỉ phục vụ đọc bản cũ.",
      };
    if (d === "chat")
      return {
        effectiveAt: now.toISOString(),
        effectiveNote: "Giới hạn tần suất có hiệu lực trong vòng một phút. Thời gian lưu nhật ký và báo cáo áp dụng ở lần dọn dữ liệu kế tiếp. Độ dài tối đa 200 ký tự cố định theo giao thức.",
      };
    return {
      effectiveAt: now.toISOString(),
      effectiveNote: "Có hiệu lực ngay: người chơi nhận số mới ở thao tác kế tiếp (mở lại bảng để thấy số hiển thị mới).",
    };
  }

  /** Publish (rollback = publish lại payload của bản cũ). Cần nhập lại TOTP: MFA cho thao tác production. */
  public async publishConfig(
    admin: AdminPayload,
    domain: string,
    payload: unknown,
    totp: string | undefined,
    reason: string,
  ) {
    const d = this.domain(domain);
    // Kiểm payload trước: payload sai không làm mất mã TOTP vừa nhập
    const { changes } = await this.validateConfig(d, payload);
    if (changes.length === 0)
      throw new BadRequestException("Không có thay đổi để publish");
    const user = await this.prisma.adminUser.findUniqueOrThrow({
      where: { id: admin.sub },
    });
    if (!(await consumeTotp(this.redis, admin.sub, user.totpSecret, totp)))
      throw new ForbiddenException("Mã xác thực không đúng hoặc đã dùng");
    // Audit ghi trong cùng transaction với bản publish: không có bản mới nào thiếu dấu vết
    let response: ReturnType<typeof AdminPublishResponseSchema.parse> | undefined;
    await this.config.publish(
      d,
      payload,
      admin.sub,
      async (tx, next, previous) => {
        const before = previous?.data ?? {};
        const changes = await this.publishChanges(d, previous, next.data, tx);
        if (changes.length === 0)
          throw new BadRequestException("Không có thay đổi để publish");
        response = AdminPublishResponseSchema.parse({
          domain: d,
          version: next.version,
          patchNotes: {
            previousVersion: previous?.version ?? null,
            title: patchNotesTitle(d, next.version),
            body: formatPatchNotes(d, before, next.data, changes),
          },
          ...this.publishEffect(d),
        });
        await writeAudit(tx, {
          admin,
          action: "config.publish",
          targetType: "config",
          targetId: `${d}@${next.version}`,
          reason,
          before: {
            version: previous?.version ?? null,
            changes: changes.map(flattenChange),
          },
          after: { version: next.version },
        });
      },
    );
    if (!response) throw new Error("Thiếu kết quả publish config");
    return response;
  }

  // ---------------- Giftcode & audit ----------------

  public async createGiftcode(admin: AdminPayload, req: AdminGiftcodeCreate) {
    const items = await this.resolveItems(req.items);
    return this.prisma.$transaction(async (tx: Tx) => {
      const gift = await this.giftcodes.create(
        {
          code: req.code,
          rewards: { xu: req.xu, items },
          maxUses: req.maxUses,
          startsAt: req.startsAt,
          endsAt: req.endsAt,
          createdBy: admin.sub,
        },
        tx,
      );
      await writeAudit(tx, {
        admin,
        action: "giftcodes.create",
        targetType: "giftcode",
        targetId: gift.id,
        reason: req.reason,
        after: {
          code: gift.code,
          rewards: gift.rewards,
          maxUses: gift.maxUses,
        },
      });
      return gift;
    });
  }

  public async listItemDefinitions() {
    return this.prisma.itemDefinition.findMany({
      orderBy: [{ type: "asc" }, { name: "asc" }],
      select: { code: true, name: true, type: true },
    });
  }

  public async listGiftcodes() {
    return this.prisma.giftCode.findMany({
      orderBy: { createdAt: "desc" },
      take: PAGE,
    });
  }

  public async setGiftcodeDisabled(
    admin: AdminPayload,
    id: string,
    disabled: boolean,
    reason: string,
  ) {
    return this.prisma.$transaction(async (tx: Tx) => {
      const res = await tx.giftCode.updateMany({
        where: { id },
        data: { disabled },
      });
      if (res.count === 0)
        throw new NotFoundException("Không tìm thấy mã quà tặng");
      await writeAudit(tx, {
        admin,
        action: disabled ? "giftcodes.disable" : "giftcodes.enable",
        targetType: "giftcode",
        targetId: id,
        reason,
      });
      return { id, disabled };
    });
  }

  public async auditLogs(cursor?: string) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: PAGE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
  }

  // Chỉ cho chọn vật phẩm đã có trong item_definitions: Admin không tự đặt tên/giá đồ mới
  public async resolveItems(
    items: { code: string; quantity: number }[],
  ): Promise<MailItem[]> {
    const defs = await this.prisma.itemDefinition.findMany({
      where: { code: { in: items.map((i) => i.code) } },
    });
    return items.map((i) => {
      const d = defs.find((x) => x.code === i.code);
      if (!d) throw new BadRequestException(`Không có vật phẩm ${i.code}`);
      return {
        code: d.code,
        name: d.name,
        type: d.type,
        sellPriceGold: Number(d.sellPriceGold),
        isTradeable: d.isTradeable,
        quantity: i.quantity,
      };
    });
  }
}
