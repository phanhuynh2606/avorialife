import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaClient, type Prisma } from "@avoria/database";
import type { DirectMessage } from "@avoria/contracts";
import { marriagePair as pair, prepareChatMessage } from "@avoria/domain";
import { DEFAULT_BANNED_WORDS } from "@avoria/game-config";
import { lockPlayerRow } from "../../common/player-state";
import { GameConfigService } from "../game-config/game-config.service";

const HISTORY_LIMIT = 50;

/** Khóa hội thoại riêng của từng cặp: ngữ cảnh báo cáo của Admin không lẫn tin của cặp khác. */
function conversation(a: string, b: string) {
  const { playerAId, playerBId } = pair(a, b);
  return { zoneId: playerAId.replaceAll("-", ""), channel: playerBId.replaceAll("-", "") };
}

const SELECT = { id: true, playerId: true, message: true, createdAt: true } satisfies Prisma.ChatLogSelect;
const view = (row: { id: string; playerId: string; message: string; createdAt: Date }): DirectMessage => ({
  id: row.id, senderId: row.playerId, message: row.message, createdAt: row.createdAt.toISOString(),
});

/** Nhắn tin riêng giữa hai người đã là bạn. */
@Injectable()
export class MessageService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
  ) {}

  private async assertCanTalk(db: Prisma.TransactionClient | PrismaClient, a: string, b: string) {
    const [friendship, block] = await Promise.all([
      db.friendship.findUnique({ where: { playerAId_playerBId: pair(a, b) }, select: { state: true } }),
      db.playerBlock.findFirst({
        where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
        select: { blockerId: true },
      }),
    ]);
    if (block || friendship?.state !== "ACCEPTED")
      throw new ForbiddenException("Chỉ nhắn tin được với bạn bè");
  }

  /** Các tin gần nhất, cũ trước mới sau. Đang mở hội thoại nên tin của bạn được tính là đã đọc. */
  public async list(meId: string, friendId: string): Promise<DirectMessage[]> {
    await this.assertCanTalk(this.prisma, meId, friendId);
    const rows = await this.prisma.chatLog.findMany({
      where: conversation(meId, friendId),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: HISTORY_LIMIT,
      select: SELECT,
    });
    await this.prisma.chatLog.updateMany({
      where: { recipientId: meId, playerId: friendId, readAt: null },
      data: { readAt: new Date() },
    });
    return rows.reverse().map(view);
  }

  public async send(meId: string, friendId: string, raw: string, now = new Date()): Promise<DirectMessage> {
    const { data: chat } = await this.config.get("chat");
    return this.prisma.$transaction(async (tx) => {
      // Khóa người gửi để gửi song song không vượt giới hạn tốc độ.
      await lockPlayerRow(tx, meId);
      const me = await tx.player.findUnique({ where: { id: meId }, select: { username: true, chatMutedUntil: true } });
      if (!me) throw new NotFoundException("Không tìm thấy người chơi");
      if (me.chatMutedUntil && me.chatMutedUntil > now)
        throw new ForbiddenException("Bạn đang bị khóa chat");
      await this.assertCanTalk(tx, meId, friendId);

      const recent = await tx.chatLog.findMany({
        where: { playerId: meId, recipientId: { not: null }, createdAt: { gt: new Date(now.getTime() - chat.windowMs) } },
        orderBy: { createdAt: "desc" },
        take: chat.maxPerWindow,
        select: { createdAt: true },
      });
      if (recent.length >= chat.maxPerWindow || (recent[0] && now.getTime() - recent[0].createdAt.getTime() < chat.minIntervalMs))
        throw new HttpException("Bạn nhắn quá nhanh, chờ vài giây rồi gửi lại", HttpStatus.TOO_MANY_REQUESTS);

      const words = await tx.chatBannedWord.findMany({ select: { word: true } });
      const prepared = prepareChatMessage(raw, [...DEFAULT_BANNED_WORDS, ...words.map((w) => w.word)], chat.maxLength);
      if (!prepared.ok) throw new BadRequestException(prepared.error);
      return view(await tx.chatLog.create({
        data: {
          ...conversation(meId, friendId), playerId: meId, recipientId: friendId,
          username: me.username, message: prepared.message, createdAt: now,
        },
        select: SELECT,
      }));
    });
  }
}
