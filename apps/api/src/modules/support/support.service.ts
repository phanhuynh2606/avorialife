import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient, Prisma, type SupportTicket } from "@avoria/database";
import { SupportDiagnosticsSchema } from "@avoria/contracts";
import type {
  AdminSupportListQuery,
  AdminSupportListResponse,
  AdminSupportTicket,
  SupportAdminUpdate,
  SupportCompensation,
  SupportCreate,
  SupportTicketView,
} from "@avoria/contracts";
import { getGameDayStart } from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { sendMail, type MailItem } from "../mail/mail.service";
import { writeAudit } from "../admin/audit";
import type { AdminPayload } from "../admin/admin-rbac";
import { parseImageDataUrls } from "../feedback/feedback.service";
import { lockPlayerRow } from "../../common/player-state";

// Chặn spam: mỗi người tối đa chừng này phiếu mỗi ngày game
const DAILY_LIMIT = 3;
const ADMIN_PAGE = 50;

// Ảnh (bytea) chỉ kéo khi xem chi tiết
type Row = Omit<SupportTicket, "images" | "diagnostics">;
const listSelect = {
  id: true, playerId: true, category: true, status: true, title: true, body: true,
  imageTypes: true, adminReply: true, compensation: true, createdAt: true, updatedAt: true,
} as const;
const adminSelect = { ...listSelect, player: { select: { displayName: true } } } as const;

