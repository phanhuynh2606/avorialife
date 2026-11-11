import { Injectable } from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  FarmingRepository,
  FarmPlotEntity,
  CropCareAction,
} from "@avoria/domain";
import { CROPS_CONFIG, CropConfig } from "@avoria/game-config";
import { NotFoundError, ValidationError } from "@avoria/shared";

@Injectable()
export class PrismaFarmingRepository implements FarmingRepository {
  constructor(private readonly prisma: PrismaClient) {}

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
        energy: player.energy,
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
        energy: player.energy,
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

        // Trừ thể lực người chơi
        const updatedPlayer = await tx.player.update({
          where: { id: params.playerId },
          data: { energy: { decrement: params.energyCost } },
        });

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

        const updatedPlayer = await tx.player.update({
          where: { id: params.playerId },
          data: {
            energy: { decrement: params.energyCost },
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

        // Đảm bảo ItemDefinition tồn tại
        const cropCfg = Object.values(CROPS_CONFIG).find(
          (c: CropConfig) => c.productCode === params.productCode,
        );
        const itemDef = await tx.itemDefinition.upsert({
          where: { code: params.productCode },
          create: {
            code: params.productCode,
            name: cropCfg?.name || params.productCode,
            type: "CROP",
            maxStack: 99,
            sellPriceGold: BigInt(cropCfg?.sellXuPerUnit || 5),
          },
          update: {},
        });

        // Thêm sản phẩm vào kho đồ (tìm stack còn trống)
        const existingStack = await tx.inventoryItem.findFirst({
          where: {
            playerId: params.playerId,
            storageType: "INVENTORY",
            itemDefinitionId: itemDef.id,
            quantity: { lt: itemDef.maxStack },
          },
        });

        let remainingToAdd = params.quantity;
        if (existingStack) {
          const addedQty = Math.min(
            remainingToAdd,
            itemDef.maxStack - existingStack.quantity,
          );
          await tx.inventoryItem.update({
            where: { id: existingStack.id },
            data: { quantity: { increment: addedQty } },
          });
          remainingToAdd -= addedQty;
        }

        if (remainingToAdd > 0) {
          // Tìm ô slot trống đầu tiên (0..49) cho phần nông sản dư chưa chứa hết
          const occupied = await tx.inventoryItem.findMany({
            where: { playerId: params.playerId, storageType: "INVENTORY" },
            select: { slotIndex: true },
          });
          const occupiedSet = new Set(
            occupied.map((s: { slotIndex: number }) => s.slotIndex),
          );
          let freeSlot = -1;
          for (let i = 0; i < 50; i++) {
            if (!occupiedSet.has(i)) {
              freeSlot = i;
              break;
            }
          }
          if (freeSlot === -1) {
            throw new ValidationError(
              "Túi đồ đã đầy (50/50 ô), hãy dọn túi trước khi thu hoạch",
            );
          }

          await tx.inventoryItem.create({
            data: {
              playerId: params.playerId,
              itemDefinitionId: itemDef.id,
              storageType: "INVENTORY",
              slotIndex: freeSlot,
              quantity: remainingToAdd,
            },
          });
        }

        // Cập nhật người chơi
        const updatedPlayer = await tx.player.update({
          where: { id: params.playerId },
          data: {
            energy: { decrement: params.energyCost },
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

        const updatedPlayer = await tx.player.update({
          where: { id: params.playerId },
          data: { energy: { decrement: params.energyCost } },
        });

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

      if (player.energy < params.energyCost) {
        throw new Error("Không đủ thể lực để khai hoang");
      }

      const updatedPlayer = await tx.player.update({
        where: { id: params.playerId },
        data: { energy: { decrement: params.energyCost } },
      });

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
      updatedAt: p.updatedAt,
    };
  }
}
