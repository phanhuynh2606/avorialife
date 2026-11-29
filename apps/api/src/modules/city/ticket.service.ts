import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import {
  InsufficientBalanceError,
  Prisma,
  PrismaClient,
  applyLedger,
  earnedTicketsToday,
} from "@avoria/database";
import {
  JOBS_CONFIG as J,
  TICKET_SHOP_ITEMS,
  TICKET_SHOP_POI,
  getGameDayStart,
  getGameWeekKey,
} from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { withIdempotency } from "../../common/idempotency";
import { addInventoryItem } from "../../common/inventory";
import { lockPlayer } from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";

type Tx = Prisma.TransactionClient;

/** Quầy Đổi Quà bằng Phiếu Giải Trí (Khu Trò Chơi Anh Phúc) & thưởng mục tiêu chung tuần "Phố Sạch" (28.7, task 62). */
@Injectable()
export class TicketService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly redis: RedisTokenService,
  ) {}

  public async overview(playerId: string, now = new Date()) {
    const dayStart = getGameDayStart(now);
    const weekKey = getGameWeekKey(now);
    const [wallet, player, ownedTitles, earnedToday, weekAgg, myWeek, minigame] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { playerId }, select: { tickets: true } }),
      this.prisma.player.findUnique({ where: { id: playerId }, select: { unlockedEmotes: true, activeTitle: true } }),
      this.prisma.playerTitle.findMany({ where: { playerId }, select: { titleCode: true } }),
      earnedTicketsToday(this.prisma, playerId, dayStart),
      this.prisma.cleanStreetContribution.aggregate({
        where: { weekKey },
        _sum: { points: true },
      }),
      this.prisma.cleanStreetContribution.findUnique({
        where: { weekKey_playerId: { weekKey, playerId } },
        select: { points: true, claimedAt: true },
      }),
      this.config.get("minigame"),
    ]);

    const titleSet = new Set(ownedTitles.map((t) => t.titleCode));
    const emoteSet = new Set(player?.unlockedEmotes ?? []);
    const serverPoints = weekAgg._sum.points ?? 0;
    const myPoints = myWeek?.points ?? 0;
    const goal = J.cleanStreet.weeklyGoal;
    const claimed = !!myWeek?.claimedAt;

    return {
      tickets: wallet?.tickets ?? 0,
      earnedToday,
      dailyCap: minigame.data.economy.ticket.dailyCap,
      activeTitle: player?.activeTitle ?? null,
      items: TICKET_SHOP_ITEMS.map((it) => ({
        code: it.code,
        name: it.name,
        priceTickets: it.priceTickets,
        kind: it.kind,
        ...(it.kind === "title" ? { titleCode: it.titleCode } : {}),
        owned:
          it.kind === "title"
            ? titleSet.has(it.titleCode)
            : it.kind === "emote"
              ? emoteSet.has(it.emoteCode)
              : false,
      })),
      cleanStreet: {
        weekKey,
        serverPoints,
        myPoints,
        goal,
        rewardTickets: J.cleanStreet.weeklyRewardTickets,
        claimed,
        claimable: serverPoints >= goal && myPoints >= 1 && !claimed,
      },
    };
  }

  public async redeem(playerId: string, code: string, idempotencyKey: string) {
    await assertNearPoi(this.redis, playerId, TICKET_SHOP_POI);
    const item = TICKET_SHOP_ITEMS.find((i) => i.code === code);
    if (!item) throw new NotFoundException(`Món không có ở Quầy Đổi Quà: ${code}`);
    const { data: invCfg } = await this.config.get("inventory");

    return withIdempotency(this.redis, "ticket-redeem", playerId, idempotencyKey, (ledgerKey) =>
      this.prisma.$transaction(async (tx: Tx) => {
        const player = await lockPlayer(tx, playerId);
        if (item.kind === "title") {
          const exists = await tx.playerTitle.findUnique({
            where: { playerId_titleCode: { playerId, titleCode: item.titleCode } },
          });
          if (exists) throw new BadRequestException("Bạn đã sở hữu danh hiệu này rồi");
        } else if (item.kind === "emote") {
          if (player.unlockedEmotes.includes(item.emoteCode)) {
            throw new BadRequestException("Bạn đã mở khoá biểu cảm này rồi");
          }
        }

        let wallet: { gold: bigint; gems: bigint; tickets: number };
        try {
          wallet = await applyLedger(
            tx,
            playerId,
            [{ currency: "TICKET", delta: -BigInt(item.priceTickets) }],
            "TICKET_REDEEM",
            { type: "ticket_shop", id: item.code },
            ledgerKey,
          );
        } catch (e) {
          if (e instanceof InsufficientBalanceError) throw new BadRequestException(e.message);
          throw e;
        }

        if (item.kind === "decor") {
          await addInventoryItem(
            tx,
            playerId,
            { code: item.decorCode, name: item.name, type: "MATERIAL", sellPriceGold: 0, isTradeable: false },
            1,
            invCfg,
          );
        } else if (item.kind === "title") {
          await tx.playerTitle.create({ data: { playerId, titleCode: item.titleCode } });
        } else {
          await tx.player.update({
            where: { id: playerId },
            data: { unlockedEmotes: { push: item.emoteCode } },
          });
        }

        return { code: item.code, name: item.name, kind: item.kind, tickets: wallet.tickets };
      }),
    );
  }

  public async claimCleanStreet(playerId: string, idempotencyKey: string, now = new Date()) {
    const weekKey = getGameWeekKey(now);
    return withIdempotency(this.redis, `clean-street-${weekKey}`, playerId, idempotencyKey, (ledgerKey) =>
      this.prisma.$transaction(async (tx: Tx) => {
        await lockPlayer(tx, playerId);
        const agg = await tx.cleanStreetContribution.aggregate({
          where: { weekKey },
          _sum: { points: true },
        });
        const serverPoints = agg._sum.points ?? 0;
        if (serverPoints < J.cleanStreet.weeklyGoal) {
          throw new BadRequestException(
            `Mục tiêu Phố Sạch tuần này mới đạt ${serverPoints}/${J.cleanStreet.weeklyGoal} điểm`,
          );
        }
        const updated = await tx.cleanStreetContribution.updateMany({
          where: { weekKey, playerId, points: { gte: 1 }, claimedAt: null },
          data: { claimedAt: now },
        });
        if (updated.count === 0) {
          const row = await tx.cleanStreetContribution.findUnique({
            where: { weekKey_playerId: { weekKey, playerId } },
          });
          if (!row || row.points < 1) {
            throw new BadRequestException("Bạn cần hoàn thành ít nhất 1 ca Dọn rác trong tuần để nhận thưởng");
          }
          throw new BadRequestException("Bạn đã nhận thưởng Phố Sạch tuần này rồi");
        }

        const reward = J.cleanStreet.weeklyRewardTickets;
        const wallet = await applyLedger(
          tx,
          playerId,
          [{ currency: "TICKET", delta: BigInt(reward) }],
          "CLEAN_STREET_REWARD",
          { type: "clean_street", id: weekKey },
          ledgerKey,
        );
        return { weekKey, rewardTickets: reward, tickets: wallet.tickets };
      }),
    );
  }
}
