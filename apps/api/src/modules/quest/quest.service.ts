import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import { ANALYTICS_EVENT } from "@avoria/contracts";
import {
  DAILY_BONUS_CODE,
  TUTORIAL_QUESTS,
  QuestConfig,
  QuestDefinition,
  QuestEvent,
  SIDE_QUESTS,
  DIG_QUEST,
  STORY_DIALOG,
  StoryQuest,
  getDailyBonusXu,
  getDailyQuestXu,
  getGameDayKey,
  getGameDayStart,
  getGameWeekKey,
  getGameWeekStart,
  getPlotMilestones,
  hashUnit,
  pickDailyQuests,
  DAY_MS,
  DAYS_PER_WEEK,
  CROPS_CONFIG,
  COOKING_CONFIG,
} from "@avoria/game-config";

// Báo lỗi bằng tên tiếng Việt thay vì mã thô (crop_wheat → Lúa Mì)
const itemName = (code: string): string =>
  Object.values(CROPS_CONFIG).find((c) => c.productCode === code)?.name ??
  (COOKING_CONFIG.recipes as Record<string, { name: string }>)[code]?.name ??
  code;
import { GameConfigService } from "../game-config/game-config.service";
import { gainMood, grantXp, lockPlayer } from "../../common/player-state";
import {
  addInventoryItem,
  countInventoryItem,
  inventoryRoom,
  removeInventoryItem,
} from "../../common/inventory";
import { sendMail } from "../mail/mail.service";
import { recordEvent, withAnalyticsTransaction } from "../analytics/record-event";

const ONCE = "once";
const REROLL_CODE = "daily_reroll";
// Ngày được tính Chuyên Cần nhờ Phiếu Nghỉ (period = ngày); mốc Chuyên Cần nhận theo period = tuần
const REST_CODE = "w_rest";
const ATTEND_CODE = (points: number) => `w_attend_${points}`;

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;

const matches = (
  o: { event: string; alsoEvents?: string[]; filter?: string },
  event: string,
  detail?: string,
) =>
  (o.event === event || !!o.alsoEvents?.includes(event)) &&
  (!o.filter || o.filter === detail);

/** Tiến độ từng mục tiêu cốt truyện; nâng nhà xây xong theo thời gian nên đọc thẳng cấp nhà. */
function storyProgress(def: StoryQuest, steps: number[], houseLevel: number) {
  return def.objectives.map((o, i) =>
    Math.min(
      o.event === "house_upgrade" ? houseLevel : (steps[i] ?? 0),
      o.target,
    ),
  );
}

