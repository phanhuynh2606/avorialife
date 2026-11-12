import {
  ConfigReader,
  MAX_LEVEL_CAP,
  calculateXpGain,
  calculatePlotUnlockCost,
  getLevelMilestone,
} from "@avoria/game-config";
import { NotFoundError, ValidationError } from "@avoria/shared";

export type PlotStatus = "EMPTY" | "GROWING" | "READY" | "WITHERED";
export type CropCareAction = "WATER" | "CURE_BUG" | "WEED";

export interface FarmPlotEntity {
  id: string;
  homeId: string;
  plotIndex: number;
  cropKey: string | null;
  plantedAt: Date | null;
  harvestDueAt: Date | null;
  hasBug: boolean;
  hasWeed: boolean;
  hasWater: boolean;
  status: PlotStatus;
  /** Version config crops lúc gieo; null = ô trống hoặc dữ liệu trước khi có version. */
  configVersion: number | null;
  updatedAt: Date;
}

export interface FarmingPlayerState {
  id: string;
  level: number;
  currentXp: bigint;
  energy: number;
  maxEnergy: number;
  reputation: number;
  gold?: bigint;
}

// Driven Port cho nghiệp vụ Nông trại & Trồng trọt
export interface FarmingRepository {
  getPlayerWithHomeAndPlots(playerId: string): Promise<{
    player: FarmingPlayerState;
    home: { id: string; houseLevel: number };
    plots: FarmPlotEntity[];
  } | null>;

  getPlot(
    playerId: string,
    plotIndex: number,
  ): Promise<{
    player: FarmingPlayerState;
    plot: FarmPlotEntity;
    hasSeedInInventory: (seedCode: string) => boolean;
  } | null>;

  plantCrop(params: {
    playerId: string;
    plotIndex: number;
    cropKey: string;
    plantedAt: Date;
    harvestDueAt: Date;
    energyCost: number;
    configVersion: number;
  }): Promise<{
    plot: FarmPlotEntity;
    remainingEnergy: number;
  }>;

  carePlot(params: {
    playerId: string;
    plotIndex: number;
    action: CropCareAction;
    energyCost: number;
    xpGained: number;
    newLevel: number;
    newXp: bigint;
    reputationGained: number;
  }): Promise<{
    plot: FarmPlotEntity;
    remainingEnergy: number;
    level: number;
    currentXp: bigint;
    reputation: number;
  }>;

  harvestCrop(params: {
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
  }): Promise<{
    plot: FarmPlotEntity;
    remainingEnergy: number;
    level: number;
    currentXp: bigint;
    reputation: number;
  }>;

  clearPlot(params: {
    playerId: string;
    plotIndex: number;
    energyCost: number;
  }): Promise<{
    plot: FarmPlotEntity;
    remainingEnergy: number;
  }>;

  expandPlot(params: {
    playerId: string;
    plotIndex: number;
    goldCost: bigint;
    energyCost: number;
  }): Promise<{
    plot: FarmPlotEntity;
    remainingEnergy: number;
    remainingGold: bigint;
  }>;
}

export interface PlantCropInput {
  playerId: string;
  plotIndex: number;
  cropKey: string;
}

export interface PlantCropOutput {
  plot: FarmPlotEntity;
  remainingEnergy: number;
}

// Xử lý gieo hạt giống lên ô đất trống
export class PlantCropUseCase {
  constructor(
    private readonly repo: FarmingRepository,
    private readonly config: ConfigReader,
  ) {}

