import { Injectable, NotFoundException, Optional } from "@nestjs/common";
import { ModerationKind, Prisma } from "@avoria/database";
import { OPS_CACHE_KEY } from "@avoria/contracts";
import { ACCESS_TOKEN_TTL_SECONDS } from "../../common/constants";
import { lockPlayerRow } from "../../common/player-state";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { AdminPayload } from "./admin-rbac";
import { writeAudit } from "./audit";

type Tx = Prisma.TransactionClient;

export const MODERATION_EVENTS_CHANNEL = "moderation:events";
export const BANNED_WORDS_CACHE_KEY = OPS_CACHE_KEY.BANNED_WORDS;
export const BANNED_WORDS_CHANNEL = "chat:banned_words_changed";

export interface ApplyModerationInput {
  targetId: string;
  kind: ModerationKind;
  reason: string;
  minutes?: number;
  admin?: AdminPayload;
  reportId?: string;
  auditAction?: string;
  now?: Date;
}

export interface AppliedModerationResult {
  playerId: string;
  accountId: string;
  kind: ModerationKind;
  chatMutedUntil: Date | null;
  accountStatus: "ACTIVE" | "BANNED" | "SUSPENDED";
}

/**
 * Thao tác moderation dùng chung cho Admin moderate, Admin resolve report và Auto-mute (R1, R2).
 * Bắt buộc chạy sau hoặc kèm khóa dòng Player (`SELECT ... FOR UPDATE`) để serialize các request cùng target.
 */
@Injectable()
export class ModerationService {
  constructor(@Optional() private readonly redis?: RedisTokenService) {}

  public async applyInTx(
    tx: Tx,
    input: ApplyModerationInput,
  ): Promise<AppliedModerationResult> {
    const now = input.now ?? new Date();
    // Khóa dòng Player trước khi đọc/ghi mọi trạng thái moderation để tránh race & deadlock
    await lockPlayerRow(tx, input.targetId);
    const player = await tx.player.findUnique({
      where: { id: input.targetId },
      include: { account: { select: { id: true, status: true } } },
    });
    if (!player) throw new NotFoundException("Không tìm thấy người chơi");

    let nextMutedUntil: Date | null = player.chatMutedUntil;
    let nextAccountStatus = player.account.status;

    if (input.kind === "AUTO_MUTE") {
      const candidate = new Date(
        now.getTime() + (input.minutes ?? 10) * 60_000,
      );
      // Không bao giờ rút ngắn án mute dài hơn hiện có (ví dụ Admin đã mute 24h)
      nextMutedUntil =
        player.chatMutedUntil && player.chatMutedUntil > candidate
          ? player.chatMutedUntil
          : candidate;
      await tx.player.update({
        where: { id: input.targetId },
        data: { chatMutedUntil: nextMutedUntil },
      });
    } else if (input.kind === "MUTE") {
      nextMutedUntil = new Date(now.getTime() + input.minutes! * 60_000);
      await tx.player.update({
        where: { id: input.targetId },
        data: { chatMutedUntil: nextMutedUntil },
      });
    } else if (input.kind === "UNMUTE") {
      nextMutedUntil = null;
      await tx.player.update({
        where: { id: input.targetId },
        data: { chatMutedUntil: null },
      });
    } else if (input.kind === "BAN" || input.kind === "UNBAN") {
      nextAccountStatus = input.kind === "BAN" ? "BANNED" : "ACTIVE";
      await tx.account.update({
        where: { id: player.accountId },
        data: { status: nextAccountStatus },
      });
    }

    await tx.moderationAction.create({
      data: {
        playerId: input.targetId,
        kind: input.kind,
        reason: input.reason,
        until:
          input.kind === "MUTE" || input.kind === "AUTO_MUTE"
            ? nextMutedUntil
            : null,
        adminId: input.admin?.sub ?? null,
        reportId: input.reportId ?? null,
        createdAt: now,
      },
    });

    if (input.admin) {
      await writeAudit(tx, {
        admin: input.admin,
        action: input.auditAction ?? `players.${input.kind.toLowerCase()}`,
        targetType: "player",
        targetId: input.targetId,
        reason: input.reason,
        before: {
          status: player.account.status,
          chatMutedUntil: player.chatMutedUntil,
        },
        after: {
          kind: input.kind,
          status: nextAccountStatus,
          chatMutedUntil: nextMutedUntil,
          minutes: input.minutes,
          reportId: input.reportId,
        },
      });
    }

    return {
      playerId: input.targetId,
      accountId: player.accountId,
      kind: input.kind,
      chatMutedUntil: nextMutedUntil,
      accountStatus: nextAccountStatus,
    };
  }

  /**
   * Đồng bộ Redis & đẩy sự kiện sang realtime sau khi DB đã commit (R2).
   * Thử lại ngắn (3 lần) khi Redis chập chờn; DB vẫn là nguồn chuẩn khi realtime đối chiếu định kỳ.
   */
  public async syncAfterCommit(res: AppliedModerationResult): Promise<void> {
    if (!this.redis) return;
    const delays = [0, 150, 300];
    for (let i = 0; i < delays.length; i++) {
      if (delays[i]! > 0) {
        await new Promise((r) => setTimeout(r, delays[i]!));
      }
      try {
        if (res.kind === "BAN") {
          await this.redis.revokeRefreshToken(res.accountId);
          await this.redis.set(
            `banned:${res.accountId}`,
            "1",
            ACCESS_TOKEN_TTL_SECONDS,
          );
        } else if (res.kind === "UNBAN") {
          await this.redis.del(`banned:${res.accountId}`);
        }

        if (
          res.kind === "BAN" ||
          res.kind === "UNBAN" ||
          res.kind === "MUTE" ||
          res.kind === "AUTO_MUTE" ||
          res.kind === "UNMUTE"
        ) {
          await this.redis.publish(
            MODERATION_EVENTS_CHANNEL,
            JSON.stringify({
              type: res.kind,
              accountId: res.accountId,
              playerId: res.playerId,
              until: res.chatMutedUntil?.toISOString() ?? null,
            }),
          );
        }
        return;
      } catch (error) {
        if (i === delays.length - 1) {
          console.error(
            "[Moderation] Redis sync failed after retries; DB reconciliation will enforce state",
            error,
          );
        }
      }
    }
  }
}
