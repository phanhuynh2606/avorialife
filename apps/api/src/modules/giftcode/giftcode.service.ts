import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma } from "@avoria/database";
import { GameConfigService } from "../game-config/game-config.service";
import { lockPlayerRow } from "../../common/player-state";
import {
  MailAttachments,
  assertValidAttachments,
  sendMail,
} from "../mail/mail.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import {
  GIFTCODE_FAIL_WINDOW_SECONDS,
  GIFTCODE_MAX_FAILS,
} from "../../common/constants";

type Tx = Prisma.TransactionClient;

const invalid = () =>
  new BadRequestException({
    message: "Mã quà tặng không hợp lệ, kiểm tra lại từng ký tự",
    code: "CODE_INVALID",
  });

// Mã có thật nhưng không dùng được: nói rõ lý do, không tính là nhập sai (mã công khai, không lộ gì để dò)
const unavailable = (message: string) =>
  new BadRequestException({ message, code: "CODE_UNAVAILABLE" });

// Mã không phân biệt hoa thường, bỏ khoảng trắng hai đầu
const normalize = (code: string) => code.trim().toUpperCase();

@Injectable()
export class GiftcodeService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  /**
   * Tạo mã (Admin). ponytail: chưa có endpoint Admin + audit log; nối khi làm task 42 (đăng nhập admin, audit_logs).
   */
  public async create(
    input: {
      code: string;
      rewards: MailAttachments;
      maxUses?: number | null;
      startsAt?: Date | null;
      endsAt?: Date | null;
      createdBy?: string | null;
    },
    db: Tx | PrismaClient = this.prisma,
  ) {
    // Kiểm ngay lúc tạo: mã có thưởng hỏng sẽ lỗi mọi lần đổi mà không ai biết
    assertValidAttachments(input.rewards);
    try {
      return await db.giftCode.create({
        data: {
          ...input,
          code: normalize(input.code),
          rewards: input.rewards as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002")
        throw new ConflictException(`Mã ${normalize(input.code)} đã tồn tại`);
      throw error;
    }
  }

  // Đổi mã: mỗi người 1 lần (UNIQUE), không vượt số lượt; quà gửi vào Hộp thư cùng transaction
  public async redeem(playerId: string, rawCode: string, now = new Date()) {
    // Chống dò mã: quá số lần nhập sai trong cửa sổ thì chặn tạm
    const failKey = `giftcode:fail:${playerId}`;
    if (Number((await this.redis?.get(failKey)) ?? 0) >= GIFTCODE_MAX_FAILS)
      throw new HttpException(
        {
          message: "Nhập sai quá nhiều lần, thử lại sau",
          code: "TOO_MANY_ATTEMPTS",
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    try {
      return await this.redeemOnce(playerId, rawCode, now);
    } catch (error) {
      if (
        (error as { response?: { code?: string } }).response?.code ===
        "CODE_INVALID"
      )
        await this.redis?.incr(failKey, GIFTCODE_FAIL_WINDOW_SECONDS);
      throw error;
    }
  }

  private async redeemOnce(playerId: string, rawCode: string, now: Date) {
    const { data: mailCfg } = await this.config.get("mail");
    return this.prisma.$transaction(async (tx: Tx) => {
      await lockPlayerRow(tx, playerId);
      const gift = await tx.giftCode.findUnique({
        where: { code: normalize(rawCode) },
      });
      if (!gift) throw invalid();
      if (gift.disabled) throw unavailable("Mã quà tặng này đã ngừng sử dụng");
      if (gift.startsAt && gift.startsAt > now)
        throw unavailable("Mã quà tặng chưa tới ngày sử dụng");
      if (gift.endsAt && gift.endsAt <= now)
        throw unavailable("Mã quà tặng đã hết hạn");
      if (
        await tx.giftCodeRedemption.findUnique({
          where: { codeId_playerId: { codeId: gift.id, playerId } },
        })
      )
        throw new BadRequestException({
          message: "Bạn đã dùng mã này rồi",
          code: "CODE_USED",
        });

      // Tăng lượt có điều kiện: 2 người đổi lượt cuối cùng lúc thì chỉ 1 người được
      const taken = await tx.giftCode.updateMany({
        where: {
          id: gift.id,
          disabled: false,
          ...(gift.maxUses != null ? { used: { lt: gift.maxUses } } : {}),
        },
        data: { used: { increment: 1 } },
      });
      if (taken.count === 0) {
        const latest = await tx.giftCode.findUnique({ where: { id: gift.id } });
        throw unavailable(latest?.disabled
          ? "Mã quà tặng này đã ngừng sử dụng"
          : "Mã quà tặng đã hết lượt nhận");
      }
      await tx.giftCodeRedemption.create({
        data: { codeId: gift.id, playerId },
      });

      // Quà vào Hộp thư, người chơi tự bấm nhận (túi đầy thì nhận dần, không mất quà)
      const rewards = gift.rewards as MailAttachments;
      const mail = await sendMail(
        tx,
        playerId,
        {
          kind: "GIFTCODE",
          title: `Quà từ mã ${gift.code}`,
          attachments: rewards,
        },
        mailCfg,
        now,
      );
      return { code: gift.code, mailId: mail.id, rewards };
    });
  }
}
