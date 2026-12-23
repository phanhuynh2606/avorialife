import { ANALYTICS_EVENT, PROFILE_VISIBILITY, type TreeRevive, type FarmHelpQueue, type ProfileVisibility } from "@avoria/contracts";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma } from "@avoria/database";
import {
  CarePlotUseCase,
  CropCareAction,
  GetHomePlotsUseCase,
  coupleCareXp,
  marriagePair as pair,
  petLooks,
} from "@avoria/domain";
import { getGameDayStart, isPetSpecies, notorietyTier, PET_ROLE } from "@avoria/game-config";
import { recordEvent, withAnalyticsTransaction } from "../analytics/record-event";
import { GameConfigService } from "../game-config/game-config.service";
import { QuestService } from "../quest/quest.service";
import { LivestockService } from "../livestock/livestock.service";
import { PrismaFarmingRepository } from "../farming/repositories/prisma-farming.repository";
import { sendMail } from "../mail/mail.service";
import { TreesService, reviveTree } from "../trees/trees.service";
import { lockMarriagePair, trackCoupleCare, trackIntimacy } from "../marriage/marriage-progress";
import {
  countInventoryItem,
  removeInventoryItem,
  withCurrentPrice,
} from "../../common/inventory";

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;
type Kind = "VISIT" | "HELP" | "HEART" | "GIFT";
const COUPLE_HELP = "COUPLE_HELP";

// Vườn NPC tĩnh cho cốt truyện (S04): chỉ giúp được khi đang làm nhiệm vụ đó
const NPC_FARMS = ["npc_ba_tu"];

