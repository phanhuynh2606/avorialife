import { achievementProgress } from "@avoria/domain";
import { randomInt } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  ACHIEVEMENTS,
  CHEF_TITLE,
  dishMastery,
  TICKET_SHOP_POI,
  DAY_MS,
  GOLDEN_HAND,
  SPIN_ITEM,
  SPIN_KINDS,
  spinIndex,
  spinLabels,
  GameplayConfig,
  getGameDayKey,
  HANOI_DISCOVERIES,
  titleDefinitions,
} from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { MailItem, sendMail } from "../mail/mail.service";
import { lockPlayer } from "../../common/player-state";
import {
  addInventoryItem,
  inventoryRoomByCode,
  seedItemName,
  withCurrentPrice,
} from "../../common/inventory";

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;
type Reward = GameplayConfig["retention"]["loginRewards"][number];

/** Ghi sổ sưu tập khi thu được đồ từ sản xuất (thu hoạch, chuồng, bếp): lần đầu + số lượng. */
export async function recordCollection(
  db: Db,
  playerId: string,
  itemCode: string,
  quantity: number,
) {
  return db.collectionEntry.upsert({
    select: { count: true },
    where: { playerId_itemCode: { playerId, itemCode } },
    create: { playerId, itemCode, count: quantity },
    update: { count: { increment: quantity } },
  });
}