  async execute(
    input: PlantCropInput,
    now = new Date(),
  ): Promise<PlantCropOutput> {
    const crops = await this.config.get("crops");
    const { data: energy } = await this.config.get("energy");
    const crop = crops.data[input.cropKey];
    if (!crop) {
      throw new ValidationError(`Hạt giống không tồn tại: ${input.cropKey}`);
    }

    const data = await this.repo.getPlot(input.playerId, input.plotIndex);
    if (!data) {
      throw new NotFoundError(
        "Ô đất hoặc người chơi",
        `${input.playerId}:${input.plotIndex}`,
      );
    }

    const { player, plot, hasSeedInInventory } = data;

    if (player.level < crop.unlockLevel) {
      throw new ValidationError(
        `Cấp độ hiện tại (${player.level}) chưa đạt mốc yêu cầu (${crop.unlockLevel}) của ${crop.name}`,
      );
    }

    if (player.energy < energy.PLANT_SEED_COST) {
      throw new ValidationError(
        `Không đủ thể lực để gieo hạt giống (Cần ${energy.PLANT_SEED_COST} thể lực)`,
      );
    }

    if (plot.status !== "EMPTY") {
      throw new ValidationError(
        `Ô đất số ${input.plotIndex} đang có cây trồng, không thể gieo tiếp`,
      );
    }

    if (!hasSeedInInventory(input.cropKey)) {
      throw new ValidationError(
        `Không tìm thấy hạt giống ${crop.name} trong túi đồ`,
      );
    }

    const harvestDueAt = new Date(now.getTime() + crop.growSeconds * 1000);

    return this.repo.plantCrop({
      playerId: input.playerId,
      plotIndex: input.plotIndex,
      cropKey: crop.code,
      plantedAt: now,
      harvestDueAt,
      energyCost: energy.PLANT_SEED_COST,
      configVersion: crops.version,
    });
  }
}

export interface CarePlotInput {
  playerId: string;
  plotIndex: number;
  action: CropCareAction;
}

export interface CarePlotOutput {
  plot: FarmPlotEntity;
  remainingEnergy: number;
  level: number;
  currentXp: bigint;
  reputation: number;
  xpGained: number;
}

// Xử lý chăm sóc cây trồng (tưới nước, bắt sâu, nhổ cỏ)
export class CarePlotUseCase {
  constructor(
    private readonly repo: FarmingRepository,
    private readonly config: ConfigReader,
  ) {}

  async execute(
    input: CarePlotInput,
    now = new Date(),
  ): Promise<CarePlotOutput> {
    const data = await this.repo.getPlot(input.playerId, input.plotIndex);
    if (!data) {
      throw new NotFoundError(
        "Ô đất hoặc người chơi",
        `${input.playerId}:${input.plotIndex}`,
      );
    }

    const { player, plot } = data;
    const { data: energy } = await this.config.get("energy");

    // Chỉ cho phép chăm sóc khi cây đang trong giai đoạn phát triển (chưa chín và chưa héo/chết)
    if (
      plot.status !== "GROWING" ||
      (plot.harvestDueAt && now.getTime() >= plot.harvestDueAt.getTime())
    ) {
      throw new ValidationError(
        "Chỉ có thể chăm sóc khi cây đang trong giai đoạn phát triển",
      );
    }

    if (player.energy < energy.CARE_PLOT_COST) {
      throw new ValidationError(
        `Không đủ thể lực để chăm sóc cây trồng (Cần ${energy.CARE_PLOT_COST} thể lực)`,
      );
    }

    if (input.action === "WATER" && plot.hasWater) {
      throw new ValidationError("Cây trồng đã được tưới nước đầy đủ");
    }
    if (input.action === "CURE_BUG" && !plot.hasBug) {
      throw new ValidationError("Cây trồng không bị sâu hại");
    }
    if (input.action === "WEED" && !plot.hasWeed) {
      throw new ValidationError("Ô đất không có cỏ dại");
    }

    const xpResult = calculateXpGain(
      player.level,
      player.currentXp,
      energy.CARE_PLOT_XP,
      MAX_LEVEL_CAP,
    );

    const result = await this.repo.carePlot({
      playerId: input.playerId,
      plotIndex: input.plotIndex,
      action: input.action,
      energyCost: energy.CARE_PLOT_COST,
      xpGained: energy.CARE_PLOT_XP,
      newLevel: xpResult.newLevel,
      newXp: xpResult.newXp,
      reputationGained: xpResult.reputationGained,
    });

    return {
      ...result,
      xpGained: energy.CARE_PLOT_XP,
    };
  }
}

