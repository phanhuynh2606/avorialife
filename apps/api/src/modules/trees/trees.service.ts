import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import type { TreeRevive } from "@avoria/contracts";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import { DIG_CONFIG, DIG_QUEST, QuestEvents } from "@avoria/game-config";
import { withAnalyticsTransaction } from "../analytics/record-event";
import { GameConfigService } from "../game-config/game-config.service";
import { QuestService } from "../quest/quest.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { recordCollection } from "../retention/retention.service";
import { withIdempotency } from "../../common/idempotency";
import { changeEnergy, grantXp, lockPlayer } from "../../common/player-state";
import { addInventoryItem, countInventoryItem, removeInventoryItem } from "../../common/inventory";

type Tx = Prisma.TransactionClient;

@Injectable()
export class TreesService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly quest: QuestService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  private async tree(code: string) {
    const { data } = await this.config.get("trees");
    const tree = data.trees.find((t) => t.code === code);
    if (!tree) throw new NotFoundException(`Không có cây ${code}`);
    return { cfg: data, tree };
  }

  // Cây "có sẵn" (Khế) được tạo khi người chơi đủ cấp, quả lứa đầu chín ngay
  private async ensureDefaults(
    db: Tx | PrismaClient,
    playerId: string,
    level: number,
    now: Date,
  ) {
    const { data } = await this.config.get("trees");
    const due = data.trees.filter(
      (t) => t.source === "default" && level >= t.unlockLevel,
    );
    if (due.length)
      await db.treeSlot.createMany({
        data: due.map((t) => ({
          playerId,
          treeCode: t.code,
          readyAt: now,
        })),
        skipDuplicates: true,
      });
  }

  /** Vườn cây ăn quả: mọi loại trong config kèm trạng thái của người chơi. */
  public async list(playerId: string, now = new Date(), initializeDefaults = true) {
    if (initializeDefaults) {
      const player = await this.prisma.player.findUniqueOrThrow({
        where: { id: playerId },
      });
      await this.ensureDefaults(this.prisma, playerId, player.level, now);
    }
    const [{ data }, slots] = await Promise.all([
      this.config.get("trees"),
      this.prisma.treeSlot.findMany({ where: { playerId } }),
    ]);
    return {
      harvestEnergy: data.harvestEnergy,
      trees: data.trees.map((t) => {
        const slot = slots.find((s) => s.treeCode === t.code);
        return {
          ...t,
          owned: !!slot,
          readyAt: slot?.readyAt ?? null,
          ripe: !!slot && !slot.wilted && slot.readyAt <= now,
          harvests: slot?.harvests ?? 0,
          ancient: slot?.ancient ?? false,
          wilted: slot?.wilted ?? false,
          reviveXu: data.reviveXu,
          ancientAt: data.ancientAt,
          wiltAt: data.wiltAt,
          stolenCount: slot?.stolenCount ?? 0,
        };
      }),
    };
  }

  /** Mua cây giống Táo/Cam: trừ Xu (TREE_BUY), lứa quả đầu chín sau thời gian trưởng thành. */
  public async plant(playerId: string, treeCode: string, key: string) {
    const { tree } = await this.tree(treeCode);
    if (tree.source !== "buy")
      throw new BadRequestException("Cây này không bán cây giống");
    return withIdempotency(this.redis, "tree-buy", playerId, key, (ledgerKey) =>
      this.prisma.$transaction(async (tx: Tx) => {
        const me = await lockPlayer(tx, playerId);
        if (me.level < tree.unlockLevel)
          throw new BadRequestException(`Cần đạt Cấp ${tree.unlockLevel}`);
        if (
          await tx.treeSlot.findUnique({
            where: { playerId_treeCode: { playerId, treeCode } },
          })
        )
          throw new ConflictException("Đã trồng cây này");
        await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: -BigInt(tree.saplingXu) }],
          "TREE_BUY",
          { type: "tree", id: treeCode },
          ledgerKey,
        );
        const slot = await tx.treeSlot.create({
          data: {
            playerId,
            treeCode,
            readyAt: new Date(Date.now() + tree.matureSeconds * 1000),
          },
        });
        return { treeCode, readyAt: slot.readyAt };
      }),
    );
  }

  public async revive(playerId: string, request: TreeRevive, key: string) {
    const { cfg, tree } = await this.tree(request.treeCode);
    return withIdempotency(this.redis, "tree-revive", playerId, key, ledgerKey =>
      this.prisma.$transaction(async tx => {
        await lockPlayer(tx, playerId);
        await reviveTree(tx, playerId, request);
        await applyLedger(tx, playerId, [{ currency: "GOLD", delta: -BigInt(cfg.reviveXu) }],
          "TREE_BUY", { type: "tree-revive", id: request.treeCode }, ledgerKey);
        await tx.farmInteraction.create({
          data: { actorId: playerId, ownerId: playerId, kind: "TREE_REVIVE", detail: { name: tree.name } },
        });
        return { costXu: cfg.reviveXu };
      }),
    );
  }

  /** Hái quả: tốn Thể lực, sản lượng trừ phần bị trộm (tối thiểu 1); lứa sau tính từ lúc hái. */
  public async harvest(playerId: string, treeCode: string, now = new Date()) {
    const [{ cfg, tree }, { data: energy }, { data: inv }] = await Promise.all([
      this.tree(treeCode),
      this.config.get("energy"),
      this.config.get("inventory"),
    ]);
    const result = await withAnalyticsTransaction(this.prisma, async (tx: Tx) => {
      const me = await lockPlayer(tx, playerId);
      await this.ensureDefaults(tx, playerId, me.level, now);
      const slot = await tx.treeSlot.findUnique({
        where: { playerId_treeCode: { playerId, treeCode } },
      });
      if (!slot) throw new NotFoundException("Chưa có cây này");
      if (slot.wilted) throw new BadRequestException("Cây đang héo, cần cứu trước khi hái");
      const harvests = slot.harvests + 1;
      const ages = tree.source !== "story";
      const ancient = slot.ancient || (ages && harvests >= cfg.ancientAt);
      const wilted = ages && !ancient && harvests === cfg.wiltAt;
      if (slot.readyAt > now) throw new BadRequestException("Quả chưa chín");
      const quantity = Math.max(1, tree.yield - slot.stolenCount);
      // Ghi có điều kiện: 2 lần hái song song chỉ 1 lần được
      const { count } = await tx.treeSlot.updateMany({
        where: { id: slot.id, readyAt: slot.readyAt, wilted: false },
        data: {
          readyAt: new Date(now.getTime() + tree.cycleSeconds * 1000),
          stolenCount: 0,
          harvests, ancient, wilted,
        },
      });
      if (count === 0) throw new ConflictException("Vừa hái rồi");
      if (wilted) {
        await tx.farmInteraction.create({
          data: { actorId: playerId, ownerId: playerId, kind: "TREE_WILT", createdAt: now, detail: { name: tree.name } },
        });
      }
      const remainingEnergy = await changeEnergy(
        tx,
        playerId,
        -cfg.harvestEnergy,
        energy,
        now,
      );
      await addInventoryItem(
        tx,
        playerId,
        {
          code: tree.productCode,
          name: tree.productName,
          type: "CROP",
          sellPriceGold: tree.sellXuPerUnit,
          isTradeable: tree.tradeable,
        },
        quantity,
        inv,
      );
      await recordCollection(tx, playerId, tree.productCode, quantity);
      const { player } = await grantXp(tx, playerId, tree.xp, (await this.config.get("energy")).data.needs);
      return {
        treeCode,
        itemCode: tree.productCode,
        quantity,
        xpGained: tree.xp,
        level: player.level,
        remainingEnergy,
      };
    });
    await this.quest.track(
      playerId,
      QuestEvents.TREE_HARVEST,
      1,
      tree.productCode,
    );
    return result;
  }

  /** Đào gốc khế (28.10): đủ 4 trang sổ → Sổ Tay Ông Hai + Xu + danh hiệu; mỗi người chỉ 1 lần. */
  public async dig(playerId: string, now = new Date()) {
    const [{ data: energy }, { data: inv }] = await Promise.all([this.config.get("energy"), this.config.get("inventory")]);
    return this.prisma.$transaction(async (tx: Tx) => {
      await lockPlayer(tx, playerId);
      for (const code of DIG_CONFIG.pages)
        if ((await countInventoryItem(tx, playerId, code)) < 1)
          throw new BadRequestException("Cần gom đủ 4 trang sổ của ông Hai");
      // dòng quest_progress duy nhất (khóa chính) chặn đào lần 2
      const done = await tx.questProgress.findUnique({
        where: { playerId_questCode_periodKey: { playerId, questCode: DIG_QUEST, periodKey: "once" } },
      });
      if (done) throw new ConflictException("Đã đào gốc khế rồi");
      await tx.questProgress.create({
        data: { playerId, questCode: DIG_QUEST, periodKey: "once", state: "CLAIMED", claimedAt: now },
      });
      const remainingEnergy = await changeEnergy(tx, playerId, -DIG_CONFIG.energyCost, energy, now);
      for (const code of DIG_CONFIG.pages) await removeInventoryItem(tx, playerId, code, 1);
      await addInventoryItem(tx, playerId, { ...DIG_CONFIG.item, type: "MATERIAL", isTradeable: false }, 1, inv);
      await tx.playerTitle.upsert({
        where: { playerId_titleCode: { playerId, titleCode: DIG_CONFIG.title } },
        create: { playerId, titleCode: DIG_CONFIG.title },
        update: {},
      });
      const wallet = await applyLedger(
        tx, playerId, [{ currency: "GOLD", delta: BigInt(DIG_CONFIG.rewardXu) }], "QUEST_REWARD",
        { type: "quest", id: `${DIG_QUEST}:once` }, `quest:${DIG_QUEST}:once`,
      );
      return { rewardXu: DIG_CONFIG.rewardXu, remainingGold: Number(wallet.gold), remainingEnergy };
    });
  }
}

// Khóa theo lứa để yêu cầu cũ không cứu nhầm lứa mới.
export async function reviveTree(tx: Tx, playerId: string, { treeCode, readyAt }: TreeRevive) {
  const result = await tx.treeSlot.updateMany({
    where: { playerId, treeCode, readyAt: new Date(readyAt), wilted: true },
    data: { wilted: false },
  });
  if (!result.count) throw new ConflictException("Cây không còn cần cứu ở lứa này");
}
