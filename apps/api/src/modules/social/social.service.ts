import { ANALYTICS_EVENT } from "@avoria/contracts";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient, Prisma } from "@avoria/database";
import {
  CarePlotUseCase,
  CropCareAction,
  GetHomePlotsUseCase,
} from "@avoria/domain";
import { getGameDayStart, PET_ROLE } from "@avoria/game-config";
import { recordEvent, withAnalyticsTransaction } from "../analytics/record-event";
import { GameConfigService } from "../game-config/game-config.service";
import { QuestService } from "../quest/quest.service";
import { PrismaFarmingRepository } from "../farming/repositories/prisma-farming.repository";
import { sendMail } from "../mail/mail.service";
import { lockPlayerRow } from "../../common/player-state";
import {
  countInventoryItem,
  removeInventoryItem,
  withCurrentPrice,
} from "../../common/inventory";

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;
type Kind = "VISIT" | "HELP" | "HEART" | "GIFT";

// Vườn NPC tĩnh cho cốt truyện (S04): chỉ giúp được khi đang làm nhiệm vụ đó
const NPC_FARMS = ["npc_ba_tu"];
// Cặp bạn bè lưu 1 dòng với id nhỏ trước để không trùng chiều
const pair = (a: string, b: string) =>
  a < b ? { playerAId: a, playerBId: b } : { playerAId: b, playerBId: a };

