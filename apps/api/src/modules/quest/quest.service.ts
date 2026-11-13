import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  DAILY_BONUS_CODE,
  QuestConfig,
  QuestDefinition,
  QuestEvent,
  STORY_DIALOG,
  StoryQuest,
  getDailyBonusXu,
  getDailyQuestXu,
  getGameDayKey,
  getGameDayStart,
  getPlotMilestones,
  pickDailyQuests,
} from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { grantXp, lockPlayer } from "../../common/player-state";
import {
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";

const ONCE = "once";
const REROLL_CODE = "daily_reroll";

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;

const matches = (
  o: { event: string; filter?: string },
  event: string,
  detail?: string,
) => o.event === event && (!o.filter || o.filter === detail);

/** Tiến độ từng mục tiêu cốt truyện; nâng nhà xây xong theo thời gian nên đọc thẳng cấp nhà. */
function storyProgress(def: StoryQuest, steps: number[], houseLevel: number) {
  return def.objectives.map((o, i) =>
    Math.min(
      o.event === "house_upgrade" ? houseLevel : (steps[i] ?? 0),
      o.target,
    ),
  );
}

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

  /**
   * Bộ nhiệm vụ ngày được ghi xuống DB lần đầu trong ngày: lên cấp giữa ngày không làm đổi bộ.
   * ponytail: 2 request đầu ngày chạy song song đúng lúc lên cấp có thể ra 2 bộ khác nhau; thêm khóa nếu gặp.
   */
  private async ensureDaily(
    db: Db,
    playerId: string,
    day: string,
    quest: QuestConfig,
  ) {
    const byCode = new Map(quest.dailyPool.map((q) => [q.code, q]));
    const rows = await db.questProgress.findMany({
      where: {
        playerId,
        periodKey: day,
        questCode: { in: [...byCode.keys()] },
      },
      orderBy: { questCode: "asc" },
    });
    // Admin gỡ mã khỏi pool giữa ngày thì bù cho đủ, không để người chơi còn 3 nhiệm vụ
    const keep = rows.map((r: { questCode: string }) =>
      byCode.get(r.questCode)!,
    );
    if (keep.length >= quest.dailyPerDay) return keep;

    const player = await db.player.findUnique({
      where: { id: playerId },
      select: { level: true },
    });
    if (!player) throw new NotFoundException("Không tìm thấy người chơi");
    const picked = pickDailyQuests(playerId, day, quest, player.level, keep);
    await db.questProgress.createMany({
      data: picked.slice(keep.length).map((q) => ({
        playerId,
        questCode: q.code,
        periodKey: day,
      })),
      skipDuplicates: true,
    });
    return picked;
  }

  /**
   * Ghi tiến độ sau khi hành động thành công. Truyền `db` = transaction của hành động để retry cùng
   * Idempotency-Key (trả kết quả cache) không đếm lần 2. Gọi ngoài transaction thì lỗi chỉ ghi log.
   */
  public async track(
    playerId: string,
    event: QuestEvent,
    amount = 1,
    detail?: string,
    db: Db = this.prisma,
    now = new Date(),
  ) {
    const run = async () => {
      const day = getGameDayKey(now);
      const quest = await this.questConfig(now);

      for (const q of quest.tutorial.filter((t) => matches(t, event, detail)))
        await db.questProgress.upsert({
          where: {
            playerId_questCode_periodKey: {
              playerId,
              questCode: q.code,
              periodKey: ONCE,
            },
          },
          create: {
            playerId,
            questCode: q.code,
            periodKey: ONCE,
            progress: amount,
          },
          update: { progress: { increment: amount } },
        });

      const daily = (await this.ensureDaily(db, playerId, day, quest))
        .filter((q) => matches(q, event, detail))
        .map((q) => q.code);
      if (daily.length)
        await db.questProgress.updateMany({
          where: {
            playerId,
            periodKey: day,
            questCode: { in: daily },
            state: "ACTIVE",
          },
          data: { progress: { increment: amount } },
        });

      await this.trackStory(db, playerId, quest, event, amount, detail);
    };

    // Trong transaction của hành động: lỗi ghi tiến độ hủy luôn hành động (đánh đổi để retry không đếm 2 lần)
    if (db !== this.prisma) return run();
    try {
      await run();
    } catch (error) {
      console.error(`[Quest] track ${event} failed for ${playerId}:`, error);
    }
  }

  // Chỉ nhiệm vụ cốt truyện đã nhận (ACTIVE) mới đếm; cộng trong SQL để 2 sự kiện song song không mất lượt
  private async trackStory(
    db: Db,
    playerId: string,
    quest: QuestConfig,
    event: QuestEvent,
    amount: number,
    detail?: string,
  ) {
    const active = await db.questProgress.findFirst({
      where: {
        playerId,
        periodKey: ONCE,
        state: "ACTIVE",
        questCode: { in: quest.story.map((s) => s.code) },
      },
    });
    const def = active && quest.story.find((s) => s.code === active.questCode);
    if (!active || !def) return;
    const hits = def.objectives
      .map((o, i) => (matches(o, event, detail) ? i + 1 : 0))
      .filter((i) => i > 0);
    for (const i of hits)
      await db.$executeRaw`UPDATE quest_progress SET steps[${i}] = COALESCE(steps[${i}], 0) + ${amount}, updated_at = now() WHERE id = ${active.id}`;
  }

  // Danh sách: tân thủ, 4 nhiệm vụ ngày + thưởng tổng, cốt truyện đang theo, mốc khai hoang
  public async list(playerId: string, now = new Date()) {
    const day = getGameDayKey(now);
    const quest = await this.questConfig(now);
    const daily = await this.ensureDaily(this.prisma, playerId, day, quest);
    const [player, home, rows, plotCount] = await Promise.all([
      this.prisma.player.findUnique({ where: { id: playerId } }),
      this.prisma.home.findUnique({
        where: { playerId },
        select: { houseLevel: true },
      }),
      this.prisma.questProgress.findMany({
        where: { playerId, periodKey: { in: [ONCE, day] } },
      }),
      this.prisma.farmPlot.count({ where: { home: { playerId } } }),
    ]);
    if (!player) throw new NotFoundException("Không tìm thấy người chơi");
    type Row = (typeof rows)[number];
    const row = (code: string, period: string): Row | undefined =>
      rows.find((r: Row) => r.questCode === code && r.periodKey === period);

    const dailyXu = getDailyQuestXu(player.level, quest);
    const dailyView = daily.map((q: QuestDefinition) => {
      const r = row(q.code, day);
      const progress = Math.min(r?.progress ?? 0, q.target);
      const done = progress >= q.target;
      return {
        code: q.code,
        name: q.name,
        progress,
        target: q.target,
        done,
        rewardXu: dailyXu,
        claimable: done && !r?.claimedAt,
        claimed: !!r?.claimedAt,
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
        quests: dailyView,
        rerollsLeft: Math.max(
          0,
          quest.dailyRerollsPerDay - (row(REROLL_CODE, day)?.progress ?? 0),
        ),
        code: DAILY_BONUS_CODE,
        rewardXu: getDailyBonusXu(player.level, quest),
        claimable: dailyView.every((q) => q.done) && !bonusClaimed,
        claimed: bonusClaimed,
      },
      story: this.storyView(quest, player.level, home?.houseLevel ?? 1, (c) =>
        row(c, ONCE),
      ),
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

  // Nhiệm vụ cốt truyện kế tiếp chưa nhận thưởng; null khi đã xong cả chuỗi
  private storyView(
    quest: QuestConfig,
    level: number,
    houseLevel: number,
    row: (code: string) => { state: string; steps: number[] } | undefined,
  ) {
    const def = quest.story.find((s) => row(s.code)?.state !== "CLAIMED");
    if (!def) return null;
    const r = row(def.code);
    const progress = storyProgress(def, r?.steps ?? [], houseLevel);
    const done = progress.every((p, i) => p >= def.objectives[i]!.target);
    return {
      code: def.code,
      name: def.name,
      npc: def.npc,
      level: def.level,
      status: !r
        ? level < def.level
          ? "LOCKED"
          : "AVAILABLE"
        : done
          ? "CLAIMABLE"
          : "ACTIVE",
      objectives: def.objectives.map((o, i) => ({
        ...o,
        progress: progress[i],
      })),
      deliver: def.deliver,
      rewardXu: def.rewardXu,
      rewardXp: def.rewardXp,
      title: def.title ?? null,
      tree: def.tree ?? null,
      dialog: STORY_DIALOG[def.code] ?? null,
    };
  }

  /** Cốt truyện đang nhận có mục tiêu (event, filter) chưa xong không — vd. được giúp vườn Bà Tư khi đang làm S04. */
  public async hasOpenObjective(
    playerId: string,
    event: QuestEvent,
    filter: string,
  ) {
    const quest = await this.questConfig(new Date());
    const row = await this.prisma.questProgress.findFirst({
      where: {
        playerId,
        periodKey: ONCE,
        state: "ACTIVE",
        questCode: { in: quest.story.map((s) => s.code) },
      },
    });
    const def = row && quest.story.find((s) => s.code === row.questCode);
    return !!def?.objectives.some(
      (o, i) =>
        o.event === event &&
        o.filter === filter &&
        (row!.steps[i] ?? 0) < o.target,
    );
  }

  // Nhận nhiệm vụ cốt truyện kế tiếp: chỉ từ lúc nhận mới đếm tiến độ
  public async acceptStory(
    playerId: string,
    questCode: string,
    now = new Date(),
  ) {
    const { story } = await this.list(playerId, now);
    if (!story || story.code !== questCode)
      throw new NotFoundException(
        `Không phải nhiệm vụ cốt truyện kế tiếp: ${questCode}`,
      );
    if (story.status === "LOCKED")
      throw new BadRequestException({
        message: `Cần đạt Cấp ${story.level}`,
        code: "LEVEL_TOO_LOW",
      });
    if (story.status !== "AVAILABLE")
      throw new ConflictException("Đã nhận nhiệm vụ này");
    try {
      await this.prisma.questProgress.create({
        data: {
          playerId,
          questCode,
          periodKey: ONCE,
          steps: story.objectives.map(() => 0),
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002")
        throw new ConflictException("Đã nhận nhiệm vụ này");
      throw error;
    }
    return { ...story, status: "ACTIVE" };
  }

  // Đổi 1 nhiệm vụ ngày chưa nhận thưởng; giữ 3 nhiệm vụ còn lại, không chọn lại nhiệm vụ vừa bỏ
  public async reroll(playerId: string, questCode: string, now = new Date()) {
    const day = getGameDayKey(now);
    const quest = await this.questConfig(now);
    return this.prisma.$transaction(async (tx: Tx) => {
      const player = await lockPlayer(tx, playerId);
      const daily = await this.ensureDaily(tx, playerId, day, quest);
      const target = await tx.questProgress.findUnique({
        where: {
          playerId_questCode_periodKey: { playerId, questCode, periodKey: day },
        },
      });
      if (!target || !daily.some((q) => q.code === questCode))
        throw new NotFoundException(
          `Không có nhiệm vụ ngày ${questCode} hôm nay`,
        );
      if (target.claimedAt)
        throw new ConflictException("Nhiệm vụ đã nhận thưởng");

      await tx.questProgress.upsert({
        where: {
          playerId_questCode_periodKey: {
            playerId,
            questCode: REROLL_CODE,
            periodKey: day,
          },
        },
        create: { playerId, questCode: REROLL_CODE, periodKey: day },
        update: {},
      });
      const used = await tx.questProgress.updateMany({
        where: {
          playerId,
          questCode: REROLL_CODE,
          periodKey: day,
          progress: { lt: quest.dailyRerollsPerDay },
        },
        data: { progress: { increment: 1 } },
      });
      if (used.count === 0)
        throw new BadRequestException({
          message: "Hết lượt đổi nhiệm vụ hôm nay",
          code: "DAILY_LIMIT_REACHED",
        });

      const keep = daily.filter((q) => q.code !== questCode);
      const next = pickDailyQuests(playerId, day, quest, player.level, keep, [
        questCode,
      ])[keep.length];
      if (!next)
        throw new BadRequestException("Không còn nhiệm vụ khác để đổi");
      await tx.questProgress.delete({ where: { id: target.id } });
      await tx.questProgress.create({
        data: { playerId, questCode: next.code, periodKey: day },
      });
      return {
        replaced: questCode,
        quest: { code: next.code, name: next.name, target: next.target },
      };
    });
  }

  // Nhận thưởng: server tự kiểm điều kiện, đánh dấu đã nhận và cộng Xu/XP trong cùng transaction
  public async claim(playerId: string, questCode: string, now = new Date()) {
    const view = await this.list(playerId, now);
    const story = view.story?.code === questCode ? view.story : undefined;
    const entry =
      view.tutorial.find((q) => q.code === questCode) ??
      view.plotMilestones.find((q) => q.code === questCode) ??
      view.daily.quests.find((q) => q.code === questCode) ??
      (questCode === DAILY_BONUS_CODE ? view.daily : undefined);
    if (!entry && !story)
      throw new NotFoundException(`Nhiệm vụ không tồn tại: ${questCode}`);
    if (entry?.claimed)
      throw new ConflictException("Đã nhận thưởng nhiệm vụ này");
    if (entry ? !entry.claimable : story!.status !== "CLAIMABLE")
      throw new BadRequestException("Chưa hoàn thành nhiệm vụ");

    const isDaily =
      questCode === DAILY_BONUS_CODE ||
      view.daily.quests.some((q) => q.code === questCode);
    const period = isDaily ? view.day : ONCE;
    const rewardXu = (entry ?? story)!.rewardXu;
    const rewardXp = story?.rewardXp ?? 0;

    return this.prisma.$transaction(async (tx: Tx) => {
      await lockPlayer(tx, playerId);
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
        data: { claimedAt: now, state: "CLAIMED" },
      });
      if (marked.count === 0)
        throw new ConflictException("Đã nhận thưởng nhiệm vụ này");

      if (story) {
        // Giao đồ: trừ trong cùng transaction với thưởng
        for (const d of story.deliver) {
          if ((await countInventoryItem(tx, playerId, d.itemCode)) < d.quantity)
            throw new BadRequestException({
              message: `Chưa đủ ${d.quantity} ${d.itemCode}`,
              code: "MISSING_GOODS",
            });
          await removeInventoryItem(tx, playerId, d.itemCode, d.quantity);
        }
        await tx.npcAffinity.upsert({
          where: { playerId_npcCode: { playerId, npcCode: story.npc } },
          create: { playerId, npcCode: story.npc, points: 1 },
          update: { points: { increment: 1 } },
        });
        // Cây có sẵn quả lứa đầu ngay khi nhận (giống Khế "có sẵn")
        if (story.tree)
          await tx.treeSlot.upsert({
            where: {
              playerId_treeCode: { playerId, treeCode: story.tree },
            },
            create: { playerId, treeCode: story.tree, readyAt: now },
            update: {},
          });
        if (story.title)
          await tx.playerTitle.upsert({
            where: { playerId_titleCode: { playerId, titleCode: story.title } },
            create: { playerId, titleCode: story.title },
            update: {},
          });
      }

      const wallet = await applyLedger(
        tx,
        playerId,
        [{ currency: "GOLD", delta: BigInt(rewardXu) }],
        "QUEST_REWARD",
        { type: "quest", id: `${questCode}:${period}` },
        `quest:${questCode}:${period}`,
      );
      const level =
        rewardXp > 0
          ? (await grantXp(tx, playerId, rewardXp)).player.level
          : undefined;
      return {
        questCode,
        rewardXu,
        rewardXp,
        level,
        remainingGold: Number(wallet.gold),
        dialog: story?.dialog?.done ?? null,
      };
    });
  }
}