export interface HarvestCropInput {
  playerId: string;
  plotIndex: number;
}

export interface HarvestCropOutput {
  harvestedCrop: {
    code: string;
    quantity: number;
  };
  xpGained: number;
  newLevel: number;
  newXp: bigint;
  reputationGained: number;
  remainingEnergy: number;
  plot: FarmPlotEntity;
}

// Xử lý thu hoạch nông sản với timestamp kiểm tra phía server
export class HarvestCropUseCase {
  constructor(
    private readonly repo: FarmingRepository,
    private readonly config: ConfigReader,
  ) {}

  async execute(
    input: HarvestCropInput,
    now = new Date(),
  ): Promise<HarvestCropOutput> {
    const data = await this.repo.getPlot(input.playerId, input.plotIndex);
    if (!data) {
      throw new NotFoundError(
        "Ô đất hoặc người chơi",
        `${input.playerId}:${input.plotIndex}`,
      );
    }

    const { player, plot } = data;

    if (plot.status === "WITHERED") {
      throw new ValidationError("Cây trồng đã bị héo úa, không thể thu hoạch");
    }

    if (plot.status === "EMPTY" || !plot.cropKey || !plot.harvestDueAt) {
      throw new ValidationError("Ô đất trống, không có nông sản để thu hoạch");
    }

    // Server-authoritative anti-cheat: Cấm thu hoạch khi chưa đến thời điểm chín
    if (now.getTime() < plot.harvestDueAt.getTime()) {
      const remainingSeconds = Math.ceil(
        (plot.harvestDueAt.getTime() - now.getTime()) / 1000,
      );
      throw new ValidationError(
        `Cây trồng chưa chín, vui lòng đợi thêm ${remainingSeconds} giây`,
      );
    }

    const { data: energy } = await this.config.get("energy");
    if (player.energy < energy.HARVEST_COST) {
      throw new ValidationError(
        `Không đủ thể lực để thu hoạch nông sản (Cần ${energy.HARVEST_COST} thể lực)`,
      );
    }

    // Sản lượng và XP theo đúng bản config lúc gieo
    const { data: crops } = await this.config.get("crops", plot.configVersion);
    const crop = crops[plot.cropKey];
    if (!crop) {
      throw new ValidationError(
        `Dữ liệu cây trồng không xác định: ${plot.cropKey}`,
      );
    }

    const xpResult = calculateXpGain(
      player.level,
      player.currentXp,
      crop.xpReward,
      MAX_LEVEL_CAP,
    );

    const productCode = crop.productCode || crop.code.replace("seed_", "crop_");

    const result = await this.repo.harvestCrop({
      playerId: input.playerId,
      plotIndex: input.plotIndex,
      productCode,
      productName: crop.name,
      sellXuPerUnit: crop.sellXuPerUnit,
      quantity: crop.harvestQuantity,
      energyCost: energy.HARVEST_COST,
      newLevel: xpResult.newLevel,
      newXp: xpResult.newXp,
      reputationGained: xpResult.reputationGained,
    });

    return {
      harvestedCrop: {
        code: productCode,
        quantity: crop.harvestQuantity,
      },
      xpGained: crop.xpReward,
      newLevel: result.level,
      newXp: result.currentXp,
      reputationGained: xpResult.reputationGained,
      remainingEnergy: result.remainingEnergy,
      plot: result.plot,
    };
  }
}

// Tính trạng thái hiển thị động của các ô đất dựa trên server timestamp
export class GetHomePlotsUseCase {
  constructor(private readonly repo: FarmingRepository) {}

  async execute(playerId: string, now = new Date()) {
    const data = await this.repo.getPlayerWithHomeAndPlots(playerId);
    if (!data) {
      throw new NotFoundError("Nông trại người chơi", playerId);
    }

    const resolvedPlots = data.plots.map((plot) => {
      // Tự động suy ra READY nếu đã đến thời gian chín mà chưa thu hoạch
      if (
        plot.status === "GROWING" &&
        plot.harvestDueAt &&
        now.getTime() >= plot.harvestDueAt.getTime()
      ) {
        return { ...plot, status: "READY" as PlotStatus };
      }
      return plot;
    });

    return {
      player: data.player,
      home: data.home,
      plots: resolvedPlots,
    };
  }
}

