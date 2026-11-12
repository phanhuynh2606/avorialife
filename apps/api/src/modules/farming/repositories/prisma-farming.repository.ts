import { Injectable } from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  FarmingRepository,
  FarmPlotEntity,
  CropCareAction,
} from "@avoria/domain";
import { NotFoundError, ValidationError } from "@avoria/shared";
import { addInventoryItem } from "../../../common/inventory";
import { changeEnergy, getEffectiveEnergy } from "../../../common/player-state";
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
        energy: getEffectiveEnergy(player, await this.energyCfg()).newEnergy,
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

  public async getPlot(playerId: string, plotIndex: number) {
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

    // Lấy danh sách hạt giống người chơi có trong túi đồ
    const inventorySeeds = await this.prisma.inventoryItem.findMany({
      where: {
        playerId,
        storageType: "INVENTORY",
        quantity: { gt: 0 },
        itemDefinition: { type: "SEED" },
      },
      include: { itemDefinition: true },
    });

    const seedCodes = new Set(inventorySeeds.map((i) => i.itemDefinition.code));

    return {
      player: {
        id: player.id,
        level: player.level,
        currentXp: player.currentXp,
        energy: getEffectiveEnergy(player, await this.energyCfg()).newEnergy,
        maxEnergy: player.maxEnergy,
        reputation: player.reputation,
      },
      plot: this.mapPlot(plot),
      hasSeedInInventory: (code: string) => seedCodes.has(code),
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

        // Cập nhật ô đất
        const updatedPlot = await tx.farmPlot.update({
          where: {
            homeId_plotIndex: {
              homeId: home.id,
              plotIndex: params.plotIndex,
            },
          },
          data: {
            cropKey: params.cropKey,
            plantedAt: params.plantedAt,
            harvestDueAt: params.harvestDueAt,
            configVersion: params.configVersion,
            status: "GROWING",
            hasWater: true,
            hasBug: false,
            hasWeed: false,
          },
        });

        return {
          plot: this.mapPlot(updatedPlot),
          remainingEnergy: updatedPlayer.energy,
        };
      },
    );
  }

  public async carePlot(params: {
    playerId: string;
    plotIndex: number;
    action: CropCareAction;
    energyCost: number;
    xpGained: number;
    newLevel: number;
    newXp: bigint;
    reputationGained: number;
  }) {
    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient | any) => {
        const home = await tx.home.findUnique({
          where: { playerId: params.playerId },
        });
        if (!home) {
          throw new NotFoundError("Nông trại người chơi", params.playerId);
        }

        await changeEnergy(
          tx,
          params.playerId,
          -params.energyCost,
          await this.energyCfg(),
        );
        const updatedPlayer = await tx.player.update({
          where: { id: params.playerId },
          data: {
            level: params.newLevel,
            currentXp: params.newXp,
            reputation: { increment: params.reputationGained },
          },
        });

        const updateData: any = {};
        if (params.action === "WATER") updateData.hasWater = true;
        if (params.action === "CURE_BUG") updateData.hasBug = false;
        if (params.action === "WEED") updateData.hasWeed = false;

        const updatedPlot = await tx.farmPlot.update({
          where: {
            homeId_plotIndex: {
              homeId: home.id,
              plotIndex: params.plotIndex,
            },
          },
          data: updateData,
        });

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
    energyCost: number;
    newLevel: number;
    newXp: bigint;
    reputationGained: number;
  }) {
    return this.prisma.$transaction(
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

        // Cập nhật người chơi
        await changeEnergy(
          tx,
          params.playerId,
          -params.energyCost,
          await this.energyCfg(),
        );
        const updatedPlayer = await tx.player.update({
          where: { id: params.playerId },
          data: {
            level: params.newLevel,
            currentXp: params.newXp,
            reputation: { increment: params.reputationGained },
          },
        });

        // Reset ô đất
        const updatedPlot = await tx.farmPlot.update({
          where: {
            homeId_plotIndex: {
              homeId: home.id,
              plotIndex: params.plotIndex,
            },
          },
          data: {
            cropKey: null,
            plantedAt: null,
            harvestDueAt: null,
            configVersion: null,
            status: "EMPTY",
            hasWater: false,
            hasBug: false,
            hasWeed: false,
          },
        });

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

  public async clearPlot(params: {
    playerId: string;
    plotIndex: number;
    energyCost: number;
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

        const updatedPlot = await tx.farmPlot.update({
          where: {
            homeId_plotIndex: {
              homeId: home.id,
              plotIndex: params.plotIndex,
            },
          },
          data: {
            cropKey: null,
            plantedAt: null,
            harvestDueAt: null,
            configVersion: null,
            status: "EMPTY",
            hasWater: false,
            hasBug: false,
            hasWeed: false,
          },
        });

        return {
          plot: this.mapPlot(updatedPlot),
          remainingEnergy: updatedPlayer.energy,
        };
      },
    );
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
      configVersion: p.configVersion ?? null,
      updatedAt: p.updatedAt,
    };
  }
}
