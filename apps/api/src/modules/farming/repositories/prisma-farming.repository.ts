import { Injectable } from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger, recordEventQuest } from "@avoria/database";
import { EVENT_QUEST_METRIC, isPetSpecies } from "@avoria/game-config";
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
} from "../../../common/player-state";
import { withAnalyticsTransaction } from "../../analytics/record-event";
import { GameConfigService } from "../../game-config/game-config.service";

@Injectable()
export class PrismaFarmingRepository implements FarmingRepository {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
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

  public async getPlot(playerId: string, plotIndex: number, plantingAt?: Date) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
    });
    if (!player) return null;

    const home = await this.prisma.home.findUnique({
      where: { playerId },
    });
    if (!home) return null;

    const plot = await this.prisma.farmPlot.findUnique({
      where: {
        homeId_plotIndex: {
          homeId: home.id,
          plotIndex,
        },
      },
    });
    if (!plot) return null;

    // Mã vật phẩm đang có trong túi (hạt giống, phân bón…) để use case kiểm trước khi ghi
    const items = await this.prisma.inventoryItem.findMany({
      where: { playerId, storageType: "INVENTORY", quantity: { gt: 0 } },
      select: { itemDefinition: { select: { code: true } } },
    });
    const itemCodes = new Set(items.map((i) => i.itemDefinition.code));
    const pets = plantingAt ? await this.prisma.pet.findMany({
      where: { ownerId: playerId, fedSince: { lte: plantingAt }, fedUntil: { gt: plantingAt } },
      select: { species: true },
    }) : [];
    const petConfig = pets.length ? (await this.config.get("pets")).data : null;
    const petPestReduction = Math.max(0, ...pets.map(({ species }) =>
      petConfig && isPetSpecies(species) ? petConfig.species[species].pestReduction : 0,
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
    hasBug: boolean;
    hasWeed: boolean;
  }) {
    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient | any) => {
        const home = await tx.home.findUnique({
          where: { playerId: params.playerId },
        });
        if (!home) {
          throw new NotFoundError("Nông trại người chơi", params.playerId);
        }

        // Trừ hạt giống trong túi đồ
        const seedItem = await tx.inventoryItem.findFirst({
          where: {
            playerId: params.playerId,
            storageType: "INVENTORY",
            quantity: { gt: 0 },
            itemDefinition: { code: params.cropKey },
          },
        });

        if (!seedItem) {
          throw new ValidationError(
            `Không tìm thấy hạt giống ${params.cropKey} trong túi đồ`,
          );
        }

        if (seedItem.quantity > 1) {
          await tx.inventoryItem.update({
            where: { id: seedItem.id },
            data: { quantity: { decrement: 1 } },
          });
        } else {
          await tx.inventoryItem.delete({
            where: { id: seedItem.id },
          });
        }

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
            status: "GROWING",
            // Đất khô lúc gieo: tưới để bỏ phần chậm (PD-09)
            hasWater: false,
            hasBug: params.hasBug,
            hasWeed: params.hasWeed,
            fertilized: false,
            stolenCount: 0,
          },
        );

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
    expectedDueAt?: Date;
  }) {
    return withAnalyticsTransaction(
      this.prisma,
      async (tx: Prisma.TransactionClient | any) => {
        const home = await tx.home.findUnique({
          where: { playerId: params.playerId },
        });
        if (!home) {
          throw new NotFoundError("Nông trại người chơi", params.playerId);
        }

        const actor = params.actorId ?? params.playerId;
        await changeEnergy(
          tx,
          actor,
          -params.energyCost,
          await this.energyCfg(),
        );
        const { player: updatedPlayer } = await grantXp(
          tx,
          actor,
          params.xpGained,
          (await this.energyCfg()).needs,
        );

        // Điều kiện kèm trạng thái cần chăm: 2 request cùng tưới chỉ 1 request được tính
        const care = {
          WATER: {
            where: { hasWater: false, harvestDueAt: params.expectedDueAt },
            data: { hasWater: true, harvestDueAt: params.harvestDueAt },
          },
          CURE_BUG: { where: { hasBug: true }, data: { hasBug: false } },
          WEED: { where: { hasWeed: true }, data: { hasWeed: false } },
        }[params.action];
        const updatedPlot = await this.claimPlot(
          tx,
          home.id,
          params.plotIndex,
          { status: "GROWING", ...care.where },
          care.data,
        );

        return {
          plot: this.mapPlot(updatedPlot),
          remainingEnergy: updatedPlayer.energy,
          level: updatedPlayer.level,
          currentXp: updatedPlayer.currentXp,
          reputation: updatedPlayer.reputation,
        };
      },
    );
  }

  public async harvestCrop(params: {
    playerId: string;
    plotIndex: number;
    productCode: string;
    productName: string;
    sellXuPerUnit: number;
    quantity: number;
    stolenCount: number;
    energyCost: number;
    xpGained: number;
    now: Date;
  }) {
    return withAnalyticsTransaction(
      this.prisma,
      async (tx: Prisma.TransactionClient | any) => {
        const home = await tx.home.findUnique({
          where: { playerId: params.playerId },
        });
        if (!home) {
          throw new NotFoundError("Nông trại người chơi", params.playerId);
        }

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
        await recordCollection(
          tx,
          params.playerId,
          params.productCode,
          params.quantity,
        );

        // Cập nhật người chơi
        await changeEnergy(
          tx,
          params.playerId,
          -params.energyCost,
          await this.energyCfg(),
        );
        const { player: updatedPlayer, reputationGained } = await grantXp(
          tx,
          params.playerId,
          params.xpGained,
          (await this.energyCfg()).needs,
        );

        // Chỉ ô đang chín mới thu được: request thu hoạch thứ 2 song song bị từ chối
        const updatedPlot = await this.claimPlot(
          tx,
          home.id,
          params.plotIndex,
          // stolenCount: bị vặt trộm sau lúc tính sản lượng thì thu lại, không nhận đủ phần đã mất
          {
            status: "GROWING",
            harvestDueAt: { lte: params.now },
            stolenCount: params.stolenCount,
          },
          {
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
        );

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
        };
      },
    );
  }

  public async clearPlot(params: {
    playerId: string;
    plotIndex: number;
    energyCost: number;
    witheredIfDueBefore: Date;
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
            OR: [
              { status: "WITHERED" },
              {
                status: "GROWING",
                harvestDueAt: { lte: params.witheredIfDueBefore },
              },
            ],
          },
          {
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
    harvestDueAt: Date;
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
        },
        { fertilized: true, harvestDueAt: params.harvestDueAt },
      );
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