const view = (t: Row): SupportTicketView => ({
  id: t.id,
  category: t.category as SupportTicketView["category"],
  status: t.status as SupportTicketView["status"],
  title: t.title,
  body: t.body,
  imageCount: t.imageTypes.length,
  adminReply: t.adminReply,
  compensation: (t.compensation as SupportCompensation | null) ?? null,
  createdAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
});
const adminView = (t: Row & { player: { displayName: string } }): AdminSupportTicket => ({
  ...view(t),
  playerId: t.playerId,
  playerName: t.player.displayName,
});
const dataUrls = (images: Uint8Array[], types: string[]) =>
  images.map((b, i) => `data:${types[i] ?? "image/webp"};base64,${Buffer.from(b).toString("base64")}`);

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
  ) {}

  // Khoá dòng người chơi: gửi song song nhiều request không vượt được trần phiếu/ngày
  public async create(playerId: string, input: SupportCreate, now = new Date()) {
    const images = parseImageDataUrls(input.images);
    return this.prisma.$transaction(async (tx) => {
      await lockPlayerRow(tx, playerId);
      const today = await tx.supportTicket.count({
        where: { playerId, createdAt: { gte: getGameDayStart(now) } },
      });
      if (today >= DAILY_LIMIT)
        throw new HttpException(
          { message: `Mỗi ngày gửi tối đa ${DAILY_LIMIT} phiếu hỗ trợ, mai bạn gửi tiếp nhé`, code: "SUPPORT_LIMIT" },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      const t = await tx.supportTicket.create({
        data: {
          playerId,
          category: input.category,
          title: input.title,
          body: input.body,
          diagnostics: input.diagnostics,
          images: images.map((i) => i.bytes),
          imageTypes: images.map((i) => i.type),
        },
        select: listSelect,
      });
      return view(t);
    });
  }

  public async mine(playerId: string) {
    const rows = await this.prisma.supportTicket.findMany({
      where: { playerId },
      orderBy: [{ createdAt: "desc" }],
      take: 50,
      select: listSelect,
    });
    return rows.map(view);
  }

  /** Người chơi chỉ xem được phiếu của mình: phiếu người khác trả 404 như không tồn tại. */
  public async detail(playerId: string, id: string) {
    const t = await this.prisma.supportTicket.findFirst({ where: { id, playerId } });
    if (!t) throw new NotFoundException("Không có phiếu này");
    return { ...view(t), images: dataUrls(t.images, t.imageTypes) };
  }

  public async adminList(q: AdminSupportListQuery): Promise<AdminSupportListResponse> {
    const rows = await this.prisma.supportTicket.findMany({
      where: { status: q.status, category: q.category },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: ADMIN_PAGE + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      select: adminSelect,
    });
    const page = rows.slice(0, ADMIN_PAGE);
    return {
      items: page.map(adminView),
      nextCursor: rows.length > ADMIN_PAGE ? page[page.length - 1]!.id : null,
    };
  }

  public async adminDetail(id: string) {
    const t = await this.prisma.supportTicket.findUnique({
      where: { id },
      include: { player: { select: { displayName: true } } },
    });
    if (!t) throw new NotFoundException("Không có phiếu này");
    return {
      ...adminView(t),
      images: dataUrls(t.images, t.imageTypes),
      diagnostics: SupportDiagnosticsSchema.safeParse(t.diagnostics).data,
    };
  }

  /** Đổi trạng thái/trả lời; có câu trả lời mới thì gửi thư báo vào Hộp thư người chơi. */
  public async adminUpdate(admin: AdminPayload, id: string, input: SupportAdminUpdate) {
    const { data: mailCfg } = await this.config.get("mail");
    return this.prisma.$transaction(async (tx) => {
      // Khoá dòng phiếu: 2 Admin lưu cùng lúc thì người sau thấy câu trả lời của người trước, không gửi trùng thư
      await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${id} FOR UPDATE`;
      const before = await tx.supportTicket.findUnique({ where: { id }, select: adminSelect });
      if (!before) throw new NotFoundException("Không có phiếu này");
      const after = await tx.supportTicket.update({
        where: { id },
        data: {
          status: input.status,
          ...(input.adminReply !== undefined ? { adminReply: input.adminReply } : {}),
        },
        select: adminSelect,
      });
      if (after.adminReply && after.adminReply !== before.adminReply)
        await sendMail(
          tx,
          before.playerId,
          {
            kind: "SYSTEM",
            title: "Ban quản trị đã trả lời phiếu hỗ trợ",
            body: `Phiếu "${before.title}": ${after.adminReply}`,
          },
          mailCfg,
        );
      await writeAudit(tx, {
        admin,
        action: "support.update",
        targetType: "support_ticket",
        targetId: id,
        reason: input.reason,
        before: { status: before.status, adminReply: before.adminReply },
        after: { status: after.status, adminReply: after.adminReply },
      });
      return adminView(after);
    });
  }

  /** Người nhận cho bản xem trước đền bù; phiếu đã đền bù thì chặn ngay từ bước 1. */
  public async compensationTarget(id: string) {
    const t = await this.prisma.supportTicket.findUnique({
      where: { id },
      select: { playerId: true, compensation: true, player: { select: { displayName: true } } },
    });
    if (!t) throw new NotFoundException("Không có phiếu này");
    if (t.compensation) throw new ConflictException("Phiếu này đã được đền bù");
    return { playerId: t.playerId, playerName: t.player.displayName };
  }

  /** Đền bù 1 lần/phiếu qua Hộp thư ADMIN (nhận thư mới ghi ledger); giữ chỗ bằng điều kiện compensation IS NULL. */
  public async compensate(
    admin: AdminPayload,
    id: string,
    gift: { xu: number; items: MailItem[] },
    reason: string,
  ) {
    const { data: mailCfg } = await this.config.get("mail");
    const compensation: SupportCompensation = {
      xu: gift.xu,
      items: gift.items.map((i) => ({ code: i.code, name: i.name, quantity: i.quantity })),
    };
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.supportTicket.updateMany({
        where: { id, compensation: { equals: Prisma.DbNull } },
        data: { compensation: compensation as unknown as Prisma.InputJsonValue },
      });
      if (!claimed.count) {
        const exists = await tx.supportTicket.count({ where: { id } });
        if (!exists) throw new NotFoundException("Không có phiếu này");
        throw new ConflictException("Phiếu này đã được đền bù");
      }
      const t = await tx.supportTicket.findUniqueOrThrow({ where: { id }, select: adminSelect });
      const mail = await sendMail(
        tx,
        t.playerId,
        {
          kind: "ADMIN",
          title: "Đền bù từ Ban quản trị",
          body: `Phiếu hỗ trợ "${t.title}": ${reason}`,
          attachments: gift,
          dedupeKey: `support-comp:${id}`,
        },
        mailCfg,
      );
      await writeAudit(tx, {
        admin,
        action: "support.compensate",
        targetType: "support_ticket",
        targetId: id,
        reason,
        after: { playerId: t.playerId, ...compensation, mailId: mail.id },
      });
      return adminView(t);
    });
  }
}
