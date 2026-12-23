import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { CreateChatReportRequest } from "@avoria/contracts";
import { Prisma, PrismaClient } from "@avoria/database";
import { lockPlayerRow } from "../../common/player-state";
import { GameConfigService } from "../game-config/game-config.service";
import {
  AppliedModerationResult,
  ModerationService,
} from "../admin/moderation.service";

type Tx = Prisma.TransactionClient;

@Injectable()
export class ChatService {
  private readonly moderation: ModerationService;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() moderation?: ModerationService,
  ) {
    this.moderation = moderation ?? new ModerationService();
  }

  /**
   * Ghi nhận báo cáo chat và tự động khóa chat 10 phút nếu đủ ngưỡng người báo cáo khác nhau
   * trong cửa sổ quy định (R1: khóa dòng target trước mọi đọc/ghi để serialize đồng thời).
   */
  public async createReport(
    reporterId: string,
    req: CreateChatReportRequest,
    now = new Date(),
  ) {
    if (reporterId === req.targetId) {
      throw new BadRequestException("Không thể tự báo cáo chính mình");
    }

    const { data: chatCfg } = await this.config.get("chat");
    const windowStart = new Date(
      now.getTime() - chatCfg.autoMuteWindowMinutes * 60_000,
    );

    const { report, modResult } = await this.prisma.$transaction(
      async (tx: Tx) => {
        await lockPlayerRow(tx, req.targetId);
        const target = await tx.player.findUnique({
          where: { id: req.targetId },
          select: { id: true },
        });
        if (!target) {
          throw new NotFoundException("Không tìm thấy người chơi bị báo cáo");
        }

        if (req.chatLogId) {
          const log = await tx.chatLog.findUnique({
            where: { id: req.chatLogId },
            select: { id: true, playerId: true, recipientId: true },
          });
          // Tin riêng chỉ người nhận mới báo cáo được.
          if (!log || log.playerId !== req.targetId || (log.recipientId && log.recipientId !== reporterId)) {
            throw new BadRequestException("Tin nhắn báo cáo không hợp lệ");
          }
        } else {
          const recentDup = await tx.chatReport.findFirst({
            where: {
              reporterId,
              targetId: req.targetId,
              chatLogId: null,
              state: "PENDING",
              createdAt: { gte: windowStart },
            },
            select: { id: true },
          });
          if (recentDup) {
            throw new ConflictException(
              "Bạn đã gửi báo cáo người chơi này gần đây",
            );
          }
        }

        let created;
        try {
          created = await tx.chatReport.create({
            data: {
              reporterId,
              targetId: req.targetId,
              chatLogId: req.chatLogId ?? null,
              reason: req.reason,
              state: "PENDING",
              createdAt: now,
            },
          });
        } catch (err) {
          if ((err as { code?: string }).code === "P2002") {
            throw new ConflictException("Bạn đã báo cáo tin nhắn này rồi");
          }
          throw err;
        }

        // Chính sách R1: tối đa 1 AUTO_MUTE mỗi cửa sổ 10 phút; Admin UNMUTE xóa hiệu lực các report trước đó
        const latestGate = await tx.moderationAction.findFirst({
          where: {
            playerId: req.targetId,
            kind: { in: ["AUTO_MUTE", "UNMUTE"] },
          },
          orderBy: { createdAt: "desc" },
          select: { kind: true, createdAt: true },
        });

        let applied: AppliedModerationResult | null = null;
        const alreadyAutoMutedInWindow =
          latestGate?.kind === "AUTO_MUTE" &&
          latestGate.createdAt > windowStart;

        if (!alreadyAutoMutedInWindow) {
          const effectiveSince =
            latestGate?.kind === "UNMUTE" && latestGate.createdAt > windowStart
              ? latestGate.createdAt
              : windowStart;

          const distinctReporters = await tx.chatReport.findMany({
            where: {
              targetId: req.targetId,
              state: "PENDING",
              createdAt: { gte: effectiveSince },
            },
            distinct: ["reporterId"],
            select: { reporterId: true },
          });

          if (distinctReporters.length >= chatCfg.autoMuteReportThreshold) {
            applied = await this.moderation.applyInTx(tx, {
              targetId: req.targetId,
              kind: "AUTO_MUTE",
              minutes: chatCfg.autoMuteDurationMinutes,
              reason: `Tự động khóa chat ${chatCfg.autoMuteDurationMinutes} phút (${distinctReporters.length} báo cáo trong ${chatCfg.autoMuteWindowMinutes} phút)`,
              now,
            });
          }
        }

        return { report: created, modResult: applied };
      },
    );

    if (modResult) {
      await this.moderation.syncAfterCommit(modResult);
    }

    return {
      id: report.id,
      state: report.state,
      autoMuted: !!modResult,
      mutedUntil: modResult?.chatMutedUntil?.toISOString() ?? null,
    };
  }
}