export interface ClearPlotInput {
  playerId: string;
  plotIndex: number;
}

export interface ClearPlotOutput {
  plot: FarmPlotEntity;
  remainingEnergy: number;
}

// Xử lý cuốc dọn ô đất có cây bị héo úa (WITHERED) để đưa về ô đất trống EMPTY
export class ClearPlotUseCase {
  constructor(
    private readonly repo: FarmingRepository,
    private readonly config: ConfigReader,
  ) {}

  async execute(input: ClearPlotInput): Promise<ClearPlotOutput> {
    const data = await this.repo.getPlot(input.playerId, input.plotIndex);
    if (!data) {
      throw new NotFoundError(
        "Ô đất hoặc người chơi",
        `${input.playerId}:${input.plotIndex}`,
      );
    }

    const { player, plot } = data;

    if (plot.status === "EMPTY") {
      throw new ValidationError("Ô đất đã trống sẵn, không cần dọn dẹp");
    }

    // Chỉ dọn dẹp khi cây đã bị héo úa (WITHERED)
    if (plot.status !== "WITHERED") {
      throw new ValidationError(
        "Chỉ có thể cuốc bỏ cây trồng khi cây đã bị héo úa",
      );
    }

    const { data: energy } = await this.config.get("energy");
    if (player.energy < energy.CLEAR_WITHERED_COST) {
      throw new ValidationError(
        `Không đủ thể lực để dọn dẹp ô đất (Cần ${energy.CLEAR_WITHERED_COST} thể lực)`,
      );
    }

    return this.repo.clearPlot({
      playerId: input.playerId,
      plotIndex: input.plotIndex,
      energyCost: energy.CLEAR_WITHERED_COST,
    });
  }
}

export interface ExpandPlotInput {
  playerId: string;
  plotIndex: number;
}

export interface ExpandPlotOutput {
  plot: FarmPlotEntity;
  remainingEnergy: number;
  remainingGold: bigint;
}

// Khai hoang ô đất mới: kiểm tra trần ô theo Level, chi phí theo calculatePlotUnlockCost
export class ExpandPlotUseCase {
  constructor(private readonly repo: FarmingRepository) {}

  async execute(input: ExpandPlotInput): Promise<ExpandPlotOutput> {
    const data = await this.repo.getPlayerWithHomeAndPlots(input.playerId);
    if (!data) {
      throw new NotFoundError("Nông trại người chơi", input.playerId);
    }

    const { player, plots } = data;
    const milestone = getLevelMilestone(player.level);

    if (plots.length >= milestone.unlockedPlotCount) {
      throw new ValidationError(
        `Cần đạt cấp độ cao hơn để khai hoang thêm ô đất (Cấp hiện tại ${player.level} tối đa ${milestone.unlockedPlotCount} ô)`,
      );
    }

    if (input.plotIndex !== plots.length) {
      throw new ValidationError(
        `Chỉ có thể khai hoang ô đất tiếp theo (Ô số ${plots.length})`,
      );
    }

    const { goldCost, energyCost } = calculatePlotUnlockCost(input.plotIndex);

    if (player.energy < energyCost) {
      throw new ValidationError(
        `Không đủ thể lực để khai hoang ô đất (Cần ${energyCost} thể lực)`,
      );
    }

    if ((player.gold ?? 0n) < BigInt(goldCost)) {
      throw new ValidationError(
        `Không đủ Xu để khai hoang ô đất (Cần ${goldCost} Xu, hiện có ${player.gold ?? 0n} Xu)`,
      );
    }

    return this.repo.expandPlot({
      playerId: input.playerId,
      plotIndex: input.plotIndex,
      goldCost: BigInt(goldCost),
      energyCost,
    });
  }
}