@Injectable()
export class RetentionService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
  ) {}

  // Đổi phần thưởng config (mã hạt/phân, "N hạt cao nhất đã mở") thành vật phẩm cụ thể theo cấp người chơi
  private async resolveItems(
    tx: Tx,
    reward: Reward,
    level: number,
  ): Promise<MailItem[]> {
    const [{ data: crops }, { data: care }] = await Promise.all([
      this.config.get("crops"),
      this.config.get("care"),
    ]);
    const seeds = Object.values(crops);
    const byCode = (code: string): Omit<MailItem, "quantity"> | null => {
      const seed = seeds.find((c) => c.code === code);
      if (seed)
        return {
          code,
          name: seedItemName(seed.name),
          type: "SEED",
          sellPriceGold: 0,
        };
      const fert = care.fertilizers[code];
      if (fert)
        return { code, name: fert.name, type: "MATERIAL", sellPriceGold: 0 };
      return null;
    };
    const wanted = [...reward.items];
    if (reward.bestSeeds > 0) {
      const best = seeds
        .filter((c) => c.unlockLevel <= level)
        .sort((a, b) => b.unlockLevel - a.unlockLevel)[0];
      if (best) wanted.push({ code: best.code, quantity: reward.bestSeeds });
    }
    return Promise.all(
      wanted.map(async ({ code, quantity }) => {
        const def = byCode(code);
        if (!def)
          throw new BadRequestException(
            `Phần thưởng có vật phẩm không rõ: ${code}`,
          );
        return { ...(await withCurrentPrice(tx, def)), quantity };
      }),
    );
  }

  /**
   * Gọi khi client mở game (HUD tải trạng thái): trả quà đăng nhập hôm nay; vắng đủ lâu thì gửi thư hồi hương.
   * Mốc vắng tính từ last_active_at trước khi cập nhật.
   */
  public async status(playerId: string, now = new Date()) {
    const { data: cfg } = await this.config.get("retention");
    const day = getGameDayKey(now);
    const comeback = await this.prisma.$transaction(async (tx: Tx) => {
      const player = await lockPlayer(tx, playerId);
      await tx.player.update({
        where: { id: playerId },
        data: { lastActiveAt: now },
      });
      return this.maybeComeback(tx, player, cfg, now);
    });
    const row = await this.prisma.loginReward.findUnique({
      where: { playerId },
    });
    return {
      login: {
        dayIndex: row?.dayIndex ?? 0,
        claimable: !row?.lastClaimDay || row.lastClaimDay < day,
        rewards: cfg.loginRewards,
      },
      comeback,
    };
  }

  // Hồi hương (PD-27): vắng 3–6 ngày / ≥ 7 ngày, tối đa 1 lần/14 ngày; thư của Bà Tư + quà trong Hộp thư
  private async maybeComeback(
    tx: Tx,
    player: {
      id: string;
      level: number;
      lastActiveAt: Date;
      lastComebackAt: Date | null;
      createdAt: Date;
    },
    cfg: GameplayConfig["retention"],
    now: Date,
  ) {
    const c = cfg.comeback;
    const away = (now.getTime() - player.lastActiveAt.getTime()) / DAY_MS;
    const cooled =
      !player.lastComebackAt ||
      now.getTime() - player.lastComebackAt.getTime() >=
        c.cooldownDays * DAY_MS;
    if (away < c.shortMinDays || !cooled) return null;
    const long = away >= c.longMinDays;
    const reward = long ? c.long : c.short;
    const { data: mailCfg } = await this.config.get("mail");
    const mail = await sendMail(
      tx,
      player.id,
      {
        kind: "COMEBACK",
        title: "Thư của Bà Tư",
        body: c.letter,
        attachments: {
          xu: reward.xu,
          items: await this.resolveItems(tx, reward, player.level),
        },
      },
      mailCfg,
      now,
    );
    // Vắng lâu: cây héo được dọn sẵn miễn phí
    if (long) {
      const { data: care } = await this.config.get("care");
      const witheredBefore = new Date(
        now.getTime() - care.witherAfterSeconds * 1000,
      );
      await tx.farmPlot.updateMany({
        where: {
          home: { playerId: player.id },
          OR: [
            { status: "WITHERED" },
            { status: "GROWING", harvestDueAt: { lte: witheredBefore } },
          ],
        },
        data: {
          cropKey: null,
          plantedAt: null,
          harvestDueAt: null,
          configVersion: null,
          fertilized: false,
          status: "EMPTY",
          hasWater: false,
          hasBug: false,
          hasWeed: false,
        },
      });
    }
    await tx.player.update({
      where: { id: player.id },
      data: { lastComebackAt: now },
    });
    return { mailId: mail.id, long };
  }

  /** Nhận quà đăng nhập hôm nay (PD-26): cộng dồn, không đứt chuỗi; hết 7 ngày quay vòng. */
  public async claimLogin(playerId: string, now = new Date()) {
    const [{ data: cfg }, { data: inv }] = await Promise.all([
      this.config.get("retention"),
      this.config.get("inventory"),
    ]);
    const day = getGameDayKey(now);
    return this.prisma.$transaction(async (tx: Tx) => {
      const player = await lockPlayer(tx, playerId);
      const row = await tx.loginReward.upsert({
        where: { playerId },
        create: { playerId },
        update: {},
      });
      if (row.lastClaimDay && row.lastClaimDay >= day)
        throw new ConflictException("Hôm nay đã nhận quà đăng nhập");
      const reward = cfg.loginRewards[row.dayIndex]!;
      if (reward.xu > 0)
        await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: BigInt(reward.xu) }],
          "LOGIN_REWARD",
          { type: "login", id: day },
          `login:${day}`,
        );
      // Túi đầy thì addInventoryItem từ chối, cả lượt nhận rollback (dọn túi rồi nhận lại trong ngày)
      const items = await this.resolveItems(tx, reward, player.level);
      for (const { quantity, ...def } of items)
        await addInventoryItem(tx, playerId, def, quantity, inv);
      const next = (row.dayIndex + 1) % cfg.loginRewards.length;
      await tx.loginReward.update({
        where: { playerId },
        data: {
          dayIndex: next,
          lastClaimDay: day,
        },
      });
      return { day: row.dayIndex + 1, xu: reward.xu, items };
    });
  }

  private async wheel() {
    const [
      {
        data: { luckySpin },
      },
      { data: care },
    ] = await Promise.all([
      this.config.get("retention"),
      this.config.get("care"),
    ]);
    const item = care.fertilizers[SPIN_ITEM];
    if (!item) throw new BadRequestException("Thiếu vật phẩm vòng quay");
    return { ...luckySpin, item, prizes: spinLabels(luckySpin, item.name) };
  }

  private async spinReceipt(db: Db, playerId: string) {
    const idempotencyKey = `spin:${playerId}:${getGameDayKey()}`;
    const receipt = await db.ledgerTransaction.findUnique({
      where: { playerId_idempotencyKey: { playerId, idempotencyKey } },
      select: { id: true },
    });
    return { idempotencyKey, played: !!receipt };
  }

  public async spinStatus(playerId: string) {
    const [{ unlockLevel, prizes }, { played }, { level }] = await Promise.all([
      this.wheel(),
      this.spinReceipt(this.prisma, playerId),
      this.prisma.player.findUniqueOrThrow({
        where: { id: playerId },
        select: { level: true },
      }),
    ]);
    return { unlockLevel, prizes, played, level };
  }

  public async spin(playerId: string) {
    const [wheel, { data: crops }, { data: inv }] = await Promise.all([
      this.wheel(),
      this.config.get("crops"),
      this.config.get("inventory"),
    ]);
    return this.prisma.$transaction(async (tx: Tx) => {
      const { level } = await lockPlayer(tx, playerId);
      if (level < wheel.unlockLevel)
        throw new BadRequestException(
          `Mở vòng quay ở cấp ${wheel.unlockLevel}`,
        );
      const { idempotencyKey, played } = await this.spinReceipt(tx, playerId);
      if (played) throw new ConflictException("Hôm nay đã quay rồi");

      const seeds = Object.values(crops).filter((c) => c.unlockLevel <= level);
      if (!seeds.length)
        throw new BadRequestException("Chưa có hạt giống phù hợp");
      // Kiểm mọi kết quả trước khi rút để túi đầy không cho phép quay lại né ô.
      const room = await inventoryRoomByCode(tx, playerId, inv);
      const seedCount = wheel.spinSlots[SPIN_KINDS.indexOf("seeds")]!.amount;
      const itemCount = wheel.spinSlots[SPIN_KINDS.indexOf("item")]!.amount;
      if (
        room(SPIN_ITEM) < itemCount ||
        seeds.some((c) => room(c.code) < seedCount)
      )
        throw new BadRequestException("Túi đầy — dọn bớt rồi quay nhé");

      const index = spinIndex(wheel.spinSlots, randomInt(100));
      const kind = SPIN_KINDS[index]!;
      const { amount } = wheel.spinSlots[index]!;
      let result = wheel.prizes[index]!.label;
      let reference: string = kind;
      const inventory = kind === "seeds" || kind === "item";
      if (inventory) {
        const seed =
          kind === "seeds" ? seeds[randomInt(seeds.length)] : undefined;
        const def = seed
          ? {
              code: seed.code,
              name: seedItemName(seed.name),
              type: "SEED" as const,
            }
          : {
              code: SPIN_ITEM,
              name: wheel.item.name,
              type: "MATERIAL" as const,
            };
        await addInventoryItem(tx, playerId, def, amount, inv);
        result = `${amount} ${def.name}`;
        reference = def.code;
      }
      if (kind === "jackpot") {
        const grant = await tx.playerTitle.createMany({
          data: [{ playerId, titleCode: GOLDEN_HAND.code }],
          skipDuplicates: true,
        });
        if (!grant.count) result = `${amount} Xu`;
      }
      // Biên nhận chung cả khi chỉ trúng đồ, không ghi bút toán tiền cho ô vật phẩm.
      await applyLedger(
        tx,
        playerId,
        inventory
          ? []
          : [
              {
                currency: kind === "tickets" ? "TICKET" : "GOLD",
                delta: BigInt(amount),
              },
            ],
        "LUCKY_SPIN",
        { type: "spin", id: reference },
        idempotencyKey,
      );
      return { index, result, prizes: wheel.prizes };
    });
  }

  // ---------------- Sổ sưu tập & danh hiệu ----------------

  private async pages() {
    const [{ data: crops }, { data: livestock }, { data: cooking }] =
      await Promise.all([
        this.config.get("crops"),
        this.config.get("livestock"),
        this.config.get("cooking"),
      ]);
    const pages = {
      crops: [...new Set(Object.values(crops).map((c) => c.productCode))],
      livestock: [
        ...new Set(
          Object.values(livestock).flatMap((l) =>
            [l.product?.code, l.meat?.cut.code, l.oldMeat?.code].filter(
              (x): x is string => !!x,
            ),
          ),
        ),
      ],
      dishes: Object.keys(cooking.recipes),
    };
    return { pages, cooking };
  }

  /** Sổ sưu tập 3 trang (cá thêm khi có câu cá); đủ mốc thì trao danh hiệu ngay khi xem. */
  public async collection(playerId: string) {
    const [{ data: cfg }, { pages, cooking }, entries] = await Promise.all([
      this.config.get("retention"),
      this.pages(),
      this.prisma.collectionEntry.findMany({ where: { playerId } }),
    ]);
    const have = new Map(entries.map((e) => [e.itemCode, e]));
    const earned = cfg.collectionMilestones.filter((m) => {
      const got = pages[m.page].filter((c) => have.has(c)).length;
      return got >= (m.count || pages[m.page].length);
    });
    const grants = earned.map((m) => ({ playerId, titleCode: m.title }));
    if (pages.dishes.some(code => (have.get(code)?.count ?? 0) >= cooking.dishGold))
      grants.push({ playerId, titleCode: CHEF_TITLE.code });
    if (grants.length)
      await this.prisma.playerTitle.createMany({
        data: grants,
        skipDuplicates: true,
      });
    return {
      discoveries: HANOI_DISCOVERIES.filter(({ code }) => have.has(code)).map(
        ({ code }) => code,
      ),
      pages: Object.fromEntries(
        Object.entries(pages).map(([page, codes]) => [
          page,
          codes.map((code) => ({
            code,
            firstAt: have.get(code)?.firstAt ?? null,
            count: have.get(code)?.count ?? 0,
            ...(page === "dishes" && {
              name: cooking.recipes[code]!.name,
              mastery: dishMastery(have.get(code)?.count ?? 0, cooking),
            }),
          })),
        ]),
      ),
      milestones: cfg.collectionMilestones.map((m) => ({
        ...m,
        done: earned.includes(m),
      })),
    };
  }

  public async achievements(playerId: string, db: Db = this.prisma) {
    const [
      { data: cfg },
      { pages },
      crops,
      entries,
      jobs,
      wins,
      friends,
      profile,
      receipts,
    ] = await Promise.all([
      this.config.get("retention"),
      this.pages(),
      db.cropMastery.aggregate({
        where: { playerId },
        _sum: { harvests: true },
      }),
      db.collectionEntry.findMany({
        where: { playerId },
        select: { itemCode: true, count: true },
      }),
      db.ledgerTransaction.count({ where: { playerId, reason: { in: ["JOB_REWARD", "SHOP_WAGE"] } } }),
      db.minigameMatchPlayer.count({
        where: {
          playerId,
          netXu: { gt: 0 },
          match: { venue: TICKET_SHOP_POI },
        },
      }),
      db.friendship.count({
        where: {
          state: "ACCEPTED",
          OR: [{ playerAId: playerId }, { playerBId: playerId }],
        },
      }),
      db.shipperProfile.findUnique({
        where: { playerId },
        select: { completedTotal: true },
      }),
      db.ledgerTransaction.findMany({
        where: { playerId, idempotencyKey: { startsWith: "achv:" } },
        select: { idempotencyKey: true },
      }),
    ]);
    const collected = new Map(entries.map((e) => [e.itemCode, e.count]));
    const total = (codes: string[]) =>
      codes.reduce((n, key) => n + (collected.get(key) ?? 0), 0);
    const counts = {
      harvest: crops._sum.harvests ?? 0,
      livestock: total(pages.livestock),
      dishes: total(pages.dishes),
      jobs,
      wins,
      friends,
      shipper: profile?.completedTotal ?? 0,
    };
    return ACHIEVEMENTS.map(({ code, name, group, title }) => {
      const { target, rewardXu } = cfg.achievements[code];
      const claimed = receipts.some((r) => r.idempotencyKey === `achv:${code}`);
      return {
        code,
        name,
        target,
        rewardXu,
        title: title?.name ?? null,
        claimed,
        progress: achievementProgress(counts[group], target, claimed),
      };
    });
  }

  public async claimAchievement(playerId: string, code: string) {
    const def = ACHIEVEMENTS.find((a) => a.code === code);
    if (!def) throw new BadRequestException("Thành tựu không tồn tại");
    return this.prisma.$transaction(async (tx: Tx) => {
      await lockPlayer(tx, playerId);
      const rows = await this.achievements(playerId, tx);
      const row = rows.find((a) => a.code === code)!;
      if (row.claimed) return rows;
      if (row.progress < row.target)
        throw new BadRequestException("Chưa đạt mốc thành tựu");
      await applyLedger(
        tx,
        playerId,
        [{ currency: "GOLD", delta: BigInt(row.rewardXu) }],
        "QUEST_REWARD",
        { type: "achievement", id: code },
        `achv:${code}`,
      );
      if (def.title)
        await tx.playerTitle.createMany({
          data: [{ playerId, titleCode: def.title.code }],
          skipDuplicates: true,
        });
      row.claimed = true;
      return rows;
    });
  }

  public async titles(playerId: string) {
    const [{ data: cfg }, owned, player] = await Promise.all([
      this.config.get("retention"),
      this.prisma.playerTitle.findMany({ where: { playerId } }),
      this.prisma.player.findUnique({
        where: { id: playerId },
        select: { activeTitle: true },
      }),
    ]);
    const definitions = titleDefinitions(cfg.titles);
    return {
      active: player?.activeTitle ?? null,
      titles: [
        ...definitions.map((t) => ({
          ...t,
          owned: owned.some((o) => o.titleCode === t.code),
        })),
        // Danh hiệu thư sự kiện/HTX có thể không nằm trong bảng retention: vẫn hiện để chọn được
        ...owned
          .filter((o) => !definitions.some((t) => t.code === o.titleCode))
          .map((o) => ({
            code: o.titleCode,
            name: o.titleCode.replace(/_/g, " "),
            owned: true,
          })),
      ],
    };
  }

  // Chọn danh hiệu hiện trên đầu; null = tắt
  public async setActiveTitle(playerId: string, code: string | null) {
    if (
      code &&
      !(await this.prisma.playerTitle.findUnique({
        where: { playerId_titleCode: { playerId, titleCode: code } },
      }))
    )
      throw new NotFoundException("Chưa có danh hiệu này");
    await this.prisma.player.update({
      where: { id: playerId },
      data: { activeTitle: code },
    });
    return { active: code };
  }
}
