import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { createHash } from "node:crypto";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  AdminAdjustRequest,
  AdminGiftcodeCreate,
  AdminModerateRequest,
} from "@avoria/contracts";
import { CONFIG_DOMAINS, ConfigDomain } from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GiftcodeService } from "../giftcode/giftcode.service";
import { MailItem, sendMail } from "../mail/mail.service";
import { lockPlayerRow } from "../../common/player-state";
import { AdminPayload, adminJwtSecret } from "./admin-rbac";
import { consumeTotp } from "./admin-auth.service";
import { ACCESS_TOKEN_TTL_SECONDS } from "../../common/constants";
import { writeAudit } from "./audit";

type Tx = Prisma.TransactionClient;
const PAGE = 50;
// Token xác nhận bước 2 của điều chỉnh: đủ để đọc lại bản xem trước, không đủ để bị lấy dùng lại lâu
const CONFIRM_TTL_SECONDS = 5 * 60;

/** Các đường dẫn khác nhau giữa 2 JSON, để Admin thấy publish sẽ đổi gì so với bản đang chạy. */
export function diffPaths(
  a: unknown,
  b: unknown,
  path = "",
): { path: string; from: unknown; to: unknown }[] {
  if (
    typeof a === "object" &&
    a &&
    typeof b === "object" &&
    b &&
    Array.isArray(a) === Array.isArray(b)
  ) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) =>
      diffPaths(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        path ? `${path}.${k}` : k,
      ),
    );
  }
  return JSON.stringify(a) === JSON.stringify(b)
    ? []
    : [{ path, from: a, to: b }];
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly giftcodes: GiftcodeService,
    private readonly jwt: JwtService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  // ---------------- Người chơi ----------------

  // Tìm theo email/username/tên hiển thị để xử lý khiếu nại nhanh (bài học Avatar)
  public async searchPlayers(q: string) {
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
      orderBy: { createdAt: "desc" },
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
          include: { plots: { orderBy: { plotIndex: "asc" } }, barns: true },
        },
        inventoryItems: {
          include: { itemDefinition: true },
          orderBy: { slotIndex: "asc" },
        },
        questProgress: { orderBy: { updatedAt: "desc" }, take: PAGE },
        mails: { orderBy: { createdAt: "desc" }, take: PAGE },
      },
    });
    if (!player) throw new NotFoundException("Không tìm thấy người chơi");
    return player;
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
        confirmToken: await this.jwt.signAsync(
          { sub: admin.sub, bodyHash, typ: "admin-confirm" },
          { secret: adminJwtSecret(), expiresIn: CONFIRM_TTL_SECONDS },
        ),
      };
    }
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
      await this.redis?.del(usedKey);
      throw error;
    }
  }

  // Mute chặn chat công cộng; ban khóa tài khoản và thu hồi phiên (login/refresh đã kiểm status)
  public async moderate(
    admin: AdminPayload,
    playerId: string,
    req: AdminModerateRequest,
  ) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: { account: true },
    });
    if (!player) throw new NotFoundException("Không tìm thấy người chơi");

    await this.prisma.$transaction(async (tx: Tx) => {
      if (req.action === "MUTE" || req.action === "UNMUTE")
        await tx.player.update({
          where: { id: playerId },
          data: {
            chatMutedUntil:
              req.action === "MUTE"
                ? new Date(Date.now() + req.minutes! * 60_000)
                : null,
          },
        });
      else
        await tx.account.update({
          where: { id: player.accountId },
          data: { status: req.action === "BAN" ? "BANNED" : "ACTIVE" },
        });
      await writeAudit(tx, {
        admin,
        action: `players.${req.action.toLowerCase()}`,
        targetType: "player",
        targetId: playerId,
        reason: req.reason,
        before: {
          status: player.account.status,
          chatMutedUntil: player.chatMutedUntil,
        },
        after: { action: req.action, minutes: req.minutes },
      });
    });
    // Access token cũ còn sống tới 15 phút: đánh dấu bị khóa để JwtStrategy chặn ngay
    if (req.action === "BAN") {
      await this.redis?.revokeRefreshToken(player.accountId);
      await this.redis?.set(
        `banned:${player.accountId}`,
        "1",
        ACCESS_TOKEN_TTL_SECONDS,
      );
    }
    if (req.action === "UNBAN")
      await this.redis?.del(`banned:${player.accountId}`);
    return { ok: true };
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
      changes: diffPaths(current.data, next),
    };
  }

  /** Publish (rollback = publish lại payload của bản cũ). Cần nhập lại TOTP: MFA cho thao tác production. */
  public async publishConfig(
    admin: AdminPayload,
    domain: string,
    payload: unknown,
    totp: string,
    reason: string,
  ) {
    const d = this.domain(domain);
    // Kiểm payload trước: payload sai không làm mất mã TOTP vừa nhập
    await this.config.validate(d, payload);
    const user = await this.prisma.adminUser.findUniqueOrThrow({
      where: { id: admin.sub },
    });
    if (!(await consumeTotp(this.redis, admin.sub, user.totpSecret, totp)))
      throw new UnauthorizedException("Mã xác thực không đúng hoặc đã dùng");
    const before = await this.config.get(d);
    // Audit ghi trong cùng transaction với bản publish: không có bản mới nào thiếu dấu vết
    const published = await this.config.publish(
      d,
      payload,
      admin.sub,
      (tx, next) =>
        writeAudit(tx, {
          admin,
          action: "config.publish",
          targetType: "config",
          targetId: `${d}@${next.version}`,
          reason,
          before: {
            version: before.version,
            changes: diffPaths(before.data, next.data),
          },
          after: { version: next.version },
        }),
    );
    return { domain: d, version: published.version };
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
  private async resolveItems(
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
