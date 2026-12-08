import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  REFERRAL_MILESTONE_STATUS,
  type ReferralOverview,
} from "@avoria/contracts";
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
          claims: { select: { milestoneLevel: true } },
          invitee: { select: { id: true, displayName: true, level: true } },
        },
      }),
    ]);
    return {
      code: username,
      reward: data.enabled
        ? {
            dailyLimit: data.dailyClaimLimit,
            claimedToday: await this.claimsToday(
              this.prisma,
              playerId,
              new Date(),
            ),
          }
        : null,
      invitees: referrals.map(({ invitee, claims }) => ({
        ...invitee,
        milestones: data.milestones.map(({ level, amount, currency }) => ({
          level,
          amount,
          currencyLabel: REFERRAL_CURRENCY_LABEL[currency],
          status: claims.some((claim) => claim.milestoneLevel === level)
            ? REFERRAL_MILESTONE_STATUS.CLAIMED
            : invitee.level >= level
              ? REFERRAL_MILESTONE_STATUS.AVAILABLE
              : REFERRAL_MILESTONE_STATUS.LOCKED,
        })),
      })),
    };
  }

  async claim(
    playerId: string,
    inviteeId: string,
    milestoneLevel: number,
  ): Promise<void> {
    const { data } = await this.config.get("referral");
    await this.prisma.$transaction(async (tx) => {
      // Khóa theo người mời để mọi mốc dùng chung trần ngày.
      await lockPlayerRow(tx, playerId);
      const referral = await tx.playerReferral.findUnique({
        where: { inviteeId, inviterId: playerId },
        select: {
          invitee: { select: { level: true } },
          claims: {
            where: { milestoneLevel },
            select: { milestoneLevel: true },
          },
        },
      });
      if (!referral) throw new NotFoundException("Không tìm thấy lượt mời.");
      if (referral.claims.length > 0) return;
      if (!data.enabled) throw new ConflictException("Thưởng mời bạn chưa mở.");
      const milestone = data.milestones.find(
        ({ level }) => level === milestoneLevel,
      );
      if (!milestone) throw new NotFoundException("Không tìm thấy mốc thưởng.");
      if (referral.invitee.level < milestone.level)
        throw new ConflictException(
          `Bạn được mời cần đạt Cấp ${milestone.level}.`,
        );

      const now = new Date();
      if ((await this.claimsToday(tx, playerId, now)) >= data.dailyClaimLimit)
        throw new ConflictException(
          "Đã hết lượt nhận hôm nay. Bạn có thể nhận vào ngày mai.",
        );

      await applyLedger(
        tx,
        playerId,
        [{ currency: milestone.currency, delta: BigInt(milestone.amount) }],
        "REFERRAL_REWARD",
        { type: "referral", id: inviteeId },
        `referral:${inviteeId}:${milestoneLevel}`,
        now,
      );
      await tx.playerReferralClaim.create({
        data: {
          inviteeId,
          inviterId: playerId,
          milestoneLevel,
          claimedAt: now,
        },
      });
    });
  }

  private claimsToday(
    tx: Prisma.TransactionClient,
    playerId: string,
    now: Date,
  ) {
    const start = getGameDayStart(now);
    // Sổ cái vẫn giữ lượt đã trả khi tài khoản được mời bị xóa.
    return tx.ledgerTransaction.count({
      where: {
        playerId,
        reason: "REFERRAL_REWARD",
        createdAt: { gte: start, lt: new Date(start.getTime() + DAY_MS) },
      },
    });
  }
}
