import { createHash } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  EventClaimResponseSchema,
  EventContributeResponseSchema,
  EventRedeemResponseSchema,
  type EventClaimRequest,
  type EventContributeRequest,
  type EventRedeemRequest,
} from "@avoria/contracts";
import {
  BarnType,
  EventProgressState,
  EventScheduleStatus,
  FriendshipState,
  ItemType,
  PrismaClient,
  Prisma,
  eventQuestPeriod,
  eventScheduleSettings,
  readEventDefinition,
  type EventSchedule,
} from "@avoria/database";
import {
  EVENT_QUEST_METRIC,
  EVENT_REWARD_KIND,
  getGameDayStart,
  type EventComponents,
  type EventDefinition,
  type EventQuestDefinition,
} from "@avoria/game-config";
import { z } from "zod";
import { withIdempotency } from "../../common/idempotency";
import { addInventoryItem, removeInventoryItem } from "../../common/inventory";
import { lockPlayer } from "../../common/player-state";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";

type Tx = Prisma.TransactionClient;
type Component = keyof Pick<
  EventComponents,
  "quests" | "shop" | "communityGoal"
>;

const EVENT_OPERATION = {
  CLAIM: "claim",
  CONTRIBUTE: "contribute",
  REDEEM: "redeem",
} as const;
const EVENT_CLOSED = "EVENT_CLOSED";
const eventError = (code: string, message: string) =>
  new BadRequestException({ code, message });

const offerPurchaseId = (scheduleId: string, offerId: string) =>
  `${scheduleId}:${offerId}`;
const eventBalanceKey = (playerId: string, currencyCode: string) => ({
  playerId_currencyCode: { playerId, currencyCode },
});
const questKey = (
  playerId: string,
  scheduleId: string,
  questCode: string,
  periodKey: string,
) => ({
  playerId_scheduleId_questCode_periodKey: {
    playerId,
    scheduleId,
    questCode,
    periodKey,
  },
});

