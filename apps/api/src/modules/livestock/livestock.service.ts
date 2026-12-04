import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  AnimalState,
  BarnConfig,
  BarnType,
  GameplayConfig,
  LIVESTOCK_CONFIG,
  LivestockConfig,
  LivestockConfigSet,
  QuestEvents,
  Species,
  barnConfig,
  barnOf,
  getTroughCapacity,
  isOld,
  settleBarn,
} from "@avoria/game-config";
import { QuestService } from "../quest/quest.service";
import { recordCollection } from "../retention/retention.service";
import { withAnalyticsTransaction } from "../analytics/record-event";
import { GameConfigService } from "../game-config/game-config.service";
import {
  addInventoryItem,
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";
import { withIdempotency } from "../../common/idempotency";
import { changeEnergy, grantXp, lockPlayer } from "../../common/player-state";
import { RedisTokenService } from "../auth/services/redis-token.service";

type Tx = Prisma.TransactionClient;

@Injectable()
export class LivestockService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
    @Optional() private readonly quest?: QuestService,
  ) {}

  /** Config mọi loài hiện hành + các bản cũ mà chu kỳ đang chạy đã ghi (chu kỳ cũ giữ số cũ). */
  private async configSet(
    animals: { configVersion: number | null }[] = [],
  ): Promise<LivestockConfigSet> {
    const current = await this.config.get("livestock");
    const old = new Map<number, GameplayConfig["livestock"]>();
    for (const v of new Set(animals.map((a) => a.configVersion))) {
      if (v != null && v !== current.version)
        old.set(v, (await this.config.get("livestock", v)).data);
    }
    return {
      version: current.version,
      current: current.data,
      byVersion: (v) => old.get(v) ?? current.data,
    };
  }

  // Loại chuồng/loài chưa có trong bản config Published (vd. ao cá trước khi publish) thì coi như chưa mở
  private async barnCfg(type: BarnType): Promise<BarnConfig> {
    const cfg = barnConfig((await this.config.get("livestock")).data, type);
    if (!cfg) throw new BadRequestException(`Chưa mở chuồng ${type}`);
    return cfg;
  }

  private async inventoryCfg() {
    return (await this.config.get("inventory")).data;
  }

  public async getFeedOffers() {
    const livestock = (await this.config.get("livestock")).data;
    return Object.values(livestock).flatMap((entry) =>
      entry.feed
        ? [{ type: entry.type, unlockLevel: entry.unlockLevel, ...entry.feed }]
        : [],
    );
  }

  // Danh sách chuồng quyết toán tới hiện tại để hiển thị; chỉ đọc, không khóa, không ghi DB
  public async getBarns(playerId: string, now = new Date()) {
    const home = await this.getHome(this.prisma, playerId);
    const barns = await this.prisma.barn.findMany({
      where: { homeId: home.id },
      include: { animals: { orderBy: { createdAt: "asc" } } },
    });
    return Promise.all(
      barns.map(async ({ animals, ...barn }) => {
        const cfgs = await this.configSet(animals);
        const settled = settleBarn(cfgs, barn.feedPortions, animals, now);
        return this.view(cfgs, {
          barn: { ...barn, feedPortions: settled.feedPortions },
          animals: settled.animals,
        });
      }),
    );
  }

  // Xây chuồng mới (bậc 1). ponytail: xây xong ngay; thời gian xây thật đến cùng build_jobs (task 35)
  public async build(playerId: string, type: BarnType, idempotencyKey: string) {
    const cfgs = await this.configSet();
    const tier1 = (await this.barnCfg(type)).tiers[0]!;
    return this.inTx(
      playerId,
      "barn-build",
      idempotencyKey,
      async (tx, ledgerKey) => {
        const { player, home } = await this.getPlayerHome(tx, playerId);
        this.requireLevel(player.level, tier1.unlockLevel);
        if (
          await tx.barn.findUnique({
            where: { homeId_type: { homeId: home.id, type } },
          })
        ) {
          throw new BadRequestException("Đã có chuồng loại này, hãy nâng cấp");
        }
        const barn = await tx.barn.create({ data: { homeId: home.id, type } });
        await this.quest?.track(playerId, QuestEvents.BARN_BUILD, 1, type, tx);
        await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: -BigInt(tier1.costXu) }],
          "BUILD",
          { type: "barn", id: barn.id },
          ledgerKey,
        );
        return this.view(cfgs, { barn, animals: [] });
      },
    );
  }

  // Nâng chuồng lên bậc kế tiếp trong LIVESTOCK_CONFIG.tiers
  public async upgrade(
    playerId: string,
    type: BarnType,
    idempotencyKey: string,
    now = new Date(),
  ) {
    return this.inTx(
      playerId,
      "barn-upgrade",
      idempotencyKey,
      async (tx, ledgerKey) => {
        const { player, home } = await this.getPlayerHome(tx, playerId);
        return this.withBarn(tx, home.id, type, now, async (s) => {
          const next = s.cfg.tiers.find((t) => t.tier === s.barn.tier + 1);
          if (!next) throw new BadRequestException("Chuồng đã đạt bậc tối đa");
          this.requireLevel(player.level, next.unlockLevel);
          await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -BigInt(next.costXu) }],
            "BUILD",
            { type: "barn", id: s.barn.id },
            ledgerKey,
          );
          s.barn.tier = next.tier;
          return s;
        });
      },
    );
  }

  // Mua 1 con giống vào chuồng của loài (vịt vào chuồng gà); có thức ăn trong máng thì bắt đầu chu kỳ ngay
  public async buyAnimal(
    playerId: string,
    species: Species,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const cfg = (await this.config.get("livestock")).data[species];
    if (!cfg) throw new BadRequestException(`Chưa mở loài ${species}`);
    return this.inTx(
      playerId,
      "animal-buy",
      idempotencyKey,
      async (tx, ledgerKey) => {
        const { player, home } = await this.getPlayerHome(tx, playerId);
        this.requireLevel(player.level, cfg.unlockLevel);
        return this.withBarn(tx, home.id, barnOf(cfg), now, async (s) => {
          // Sức chứa tính chung mọi loài trong chuồng
          const capacity = s.cfg.tiers.find(
            (t) => t.tier === s.barn.tier,
          )!.capacity;
          if (s.animals.length >= capacity) {
            throw new BadRequestException(
              `Chuồng đã đầy (${capacity} con), hãy nâng cấp`,
            );
          }
          const animal = await tx.animal.create({
            data: { barnId: s.barn.id, species },
          });
          await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -BigInt(cfg.animalCostXu) }],
            "ANIMAL_BUY",
            { type: "animal", id: animal.id },
            ledgerKey,
          );
          s.animals.push(animal);
          return s;
        });
      },
    );
  }

  // Mua bao thức ăn: mỗi bao vào túi thành 10 phần thức ăn
  public async buyFeed(
    playerId: string,
    type: BarnType,
    bags: number,
    idempotencyKey: string,
  ) {
    const cfg = await this.barnCfg(type);
    const inventory = await this.inventoryCfg();
    const feed = cfg.feed;
    const portions = bags * feed.portionsPerBag;
    return this.inTx(
      playerId,
      "feed-buy",
      idempotencyKey,
      async (tx, ledgerKey) => {
        const { player } = await this.getPlayerHome(tx, playerId);
        this.requireLevel(player.level, cfg.unlockLevel);
        const wallet = await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: -BigInt(feed.bagPriceXu * bags) }],
          "FEED_BUY",
          { type: "feed", id: feed.code },
          ledgerKey,
        );
        await addInventoryItem(
          tx,
          playerId,
          {
            code: feed.code,
            name: feed.name,
            type: "ANIMAL_FEED",
            isTradeable: false,
          },
          portions,
          inventory,
        );
        return {
          feedCode: feed.code,
          portions,
          remainingGold: Number(wallet.gold),
        };
      },
    );
  }

  // Đổ đầy máng: ưu tiên thức ăn mua, tùy chọn bù bằng nông sản; tốn energy.FILL_TROUGH_COST cho cả chuồng
  public async fill(
    playerId: string,
    type: BarnType,
    useCrops: boolean,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const { data: energy } = await this.config.get("energy");
    // Gửi lại cùng key trả kết quả cũ: không lấy thêm thức ăn, không trừ Thể lực lần 2
    return this.inTx(playerId, "barn-fill", idempotencyKey, async (tx) => {
      await lockPlayer(tx, playerId);
      await this.quest?.track(playerId, QuestEvents.BARN_FILL, 1, type, tx);
      return this.fillFor(tx, playerId, playerId, type, useCrops, energy, energy.FILL_TROUGH_COST, now);
    });
  }

  /** Caller giữ khóa dòng của chủ chuồng và người cung cấp thức ăn. */
  public async fillFor(
    tx: Tx, actorId: string, ownerId: string, type: BarnType, useCrops: boolean,
    energy: GameplayConfig["energy"], energyCost: number, now: Date,
  ) {
    const home = await this.getHome(tx, ownerId);
    return this.withBarn(tx, home.id, type, now, async (s) => {
        const feed = s.cfg.feed;
        let need = getTroughCapacity(s.cfg, s.barn.tier) - s.barn.feedPortions;
        if (need <= 0) throw new BadRequestException("Máng ăn đã đầy");
        let added = 0;

        const bagPortions = Math.min(
          need,
          await countInventoryItem(tx, actorId, feed.code),
        );
        if (bagPortions > 0) {
          await removeInventoryItem(tx, actorId, feed.code, bagPortions);
          added += bagPortions;
          need -= bagPortions;
        }
        if (useCrops && need > 0) {
          let portions = need;
          for (const [code, qty] of Object.entries(feed.cropRecipe)) {
            portions = Math.min(
              portions,
              Math.floor((await countInventoryItem(tx, actorId, code)) / qty),
            );
          }
          for (const [code, qty] of Object.entries(feed.cropRecipe)) {
            if (portions > 0)
              await removeInventoryItem(tx, actorId, code, portions * qty);
          }
          added += portions;
        }
        if (added === 0) {
          throw new BadRequestException(
            "Không có thức ăn trong túi để đổ máng",
          );
        }

        if (energyCost) await changeEnergy(tx, actorId, -energyCost, energy, now);
        s.barn.feedPortions += added;
        return s;
    });
  }

  // Nhận sản phẩm hoặc thu mẻ vật nuôi lấy thịt (WHOLE / CUT).
  public async collect(
    playerId: string,
    type: BarnType,
    mode: "WHOLE" | "CUT",
    idempotencyKey: string,
    now = new Date(),
  ) {
    const inventory = await this.inventoryCfg();
    return this.inTx(
      playerId,
      "barn-collect",
      idempotencyKey,
      async (tx, ledgerKey) => {
        const { home } = await this.getPlayerHome(tx, playerId);
        let cycles = 0;
        let goldEarned = 0;
        let xpGained = 0;
        const barnView = await this.withBarn(
          tx,
          home.id,
          type,
          now,
          async (s) => {
            const ready = s.animals.filter((a) => a.pendingCycles > 0);
            cycles = ready.reduce((sum, a) => sum + a.pendingCycles, 0);
            if (cycles === 0)
              throw new BadRequestException("Chưa có sản phẩm để nhận");
            const grown: AnimalState[] = [];
            const produce = new Map<LivestockConfig, number>();
            for (const a of ready) {
              const current = s.cfgs.current[a.species]!;
              const previous =
                a.configVersion == null
                  ? undefined
                  : s.cfgs.byVersion(a.configVersion)[a.species];
              // Cá lấy sản phẩm trước migration vẫn trả đúng sản lượng/XP của lứa cũ.
              const reward =
                current.kind === "MEAT" && previous?.kind === "PRODUCE"
                  ? previous
                  : current;
              if (reward.kind === "MEAT") {
                grown.push(a);
                xpGained += a.pendingCycles * reward.xpPerCycle;
              } else {
                produce.set(
                  reward,
                  (produce.get(reward) ?? 0) + a.pendingCycles,
                );
                a.pendingCycles = 0;
              }
            }
            for (const [cfg, count] of produce) {
              xpGained += await this.collectProduce(
                tx,
                playerId,
                cfg,
                count,
                inventory,
              );
            }

            // Chuồng vật nuôi lấy thịt chỉ có một loài (heo hoặc cá).
            if (!grown.length) return s;
            const cfg = s.cfgs.current[grown[0]!.species]!;
            await tx.animal.deleteMany({
              where: { id: { in: grown.map((a) => a.id) } },
            });
            s.animals = s.animals.filter((a) => !grown.includes(a));
            // Xuất chuồng nguyên con hay xẻ thịt đều tính "xuất chuồng" (S14)
            await this.quest?.track(
              playerId,
              QuestEvents.ANIMAL_SELL,
              grown.length,
              grown[0]!.species,
              tx,
            );
            // Sổ sưu tập ghi thịt cả khi bán nguyên con (người chơi đã nuôi tới xuất chuồng)
            await recordCollection(
              tx,
              playerId,
              cfg.meat!.cut.code,
              grown.length * cfg.meat!.cut.quantity,
            );
            if (mode === "WHOLE") {
              goldEarned = cfg.meat!.wholeXu * grown.length;
              await applyLedger(
                tx,
                playerId,
                [{ currency: "GOLD", delta: BigInt(goldEarned) }],
                "ANIMAL_SELL",
                { type: "barn", id: s.barn.id },
                ledgerKey,
              );
            } else {
              const cut = cfg.meat!.cut;
              await addInventoryItem(
                tx,
                playerId,
                {
                  code: cut.code,
                  name: cut.name,
                  type: "MATERIAL",
                  sellPriceGold: cut.sellXu,
                },
                grown.length * cut.quantity,
                inventory,
              );
            }
            return s;
          },
        );

        const { player: leveled } = await grantXp(
          tx,
          playerId,
          xpGained,
          (await this.config.get("energy")).data.needs,
        );
        return {
          ...barnView,
          collectedCycles: cycles,
          xpGained,
          goldEarned,
          newLevel: leveled.level,
        };
      },
    );
  }

  public async butcher(
    playerId: string,
    type: BarnType,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const inventory = await this.inventoryCfg();
    return this.inTx(
      playerId,
      "barn-butcher",
      idempotencyKey,
      async (tx, key) => {
        const { home, player } = await this.getPlayerHome(tx, playerId);
        const where = { playerId_key: { playerId, key } };
        const receipt = await tx.livestockButcherReceipt.findUnique({ where });
        // Biên nhận do transaction này tạo và vẫn tồn tại nếu cache Redis hết hạn.
        if (receipt) return receipt.result as typeof result;
        let collectedCycles = 0;
        let xpGained = 0;
        const barnView = await this.withBarn(
          tx,
          home.id,
          type,
          now,
          async (s) => {
            const old = s.animals.filter(
              (animal) =>
                !animal.cycleStartedAt &&
                isOld(s.cfgs.current[animal.species]!, animal),
            );
            if (!old.length)
              throw new BadRequestException("Chưa có con nào già");

            for (const species of new Set(old.map((a) => a.species))) {
              const animals = old.filter((a) => a.species === species);
              const cfg = s.cfgs.current[species]!;
              const meat = (cfg.oldMeat ?? LIVESTOCK_CONFIG[species].oldMeat)!;
              const cycles = animals.reduce(
                (sum, a) => sum + a.pendingCycles,
                0,
              );
              collectedCycles += cycles;
              xpGained += await this.collectProduce(
                tx,
                playerId,
                cfg,
                cycles,
                inventory,
              );

              const quantity = animals.length * meat.quantity;
              await addInventoryItem(
                tx,
                playerId,
                {
                  code: meat.code,
                  name: meat.name,
                  type: "MATERIAL",
                  sellPriceGold: meat.sellXu,
                },
                quantity,
                inventory,
              );
              await recordCollection(tx, playerId, meat.code, quantity);
              await this.quest?.track(
                playerId,
                QuestEvents.ANIMAL_SELL,
                animals.length,
                species,
                tx,
              );
            }

            await tx.animal.deleteMany({
              where: { id: { in: old.map((a) => a.id) } },
            });
            s.animals = s.animals.filter((a) => !old.includes(a));
            return s;
          },
        );
        const leveled =
          xpGained > 0
            ? (
                await grantXp(
                  tx,
                  playerId,
                  xpGained,
                  (await this.config.get("energy")).data.needs,
                )
              ).player
            : player;
        const result = {
          ...barnView,
          animals: barnView.animals.map((a) => ({
            ...a,
            readyAt: a.readyAt?.toISOString() ?? null,
            createdAt: a.createdAt?.toISOString(),
          })),
          collectedCycles,
          xpGained,
          goldEarned: 0,
          newLevel: leveled.level,
        } satisfies Prisma.InputJsonObject;
        await tx.livestockButcherReceipt.create({
          data: { playerId, key, result },
        });
        return result;
      },
    );
  }

  private async collectProduce(
    tx: Tx,
    playerId: string,
    cfg: LivestockConfig,
    cycles: number,
    inventory: GameplayConfig["inventory"],
  ): Promise<number> {
    if (!cycles) return 0;
    const product = cfg.product!;
    const quantity = cycles * product.quantity;
    await addInventoryItem(
      tx,
      playerId,
      {
        code: product.code,
        name: product.name,
        type: "MATERIAL",
        sellPriceGold: product.sellXu,
      },
      quantity,
      inventory,
    );
    await this.quest?.track(
      playerId,
      QuestEvents.ANIMAL_COLLECT,
      quantity,
      product.code,
      tx,
    );
    await recordCollection(tx, playerId, product.code, quantity);
    return cycles * cfg.xpPerCycle;
  }

  /**
   * Quyết toán chuồng tới `now`, chạy thao tác, quyết toán lại (con đang chờ chạy tiếp) rồi lưu.
   * Gọi sau getPlayerHome (đã khóa dòng người chơi) nên thao tác song song không nhận trùng sản phẩm.
   */
  private async withBarn(
    tx: Tx,
    homeId: string,
    type: BarnType,
    now: Date,
    action: (s: BarnState) => Promise<BarnState>,
  ) {
    const barn = await tx.barn.findUnique({
      where: { homeId_type: { homeId, type } },
    });
    if (!barn) throw new NotFoundException("Chưa xây chuồng loại này");
    const animals = await tx.animal.findMany({
      where: { barnId: barn.id },
      orderBy: { createdAt: "asc" },
    });

    const cfgs = await this.configSet(animals);
    const cfg = barnConfig(cfgs.current, type);
    if (!cfg) throw new BadRequestException(`Chưa mở chuồng ${type}`);
    const before = settleBarn(cfgs, barn.feedPortions, animals, now);
    const s = await action({
      barn: { ...barn, feedPortions: before.feedPortions },
      animals: before.animals,
      cfg,
      cfgs,
    });
    const after = settleBarn(cfgs, s.barn.feedPortions, s.animals, now);

    await tx.barn.update({
      where: { id: barn.id },
      data: { tier: s.barn.tier, feedPortions: after.feedPortions },
    });
    for (const a of after.animals) {
      await tx.animal.updateMany({
        where: { id: a.id },
        data: {
          cycleStartedAt: a.cycleStartedAt,
          pendingCycles: a.pendingCycles,
          cyclesDone: a.cyclesDone,
          configVersion: a.configVersion,
        },
      });
    }
    return this.view(cfgs, {
      barn: { ...s.barn, feedPortions: after.feedPortions },
      animals: after.animals,
    });
  }

  private view(
    cfgs: LivestockConfigSet,
    s: Pick<BarnState, "barn" | "animals">,
  ) {
    const cfg = barnConfig(cfgs.current, s.barn.type as BarnType)!;
    // Giờ xong theo loài và đúng version của chu kỳ đang chạy
    const durMs = (a: AnimalState) =>
      (
        (a.configVersion == null
          ? undefined
          : cfgs.byVersion(a.configVersion)[a.species]) ??
        cfgs.current[a.species]!
      ).cycleMinutes *
      60 *
      1000;
    return {
      type: s.barn.type,
      tier: s.barn.tier,
      capacity: cfg.tiers.find((t) => t.tier === s.barn.tier)!.capacity,
      feedPortions: s.barn.feedPortions,
      troughCapacity: getTroughCapacity(cfg, s.barn.tier),
      animals: s.animals.map((a) => ({
        id: a.id,
        species: a.species,
        pendingCycles: a.pendingCycles,
        cyclesDone: a.cyclesDone,
        old: !a.cycleStartedAt && isOld(cfgs.current[a.species]!, a),
        readyAt: a.cycleStartedAt
          ? new Date(a.cycleStartedAt.getTime() + durMs(a))
          : null,
        createdAt: a.createdAt,
      })),
    };
  }

  private requireLevel(level: number, required: number) {
    if (level < required) {
      throw new BadRequestException(
        `Cần đạt Cấp ${required} (hiện tại Cấp ${level})`,
      );
    }
  }

  // Giao dịch có tiền: retry cùng Idempotency-Key trả kết quả cũ, không trừ tiền lần 2
  private inTx<T>(
    playerId: string,
    scope: string,
    idempotencyKey: string,
    run: (tx: Tx, ledgerKey: string) => Promise<T>,
  ): Promise<T> {
    return withIdempotency(
      this.redis,
      scope,
      playerId,
      idempotencyKey,
      (ledgerKey) => withAnalyticsTransaction(this.prisma, (tx: Tx) => run(tx, ledgerKey)),
    );
  }

  private async getHome(tx: Tx | PrismaClient, playerId: string) {
    const home = await tx.home.findUnique({ where: { playerId } });
    if (!home) throw new NotFoundException("Không tìm thấy nông trại");
    return home;
  }

  // Khóa dòng người chơi: mọi thao tác chuồng/túi đồ của cùng người chơi chạy tuần tự
  private async getPlayerHome(tx: Tx, playerId: string) {
    const player = await lockPlayer(tx, playerId);
    return { player, home: await this.getHome(tx, playerId) };
  }
}

interface BarnState {
  barn: { id: string; type: string; tier: number; feedPortions: number };
  animals: AnimalState[];
  /** Config chủ chuồng đang PUBLISHED: máng, bậc, sức chứa. */
  cfg: BarnConfig;
  cfgs: LivestockConfigSet;
}
