import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { PrismaClient, type Feedback } from "@avoria/database";
import type {
  FeedbackAdminUpdate,
  FeedbackCreate,
  FeedbackListQuery,
  FeedbackListResponse,
  FeedbackView,
} from "@avoria/contracts";
import { getGameDayStart } from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { sendMail } from "../mail/mail.service";
import { writeAudit } from "../admin/audit";
import type { AdminPayload } from "../admin/admin-rbac";

// Chặn spam: mỗi người tối đa chừng này góp ý mỗi ngày game
const DAILY_LIMIT = 3;
const PAGE_SIZE = 20;

// Ảnh (bytea) không kéo khi liệt kê; số ảnh đọc từ imageTypes
type Row = Omit<Feedback, "images"> & { player: { displayName: string } };

/** data URL (đã qua schema imageDataUrl) → bytes lưu bytea; dùng chung với phiếu hỗ trợ. */
export const parseImageDataUrls = (urls: string[]) =>
  urls.map((url) => ({
    type: url.slice(5, url.indexOf(";")),
    bytes: Buffer.from(url.slice(url.indexOf(",") + 1), "base64"),
  }));

@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
  ) {}

  private view(f: Row, me: string | null, voted: boolean): FeedbackView {
    return {
      id: f.id,
      category: f.category as FeedbackView["category"],
      status: f.status as FeedbackView["status"],
      title: f.title,
      body: f.body,
      author: f.player.displayName,
      imageCount: f.imageTypes.length,
      votes: f.votes,
      votedByMe: voted,
      mine: f.playerId === me,
      adminReply: f.adminReply,
      rewardXu: f.rewardXu,
      createdAt: f.createdAt.toISOString(),
    };
  }

  private readonly listSelect = {
    id: true, playerId: true, category: true, status: true, title: true, body: true,
    imageTypes: true, votes: true, adminReply: true, rewardXu: true, createdAt: true,
    updatedAt: true, player: { select: { displayName: true } },
  } as const;

  private async withVotes(rows: Row[], me: string | null) {
    const voted = me
      ? new Set(
          (
            await this.prisma.feedbackVote.findMany({
              where: { playerId: me, feedbackId: { in: rows.map((r) => r.id) } },
              select: { feedbackId: true },
            })
          ).map((v) => v.feedbackId),
        )
      : new Set<string>();
    return rows.map((r) => this.view(r, me, voted.has(r.id)));
  }

  public async list(q: FeedbackListQuery, me: string | null): Promise<FeedbackListResponse> {
    // Token hết hạn thì guard tuỳ chọn trả null; báo 401 để client refresh thay vì trả nhầm danh sách chung
    if (q.mine && !me) throw new UnauthorizedException("Hãy đăng nhập để xem góp ý của bạn");
    const rows = await this.prisma.feedback.findMany({
      where: {
        status: q.status,
        category: q.category,
        playerId: q.mine && me ? me : undefined,
      },
      orderBy: q.sort === "new" ? [{ createdAt: "desc" }, { id: "desc" }] : [{ votes: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      select: this.listSelect,
    });
    const page = rows.slice(0, PAGE_SIZE);
    return {
      items: await this.withVotes(page, me),
      nextCursor: rows.length > PAGE_SIZE ? page[page.length - 1]!.id : null,
    };
  }

  public async create(playerId: string, input: FeedbackCreate, now = new Date()) {
    const today = await this.prisma.feedback.count({
      where: { playerId, createdAt: { gte: getGameDayStart(now) } },
    });
    if (today >= DAILY_LIMIT)
      throw new HttpException(
        { message: `Mỗi ngày gửi tối đa ${DAILY_LIMIT} góp ý, mai bạn gửi tiếp nhé`, code: "FEEDBACK_LIMIT" },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const images = parseImageDataUrls(input.images);
    const f = await this.prisma.feedback.create({
      data: {
        playerId,
        category: input.category,
        title: input.title,
        body: input.body,
        images: images.map((i) => i.bytes),
        imageTypes: images.map((i) => i.type),
      },
      include: { player: { select: { displayName: true } } },
    });
    return this.view(f, playerId, false);
  }

  /** Bấm lần nữa = bỏ vote; đếm lại từ bảng vote để không lệch khi bấm dồn. */
  public async toggleVote(playerId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const exists = await tx.feedback.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new NotFoundException("Không có góp ý này");
      const removed = await tx.feedbackVote.deleteMany({ where: { feedbackId: id, playerId } });
      if (!removed.count)
        await tx.feedbackVote.createMany({ data: [{ feedbackId: id, playerId }], skipDuplicates: true });
      const votes = await tx.feedbackVote.count({ where: { feedbackId: id } });
      await tx.feedback.update({ where: { id }, data: { votes } });
      return { votes, votedByMe: !removed.count };
    });
  }

  public async image(id: string, index: number) {
    const f = await this.prisma.feedback.findUnique({ where: { id }, select: { images: true, imageTypes: true } });
    const bytes = f?.images[index];
    if (!f || !bytes) throw new NotFoundException("Không có ảnh này");
    return { type: f.imageTypes[index] ?? "image/webp", bytes: Buffer.from(bytes) };
  }

  public async adminList(status?: string) {
    const rows = await this.prisma.feedback.findMany({
      where: { status },
      orderBy: [{ createdAt: "desc" }],
      take: 200,
      select: this.listSelect,
    });
    return (await this.withVotes(rows, null)).map((v, i) => ({ ...v, playerId: rows[i]!.playerId }));
  }

  /** Đổi trạng thái/trả lời; thưởng Xu chỉ gửi 1 lần qua Hộp thư (dedupeKey) và ghi audit cùng transaction. */
  public async adminUpdate(admin: AdminPayload, id: string, input: FeedbackAdminUpdate) {
    const { data: mailCfg } = await this.config.get("mail");
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.feedback.findUnique({
        where: { id },
        select: this.listSelect,
      });
      if (!before) throw new NotFoundException("Không có góp ý này");
      const reward = before.rewardXu === 0 && input.rewardXu > 0 ? input.rewardXu : 0;
      const after = await tx.feedback.update({
        where: { id },
        data: {
          status: input.status,
          ...(input.adminReply !== undefined ? { adminReply: input.adminReply } : {}),
          ...(reward ? { rewardXu: reward } : {}),
        },
        select: this.listSelect,
      });
      if (reward)
        await sendMail(
          tx,
          before.playerId,
          {
            kind: "ADMIN",
            title: "Cảm ơn góp ý của bạn",
            body: `Góp ý "${before.title}" đã được ghi nhận. Gửi bạn ${reward} Xu cảm ơn!`,
            attachments: { xu: reward },
            dedupeKey: `feedback-reward:${id}`,
          },
          mailCfg,
        );
      await writeAudit(tx, {
        admin,
        action: "feedback.update",
        targetType: "feedback",
        targetId: id,
        reason: input.reason,
        before: { status: before.status, adminReply: before.adminReply, rewardXu: before.rewardXu },
        after: { status: after.status, adminReply: after.adminReply, rewardXu: after.rewardXu },
      });
      return { ...(await this.withVotes([after], null))[0]!, playerId: after.playerId };
    });
  }
}
