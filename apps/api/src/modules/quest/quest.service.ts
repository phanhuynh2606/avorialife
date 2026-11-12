import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  DAILY_BONUS_CODE,
  QuestEvent,
  getDailyBonusXu,
  getGameDayKey,
  getGameDayStart,
  getPlotMilestones,
  pickDailyQuests,
} from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";

const ONCE = "once";

@Injectable()
export class QuestService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
  ) {}

  // Nhiệm vụ trong ngày cố định theo bản config có hiệu lực lúc 00:00: Admin publish giữa ngày thì áp dụng từ ngày mai
  private async questConfig(now: Date) {
    return (await this.config.getAt("quest", getGameDayStart(now))).data;
  }

  // Gọi sau khi hành động thành công; lỗi ghi tiến độ không được làm hỏng hành động chính
  public async track(
    playerId: string,
    event: QuestEvent,
    amount = 1,
    now = new Date(),
  ) {
    const day = getGameDayKey(now);
    const quest = await this.questConfig(now);
    const targets = [
      ...quest.tutorial
        .filter((q) => q.event === event)
        .map((q) => ({
          code: q.code,
          period: ONCE,
        })),
      ...pickDailyQuests(playerId, day, quest)
        .filter((q) => q.event === event)
        .map((q) => ({ code: q.code, period: day })),
    ];
    try {
      for (const t of targets) {
        await this.prisma.questProgress.upsert({
          where: {
            playerId_questCode_periodKey: {
              playerId,
              questCode: t.code,
              periodKey: t.period,
            },
          },
          create: {
            playerId,
            questCode: t.code,
            periodKey: t.period,
            progress: amount,
          },
          update: { progress: { increment: amount } },
        });
      }
    } catch (error) {
      console.error(`[Quest] track ${event} failed for ${playerId}:`, error);
    }
  }

  // Danh sách nhiệm vụ: tân thủ, 4 nhiệm vụ ngày + thưởng tổng, mốc khai hoang
  public async list(playerId: string, now = new Date()) {
    const day = getGameDayKey(now);
    const quest = await this.questConfig(now);
    const [player, rows, plotCount] = await Promise.all([
      this.prisma.player.findUnique({ where: { id: playerId } }),
      this.prisma.questProgress.findMany({
        where: { playerId, periodKey: { in: [ONCE, day] } },
      }),
      this.prisma.farmPlot.count({ where: { home: { playerId } } }),
    ]);
    if (!player) throw new NotFoundException("Không tìm thấy người chơi");
    const row = (code: string, period: string) =>
      rows.find(
        (r: { questCode: string; periodKey: string }) =>
          r.questCode === code && r.periodKey === period,
      );

    const daily = pickDailyQuests(playerId, day, quest).map((q) => {
      const progress = Math.min(row(q.code, day)?.progress ?? 0, q.target);
      return {
        code: q.code,
        name: q.name,
        progress,
        target: q.target,
        done: progress >= q.target,
      };
    });
    const bonusClaimed = !!row(DAILY_BONUS_CODE, day)?.claimedAt;

    return {
      day,
      tutorial: quest.tutorial.map((q) => {
        const r = row(q.code, ONCE);
        const progress = Math.min(r?.progress ?? 0, q.target);
        return {
          code: q.code,
          name: q.name,
          progress,
          target: q.target,
          rewardXu: q.rewardXu ?? 0,
          claimable: progress >= q.target && !r?.claimedAt,
          claimed: !!r?.claimedAt,
        };
      }),
      daily: {
        quests: daily,
        code: DAILY_BONUS_CODE,
        rewardXu: getDailyBonusXu(player.level, quest),
        claimable: daily.every((q) => q.done) && !bonusClaimed,
        claimed: bonusClaimed,
      },
      plotMilestones: getPlotMilestones(quest.plotMilestoneXuPerPlot).map(
        (m) => ({
          code: m.code,
          plots: m.plots,
          rewardXu: m.rewardXu,
          claimable: plotCount >= m.plots && !row(m.code, ONCE)?.claimedAt,
          claimed: !!row(m.code, ONCE)?.claimedAt,
        }),
      ),
      plotCount,
    };
  }

  // Nhận thưởng: server tự kiểm điều kiện, đánh dấu đã nhận và cộng Xu trong cùng transaction
  public async claim(playerId: string, questCode: string, now = new Date()) {
    const view = await this.list(playerId, now);
    const quest =
      view.tutorial.find((q) => q.code === questCode) ??
      view.plotMilestones.find((q) => q.code === questCode) ??
      (questCode === DAILY_BONUS_CODE ? view.daily : undefined);
    if (!quest)
      throw new NotFoundException(`Nhiệm vụ không tồn tại: ${questCode}`);
    if (quest.claimed)
      throw new ConflictException("Đã nhận thưởng nhiệm vụ này");
    if (!quest.claimable)
      throw new BadRequestException("Chưa hoàn thành nhiệm vụ");

    const period = questCode === DAILY_BONUS_CODE ? view.day : ONCE;
    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient | any) => {
        await tx.questProgress.upsert({
          where: {
            playerId_questCode_periodKey: {
              playerId,
              questCode,
              periodKey: period,
            },
          },
          create: { playerId, questCode, periodKey: period },
          update: {},
        });
        // Chỉ 1 request đổi được claimed_at từ null; request song song nhận 409
        const marked = await tx.questProgress.updateMany({
          where: { playerId, questCode, periodKey: period, claimedAt: null },
          data: { claimedAt: now },
        });
        if (marked.count === 0)
          throw new ConflictException("Đã nhận thưởng nhiệm vụ này");

        const wallet = await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: BigInt(quest.rewardXu) }],
          "QUEST_REWARD",
          { type: "quest", id: `${questCode}:${period}` },
          `quest:${questCode}:${period}`,
        );
        return {
          questCode,
          rewardXu: quest.rewardXu,
          remainingGold: Number(wallet.gold),
        };
      },
    );
  }
}