function eventOffers(
  eventCode: string,
  currency: string,
  now: Date,
): Prisma.ShopOfferWhereInput {
  return {
    eventCode,
    currency,
    isActive: true,
    AND: [
      { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
      { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    ],
  };
}

function todayContribution(
  row: { contributionDay: Date; contributedToday: number } | null,
  day: Date,
) {
  return row?.contributionDay.getTime() === day.getTime()
    ? row.contributedToday
    : 0;
}

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  async active(playerId: string, now = new Date()) {
    const [schedules, player] = await Promise.all([
      this.prisma.eventSchedule.findMany({
        where: {
          startsAt: { lte: now },
          claimEndsAt: { gt: now },
          OR: [
            { status: EventScheduleStatus.LIVE },
            { status: EventScheduleStatus.ENDED, endsAt: { lte: now } },
          ],
        },
        orderBy: { startsAt: "asc" },
      }),
      this.prisma.player.findUniqueOrThrow({
        where: { id: playerId },
        select: { level: true },
      }),
    ]);
    const views = await Promise.all(
      schedules.map((schedule) =>
        this.view(playerId, player.level, schedule, now),
      ),
    );
    return { schedules: views.filter((view) => view !== null) };
  }

  private async view(
    playerId: string,
    level: number,
    schedule: EventSchedule,
    now: Date,
  ) {
    const definition = await readEventDefinition(this.prisma, schedule);
    if (!definition) return null;
    const { components, targets } = eventScheduleSettings(schedule);
    const live =
      schedule.status === EventScheduleStatus.LIVE && now < schedule.endsAt;
    const questAt = live ? now : new Date(schedule.endsAt.getTime() - 1);
    const [balance, goal, contribution, offers, quests] = await Promise.all([
      this.prisma.playerCurrency.findUnique({
        where: eventBalanceKey(playerId, definition.currency.code),
      }),
      components.communityGoal
        ? this.prisma.communityGoal.findUnique({
            where: { scheduleId: schedule.id },
          })
        : null,
      components.communityGoal
        ? this.prisma.communityGoalContribution.findUnique({
            where: {
              scheduleId_playerId: { scheduleId: schedule.id, playerId },
            },
          })
        : null,
      components.shop
        ? this.prisma.shopOffer.findMany({
            where: eventOffers(
              schedule.eventCode,
              definition.currency.code,
              now,
            ),
            include: { itemDefinition: true },
            orderBy: { id: "asc" },
          })
        : [],
      components.quests
        ? Promise.all(
            definition.quests.map(async (quest) => {
              const periodKey = eventQuestPeriod(quest, questAt);
              const { state, progress } = await this.progress(
                this.prisma,
                playerId,
                level,
                schedule,
                quest,
                questAt,
              );
              const claimed = state === EventProgressState.CLAIMED;
              return {
                code: quest.code,
                name: quest.name,
                periodKey,
                target: quest.target,
                progress,
                tickets: quest.tickets,
                claimed,
                claimable:
                  live &&
                  level >= definition.minimumLevel &&
                  !claimed &&
                  progress >= quest.target,
              };
            }),
          )
        : [],
    ]);
    const purchases = offers.length
      ? await this.prisma.shopOfferPurchase.findMany({
          where: {
            playerId,
            offerId: {
              in: offers.map((offer) => offerPurchaseId(schedule.id, offer.id)),
            },
          },
        })
      : [];
    const purchaseCounts = new Map(
      purchases.map((r) => [r.offerId, r.quantity]),
    );
    const total = goal?.currentValue ?? 0n;
    const sentAt = [
      goal?.milestone1SentAt,
      goal?.milestone2SentAt,
      goal?.milestone3SentAt,
    ];
    return {
      id: schedule.id,
      eventCode: schedule.eventCode,
      name: definition.name,
      minimumLevel: definition.minimumLevel,
      canParticipate: level >= definition.minimumLevel,
      status: live ? EventScheduleStatus.LIVE : EventScheduleStatus.ENDED,
      startsAt: schedule.startsAt.toISOString(),
      endsAt: schedule.endsAt.toISOString(),
      claimEndsAt: schedule.claimEndsAt.toISOString(),
      enabledComponents: components,
      currency: { ...definition.currency, balance: balance?.balance ?? 0 },
      quests,
      communityGoal: components.communityGoal
        ? {
            name: definition.communityGoal.name,
            metricCode: definition.communityGoal.metricCode,
            currentValue: String(total),
            maxPerDay: definition.communityGoal.maxPerDay,
            minContribution: definition.communityGoal.minContribution,
            contributedToday: todayContribution(
              contribution,
              getGameDayStart(now),
            ),
            totalContributed: contribution?.totalContributed ?? 0,
            milestones: targets.map((target, index) => {
              const reward = definition.communityGoal.milestones[index]!.reward;
              return {
                target,
                reward:
                  reward.kind === EVENT_REWARD_KIND.ITEM
                    ? reward.item.name
                    : reward.name,
                reached: total >= BigInt(target),
                sentAt: sentAt[index]?.toISOString() ?? null,
              };
            }),
          }
        : null,
      offers: offers.map((offer) => ({
        id: offer.id,
        itemCode: offer.itemDefinition.code,
        name: offer.itemDefinition.name,
        price: offer.price,
        quantity: offer.quantity,
        perPlayerLimit: offer.perPlayerLimit,
        bought: purchaseCounts.get(offerPurchaseId(schedule.id, offer.id)) ?? 0,
      })),
    };
  }

  claim(
    playerId: string,
    scheduleId: string,
    body: EventClaimRequest,
    key: string,
  ) {
    return this.mutate(
      playerId,
      scheduleId,
      EVENT_OPERATION.CLAIM,
      "quests",
      body,
      key,
      EventClaimResponseSchema,
      async (tx, schedule, definition, level, now) => {
        const quest = definition.quests.find(
          (entry) => entry.code === body.questCode,
        );
        if (!quest)
          throw new NotFoundException("Không tìm thấy nhiệm vụ sự kiện");
        const periodKey = eventQuestPeriod(quest, now);
        const progress = await this.progress(
          tx,
          playerId,
          level,
          schedule,
          quest,
          now,
        );
        if (progress.state === EventProgressState.CLAIMED)
          throw eventError("EVENT_QUEST_CLAIMED", "Đã nhận thưởng nhiệm vụ");
        if (progress.progress < quest.target)
          throw eventError(
            "EVENT_QUEST_INCOMPLETE",
            "Nhiệm vụ chưa hoàn thành",
          );
        const claim = {
          progress: progress.progress,
          state: EventProgressState.CLAIMED,
          claimedAt: now,
        };
        await tx.eventProgress.upsert({
          where: questKey(playerId, scheduleId, quest.code, periodKey),
          create: {
            playerId,
            scheduleId,
            questCode: quest.code,
            periodKey,
            ...claim,
          },
          update: claim,
        });
        const currencyCode = definition.currency.code;
        const balance = await tx.playerCurrency.upsert({
          where: eventBalanceKey(playerId, currencyCode),
          create: { playerId, currencyCode, balance: quest.tickets },
          update: { balance: { increment: quest.tickets } },
        });
        return {
          questCode: quest.code,
          periodKey,
          tickets: quest.tickets,
          balance: balance.balance,
        };
      },
    );
  }

  contribute(
    playerId: string,
    scheduleId: string,
    body: EventContributeRequest,
    key: string,
  ) {
    return this.mutate(
      playerId,
      scheduleId,
      EVENT_OPERATION.CONTRIBUTE,
      "communityGoal",
      body,
      key,
      EventContributeResponseSchema,
      async (tx, _schedule, definition, _level, now) => {
        const where = { scheduleId_playerId: { scheduleId, playerId } };
        const day = getGameDayStart(now);
        const prior = await tx.communityGoalContribution.findUnique({ where });
        const contributedToday = todayContribution(prior, day) + body.quantity;
        if (contributedToday > definition.communityGoal.maxPerDay)
          throw eventError(
            "EVENT_CONTRIBUTION_CAP",
            "Đã vượt giới hạn nông sản đóng góp trong ngày",
          );
        const item = await tx.itemDefinition.findUnique({
          where: { code: body.itemCode },
          select: { type: true },
        });
        if (item?.type !== ItemType.CROP)
          throw eventError("EVENT_INVALID_CROP", "Chỉ nhận nông sản sống");
        await removeInventoryItem(tx, playerId, body.itemCode, body.quantity);
        const data = { contributionDay: day, contributedToday };
        const totalContributed = (prior?.totalContributed ?? 0) + body.quantity;
        const contribution = await tx.communityGoalContribution.upsert({
          where,
          create: { scheduleId, playerId, ...data, totalContributed },
          update: { ...data, totalContributed },
        });
        const goal = await tx.communityGoal.upsert({
          where: { scheduleId },
          create: {
            scheduleId,
            metricCode: definition.communityGoal.metricCode,
            currentValue: body.quantity,
          },
          update: { currentValue: { increment: body.quantity } },
        });
        return {
          contributed: body.quantity,
          contributedToday,
          totalContributed: contribution.totalContributed,
          currentValue: String(goal.currentValue),
        };
      },
    );
  }

  async redeem(
    playerId: string,
    scheduleId: string,
    body: EventRedeemRequest,
    key: string,
  ) {
    const { data: inventory } = await this.config.get("inventory");
    return this.mutate(
      playerId,
      scheduleId,
      EVENT_OPERATION.REDEEM,
      "shop",
      body,
      key,
      EventRedeemResponseSchema,
      async (tx, schedule, definition, _level, now) => {
        const offer = await tx.shopOffer.findFirst({
          where: {
            id: body.offerId,
            ...eventOffers(schedule.eventCode, definition.currency.code, now),
          },
          include: { itemDefinition: true },
        });
        if (!offer)
          throw new NotFoundException("Không tìm thấy mặt hàng trong sự kiện");
        const offerId = offerPurchaseId(scheduleId, offer.id);
        const where = { playerId_offerId: { playerId, offerId } };
        if (offer.perPlayerLimit !== null) {
          const purchase = await tx.shopOfferPurchase.findUnique({ where });
          if ((purchase?.quantity ?? 0) >= offer.perPlayerLimit)
            throw eventError(
              "EVENT_OFFER_LIMIT",
              "Đã hết lượt đổi mặt hàng này",
            );
        }
        const currencyCode = definition.currency.code;
        const debit = await tx.playerCurrency.updateMany({
          where: { playerId, currencyCode, balance: { gte: offer.price } },
          data: { balance: { decrement: offer.price } },
        });
        if (!debit.count)
          throw eventError("EVENT_INSUFFICIENT_TICKETS", "Không đủ vé sự kiện");
        const item = offer.itemDefinition;
        await addInventoryItem(
          tx,
          playerId,
          { ...item, sellPriceGold: Number(item.sellPriceGold) },
          offer.quantity,
          inventory,
        );
        await tx.shopOfferPurchase.upsert({
          where,
          create: { playerId, offerId, quantity: 1 },
          update: { quantity: { increment: 1 } },
        });
        const { balance } = await tx.playerCurrency.findUniqueOrThrow({
          where: eventBalanceKey(playerId, currencyCode),
        });
        return {
          offerId: offer.id,
          itemCode: item.code,
          quantity: offer.quantity,
          price: offer.price,
          balance,
        };
      },
    );
  }

  private mutate<T extends Prisma.InputJsonObject>(
    playerId: string,
    scheduleId: string,
    operation: (typeof EVENT_OPERATION)[keyof typeof EVENT_OPERATION],
    component: Component,
    request: object,
    key: string,
    response: z.ZodType<T>,
    run: (
      tx: Tx,
      schedule: EventSchedule,
      definition: EventDefinition,
      level: number,
      now: Date,
    ) => Promise<T>,
  ) {
    const requestHash = createHash("sha256")
      .update(JSON.stringify(request))
      .digest("hex");
    return withIdempotency(
      this.redis,
      `event:${scheduleId}:${operation}:${requestHash}`,
      playerId,
      key,
      () =>
        this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM event_schedules WHERE id = ${scheduleId} FOR SHARE`;
          const { level } = await lockPlayer(tx, playerId);
          const mutation = { playerId, scheduleId, operation, key };
          const prior = await tx.eventMutation.findUnique({
            where: { playerId_scheduleId_operation_key: mutation },
          });
          if (prior) {
            if (prior.requestHash !== requestHash)
              throw new ConflictException(
                "Idempotency-Key đã dùng cho dữ liệu khác",
              );
            return response.parse(prior.result);
          }

          const schedule = await tx.eventSchedule.findUnique({
            where: { id: scheduleId },
          });
          const now = new Date();
          const available =
            schedule &&
            schedule.startsAt <= now &&
            now < schedule.claimEndsAt &&
            ((schedule.status === EventScheduleStatus.LIVE &&
              now < schedule.endsAt) ||
              (component === "shop" &&
                now >= schedule.endsAt &&
                (schedule.status === EventScheduleStatus.LIVE ||
                  schedule.status === EventScheduleStatus.ENDED)));
          if (
            !available ||
            !eventScheduleSettings(schedule).components[component]
          )
            throw eventError(EVENT_CLOSED, "Thành phần sự kiện đang đóng");
          const definition = await readEventDefinition(tx, schedule);
          if (!definition) throw eventError(EVENT_CLOSED, "Sự kiện đang đóng");
          if (level < definition.minimumLevel)
            throw eventError(
              "EVENT_LEVEL_REQUIRED",
              `Cần đạt cấp ${definition.minimumLevel} để tham gia sự kiện`,
            );
          const result = response.parse(
            await run(tx, schedule, definition, level, now),
          );
          await tx.eventMutation.create({
            data: { ...mutation, requestHash, result },
          });
          return result;
        }),
    );
  }

  private async progress(
    tx: Tx,
    playerId: string,
    level: number,
    schedule: EventSchedule,
    quest: EventQuestDefinition,
    now: Date,
  ) {
    const row = await tx.eventProgress.findUnique({
      where: questKey(
        playerId,
        schedule.id,
        quest.code,
        eventQuestPeriod(quest, now),
      ),
    });
    if (row?.state === EventProgressState.CLAIMED) return row;
    let progress = row?.progress ?? 0;
    switch (quest.metric) {
      case EVENT_QUEST_METRIC.ORDER:
        progress = await tx.dailyOrder.count({
          where: {
            playerId,
            deliveredAt: {
              gte: new Date(
                Math.max(
                  getGameDayStart(now).getTime(),
                  schedule.startsAt.getTime(),
                ),
              ),
              lte: now,
            },
          },
        });
        break;
      case EVENT_QUEST_METRIC.LEVEL:
        progress = level;
        break;
      case EVENT_QUEST_METRIC.FRIENDS:
        progress = await tx.friendship.count({
          where: {
            state: FriendshipState.ACCEPTED,
            OR: [{ playerAId: playerId }, { playerBId: playerId }],
          },
        });
        break;
      case EVENT_QUEST_METRIC.BARN: {
        const type = Object.values(BarnType).find(
          (entry) => entry === quest.detail,
        );
        progress = type
          ? await tx.barn.count({ where: { type, home: { playerId } } })
          : 0;
        break;
      }
    }
    return {
      state: EventProgressState.ACTIVE,
      progress: Math.min(quest.target, progress),
    };
  }
}
