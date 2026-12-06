import { Injectable, Optional } from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger, recordEventQuest } from "@avoria/database";
import { EVENT_QUEST_METRIC, isPetSpecies, QuestEvents } from "@avoria/game-config";
import { guildFarmXp, petBond } from "@avoria/domain";
import { guildBenefits } from "../../guild/guild-benefits";
import {
  FarmingRepository,
  FarmPlotEntity,
  CropCareAction,
} from "@avoria/domain";
import { NotFoundError, ValidationError } from "@avoria/shared";
import { recordCollection } from "../../retention/retention.service";
import {
  addInventoryItem,
  removeInventoryItem,
} from "../../../common/inventory";
import {
  changeEnergy,
  getEffectiveEnergy,
  grantXp,
  lockPlayer,
  lockPlayerRow,
} from "../../../common/player-state";
import { withAnalyticsTransaction } from "../../analytics/record-event";
import { GameConfigService } from "../../game-config/game-config.service";
import { QuestService } from "../../quest/quest.service";

@Injectable()
export class PrismaFarmingRepository implements FarmingRepository {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly quest?: QuestService,
  ) {}

  private async energyCfg() {
    return (await this.config.get("energy")).data;
  }

  public async getPlayerWithHomeAndPlots(playerId: string) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: { wallet: true },
    });
    if (!player) return null;

    const home = await this.prisma.home.findUnique({
      where: { playerId },
      include: {
        plots: { orderBy: { plotIndex: "asc" } },
      },
    });
    if (!home) return null;

    return {
      player: {
        id: player.id,
        level: player.level,
        currentXp: player.currentXp,
        energy: (await getEffectiveEnergy(this.prisma, player, await this.energyCfg())).newEnergy,
        maxEnergy: player.maxEnergy,
        reputation: player.reputation,
        gold: player.wallet?.gold ?? 0n,
      },
      home: {
        id: home.id,
        houseLevel: home.houseLevel,
      },
      plots: home.plots.map((p) => this.mapPlot(p)),
    };
  }

  public async getPlot(
    playerId: string,
    plotIndex: number,
    plantingAtOrDb?: Date | Prisma.TransactionClient,
  ) {
    const plantingAt = plantingAtOrDb instanceof Date ? plantingAtOrDb : undefined;
    const db: Prisma.TransactionClient =
      plantingAtOrDb && !(plantingAtOrDb instanceof Date) ? plantingAtOrDb : this.prisma;
    const player = await db.player.findUnique({
      where: { id: playerId },
    });
    if (!player) return null;

    const home = await db.home.findUnique({
      where: { playerId },
    });
    if (!home) return null;

    const plot = await db.farmPlot.findUnique({
      where: {
        homeId_plotIndex: {
          homeId: home.id,
          plotIndex,
        },
      },
    });
    if (!plot) return null;

    // Mã vật phẩm đang có trong túi (hạt giống, phân bón…) để use case kiểm trước khi ghi
    const items = await db.inventoryItem.findMany({
      where: { playerId, storageType: "INVENTORY", shipperOrderId: null, quantity: { gt: 0 } },
      select: { itemDefinition: { select: { code: true } } },
    });
    const itemCodes = new Set(items.map((i) => i.itemDefinition.code));
    const pets = plantingAt ? await this.prisma.pet.findMany({
      where: { ownerId: playerId, fedSince: { lte: plantingAt }, fedUntil: { gt: plantingAt } },
      select: { species: true, affection: true },
    }) : [];
    const petConfig = pets.length ? (await this.config.get("pets")).data : null;
    const petPestReduction = Math.max(0, ...pets.map(({ species, affection }) =>
      petConfig && isPetSpecies(species) && petBond(affection, petConfig) >= petConfig.buffMinBond
        ? petConfig.species[species].pestReduction
        : 0,
    ));

    return {
      player: {
        id: player.id,
        level: player.level,
        currentXp: player.currentXp,
        energy: (await getEffectiveEnergy(this.prisma, player, await this.energyCfg())).newEnergy,
        maxEnergy: player.maxEnergy,
        reputation: player.reputation,
      },
      plot: this.mapPlot(plot),
      hasItemInInventory: (code: string) => itemCodes.has(code),
      petPestReduction,
    };
  }

  public async plantCrop(params: {
    playerId: string;
    plotIndex: number;
    cropKey: string;
    plantedAt: Date;
    harvestDueAt: Date;
    energyCost: number;
    configVersion: number;
    weatherVersion: number;
    hasBug: boolean;
    hasWeed: boolean;
  }) {
    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const home = await tx.home.findUnique({
          where: { playerId: params.playerId },
        });
        if (!home) {
          throw new NotFoundError("Nông trại người chơi", params.playerId);
        }

        await removeInventoryItem(tx, params.playerId, params.cropKey, 1);

        // Trừ thể lực người chơi (đã cộng phần hồi tự nhiên, khóa dòng người chơi)
        const updatedPlayer = {
          energy: await changeEnergy(
            tx,
            params.playerId,
            -params.energyCost,
            await this.energyCfg(),
          ),
        };

        const updatedPlot = await this.claimPlot(
          tx,
          home.id,
          params.plotIndex,
          { status: "EMPTY" },
          {
            cropKey: params.cropKey,
            plantedAt: params.plantedAt,
            harvestDueAt: params.harvestDueAt,
            configVersion: params.configVersion,
            weatherVersion: params.weatherVersion,
            status: "GROWING",
            // Đất khô lúc gieo: tưới để bỏ phần chậm (PD-09)
            hasWater: false,
            hasBug: params.hasBug,
            hasWeed: params.hasWeed,
            fertilized: false,
            stolenCount: 0,
          },
        );
        // Ghi theo từng ô để lô dừng giữa chừng vẫn giữ tiến độ của ô đã làm.
        await this.quest?.track(params.playerId, QuestEvents.PLANT, 1, undefined, tx);

        return {
          plot: this.mapPlot(updatedPlot),
          remainingEnergy: updatedPlayer.energy,
        };
      },
    );
  }

  public async carePlot(params: {
    playerId: string;
    actorId?: string;
    plotIndex: number;
    action: CropCareAction;
    energyCost: number;
    xpGained: number;
    harvestDueAt?: Date;
    expectedDueAt?: Date | null;
    expectedPlantedAt?: Date | null;
  }, transaction?: Prisma.TransactionClient) {
    const run = async (tx: Prisma.TransactionClient) => {
        const home = await tx.home.findUnique({
          where: { playerId: params.playerId },
        });
        if (!home) {
          throw new NotFoundError("Nông trại người chơi", params.playerId);
        }

        const actor = params.actorId ?? params.playerId;
        const energy = await this.energyCfg();
        const remainingEnergy = params.energyCost > 0
          ? await changeEnergy(tx, actor, -params.energyCost, energy)
          : (await getEffectiveEnergy(tx, await lockPlayer(tx, actor), energy)).newEnergy;
        const { player: updatedPlayer } = await grantXp(
          tx,
          actor,
          params.xpGained,
          energy.needs,
        );

        // Điều kiện kèm trạng thái cần chăm: 2 request cùng tưới chỉ 1 request được tính
        const care = {
          WATER: {
            where: { hasWater: false },
            data: { hasWater: true, harvestDueAt: params.harvestDueAt },
          },
          CURE_BUG: { where: { hasBug: true }, data: { hasBug: false } },
          WEED: { where: { hasWeed: true }, data: { hasWeed: false } },
        }[params.action];
        const updatedPlot = await this.claimPlot(
          tx,
          home.id,
          params.plotIndex,
          {
            status: "GROWING",
            ...(params.expectedDueAt !== undefined ? { harvestDueAt: params.expectedDueAt } : {}),
            ...(params.expectedPlantedAt !== undefined ? { plantedAt: params.expectedPlantedAt } : {}),
            ...care.where,
          },
          care.data,
        );
        if (!params.actorId)
          await this.quest?.track(actor, QuestEvents.CARE, 1, undefined, tx);

        return {
          plot: this.mapPlot(updatedPlot),
          remainingEnergy,
          level: updatedPlayer.level,
          currentXp: updatedPlayer.currentXp,
          reputation: updatedPlayer.reputation,
        };
    };
    return transaction ? run(transaction) : withAnalyticsTransaction(this.prisma, run);
  }

  public async harvestCrop(params: {
    playerId: string;
    plotIndex: number;
    productCode: string;
    productName: string;
    sellXuPerUnit: number;
    quantity: number;
    stolenCount: number;
    expectedDueAt: Date;
    expectedPlantedAt: Date | null;
    expectedHasBug: boolean;
    expectedHasWeed: boolean;
    energyCost: number;
    xpGained: number;
    now: Date;
  }) {
    return withAnalyticsTransaction(
      this.prisma,
      async (tx) => {
        const home = await tx.home.findUnique({
          where: { playerId: params.playerId },
        });
        if (!home) {
          throw new NotFoundError("Nông trại người chơi", params.playerId);
        }

        // Giữ thứ tự khóa người chơi trước ô, rồi xác nhận đầu vào sản lượng trước khi phát đồ.
        await lockPlayerRow(tx, params.playerId);
        const updatedPlot = await this.claimPlot(
          tx,
          home.id,
          params.plotIndex,
          // stolenCount: bị vặt trộm sau lúc tính sản lượng thì thu lại, không nhận đủ phần đã mất
          {
            status: "GROWING",
            harvestDueAt: params.expectedDueAt,
            plantedAt: params.expectedPlantedAt,
            stolenCount: params.stolenCount,
            hasBug: params.expectedHasBug,
            hasWeed: params.expectedHasWeed,
          },
          {
            cropKey: null,
            plantedAt: null,
            harvestDueAt: null,
            configVersion: null,
            weatherVersion: null,
            fertilized: false,
            status: "EMPTY",
            hasWater: false,
            hasBug: false,
            hasWeed: false,
          },
        );

        await addInventoryItem(
          tx,
          params.playerId,
          {
            code: params.productCode,
            name: params.productName,
            type: "CROP",
            sellPriceGold: params.sellXuPerUnit,
          },
          params.quantity,
          (await this.config.get("inventory")).data,
        );
        await recordCollection(tx, params.playerId, params.productCode, params.quantity);
        const energy = await this.energyCfg();
        await changeEnergy(tx, params.playerId, -params.energyCost, energy);
        const benefits = await guildBenefits(tx, params.playerId, this.config);
        const guildXpBonus = guildFarmXp(params.xpGained, benefits?.farmXpBonusBps ?? 0);
        const { player: updatedPlayer, reputationGained } = await grantXp(
          tx, params.playerId, params.xpGained, energy.needs, guildXpBonus,
        );
        await this.quest?.track(params.playerId, QuestEvents.HARVEST, 1, params.productCode, tx);
        await recordEventQuest(
          tx, params.playerId, { metric: EVENT_QUEST_METRIC.HARVEST }, params.now,
        );

        return {
          plot: this.mapPlot(updatedPlot),
          remainingEnergy: updatedPlayer.energy,
          level: updatedPlayer.level,
          currentXp: updatedPlayer.currentXp,
          reputation: updatedPlayer.reputation,
          reputationGained,
          guildXpBonus,
        };
      },
    );
  }

  public async clearPlot(params: {
    playerId: string;
    plotIndex: number;
    energyCost: number;
    expectedDueAt: Date | null;
    expectedPlantedAt: Date | null;
  }) {
    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient | any) => {
        const home = await tx.home.findUnique({
          where: { playerId: params.playerId },
        });
        if (!home) {
          throw new NotFoundError("Nông trại người chơi", params.playerId);
        }

        const updatedPlayer = {
          energy: await changeEnergy(
            tx,
            params.playerId,
            -params.energyCost,
            await this.energyCfg(),
          ),
        };

        const updatedPlot = await this.claimPlot(
          tx,
          home.id,
          params.plotIndex,
          {
            status: { in: ["WITHERED", "GROWING"] },
            harvestDueAt: params.expectedDueAt,
            plantedAt: params.expectedPlantedAt,
          },
          {
            cropKey: null,
            plantedAt: null,
            harvestDueAt: null,
            configVersion: null,
            weatherVersion: null,
            fertilized: false,
            status: "EMPTY",
            hasWater: false,
            hasBug: false,
            hasWeed: false,
          },
        );

        return {
          plot: this.mapPlot(updatedPlot),
          remainingEnergy: updatedPlayer.energy,
        };
      },
    );
  }

  // Bón phân: lấy 1 bao trong túi, trừ Thể lực, rút ngắn thời gian chín — cùng 1 transaction
  public async fertilizePlot(params: {
    playerId: string;
    plotIndex: number;
    fertilizerCode: string;
    energyCost: number;
    expectedDueAt: Date;
    expectedPlantedAt: Date | null;
    harvestDueAt: Date;
    hasWater: boolean;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const home = await tx.home.findUnique({
        where: { playerId: params.playerId },
      });
      if (!home) {
        throw new NotFoundError("Nông trại người chơi", params.playerId);
      }
      await removeInventoryItem(tx, params.playerId, params.fertilizerCode, 1);
      const remainingEnergy = await changeEnergy(
        tx,
        params.playerId,
        -params.energyCost,
        await this.energyCfg(),
      );
      const plot = await this.claimPlot(
        tx,
        home.id,
        params.plotIndex,
        {
          status: "GROWING",
          fertilized: false,
          harvestDueAt: params.expectedDueAt,
          plantedAt: params.expectedPlantedAt,
        },
        {
          fertilized: true,
          harvestDueAt: params.harvestDueAt,
          hasWater: params.hasWater,
        },
      );
      await this.quest?.track(params.playerId, QuestEvents.FERTILIZE, 1, undefined, tx);
      return { plot: this.mapPlot(plot), remainingEnergy };
    });
  }

  // Khai hoang ô đất mới: Trừ Xu + Thể lực và tạo ô đất EMPTY trong transaction
  public async expandPlot(params: {
    playerId: string;
    plotIndex: number;
    goldCost: bigint;
    energyCost: number;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({
        where: { id: params.playerId },
        include: { wallet: true, home: true },
      });
      if (!player || !player.home) {
        throw new Error("Không tìm thấy người chơi hoặc nông trại");
      }

      const updatedPlayer = {
        energy: await changeEnergy(
          tx,
          params.playerId,
          -params.energyCost,
          await this.energyCfg(),
        ),
      };

      // Key theo plotIndex: mỗi ô chỉ khai hoang được 1 lần nên tự idempotent
      const updatedWallet = await applyLedger(
        tx,
        params.playerId,
        [{ currency: "GOLD", delta: -params.goldCost }],
        "PLOT_EXPAND",
        { type: "farm_plot", id: String(params.plotIndex) },
        `plot-expand:${params.plotIndex}`,
      );

      const newPlot = await tx.farmPlot.create({
        data: {
          homeId: player.home.id,
          plotIndex: params.plotIndex,
          status: "EMPTY",
        },
      });
      await this.quest?.track(params.playerId, QuestEvents.EXPAND, 1, undefined, tx);

      return {
        plot: this.mapPlot(newPlot),
        remainingEnergy: updatedPlayer.energy,
        remainingGold: updatedWallet.gold,
      };
    });
  }

  /**
   * Ghi ô đất chỉ khi trạng thái còn đúng như lúc use case kiểm tra (đọc ngoài transaction).
   * Request song song đã đổi ô trước thì count = 0 → từ chối, cả transaction rollback.
   */
  private async claimPlot(
    tx: Prisma.TransactionClient,
    homeId: string,
    plotIndex: number,
    where: Prisma.FarmPlotWhereInput,
    data: Prisma.FarmPlotUpdateManyMutationInput,
  ) {
    const { count } = await tx.farmPlot.updateMany({
      where: { homeId, plotIndex, ...where },
      data,
    });
    if (count === 0) {
      throw new ValidationError(
        `Ô đất số ${plotIndex} đã thay đổi, hãy tải lại nông trại`,
      );
    }
    return tx.farmPlot.findUniqueOrThrow({
      where: { homeId_plotIndex: { homeId, plotIndex } },
    });
  }

  private mapPlot(p: any): FarmPlotEntity {
    return {
      id: p.id,
      homeId: p.homeId,
      plotIndex: p.plotIndex,
      cropKey: p.cropKey,
      plantedAt: p.plantedAt,
      harvestDueAt: p.harvestDueAt,
      hasBug: p.hasBug,
      hasWeed: p.hasWeed,
      hasWater: p.hasWater,
      status: p.status,
      fertilized: p.fertilized ?? false,
      configVersion: p.configVersion ?? null,
      stolenCount: p.stolenCount ?? 0,
      updatedAt: p.updatedAt,
    };
  }
}