@Injectable()
export class SocialService {
  private readonly plots: GetHomePlotsUseCase;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly quest: QuestService,
    private readonly repo: PrismaFarmingRepository,
    // Tùy chọn để các test cũ dựng SocialService không cần chuồng
    @Optional() private readonly livestock?: LivestockService,
    @Optional() private readonly trees?: TreesService,
  ) {
    this.plots = new GetHomePlotsUseCase(repo, config);
  }

  private social() {
    return this.config.get("social").then((c) => c.data);
  }

  // Người chơi theo username + kiểm cấp mở xã hội của người gọi
  private async resolve(meId: string, username: string) {
    const cfg = await this.social();
    const [me, other] = await Promise.all([
      this.prisma.player.findUnique({ where: { id: meId } }),
      this.prisma.player.findUnique({ where: { username } }),
    ]);
    if (!me || !other) throw new NotFoundException("Không tìm thấy người chơi");
    if (me.level < cfg.unlockLevel)
      throw new BadRequestException({
        message: `Cần đạt Cấp ${cfg.unlockLevel}`,
        code: "LEVEL_TOO_LOW",
      });
    if (other.id === meId)
      throw new BadRequestException("Không thể làm với chính mình");
    return { me, other, cfg };
  }

  // Chặn 1 chiều nào cũng cắt mọi tương tác (thăm, giúp, tặng, kết bạn)
  private async assertNotBlocked(db: Db, a: string, b: string) {
    const block = await db.playerBlock.findFirst({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
    });
    if (block)
      throw new ForbiddenException({
        message: "Không thể tương tác với người này",
        code: "BLOCKED",
      });
  }

  private async areFriends(db: Db, a: string, b: string) {
    const friendship = await db.friendship.findUnique({
      where: { playerAId_playerBId: pair(a, b) },
      select: { state: true },
    });
    return friendship?.state === "ACCEPTED";
  }

  private async assertFriends(db: Db, a: string, b: string) {
    if (!(await this.areFriends(db, a, b)))
      throw new ForbiddenException("Chỉ làm được với bạn bè");
  }

  // Chỉ áp dụng cho thăm và thả tim, không cho vặt trộm hay Giúp nhanh.
  private async assertProfileVisible(db: Db, meId: string, ownerId: string, visibility: ProfileVisibility) {
    if (visibility === PROFILE_VISIBILITY.PUBLIC) return;
    if (visibility === PROFILE_VISIBILITY.FRIENDS) {
      if (await this.areFriends(db, meId, ownerId)) return;
      const spouse = await db.marriage.findFirst({
        where: { ...pair(meId, ownerId), divorcedAt: null },
        select: { id: true },
      });
      if (spouse) return;
    }
    throw new ForbiddenException({
      message: "Người chơi này đã ẩn hồ sơ và vườn",
      code: "PROFILE_HIDDEN",
    });
  }

  private async lockVisibleGarden(tx: Tx, meId: string, ownerId: string) {
    await lockMarriagePair(tx, meId, ownerId);
    await this.assertNotBlocked(tx, meId, ownerId);
    // Chủ vườn có thể đổi quyền trong khi chờ khóa.
    const owner = await tx.player.findUniqueOrThrow({
      where: { id: ownerId },
      select: { profileVisibility: true },
    });
    await this.assertProfileVisible(tx, meId, ownerId, owner.profileVisibility);
  }

  // Đếm trong ngày game (đã khóa dòng người chơi nên không vượt giới hạn khi gửi song song)
  private async limits(
    tx: Tx,
    kind: Kind,
    rules: [{ actorId?: string; ownerId?: string }, number, string][],
    now: Date,
  ) {
    const since = getGameDayStart(now);
    for (const [where, max, what] of rules)
      if (
        (await tx.farmInteraction.count({
          where: { ...where, kind, createdAt: { gte: since } },
        })) >= max
      )
        throw new BadRequestException({
          message: `Đã đạt giới hạn ${what} hôm nay (${max})`,
          code: "DAILY_LIMIT_REACHED",
        });
  }

  // ---------------- Bạn bè ----------------

  public async friends(meId: string) {
    const { data: steal } = await this.config.get("steal");
    const rows = await this.prisma.friendship.findMany({
      where: { OR: [{ playerAId: meId }, { playerBId: meId }] },
      include: {
        playerA: {
          select: { id: true, username: true, displayName: true, level: true, notoriety: true },
        },
        playerB: {
          select: { id: true, username: true, displayName: true, level: true, notoriety: true },
        },
      },
    });
    // Vườn đã thả tim hôm nay: nút "Đã tim" giữ đúng sau khi đóng mở bảng
    const hearted = new Set(
      (
        await this.prisma.farmInteraction.findMany({
          where: { actorId: meId, kind: "HEART", createdAt: { gte: getGameDayStart(new Date()) } },
          select: { ownerId: true },
        })
      ).map((h) => h.ownerId),
    );
    const unread = new Map(
      (
        await this.prisma.chatLog.groupBy({
          by: ["playerId"],
          where: { recipientId: meId, readAt: null },
          _count: true,
        })
      ).map((m) => [m.playerId, m._count]),
    );
    const view = rows.map((r) => ({
      player: r.playerAId === meId ? r.playerB : r.playerA,
      state: r.state,
      intimacy: r.intimacy,
      incoming: r.state === "PENDING" && r.requestedBy !== meId,
    }));
    return {
      friends: view
        .filter((v) => v.state === "ACCEPTED")
        .map((v) => ({
          ...v.player,
          intimacy: v.intimacy,
          heartedToday: hearted.has(v.player.id),
          unread: unread.get(v.player.id) ?? 0,
          // Bậc Tai tiếng tính từ config Published để client không tự chia ngưỡng
          notorietyTier: notorietyTier(v.player.notoriety, steal.notorietyTiers),
        })),
      incoming: view.filter((v) => v.incoming).map((v) => v.player),
      outgoing: view
        .filter((v) => v.state === "PENDING" && !v.incoming)
        .map((v) => v.player),
    };
  }

  // Gửi lời mời; nếu người kia đã mời mình thì thành bạn luôn
  public async request(meId: string, username: string) {
    const { other, cfg } = await this.resolve(meId, username);
    if (other.level < cfg.unlockLevel)
      throw new BadRequestException(
        `Người này chưa đạt Cấp ${cfg.unlockLevel}`,
      );
    return withAnalyticsTransaction(this.prisma, async (tx) => {
      const key = await lockMarriagePair(tx, meId, other.id);
      await this.assertNotBlocked(tx, meId, other.id);
      const existing = await tx.friendship.findUnique({
        where: { playerAId_playerBId: key },
      });
      if (existing?.state === "ACCEPTED")
        throw new ConflictException("Đã là bạn bè");
      if (existing && existing.requestedBy === meId)
        throw new ConflictException("Đã gửi lời mời");
      if (existing) return this.accept(tx, meId, other.id, cfg.maxFriends);
      await tx.friendship.create({
        data: { ...key, requestedBy: meId },
      });
      return { state: "PENDING" as const };
    });
  }

  public async respond(meId: string, otherId: string, acceptIt: boolean) {
    const cfg = await this.social();
    return withAnalyticsTransaction(this.prisma, async (tx) => {
      const key = await lockMarriagePair(tx, meId, otherId);
      await this.assertNotBlocked(tx, meId, otherId);
      const row = await tx.friendship.findUnique({
        where: { playerAId_playerBId: key },
      });
      if (!row || row.state !== "PENDING" || row.requestedBy === meId)
        throw new NotFoundException("Không có lời mời kết bạn này");
      if (!acceptIt) {
        await tx.friendship.delete({ where: { playerAId_playerBId: key } });
        return { state: "DECLINED" as const };
      }
      return this.accept(tx, meId, otherId, cfg.maxFriends);
    });
  }

  private async accept(tx: Tx, meId: string, otherId: string, max: number) {
    for (const id of [meId, otherId]) {
      const n = await tx.friendship.count({
        where: {
          state: "ACCEPTED",
          OR: [{ playerAId: id }, { playerBId: id }],
        },
      });
      if (n >= max)
        throw new BadRequestException(`Danh sách bạn đã đủ ${max} người`);
    }
    await tx.friendship.update({
      where: { playerAId_playerBId: pair(meId, otherId) },
      data: { state: "ACCEPTED" },
    });
    for (const id of [meId, otherId]) {
      await this.quest.track(id, "friend_add", 1, undefined, tx);
      recordEvent(tx, id, { name: ANALYTICS_EVENT.FRIEND_ADD, payload: {} });
    }
    return { state: "ACCEPTED" as const };
  }

  public async unfriend(meId: string, otherId: string) {
    await this.prisma.$transaction(async (tx) => {
      const key = await lockMarriagePair(tx, meId, otherId);
      await tx.friendship.deleteMany({ where: key });
    });
    return { ok: true };
  }

  public async block(meId: string, username: string) {
    const other = await this.prisma.player.findUnique({ where: { username } });
    if (!other || other.id === meId)
      throw new NotFoundException("Không tìm thấy người chơi");
    await this.prisma.$transaction(async (tx) => {
      const key = await lockMarriagePair(tx, meId, other.id);
      await tx.friendship.deleteMany({ where: key });
      await tx.playerBlock.upsert({
        where: {
          blockerId_blockedId: { blockerId: meId, blockedId: other.id },
        },
        create: { blockerId: meId, blockedId: other.id },
        update: {},
      });
    });
    return { ok: true };
  }

  /** Danh sách mình đã chặn, để bỏ chặn không phải nhớ mã người chơi. */
  public async blocks(meId: string) {
    const rows = await this.prisma.playerBlock.findMany({
      where: { blockerId: meId },
      include: { blocked: { select: { id: true, username: true, displayName: true, level: true } } },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => r.blocked);
  }

  public async unblock(meId: string, otherId: string) {
    await this.prisma.playerBlock.deleteMany({
      where: { blockerId: meId, blockedId: otherId },
    });
    return { ok: true };
  }

  // ---------------- Vườn ----------------

  public async rescueTree(meId: string, username: string, request: TreeRevive) {
    const { other } = await this.resolve(meId, username);
    const { data } = await this.config.get("trees");
    const tree = data.trees.find(t => t.code === request.treeCode);
    if (!tree) throw new NotFoundException("Không có cây này");
    return this.prisma.$transaction(async tx => {
      await this.lockVisibleGarden(tx, meId, other.id);
      const spouse = await tx.marriage.findFirst({ where: { ...pair(meId, other.id), divorcedAt: null } });
      if (!spouse) await this.assertFriends(tx, meId, other.id);
      await reviveTree(tx, other.id, request);
      const now = new Date();
      const actorId = meId;
      const kind = "TREE_RESCUE";
      const count = await tx.farmInteraction.count({
        where: { actorId, kind, createdAt: { gte: getGameDayStart(now) } },
      });
      const luck = count < data.dailyLuck ? 1 : 0;
      if (luck) await tx.player.update({ where: { id: meId }, data: { reputation: { increment: luck } } });
      await tx.farmInteraction.create({
        data: { actorId, ownerId: other.id, kind, createdAt: now, detail: { name: tree.name, luck } },
      });
      return { luck, dailyLuck: data.dailyLuck };
    });
  }

  // Ảnh chụp vườn qua REST: không lộ Xu, Thể lực của chủ vườn
  public async visit(meId: string, username: string) {
    const { other } = await this.resolve(meId, username);
    const marriage = (await this.config.get("marriage")).data;
    await this.assertNotBlocked(this.prisma, meId, other.id);
    await this.assertProfileVisible(this.prisma, meId, other.id, other.profileVisibility);
    const farm = await this.plots.execute(other.id);
    // Chỉ ghi 1 lượt thăm / người / vườn / ngày game: reload liên tục không làm phình log hay cày nhiệm vụ
    await this.prisma.$transaction(async (tx: Tx) => {
      await this.lockVisibleGarden(tx, meId, other.id);
      const now = new Date();
      const visited = await tx.farmInteraction.findFirst({
        where: {
          ownerId: other.id, actorId: meId, kind: "VISIT",
          createdAt: { gte: getGameDayStart(now) },
        },
        select: { id: true },
      });
      if (!visited) {
        await tx.farmInteraction.create({
          data: { ownerId: other.id, actorId: meId, kind: "VISIT", createdAt: now },
        });
        await this.quest.track(meId, "farm_visit", 1, undefined, tx);
        await trackIntimacy(tx, meId, other.id, "VISIT", marriage, now);
      }
    });
    const pets = await this.prisma.pet.findMany({
      where: { ownerId: other.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, species: true, tier: true, fedUntil: true, role: true, affection: true, accessory: true },
    });
    const [{ data: petsConfig }, { data: steal }, spouse] = await Promise.all([
      this.config.get("pets"),
      this.config.get("steal"),
      this.prisma.marriage.findFirst({
        where: { ...pair(meId, other.id), divorcedAt: null },
        select: { id: true },
      }),
    ]);
    const guard = pets.find(({ role }) => role === PET_ROLE.GUARD);
    const looks = ({ affection, species }: { affection: number; species: string }) => {
      const { scale, bestie } = petLooks(
        affection,
        isPetSpecies(species) ? petsConfig.species[species].growthScale : [1, 1, 1],
        petsConfig,
      );
      return { scale, bestie };
    };
    return {
      owner: {
        username: other.username,
        displayName: other.displayName,
        level: other.level,
      },
      houseLevel: farm.home.houseLevel,
      inscription: (await this.prisma.gardenPlaque.findUnique({ where: { playerId: other.id } }))?.inscription ?? null,
      canRescueTrees: !!spouse || await this.areFriends(this.prisma, meId, other.id),
      canCarePets: !!spouse,
      steal: { unlockLevel: steal.unlockLevel, energyCost: steal.energyCost },
      plots: farm.plots,
      trees: (await this.trees?.list(other.id, new Date(), false))?.trees ?? [],
      // khách thấy chuồng và con vật thật của chủ (chỉ đọc)
      barns: (await this.livestock?.getBarns(other.id).catch(() => [])) ?? [],
      decor: await this.prisma.decorPlacement.findMany({
        where: { playerId: other.id },
        select: { id: true, itemCode: true, x: true, z: true, rot: true },
      }),
      // chó canh của chủ vườn: khách thấy cũi, chó còn no thì chạy ra sủa
      guardDog: guard ? { id: guard.id, name: guard.name, species: guard.species, tier: guard.tier, fedUntil: guard.fedUntil, role: guard.role, accessory: guard.accessory, ...looks(guard) } : null,
      // khách thấy đúng cỡ và nhãn "Bạn thân" như chủ thấy
      pets: pets.filter(({ role }) => role !== PET_ROLE.GUARD)
        .map((pet) => ({ id: pet.id, name: pet.name, species: pet.species, fedUntil: pet.fedUntil, accessory: pet.accessory, ...looks(pet) })),
    };
  }

  /** Giúp vườn bạn: 1 lần chăm sóc như chủ tự chăm; người giúp trả Thể lực, nhận XP. */
  public async help(
    meId: string,
    username: string,
    plotIndex: number,
    action: CropCareAction,
    plantedAt?: string,
  ) {
    if (NPC_FARMS.includes(username)) return this.helpNpc(meId, username);
    const { other, cfg } = await this.resolve(meId, username);
    const [{ data: marriage }, { data: energy }, { data: steal }] = await Promise.all([
      this.config.get("marriage"),
      this.config.get("energy"),
      this.config.get("steal"),
    ]);
    return withAnalyticsTransaction(this.prisma, async (tx) => {
      await lockMarriagePair(tx, meId, other.id);
      const now = new Date();
      await this.assertNotBlocked(tx, meId, other.id);
      const spouse = await tx.marriage.findFirst({
        where: { ...pair(meId, other.id), divorcedAt: null },
        select: { id: true },
      });
      if (!spouse) {
        await this.assertFriends(tx, meId, other.id);
        await this.limits(tx, "HELP", [
          [{ actorId: meId }, cfg.helpsPerDay, "giúp vườn"],
          [
            { actorId: meId, ownerId: other.id },
            cfg.helpsPerFarmPerDay,
            "giúp vườn này",
          ],
        ], now);
      }
      const care = new CarePlotUseCase(
        {
          getPlot: async (ownerId, index) => {
            const result = await this.repo.getPlot(ownerId, index, tx);
            if (plantedAt && result?.plot.plantedAt?.getTime() !== Date.parse(plantedAt))
              throw new ConflictException("Cây trong ô đã thay đổi, hãy tải lại vườn");
            return result;
          },
          carePlot: (params) => this.repo.carePlot(params, tx),
        },
        this.config,
      );
      const count = spouse
        ? await trackCoupleCare(tx, spouse.id, meId, other.id, marriage, now)
        : 0;
      const res = await care.execute(
        {
          playerId: other.id,
          plotIndex,
          action,
          helperId: meId,
          helperXp: spouse
            ? coupleCareXp(energy.CARE_PLOT_XP, marriage.coupleXpBonusPct, count)
            : cfg.helpXp,
          helperEnergyCost: spouse ? marriage.coupleCareEnergy : undefined,
        },
        now,
      );
      await tx.farmInteraction.create({
        data: {
          ownerId: other.id,
          actorId: meId,
          kind: spouse ? COUPLE_HELP : "HELP",
          detail: { plotIndex, action },
          createdAt: now,
        },
      });
      await trackIntimacy(tx, meId, other.id, "HELP", marriage, now);
      recordEvent(tx, meId, { name: ANALYTICS_EVENT.FARM_HELP, payload: {} });
      await this.quest.track(meId, "farm_help", 1, other.username, tx, now);
      // Giúp bạn thì bớt Tai tiếng (UPG-06); có điều kiện nên không bao giờ xuống dưới 0
      await tx.player.updateMany({
        where: { id: meId, notoriety: { gt: 0 } },
        data: { notoriety: { decrement: steal.notorietyPerHelp } },
      });
      return {
        plotIndex,
        action,
        xpGained: res.xpGained,
        remainingEnergy: res.remainingEnergy,
      };
    });
  }

  /** Hàng đợi Giúp nhanh (UPG-06): bạn bè có ô cần tưới/bắt sâu/nhổ cỏ. Chỉ đọc, không ghi lượt thăm. */
  public async helpQueue(meId: string, now = new Date()) {
    const [{ data: social }, { data: steal }] = await Promise.all([
      this.config.get("social"),
      this.config.get("steal"),
    ]);
    const empty: FarmHelpQueue = { seconds: steal.quickHelpSeconds, friends: [] };
    const me = await this.prisma.player.findUnique({ where: { id: meId }, select: { level: true } });
    if (!me || me.level < social.unlockLevel) return empty;
    const rows = await this.prisma.friendship.findMany({
      where: { state: "ACCEPTED", OR: [{ playerAId: meId }, { playerBId: meId }] },
      include: {
        playerA: { select: { id: true, username: true, displayName: true } },
        playerB: { select: { id: true, username: true, displayName: true } },
      },
    });
    // Chặn một chiều nào đó thì không giúp được, khỏi hiện thẻ
    const blocked = new Set(
      (await this.prisma.playerBlock.findMany({
        where: { OR: [{ blockerId: meId }, { blockedId: meId }] },
        select: { blockerId: true, blockedId: true },
      })).flatMap((b) => [b.blockerId, b.blockedId]),
    );
    const friends = rows
      .map((r) => (r.playerAId === meId ? r.playerB : r.playerA))
      .filter((f) => !blocked.has(f.id));
    const gardens = await Promise.all(
      friends.map(async (player) => ({
        player,
        // Bạn chưa có vườn thì bỏ qua
        plots: await this.plots.execute(player.id, now).then((f) => f.plots, () => []),
      })),
    );
    return {
      seconds: steal.quickHelpSeconds,
      friends: gardens.flatMap(({ player, plots }) => {
        const tasks: FarmHelpQueue["friends"][number]["tasks"] = plots.flatMap((plot) =>
          plot.status !== "GROWING" || !plot.plantedAt
            ? []
            : (
                [
                  ...(!plot.hasWater ? ["WATER" as const] : []),
                  ...(plot.hasBug ? ["CURE_BUG" as const] : []),
                  ...(plot.hasWeed ? ["WEED" as const] : []),
                ] as const
              ).map((action) => ({ plotIndex: plot.plotIndex, action, plantedAt: plot.plantedAt!.toISOString() })),
        );
        return tasks.length ? [{ player, tasks }] : [];
      }),
    };
  }

  // Vườn NPC: chỉ tính tiến độ nhiệm vụ, không tốn Thể lực, không XP (tránh thành chỗ cày XP)
  private async helpNpc(meId: string, npc: string) {
    if (!(await this.quest.hasOpenObjective(meId, "farm_help", npc)))
      throw new BadRequestException("Chưa có việc cần giúp ở vườn này");
    await this.quest.track(meId, "farm_help", 1, npc);
    recordEvent(this.prisma, meId, { name: ANALYTICS_EVENT.FARM_HELP, payload: {} });
    return { npc, xpGained: 0 };
  }

  public async heart(meId: string, username: string) {
    const { other, cfg } = await this.resolve(meId, username);
    const marriage = (await this.config.get("marriage")).data;
    return this.prisma.$transaction(async (tx: Tx) => {
      await this.lockVisibleGarden(tx, meId, other.id);
      const now = new Date();
      await this.limits(tx, "HEART", [
        [{ actorId: meId }, cfg.heartsPerDay, "thả tim"],
        [{ actorId: meId, ownerId: other.id }, 1, "thả tim vườn này"],
      ], now);
      await tx.farmInteraction.create({
        data: { ownerId: other.id, actorId: meId, kind: "HEART", createdAt: now },
      });
      await trackIntimacy(tx, meId, other.id, "HEART", marriage, now);
      return { ok: true };
    });
  }

  /** Tặng nông sản thô cho bạn, qua Hộp thư người nhận. */
  public async gift(
    meId: string,
    username: string,
    itemCode: string,
    quantity: number,
    key?: string,
  ) {
    const { other, cfg } = await this.resolve(meId, username);
    const marriage = (await this.config.get("marriage")).data;
    const [{ data: crops }, { data: mailCfg }] = await Promise.all([
      this.config.get("crops"),
      this.config.get("mail"),
    ]);
    // Chỉ nông sản thô: không tặng Xu, Lượng, đồ nấu, đồ hiếm (chặn chuyển tài sản giữa tài khoản)
    if (!Object.values(crops).some((c) => c.productCode === itemCode))
      throw new BadRequestException("Chỉ tặng được nông sản thô");
    if (quantity > cfg.giftMaxQuantity)
      throw new BadRequestException(
        `Mỗi món tối đa ${cfg.giftMaxQuantity} cái`,
      );

    return this.prisma.$transaction(async (tx: Tx) => {
      // Khóa cả người gửi và người nhận (theo thứ tự) để đếm giới hạn gửi/nhận chính xác
      await lockMarriagePair(tx, meId, other.id);
      const dedupeKey = key ? `social-gift:${meId}:${key}` : undefined;
      if (dedupeKey && await tx.mail.findUnique({ where: { dedupeKey }, select: { id: true } }))
        return { ok: true };
      const now = new Date();
      await this.assertNotBlocked(tx, meId, other.id);
      await this.assertFriends(tx, meId, other.id);
      await this.limits(tx, "GIFT", [
        [{ actorId: meId }, cfg.giftSendPerDay, "tặng quà"],
        [{ ownerId: other.id }, cfg.giftReceivePerDay, "người này nhận quà"],
      ], now);
      if ((await countInventoryItem(tx, meId, itemCode)) < quantity)
        throw new BadRequestException("Không đủ đồ trong túi");
      const def = await tx.itemDefinition.findUniqueOrThrow({
        where: { code: itemCode },
      });
      await removeInventoryItem(tx, meId, itemCode, quantity);
      const sender = await tx.player.findUniqueOrThrow({ where: { id: meId } });
      await sendMail(
        tx,
        other.id,
        {
          kind: "GIFT",
          dedupeKey,
          title: `Quà từ ${sender.displayName}`,
          attachments: {
            items: [
              {
                ...(await withCurrentPrice(tx, {
                  code: def.code,
                  name: def.name,
                  type: def.type,
                  isTradeable: def.isTradeable,
                })),
                quantity,
              },
            ],
          },
        },
        mailCfg,
        now,
      );
      await tx.farmInteraction.create({
        data: {
          ownerId: other.id,
          actorId: meId,
          kind: "GIFT",
          createdAt: now,
          detail: { itemCode, quantity },
        },
      });
      await this.quest.track(meId, "gift_send", 1, undefined, tx, now);
      await trackIntimacy(tx, meId, other.id, "GIFT", marriage, now);
      return { ok: true };
    });
  }
}