@Injectable()
export class SocialService {
  private readonly care: CarePlotUseCase;
  private readonly plots: GetHomePlotsUseCase;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly quest: QuestService,
    repo: PrismaFarmingRepository,
  ) {
    this.care = new CarePlotUseCase(repo, config);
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

  private async assertFriends(db: Db, a: string, b: string) {
    const f = await db.friendship.findUnique({
      where: { playerAId_playerBId: pair(a, b) },
    });
    if (f?.state !== "ACCEPTED")
      throw new ForbiddenException("Chỉ làm được với bạn bè");
  }

  // Đếm trong ngày game (đã khóa dòng người chơi nên không vượt giới hạn khi gửi song song)
  private async limits(
    tx: Tx,
    kind: Kind,
    rules: [{ actorId?: string; ownerId?: string }, number, string][],
  ) {
    const since = getGameDayStart(new Date());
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
    const rows = await this.prisma.friendship.findMany({
      where: { OR: [{ playerAId: meId }, { playerBId: meId }] },
      include: {
        playerA: {
          select: { id: true, username: true, displayName: true, level: true },
        },
        playerB: {
          select: { id: true, username: true, displayName: true, level: true },
        },
      },
    });
    const view = rows.map((r) => ({
      player: r.playerAId === meId ? r.playerB : r.playerA,
      state: r.state,
      incoming: r.state === "PENDING" && r.requestedBy !== meId,
    }));
    return {
      friends: view.filter((v) => v.state === "ACCEPTED").map((v) => v.player),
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
      await this.assertNotBlocked(tx, meId, other.id);
      const key = pair(meId, other.id);
      const existing = await tx.friendship.findUnique({
        where: { playerAId_playerBId: key },
      });
      if (existing?.state === "ACCEPTED")
        throw new ConflictException("Đã là bạn bè");
      if (existing && existing.requestedBy === meId)
        throw new ConflictException("Đã gửi lời mời");
      if (existing) return this.accept(tx, meId, other.id, cfg.maxFriends);
      // Hai người mời nhau cùng lúc: bên chèn sau chờ bên kia commit rồi bỏ qua, coi như chấp nhận lời mời kia
      const { count } = await tx.friendship.createMany({
        data: [{ ...key, requestedBy: meId }],
        skipDuplicates: true,
      });
      if (count === 0) return this.accept(tx, meId, other.id, cfg.maxFriends);
      return { state: "PENDING" as const };
    });
  }

  public async respond(meId: string, otherId: string, acceptIt: boolean) {
    const cfg = await this.social();
    return withAnalyticsTransaction(this.prisma, async (tx) => {
      const key = pair(meId, otherId);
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
    // Khóa 2 người theo thứ tự id để 2 lời chấp nhận chéo không deadlock, rồi kiểm trần bạn bè
    for (const id of [meId, otherId].sort()) await lockPlayerRow(tx, id);
    // Đọc lại sau khóa: request song song có thể đã chấp nhận (hoặc từ chối) trước
    const row = await tx.friendship.findUnique({
      where: { playerAId_playerBId: pair(meId, otherId) },
    });
    if (!row) throw new NotFoundException("Không có lời mời kết bạn này");
    if (row.state === "ACCEPTED") throw new ConflictException("Đã là bạn bè");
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
    await this.prisma.friendship.deleteMany({ where: pair(meId, otherId) });
    return { ok: true };
  }

  public async block(meId: string, username: string) {
    const other = await this.prisma.player.findUnique({ where: { username } });
    if (!other || other.id === meId)
      throw new NotFoundException("Không tìm thấy người chơi");
    await this.prisma.$transaction([
      this.prisma.friendship.deleteMany({ where: pair(meId, other.id) }),
      this.prisma.playerBlock.upsert({
        where: {
          blockerId_blockedId: { blockerId: meId, blockedId: other.id },
        },
        create: { blockerId: meId, blockedId: other.id },
        update: {},
      }),
    ]);
    return { ok: true };
  }

  public async unblock(meId: string, otherId: string) {
    await this.prisma.playerBlock.deleteMany({
      where: { blockerId: meId, blockedId: otherId },
    });
    return { ok: true };
  }

  // ---------------- Vườn ----------------

  // Ảnh chụp vườn qua REST: không lộ Xu, Thể lực của chủ vườn
  public async visit(meId: string, username: string) {
    const { other } = await this.resolve(meId, username);
    await this.assertNotBlocked(this.prisma, meId, other.id);
    const farm = await this.plots.execute(other.id);
    // Chỉ ghi 1 lượt thăm / người / vườn / ngày game: reload liên tục không làm phình log hay cày nhiệm vụ
    const visited = await this.prisma.farmInteraction.findFirst({
      where: {
        ownerId: other.id,
        actorId: meId,
        kind: "VISIT",
        createdAt: { gte: getGameDayStart(new Date()) },
      },
      select: { id: true },
    });
    if (!visited)
      await this.prisma.$transaction(async (tx: Tx) => {
        await tx.farmInteraction.create({
          data: { ownerId: other.id, actorId: meId, kind: "VISIT" },
        });
        await this.quest.track(meId, "farm_visit", 1, undefined, tx);
      });
    const pets = await this.prisma.pet.findMany({
      where: { ownerId: other.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, species: true, tier: true, fedUntil: true, role: true },
    });
    return {
      owner: {
        username: other.username,
        displayName: other.displayName,
        level: other.level,
      },
      houseLevel: farm.home.houseLevel,
      plots: farm.plots,
      decor: await this.prisma.decorPlacement.findMany({
        where: { playerId: other.id },
        select: { id: true, itemCode: true, x: true, z: true, rot: true },
      }),
      // chó canh của chủ vườn: khách thấy cũi, chó còn no thì chạy ra sủa
      guardDog: pets.find(({ role }) => role === PET_ROLE.GUARD) ?? null,
      pets: pets.filter(({ role }) => role !== PET_ROLE.GUARD)
        .map(({ id, name, species }) => ({ id, name, species })),
    };
  }

  /** Giúp vườn bạn: 1 lần chăm sóc như chủ tự chăm; người giúp trả Thể lực, nhận XP. */
  public async help(
    meId: string,
    username: string,
    plotIndex: number,
    action: CropCareAction,
  ) {
    if (NPC_FARMS.includes(username)) return this.helpNpc(meId, username);
    const { other, cfg } = await this.resolve(meId, username);
    // Giữ lượt trước (đếm + ghi trong 1 transaction có khóa), chăm lỗi thì trả lại lượt
    const slot = await this.prisma.$transaction(async (tx: Tx) => {
      await lockPlayerRow(tx, meId);
      await this.assertNotBlocked(tx, meId, other.id);
      await this.assertFriends(tx, meId, other.id);
      await this.limits(tx, "HELP", [
        [{ actorId: meId }, cfg.helpsPerDay, "giúp vườn"],
        [
          { actorId: meId, ownerId: other.id },
          cfg.helpsPerFarmPerDay,
          "giúp vườn này",
        ],
      ]);
      return tx.farmInteraction.create({
        data: {
          ownerId: other.id,
          actorId: meId,
          kind: "HELP",
          detail: { plotIndex, action },
        },
      });
    });
    let res;
    try {
      res = await this.care.execute({
        playerId: other.id,
        plotIndex,
        action,
        helperId: meId,
        helperXp: cfg.helpXp,
      });
    } catch (error) {
      await this.prisma.farmInteraction.delete({ where: { id: slot.id } });
      throw error;
    }
    // Ngoài try: chăm đã commit thì lượt phải giữ, kể cả khi tính nhiệm vụ lỗi
    recordEvent(this.prisma, meId, { name: ANALYTICS_EVENT.FARM_HELP, payload: {} });
    await this.quest.track(meId, "farm_help", 1, other.username);
    return {
      plotIndex,
      action,
      xpGained: res.xpGained,
      remainingEnergy: res.remainingEnergy,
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
    return this.prisma.$transaction(async (tx: Tx) => {
      await lockPlayerRow(tx, meId);
      await this.assertNotBlocked(tx, meId, other.id);
      await this.limits(tx, "HEART", [
        [{ actorId: meId }, cfg.heartsPerDay, "thả tim"],
        [{ actorId: meId, ownerId: other.id }, 1, "thả tim vườn này"],
      ]);
      await tx.farmInteraction.create({
        data: { ownerId: other.id, actorId: meId, kind: "HEART" },
      });
      return { ok: true };
    });
  }

  /** Tặng nông sản thô cho bạn, qua Hộp thư người nhận. */
  public async gift(
    meId: string,
    username: string,
    itemCode: string,
    quantity: number,
  ) {
    const { other, cfg } = await this.resolve(meId, username);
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
      for (const id of [meId, other.id].sort()) await lockPlayerRow(tx, id);
      await this.assertNotBlocked(tx, meId, other.id);
      await this.assertFriends(tx, meId, other.id);
      await this.limits(tx, "GIFT", [
        [{ actorId: meId }, cfg.giftSendPerDay, "tặng quà"],
        [{ ownerId: other.id }, cfg.giftReceivePerDay, "người này nhận quà"],
      ]);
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
      );
      await tx.farmInteraction.create({
        data: {
          ownerId: other.id,
          actorId: meId,
          kind: "GIFT",
          detail: { itemCode, quantity },
        },
      });
      await this.quest.track(meId, "gift_send", 1, undefined, tx);
      return { ok: true };
    });
  }
}
