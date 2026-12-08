import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ReferralOverview } from "@avoria/contracts";
import { applyLedger, Prisma, PrismaClient } from "@avoria/database";
import {
  DAY_MS,
  getGameDayStart,
  REFERRAL_CURRENCY_LABEL,
} from "@avoria/game-config";
import { lockPlayerRow } from "../../common/player-state";
import { GameConfigService } from "../game-config/game-config.service";

@Injectable()
export class ReferralService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
  ) {}

  async overview(playerId: string): Promise<ReferralOverview> {
    const [{ username }, { data }, referrals] = await Promise.all([
      this.prisma.player.findUniqueOrThrow({
        where: { id: playerId },
        select: { username: true },
      }),
      this.config.get("referral"),
      this.prisma.playerReferral.findMany({
        where: { inviterId: playerId },
        orderBy: { invitee: { createdAt: "desc" } },
        select: {
          rewardedAt: true,
          invitee: { select: { id: true, displayName: true, level: true } },
        },
      }),
    ]);
    return {
      code: username,
      reward: data.enabled
        ? {
            targetLevel: data.targetLevel,
            amount: data.rewardAmount,
            currencyLabel: REFERRAL_CURRENCY_LABEL[data.rewardCurrency],
            dailyLimit: data.dailyClaimLimit,
            claimedToday: await this.claimsToday(
              this.prisma,
              playerId,
              new Date(),
            ),
          }
        : null,
      invitees: referrals.map(({ invitee, rewardedAt }) => ({
        ...invitee,
        claimed: rewardedAt !== null,
      })),
    };
  }

  async claim(playerId: string, inviteeId: string): Promise<void> {
    const { data } = await this.config.get("referral");
    await this.prisma.$transaction(async (tx) => {
      // Khóa theo người mời để các lượt của những bạn khác nhau cũng dùng chung trần ngày.
      await lockPlayerRow(tx, playerId);
      const referral = await tx.playerReferral.findUnique({
        where: { inviteeId, inviterId: playerId },
        select: { rewardedAt: true, invitee: { select: { level: true } } },
      });
      if (!referral) throw new NotFoundException("Không tìm thấy lượt mời.");
      if (referral.rewardedAt) return;
      if (!data.enabled) throw new ConflictException("Thưởng mời bạn chưa mở.");
      if (referral.invitee.level < data.targetLevel)
        throw new ConflictException(
          `Bạn được mời cần đạt Cấp ${data.targetLevel}.`,
        );

      const now = new Date();
      if ((await this.claimsToday(tx, playerId, now)) >= data.dailyClaimLimit)
        throw new ConflictException(
          "Đã hết lượt nhận hôm nay. Bạn có thể nhận vào ngày mai.",
        );

      await applyLedger(
        tx,
        playerId,
        [{ currency: data.rewardCurrency, delta: BigInt(data.rewardAmount) }],
        "REFERRAL_REWARD",
        { type: "referral", id: inviteeId },
        `referral:${inviteeId}`,
        now,
      );
      await tx.playerReferral.update({
        where: { inviteeId },
        data: { rewardedAt: now },
      });
    });
  }

  private claimsToday(
    tx: Prisma.TransactionClient,
    playerId: string,
    now: Date,
  ) {
    const start = getGameDayStart(now);
    return tx.ledgerTransaction.count({
      where: {
        playerId,
        reason: "REFERRAL_REWARD",
        createdAt: { gte: start, lt: new Date(start.getTime() + DAY_MS) },
      },
    });
  }
}
