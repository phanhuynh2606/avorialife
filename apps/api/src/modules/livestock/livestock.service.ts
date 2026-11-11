import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  BarnType,
  ENERGY_CONFIG,
  LIVESTOCK_CONFIG,
  calculateXpGain,
  getTroughCapacity,
  settleBarn,
} from "@avoria/game-config";
import {
  addInventoryItem,
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";
import { withIdempotency } from "../../common/idempotency";
import { changeEnergy, lockPlayer } from "../../common/player-state";
import { RedisTokenService } from "../auth/services/redis-token.service";

type Tx = Prisma.TransactionClient;

@Injectable()
export class LivestockService {
  constructor(
    private readonly prisma: PrismaClient,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  // Danh sách chuồng quyết toán tới hiện tại để hiển thị; chỉ đọc, không khóa, không ghi DB
  public async getBarns(playerId: string, now = new Date()) {
    const home = await this.getHome(this.prisma, playerId);
    const barns = await this.prisma.barn.findMany({
      where: { homeId: home.id },
      include: { animals: { orderBy: { createdAt: "asc" } } },
    });
    return barns.map(({ animals, ...barn }) => {
      const settled = settleBarn(barn.type, barn.feedPortions, animals, now);
      return this.view({
        barn: { ...barn, feedPortions: settled.feedPortions },
        animals: settled.animals,
      });
    });
  }

  // Xây chuồng mới (bậc 1). ponytail: xây xong ngay; thời gian xây thật đến cùng build_jobs (task 35)
  public async build(playerId: string, type: BarnType, idempotencyKey: string) {
    const tier1 = LIVESTOCK_CONFIG[type].tiers[0]!;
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
        await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: -BigInt(tier1.costXu) }],
          "BUILD",
          { type: "barn", id: barn.id },
          ledgerKey,
        );
        return this.view({ barn, animals: [] });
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
          const next = LIVESTOCK_CONFIG[type].tiers.find(
            (t) => t.tier === s.barn.tier + 1,
          );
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

  // Mua 1 con giống; có thức ăn trong máng thì bắt đầu chu kỳ ngay
  public async buyAnimal(
    playerId: string,
    type: BarnType,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const cfg = LIVESTOCK_CONFIG[type];
    return this.inTx(
      playerId,
      "animal-buy",
      idempotencyKey,
      async (tx, ledgerKey) => {
        const { home } = await this.getPlayerHome(tx, playerId);
        return this.withBarn(tx, home.id, type, now, async (s) => {
          const capacity = cfg.tiers.find(
            (t) => t.tier === s.barn.tier,
          )!.capacity;
          if (s.animals.length >= capacity) {
            throw new BadRequestException(
              `Chuồng đã đầy (${capacity} con), hãy nâng cấp`,
            );
          }
          const animal = await tx.animal.create({
            data: { barnId: s.barn.id },
          });
          await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -BigInt(cfg.animalCostXu) }],
            "ANIMAL_BUY",
            { type: "animal", id: animal.id },
            ledgerKey,
          );
          s.animals.push({
            id: animal.id,
            cycleStartedAt: null,
            pendingCycles: 0,
          });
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
    const feed = LIVESTOCK_CONFIG[type].feed;
    const portions = bags * feed.portionsPerBag;
    return this.inTx(
      playerId,
      "feed-buy",
      idempotencyKey,
      async (tx, ledgerKey) => {
        const { player } = await this.getPlayerHome(tx, playerId);
        this.requireLevel(player.level, LIVESTOCK_CONFIG[type].unlockLevel);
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
        );
        return {
          feedCode: feed.code,
          portions,
          remainingGold: Number(wallet.gold),
        };
      },
    );
  }

  // Đổ đầy máng: ưu tiên thức ăn mua, tùy chọn bù bằng nông sản; tốn ENERGY_CONFIG.FILL_TROUGH_COST cho cả chuồng
  public async fill(
    playerId: string,
    type: BarnType,
    useCrops: boolean,
    now = new Date(),
  ) {
    const feed = LIVESTOCK_CONFIG[type].feed;
    return this.prisma.$transaction(async (tx: Tx) => {
      const { home } = await this.getPlayerHome(tx, playerId);
      return this.withBarn(tx, home.id, type, now, async (s) => {
        let need = getTroughCapacity(type, s.barn.tier) - s.barn.feedPortions;
        if (need <= 0) throw new BadRequestException("Máng ăn đã đầy");
        let added = 0;

        const bagPortions = Math.min(
          need,
          await countInventoryItem(tx, playerId, feed.code),
        );
        if (bagPortions > 0) {
          await removeInventoryItem(tx, playerId, feed.code, bagPortions);
          added += bagPortions;
          need -= bagPortions;
        }
        if (useCrops && need > 0) {
          let portions = need;
          for (const [code, qty] of Object.entries(feed.cropRecipe)) {
            portions = Math.min(
              portions,
              Math.floor((await countInventoryItem(tx, playerId, code)) / qty),
            );
          }
          for (const [code, qty] of Object.entries(feed.cropRecipe)) {
            if (portions > 0)
              await removeInventoryItem(tx, playerId, code, portions * qty);
          }
          added += portions;
        }
        if (added === 0) {
          throw new BadRequestException(
            "Không có thức ăn trong túi để đổ máng",
          );
        }

        await changeEnergy(tx, playerId, -ENERGY_CONFIG.FILL_TROUGH_COST, now);
        s.barn.feedPortions += added;
        return s;
      });
    });
  }

  // Nhận sản phẩm: trứng/sữa vào túi; heo xuất chuồng bán nguyên con (WHOLE) hoặc xẻ thịt (CUT)
  public async collect(
    playerId: string,
    type: BarnType,
    mode: "WHOLE" | "CUT",
    idempotencyKey: string,
    now = new Date(),
  ) {
    const cfg = LIVESTOCK_CONFIG[type];
    return this.inTx(
      playerId,
      "barn-collect",
      idempotencyKey,
      async (tx, ledgerKey) => {
        const { player, home } = await this.getPlayerHome(tx, playerId);
        let cycles = 0;
        let goldEarned = 0;
        const barnView = await this.withBarn(
          tx,
          home.id,
          type,
          now,
          async (s) => {
            cycles = s.animals.reduce((sum, a) => sum + a.pendingCycles, 0);
            if (cycles === 0)
              throw new BadRequestException("Chưa có sản phẩm để nhận");

            if (cfg.kind === "PRODUCE") {
              const p = cfg.product!;
              await addInventoryItem(
                tx,
                playerId,
                {
                  code: p.code,
                  name: p.name,
                  type: "MATERIAL",
                  sellPriceGold: p.sellXu,
                },
                cycles * p.quantity,
              );
              s.animals.forEach((a) => (a.pendingCycles = 0));
              return s;
            }

            // Heo đã lớn rời chuồng
            const grown = s.animals.filter((a) => a.pendingCycles > 0);
            await tx.animal.deleteMany({
              where: { id: { in: grown.map((a) => a.id) } },
            });
            s.animals = s.animals.filter((a) => a.pendingCycles === 0);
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
              );
            }
            return s;
          },
        );

        const xpGained = cycles * cfg.xpPerCycle;
        const xp = calculateXpGain(player.level, player.currentXp, xpGained);
        await tx.player.update({
          where: { id: playerId },
          data: {
            level: xp.newLevel,
            currentXp: xp.newXp,
            reputation: { increment: xp.reputationGained },
          },
        });
        return {
          ...barnView,
          collectedCycles: cycles,
          xpGained,
          goldEarned,
          newLevel: xp.newLevel,
        };
      },
    );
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

    const before = settleBarn(type, barn.feedPortions, animals, now);
    const s = await action({
      barn: { ...barn, feedPortions: before.feedPortions },
      animals: before.animals,
    });
    const after = settleBarn(type, s.barn.feedPortions, s.animals, now);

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
        },
      });
    }
    return this.view({
      barn: { ...s.barn, feedPortions: after.feedPortions },
      animals: after.animals,
    });
  }

  private view(s: BarnState) {
    const cfg = LIVESTOCK_CONFIG[s.barn.type as BarnType];
    const durMs = cfg.cycleMinutes * 60 * 1000;
    return {
      type: s.barn.type,
      tier: s.barn.tier,
      capacity: cfg.tiers.find((t) => t.tier === s.barn.tier)!.capacity,
      feedPortions: s.barn.feedPortions,
      troughCapacity: getTroughCapacity(s.barn.type as BarnType, s.barn.tier),
      animals: s.animals.map((a) => ({
        id: a.id,
        pendingCycles: a.pendingCycles,
        readyAt: a.cycleStartedAt
          ? new Date(a.cycleStartedAt.getTime() + durMs)
          : null,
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
      (ledgerKey) => this.prisma.$transaction((tx: Tx) => run(tx, ledgerKey)),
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
  animals: { id: string; cycleStartedAt: Date | null; pendingCycles: number }[];
}
