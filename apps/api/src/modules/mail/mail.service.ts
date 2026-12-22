import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  ATTENDANCE_FUN_TICKET_CODE,
  GameplayConfig,
  SHIPPER_CLASS,
  SHIPPER_INVITE_LETTER,
  shipperUnlockLevel,
} from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { lockPlayer } from "../../common/player-state";
import {
  ItemDefInput,
  addInventoryItem,
  countInventoryItem,
  inventoryRoom,
  withCurrentPrice,
} from "../../common/inventory";

type Tx = Prisma.TransactionClient;

// Thư đã nhận dở (túi đầy) không hết hạn nữa: người chơi không mất đồ chỉ vì túi đầy
const NEVER_EXPIRES = new Date("9999-12-31T00:00:00Z");

// Nguồn gửi thư; ADMIN (bồi thường) giữ lâu hơn
export type MailKind =
  "SYSTEM" | "ADMIN" | "GIFTCODE" | "MARKET" | "EVENT" | "GIFT" | "COMEBACK" | "GUILD";

export interface MailItem extends ItemDefInput {
  quantity: number;
}
/** Phần đính kèm còn lại chưa nhận; lưu cả định nghĩa vật phẩm để thư không phụ thuộc config sau này. */
export interface MailAttachments {
  xu?: number;
  items?: MailItem[];
  titleCode?: string;
}

/** Chặn đính kèm âm/lẻ: thư Xu âm sẽ trừ tiền người nhận. Dùng cả khi tạo giftcode. */
export function assertValidAttachments({
  xu = 0,
  items = [],
}: MailAttachments) {
  if (
    xu < 0 ||
    !Number.isInteger(xu) ||
    items.some((i) => !Number.isInteger(i.quantity) || i.quantity <= 0)
  )
    throw new BadRequestException("Đính kèm thư không hợp lệ");
}

/**
 * Gửi thư trong transaction của nơi phát thưởng (giftcode, chợ hết hạn, sự kiện, admin…).
 * Thư ADMIN giữ adminExpireDays, còn lại expireDays.
 */
export async function sendMail(
  tx: Tx | PrismaClient,
  playerId: string,
  mail: {
    kind: MailKind;
    title: string;
    body?: string;
    attachments?: MailAttachments;
    dedupeKey?: string;
    keepUntilClaimed?: boolean;
  },
  cfg: GameplayConfig["mail"],
  now = new Date(),
) {
  assertValidAttachments(mail.attachments ?? {});
  const days = mail.kind === "ADMIN" ? cfg.adminExpireDays : cfg.expireDays;
  const data = {
      playerId,
      kind: mail.kind,
      title: mail.title,
      body: mail.body ?? "",
      attachments: (mail.attachments ?? {}) as Prisma.InputJsonValue,
      expiresAt: mail.keepUntilClaimed ? NEVER_EXPIRES : new Date(now.getTime() + days * 86_400_000),
      dedupeKey: mail.dedupeKey,
  };
  return mail.dedupeKey
    ? tx.mail.upsert({ where: { dedupeKey: mail.dedupeKey }, create: data, update: {} })
    : tx.mail.create({ data });
}