/** Mỗi NPC: bước nhiệm vụ riêng kế tiếp chưa nhận thưởng (LOCKED khi chưa đủ Độ thân); NPC xong cả chuỗi thì bỏ. */
function sideView(
  affinity: Map<string, number>,
  row: (code: string) => { state: string; steps: number[] } | undefined,
) {
  const npcs = [...new Set(SIDE_QUESTS.map((q) => q.npc))];
  return npcs.flatMap((npc) => {
    const def = SIDE_QUESTS.find((q) => q.npc === npc && row(q.code)?.state !== "CLAIMED");
    if (!def) return [];
    // chương 2 chỉ mở sau lá thư: chưa đủ thì NPC chưa có việc nhờ
    if (def.requires && row(def.requires)?.state !== "CLAIMED") return [];
    const r = row(def.code);
    const progress = def.objectives.map((o, i) => Math.min(r?.steps[i] ?? 0, o.target));
    const done = progress.every((p, i) => p >= def.objectives[i]!.target);
    const points = affinity.get(npc) ?? 0;
    return [{
      code: def.code,
      name: def.name,
      npc,
      level: 0,
      minAffinity: def.minAffinity,
      affinity: points,
      status: !r ? (points < def.minAffinity ? "LOCKED" : "AVAILABLE") : done ? "CLAIMABLE" : "ACTIVE",
      objectives: def.objectives.map((o, i) => ({ ...o, progress: progress[i]! })),
      deliver: def.deliver ?? [],
      rewardXu: def.reward.xu,
      rewardXp: 0,
      rewardMood: def.reward.mood ?? 0,
      items: def.reward.items ?? [],
      title: def.reward.title ?? null,
      tree: null,
      dialog: def.dialog,
    }];
  });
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

      const week = getGameWeekKey(now);
      const weekly = (await this.ensureWeekly(db, playerId, week, quest))
        .filter((q) => matches(q, event, detail))
        .map((q) => q.code);
      if (weekly.length)
        await db.questProgress.updateMany({
          where: {
            playerId,
            periodKey: week,
            questCode: { in: weekly },
            state: "ACTIVE",
          },
          data: { progress: { increment: amount } },
        });

      await this.trackStory(db, playerId, quest, event, amount, detail);
      // Cùng cổng sự kiện: việc vui (trà đá, giúp vườn, nấu ăn…) cộng Tâm trạng theo nguồn trong config
      await gainMood(db, playerId, event, (await this.config.get("energy")).data.needs, now);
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
    // Cốt truyện (1 việc đang nhận) + nhiệm vụ riêng NPC (mỗi NPC 1 việc, chạy song song)
    const defs = [...quest.story, ...SIDE_QUESTS];
    const active = await db.questProgress.findMany({
      where: {
        playerId,
        periodKey: ONCE,
        state: "ACTIVE",
        questCode: { in: defs.map((s) => s.code) },
      },
    });
    for (const row of active) {
      const def = defs.find((s) => s.code === row.questCode);
      if (!def) continue;
      const hits = def.objectives
        .map((o, i) => (matches(o, event, detail) ? i + 1 : 0))
        .filter((i) => i > 0);
      for (const i of hits) {
        // mục tiêu "khác nhau": dòng đánh dấu `mã#mục#chi tiết` (khóa unique) — đã có thì không đếm lại
        if (def.objectives[i - 1]!.distinct) {
          if (!detail) continue;
          const mark = await db.questProgress.createMany({
            data: [{ playerId, questCode: `${row.questCode}#${i}#${detail}`, periodKey: ONCE, state: "CLAIMED" }],
            skipDuplicates: true,
          });
          if (mark.count === 0) continue;
        }
        await db.$executeRaw`UPDATE quest_progress SET steps[${i}] = COALESCE(steps[${i}], 0) + ${def.objectives[i - 1]!.distinct ? 1 : amount}, updated_at = now() WHERE id = ${row.id}`;
      }
    }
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
    const affinity = new Map(
      (await this.prisma.npcAffinity.findMany({ where: { playerId } })).map((a) => [a.npcCode, a.points]),
    );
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
          rewardXp: q.rewardXp ?? 0,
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
      side: sideView(affinity, (c) => row(c, ONCE)),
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
      // đã đào gốc khế (chương 2) thì S20 dùng lời thoại nối với hạt giống của ông
      dialog: (def.code === "S20" && row(DIG_QUEST)?.state === "CLAIMED" ? STORY_DIALOG.S20_CH2 : undefined) ?? STORY_DIALOG[def.code] ?? null,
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
    const view = await this.list(playerId, now);
    const side = view.side.find((q) => q.code === questCode);
    const story = view.story?.code === questCode ? view.story : side;
    if (!story)
      throw new NotFoundException(
        `Không phải nhiệm vụ kế tiếp: ${questCode}`,
      );
    if (story.status === "LOCKED")
      throw new BadRequestException({
        message: side ? `Cần Độ thân ${side.minAffinity} với NPC` : `Cần đạt Cấp ${story.level}`,
        code: side ? "AFFINITY_TOO_LOW" : "LEVEL_TOO_LOW",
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
    const side = view.side.find((q) => q.code === questCode);
    const story = view.story?.code === questCode ? view.story : side;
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
    const rewardXp =
      (entry && "rewardXp" in entry ? entry.rewardXp : story?.rewardXp) ?? 0;

    const result = await withAnalyticsTransaction(this.prisma, async (tx) => {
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
              message: `Chưa đủ ${d.quantity} ${itemName(d.itemCode)}`,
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
      if (side) {
        const inv = (await this.config.get("inventory")).data;
        for (const it of side.items)
          await addInventoryItem(tx, playerId, { code: it.code, name: it.name, type: "MATERIAL", isTradeable: false }, it.quantity, inv);
        if (side.rewardMood) {
          const { needs } = (await this.config.get("energy")).data;
          const p = await tx.player.findUniqueOrThrow({ where: { id: playerId }, select: { mood: true } });
          await tx.player.update({ where: { id: playerId }, data: { mood: Math.min(needs.max, p.mood + side.rewardMood) } });
        }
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
          ? (await grantXp(tx, playerId, rewardXp, (await this.config.get("energy")).data.needs)).player.level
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
    const step = TUTORIAL_QUESTS.findIndex((quest) => quest.code === questCode) + 1;
    if (step)
      recordEvent(
        this.prisma,
        playerId,
        { name: ANALYTICS_EVENT.TUTORIAL_STEP, payload: { n: step } },
        now,
      );
    if (isDaily) {
      // Read the committed claim count without making telemetry part of gameplay.
      void Promise.resolve()
        .then(async () => {
          const count = questCode === DAILY_BONUS_CODE
            ? view.daily.quests.length
            : await this.prisma.questProgress.count({
                where: {
                  playerId,
                  periodKey: period,
                  questCode: { in: view.daily.quests.map((quest) => quest.code) },
                  claimedAt: { not: null },
                },
              });
          recordEvent(
            this.prisma,
            playerId,
            { name: ANALYTICS_EVENT.DAILY_CLAIM, payload: { count } },
            now,
          );
        })
        .catch(() => console.warn("[Analytics] Không đếm được nhiệm vụ ngày đã nhận"));
    }
    return result;
  }

  // ---------------- Nhiệm vụ tuần & Chuyên Cần (PD-24) ----------------

  // Bộ tuần ghi xuống lần đầu trong tuần, chọn theo hash(người chơi, tuần) trong các nhiệm vụ đã mở;
  // chưa đủ weeklyPerWeek (cấp thấp) thì lên cấp được bù thêm, như nhiệm vụ ngày
  private async ensureWeekly(
    db: Db,
    playerId: string,
    week: string,
    quest: QuestConfig,
  ) {
    const byCode = new Map(quest.weeklyPool.map((q) => [q.code, q]));
    const rows = await db.questProgress.findMany({
      where: {
        playerId,
        periodKey: week,
        questCode: { in: [...byCode.keys()] },
      },
      select: { questCode: true },
    });
    const keep = rows.map((r: { questCode: string }) =>
      byCode.get(r.questCode)!,
    );
    if (keep.length >= quest.weeklyPerWeek) return keep;
    const player = await db.player.findUnique({
      where: { id: playerId },
      select: { level: true },
    });
    if (!player) throw new NotFoundException("Không tìm thấy người chơi");
    const added = quest.weeklyPool
      .filter(
        (q) =>
          q.enabled &&
          q.minLevel <= player.level &&
          !keep.some((k) => k.code === q.code),
      )
      .sort(
        (a, b) =>
          hashUnit(`${playerId}:${week}:${a.code}`) -
          hashUnit(`${playerId}:${week}:${b.code}`),
      )
      .slice(0, quest.weeklyPerWeek - keep.length);
    if (!added.length) return keep;
    await db.questProgress.createMany({
      data: added.map((q) => ({
        playerId,
        questCode: q.code,
        periodKey: week,
      })),
      skipDuplicates: true,
    });
    return [...keep, ...added];
  }

  /**
   * Điểm Chuyên Cần tuần này: mỗi ngày xong đủ nhiệm vụ ngày = 1 điểm. Ngày đã qua mà chưa đủ thì
   * tự dùng 1 Phiếu Nghỉ (nếu có) để vẫn được điểm; hôm nay chưa dùng vì còn kịp làm.
   * Đọc tiến độ cả tuần bằng 1 query; config theo từng ngày lấy từ cache getAt.
   */
  private async attendance(tx: Tx, playerId: string, now: Date, created: Date) {
    const quest = await this.questConfig(now);
    const ticket = quest.weeklyRewards.restTicket.code;
    const today = getGameDayStart(now).getTime();
    const firstDay = getGameDayStart(created).getTime();
    const starts: Date[] = [];
    for (let t = getGameWeekStart(now).getTime(); t <= today; t += DAY_MS)
      starts.push(new Date(t));
    const [configs, rows] = await Promise.all([
      Promise.all(starts.map((d) => this.questConfig(d))),
      tx.questProgress.findMany({
        where: {
          playerId,
          periodKey: { in: starts.map((d) => getGameDayKey(d)) },
        },
        select: { questCode: true, periodKey: true, progress: true },
      }),
    ]);
    let tickets = await countInventoryItem(tx, playerId, ticket);
    const days: { day: string; done: boolean; rested: boolean }[] = [];
    for (const [i, dayStart] of starts.entries()) {
      const day = getGameDayKey(dayStart);
      const cfg = configs[i]!;
      const target = new Map(cfg.dailyPool.map((q) => [q.code, q.target]));
      const daily = rows.filter(
        (r: { periodKey: string; questCode: string }) =>
          r.periodKey === day && target.has(r.questCode),
      );
      const done =
        daily.length >= cfg.dailyPerDay &&
        daily.every(
          (r: { questCode: string; progress: number }) =>
            r.progress >= target.get(r.questCode)!,
        );
      let rested =
        !done &&
        rows.some(
          (r: { periodKey: string; questCode: string }) =>
            r.periodKey === day && r.questCode === REST_CODE,
        );
      const t = dayStart.getTime();
      if (!done && !rested && t < today && t >= firstDay && tickets > 0) {
        await removeInventoryItem(tx, playerId, ticket, 1);
        await tx.questProgress.create({
          data: {
            playerId,
            questCode: REST_CODE,
            periodKey: day,
            state: "CLAIMED",
            claimedAt: now,
          },
        });
        tickets--;
        rested = true;
      }
      days.push({ day, done, rested });
    }
    return {
      points: days.filter((d) => d.done || d.rested).length,
      days,
      tickets,
    };
  }

  // Dựng bảng tuần trong transaction đã khóa người chơi (dùng chung cho xem và nhận thưởng)
  private async weeklyView(
    tx: Tx,
    playerId: string,
    now: Date,
    quest: QuestConfig,
    defs: QuestDefinition[],
  ) {
    const week = getGameWeekKey(now);
    const player = await lockPlayer(tx, playerId);
    const att = await this.attendance(tx, playerId, now, player.createdAt);
    const rows = await tx.questProgress.findMany({
      where: { playerId, periodKey: week },
    });
    const row = (code: string) =>
      rows.find((r: { questCode: string }) => r.questCode === code);
    return {
      week,
      quests: defs.map((q) => {
        const r = row(q.code);
        const progress = Math.min(r?.progress ?? 0, q.target);
        return {
          code: q.code,
          name: q.name,
          progress,
          target: q.target,
          items: quest.weeklyRewards.chest,
          claimable: progress >= q.target && !r?.claimedAt,
          claimed: !!r?.claimedAt,
        };
      }),
      attendance: {
        points: att.points,
        max: DAYS_PER_WEEK,
        days: att.days,
        milestones: quest.weeklyRewards.attendance.map((m) => ({
          code: ATTEND_CODE(m.points),
          points: m.points,
          items: m.items,
          claimable:
            att.points >= m.points && !row(ATTEND_CODE(m.points))?.claimedAt,
          claimed: !!row(ATTEND_CODE(m.points))?.claimedAt,
        })),
      },
      restTickets: att.tickets,
    };
  }

  /** Nhiệm vụ tuần + thanh Chuyên Cần (tối đa 7 điểm) + số Phiếu Nghỉ đang giữ. */
  public async weekly(playerId: string, now = new Date()) {
    const quest = await this.questConfig(now);
    const defs = await this.ensureWeekly(
      this.prisma,
      playerId,
      getGameWeekKey(now),
      quest,
    );
    return this.prisma.$transaction((tx: Tx) =>
      this.weeklyView(tx, playerId, now, quest, defs),
    );
  }

  /** Nhận Rương Tuần (w_*) hoặc mốc Chuyên Cần (w_attend_N): đồ vào túi, túi thiếu chỗ thì qua Hộp thư. */
  public async claimWeekly(playerId: string, code: string, now = new Date()) {
    const quest = await this.questConfig(now);
    const defs = await this.ensureWeekly(
      this.prisma,
      playerId,
      getGameWeekKey(now),
      quest,
    );
    const [{ data: inv }, { data: mailCfg }, { data: care }] =
      await Promise.all([
        this.config.get("inventory"),
        this.config.get("mail"),
        this.config.get("care"),
      ]);
    // item_definitions dùng chung: phân bón giữ như bản shop (bán được), phiếu thưởng tuần thì không
    const isTradeable = (code: string) => !!care.fertilizers[code];
    return this.prisma.$transaction(async (tx: Tx) => {
      const view = await this.weeklyView(tx, playerId, now, quest, defs);
      const entry =
        view.quests.find((q) => q.code === code) ??
        view.attendance.milestones.find((m) => m.code === code);
      if (!entry)
        throw new NotFoundException(`Nhiệm vụ không tồn tại: ${code}`);
      if (entry.claimed) throw new ConflictException("Đã nhận thưởng");
      if (!entry.claimable) throw new BadRequestException("Chưa hoàn thành");
      const key = {
        playerId_questCode_periodKey: {
          playerId,
          questCode: code,
          periodKey: view.week,
        },
      };
      await tx.questProgress.upsert({
        where: key,
        create: { playerId, questCode: code, periodKey: view.week },
        update: {},
      });
      // Chỉ 1 request đổi được claimed_at từ null
      const marked = await tx.questProgress.updateMany({
        where: {
          playerId,
          questCode: code,
          periodKey: view.week,
          claimedAt: null,
        },
        data: { claimedAt: now, state: "CLAIMED" },
      });
      if (marked.count === 0) throw new ConflictException("Đã nhận thưởng");

      const { restTicket } = quest.weeklyRewards;
      const given: typeof entry.items = [];
      const mailed: typeof entry.items = [];
      for (const it of entry.items) {
        // Phiếu Nghỉ giữ tối đa restTicket.max
        const quantity =
          it.code === restTicket.code
            ? Math.min(
                it.quantity,
                restTicket.max -
                  (await countInventoryItem(tx, playerId, it.code)),
              )
            : it.quantity;
        if (quantity <= 0) continue;
        if ((await inventoryRoom(tx, playerId, it.code, inv)) >= quantity) {
          await addInventoryItem(
            tx,
            playerId,
            {
              code: it.code,
              name: it.name,
              type: it.type,
              isTradeable: isTradeable(it.code),
            },
            quantity,
            inv,
          );
          given.push({ ...it, quantity });
        } else mailed.push({ ...it, quantity });
      }
      if (mailed.length)
        await sendMail(
          tx,
          playerId,
          {
            kind: "SYSTEM",
            title: "Quà nhiệm vụ tuần (túi đầy)",
            attachments: {
              items: mailed.map((i) => ({
                ...i,
                isTradeable: isTradeable(i.code),
              })),
            },
          },
          mailCfg,
          now,
        );
      return { code, items: given, mailed };
    });
  }
}