@Injectable()
export class MailService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
  ) {}

  // Thư còn hạn, mới nhất trước; thư hết hạn coi như đã xóa (không cần job dọn)
  public async list(playerId: string, now = new Date()) {
    await this.ensureShipperInvite(playerId, now);
    const mails = await this.prisma.mail.findMany({
      where: { playerId, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
    });
    return mails.map((m) => ({
      id: m.id,
      kind: m.kind,
      title: m.title,
      body: m.body,
      attachments: m.attachments as MailAttachments,
      expiresAt: m.expiresAt,
      claimed: !!m.claimedAt,
      createdAt: m.createdAt,
    }));
  }

  private async ensureShipperInvite(playerId: string, now: Date) {
    const dedupeKey = `shipper:invite:${playerId}`;
    const [sent, player, { data: shipper }] = await Promise.all([
      this.prisma.mail.findUnique({ where: { dedupeKey }, select: { id: true } }),
      this.prisma.player.findUnique({ where: { id: playerId }, select: { level: true } }),
      this.config.get("shipper"),
    ]);
    const motorbikeLevel = shipperUnlockLevel(shipper, SHIPPER_CLASS.MOTO);
    if (sent || !player || player.level < motorbikeLevel - 1) return;

    const { data: mail } = await this.config.get("mail");
    await this.prisma.$transaction(async (tx) => {
      await lockPlayer(tx, playerId);
      await sendMail(tx, playerId, {
        kind: "SYSTEM",
        title: SHIPPER_INVITE_LETTER.title,
        body: SHIPPER_INVITE_LETTER.body.replace("{level}", String(motorbikeLevel)),
        dedupeKey,
      }, mail, now);
    });
  }

  public async claim(playerId: string, mailId: string, now = new Date()) {
    const { data: inv } = await this.config.get("inventory");
    return this.prisma.$transaction(async (tx: Tx) => {
      await lockPlayer(tx, playerId);
      const mail = await tx.mail.findFirst({ where: { id: mailId, playerId } });
      if (!mail) throw new NotFoundException("Không tìm thấy thư");
      if (mail.claimedAt) throw new ConflictException("Thư đã nhận rồi");
      if (mail.expiresAt <= now)
        throw new BadRequestException({
          message: "Thư đã hết hạn",
          code: "MAIL_EXPIRED",
        });
      const res = await this.take(tx, playerId, mail, inv, now);
      if (!res.xu && !res.tickets && !res.items.length && res.remaining.length)
        throw new BadRequestException({
          message: "Túi đồ đã đầy, hãy bán hoặc cất bớt đồ rồi nhận lại",
          code: "INVENTORY_FULL",
        });
      return res;
    });
  }

  // Nhận lần lượt mọi thư còn hạn; túi đầy giữa chừng thì phần còn lại nằm trong thư
  public async claimAll(playerId: string, now = new Date()) {
    const { data: inv } = await this.config.get("inventory");
    return this.prisma.$transaction(async (tx: Tx) => {
      await lockPlayer(tx, playerId);
      const mails = await tx.mail.findMany({
        where: { playerId, claimedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: "asc" },
      });
      const results = [];
      for (const m of mails)
        results.push(await this.take(tx, playerId, m, inv, now));
      return { mails: results };
    });
  }

  // Xu và Phiếu Giải Trí cũ nhận 1 lần qua ledger (key theo mail id); đồ nhận tới khi túi đầy, phần dư ghi lại vào thư
  private async take(
    tx: Tx,
    playerId: string,
    mail: { id: string; kind: string; attachments: Prisma.JsonValue },
    inv: GameplayConfig["inventory"],
    now: Date,
  ) {
    const att = (mail.attachments ?? {}) as MailAttachments;
    if (mail.kind === "EVENT" && att.titleCode)
      await tx.playerTitle.createMany({
        data: [{ playerId, titleCode: att.titleCode }],
        skipDuplicates: true,
      });
    const xu = att.xu ?? 0;
    // Xu từ giftcode/Admin ghi đúng nguồn để báo cáo kinh tế tách được
    const reason =
      mail.kind === "GIFTCODE"
        ? "GIFTCODE"
        : mail.kind === "ADMIN"
          ? "ADMIN_ADJUST"
          : mail.kind === "COMEBACK"
            ? "COMEBACK"
            : mail.kind === "GUILD"
              ? "GUILD_REWARD"
              : "MAIL_CLAIM";
    if (xu > 0)
      await applyLedger(
        tx,
        playerId,
        [{ currency: "GOLD", delta: BigInt(xu) }],
        reason,
        { type: "mail", id: mail.id },
        `mail:${mail.id}`,
      );
    // Phiếu Giải Trí cũ (vật phẩm fun_ticket) cộng thẳng vào ví, không cần chỗ trong túi.
    // Khóa riêng `:tickets`: thư nhận dở dưới bản cũ đã ghi Xu theo `mail:<id>` mà phiếu còn nằm lại trong thư.
    const tickets = (att.items ?? []).reduce(
      (sum, item) => item.code === ATTENDANCE_FUN_TICKET_CODE ? sum + item.quantity : sum,
      0,
    );
    if (tickets > 0)
      await applyLedger(
        tx,
        playerId,
        [{ currency: "TICKET", delta: BigInt(tickets) }],
        reason,
        { type: "mail", id: mail.id },
        `mail:${mail.id}:tickets`,
      );

    const received: { code: string; quantity: number }[] = [];
    const left: MailItem[] = [];
    const { restTicket } = (await this.config.get("quest")).data.weeklyRewards;
    for (const item of att.items ?? []) {
      if (item.code === ATTENDANCE_FUN_TICKET_CODE) continue; // đã cộng vào ví ở trên
      // Phiếu Nghỉ giữ tối đa restTicket.max: phần vượt nằm lại trong thư
      const cap =
        item.code === restTicket.code
          ? Math.max(
              0,
              restTicket.max -
                (await countInventoryItem(tx, playerId, item.code, true)),
            )
          : item.quantity;
      const n = Math.min(
        item.quantity,
        cap,
        await inventoryRoom(tx, playerId, item.code, inv),
      );
      if (n > 0) {
        const { quantity: _q, ...def } = item;
        await addInventoryItem(
          tx,
          playerId,
          await withCurrentPrice(tx, def),
          n,
          inv,
        );
        received.push({ code: item.code, quantity: n });
      }
      if (item.quantity > n)
        left.push({ ...item, quantity: item.quantity - n });
    }

    await tx.mail.update({
      where: { id: mail.id },
      data: {
        attachments: (left.length
          ? { items: left }
          : {}) as Prisma.InputJsonValue,
        claimedAt: left.length ? null : now,
        ...(left.length && (received.length || xu || tickets)
          ? { expiresAt: NEVER_EXPIRES }
          : {}),
      },
    });
    return {
      id: mail.id,
      xu,
      tickets,
      items: received,
      ...(mail.kind === "EVENT" && att.titleCode && { titleCode: att.titleCode }),
      remaining: left,
      complete: !left.length,
    };
  }
}
