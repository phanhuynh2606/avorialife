import type { BatchFarmRequest } from "@avoria/contracts";
import {
  ConfigReader,
  calculatePlotUnlockCost,
  dryHarvestDue,
  fertilizedHarvestDue,
  getLevelMilestone,
  harvestYield,
  isWithered,
  rollPlotIssues,
  wateredHarvestDue,
  isDry,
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
  /** Đã bón phân vụ này (mỗi vụ 1 lần). */
  fertilized: boolean;
  /** Version config crops lúc gieo; null = ô trống hoặc dữ liệu trước khi có version. */
  configVersion: number | null;
  /** Số đơn vị đã bị vặt trộm vụ này (PD-05). */
  stolenCount: number;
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
    hasItemInInventory: (seedCode: string) => boolean;
  } | null>;

  plantCrop(params: {
    playerId: string;
    plotIndex: number;
    cropKey: string;
    plantedAt: Date;
    harvestDueAt: Date;
    energyCost: number;
    configVersion: number;
    hasBug: boolean;
    hasWeed: boolean;
  }): Promise<{
    plot: FarmPlotEntity;
    remainingEnergy: number;
  }>;

  carePlot(params: {
    playerId: string;
    /** Người trả Thể lực và nhận XP; mặc định là chủ vườn. */
    actorId?: string;
    plotIndex: number;
    action: CropCareAction;
    energyCost: number;
    xpGained: number;
    /** Tưới: thời điểm chín mới (bỏ phần chậm do đất khô). */
    harvestDueAt?: Date;
    /** Thời điểm chín lúc đọc: chỉ ghi nếu chưa bị thao tác song song (vd. bón phân) đổi. */
    expectedDueAt?: Date;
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
    /** Số bị trộm lúc tính sản lượng: ô bị trộm thêm trước khi ghi thì từ chối thu. */
    stolenCount: number;
    energyCost: number;
    xpGained: number;
    now: Date;
  }): Promise<{
    plot: FarmPlotEntity;
    remainingEnergy: number;
    level: number;
    currentXp: bigint;
    reputation: number;
    reputationGained: number;
    guildXpBonus?: number;
  }>;

  clearPlot(params: {
    playerId: string;
    plotIndex: number;
    energyCost: number;
    /** Cây chín trước mốc này đã héo (cho ô héo lazy, DB vẫn ghi GROWING). */
    witheredIfDueBefore: Date;
  }): Promise<{
    plot: FarmPlotEntity;
    remainingEnergy: number;
  }>;

  fertilizePlot(params: {
    playerId: string;
    plotIndex: number;
    fertilizerCode: string;
    energyCost: number;
    /** harvest_due_at lúc kiểm tra: ghi có điều kiện để 2 lần bón song song chỉ 1 lần được. */
    expectedDueAt: Date;
    harvestDueAt: Date;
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
    const { data: care } = await this.config.get("care");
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

    const { player, plot, hasItemInInventory } = data;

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

    if (!hasItemInInventory(input.cropKey)) {
      throw new ValidationError(
        `Không tìm thấy hạt giống ${crop.name} trong túi đồ`,
      );
    }

    // Gieo xong đất ẩm; giờ chín tính sẵn cho trường hợp khô lại mà không tưới; sâu/cỏ quyết định ngay lúc gieo
    const harvestDueAt = dryHarvestDue(now, crop.growSeconds, care);
    const issues = rollPlotIssues(plot.id, now, crop.growSeconds, care);

    return this.repo.plantCrop({
      playerId: input.playerId,
      plotIndex: input.plotIndex,
      cropKey: crop.code,
      plantedAt: now,
      harvestDueAt,
      energyCost: energy.PLANT_SEED_COST,
      configVersion: crops.version,
      ...issues,
    });
  }
}

export interface CarePlotInput {
  playerId: string;
  plotIndex: number;
  action: CropCareAction;
  /** Giúp vườn bạn (PD-28): người giúp trả Thể lực và nhận XP, ô đất của playerId được chăm. */
  helperId?: string;
  helperXp?: number;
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

    // Người giúp: Thể lực của người giúp được kiểm khi trừ (changeEnergy), không phải của chủ vườn
    if (!input.helperId && player.energy < energy.CARE_PLOT_COST) {
      throw new ValidationError(
        `Không đủ thể lực để chăm sóc cây trồng (Cần ${energy.CARE_PLOT_COST} thể lực)`,
      );
    }

    const [{ data: crops }, { data: care }] = await Promise.all([
      this.config.get("crops", plot.configVersion),
      this.config.get("care"),
    ]);
    const crop = crops[plot.cropKey ?? ""];
    if (input.action === "WATER" && !(crop && isDry(plot, crop.growSeconds, now, care))) {
      throw new ValidationError("Đất còn ẩm, chưa cần tưới");
    }
    if (input.action === "CURE_BUG" && !plot.hasBug) {
      throw new ValidationError("Cây trồng không bị sâu hại");
    }
    if (input.action === "WEED" && !plot.hasWeed) {
      throw new ValidationError("Ô đất không có cỏ dại");
    }

    let harvestDueAt: Date | undefined;
    if (input.action === "WATER" && plot.harvestDueAt)
      harvestDueAt = wateredHarvestDue(plot.harvestDueAt, now, care);

    const xpGained = input.helperXp ?? energy.CARE_PLOT_XP;
    const result = await this.repo.carePlot({
      playerId: input.playerId,
      actorId: input.helperId,
      plotIndex: input.plotIndex,
      action: input.action,
      energyCost: energy.CARE_PLOT_COST,
      xpGained,
      harvestDueAt,
      expectedDueAt: harvestDueAt
        ? (plot.harvestDueAt ?? undefined)
        : undefined,
    });

    return {
      ...result,
      xpGained,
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
  guildXpBonus: number;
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

    const { data: care } = await this.config.get("care");
    if (isWithered(plot.harvestDueAt, now, care)) {
      throw new ValidationError("Cây trồng đã bị héo úa, hãy cuốc bỏ");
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

    const { data: currentCrops } = await this.config.get("crops");
    const market = currentCrops[plot.cropKey];

    const productCode = crop.productCode || crop.code.replace("seed_", "crop_");
    // Gốc − bị trộm − sâu/cỏ chưa xử lý, tối thiểu 1 (PD-05)
    const quantity = harvestYield(
      crop.harvestQuantity - plot.stolenCount,
      plot,
      care,
    );

    const result = await this.repo.harvestCrop({
      playerId: input.playerId,
      plotIndex: input.plotIndex,
      productCode,
      // Tên/giá bán là bảng giá chung của server: luôn lấy bản đang Published, không theo version lúc gieo
      productName: (market ?? crop).name,
      sellXuPerUnit: (market ?? crop).sellXuPerUnit,
      quantity,
      stolenCount: plot.stolenCount,
      energyCost: energy.HARVEST_COST,
      xpGained: crop.xpReward,
      now,
    });

    return {
      harvestedCrop: {
        code: productCode,
        quantity,
      },
      xpGained: crop.xpReward + (result.guildXpBonus ?? 0),
      guildXpBonus: result.guildXpBonus ?? 0,
      newLevel: result.level,
      newXp: result.currentXp,
      reputationGained: result.reputationGained,
      remainingEnergy: result.remainingEnergy,
      plot: result.plot,
    };
  }
}

// Tính trạng thái hiển thị động của các ô đất dựa trên server timestamp
export class GetHomePlotsUseCase {
  constructor(
    private readonly repo: FarmingRepository,
    private readonly config: ConfigReader,
  ) {}

  async execute(playerId: string, now = new Date()) {
    const data = await this.repo.getPlayerWithHomeAndPlots(playerId);
    if (!data) {
      throw new NotFoundError("Nông trại người chơi", playerId);
    }

    const { data: care } = await this.config.get("care");
    // hasWater trả ra = đất đang ẩm (DB chỉ lưu "đã tưới lại sau khi khô"); mỗi version crops đọc 1 lần
    const cropsBy = new Map<number | null, Record<string, { growSeconds: number }>>();
    for (const v of new Set(data.plots.map((p) => p.configVersion)))
      cropsBy.set(v, (await this.config.get("crops", v)).data);
    const resolvedPlots = data.plots.map((raw) => {
      const crop = raw.cropKey ? cropsBy.get(raw.configVersion)?.[raw.cropKey] : undefined;
      const plot = raw.status === "GROWING" ? { ...raw, hasWater: !(crop && isDry(raw, crop.growSeconds, now, care)) } : raw;
      if (resolvePlotStatus(plot, now, care) === "WITHERED") {
        return { ...plot, status: "WITHERED" as PlotStatus };
      }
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

  async execute(
    input: ClearPlotInput,
    now = new Date(),
  ): Promise<ClearPlotOutput> {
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

    const { data: care } = await this.config.get("care");
    // Chỉ dọn dẹp khi cây đã bị héo úa (WITHERED, kể cả héo lazy chưa ghi DB)
    if (resolvePlotStatus(plot, now, care) !== "WITHERED") {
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
      witheredIfDueBefore: new Date(
        now.getTime() - care.witherAfterSeconds * 1000,
      ),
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

/** Trạng thái thật của ô tại `now`: DB chỉ ghi GROWING, chín/héo suy ra từ harvest_due_at. */
export function resolvePlotStatus(
  plot: Pick<FarmPlotEntity, "status" | "harvestDueAt">,
  now: Date,
  care: { witherAfterSeconds: number },
): PlotStatus {
  if (plot.status !== "GROWING" || !plot.harvestDueAt) return plot.status;
  if (isWithered(plot.harvestDueAt, now, care)) return "WITHERED";
  return now >= plot.harvestDueAt ? "READY" : "GROWING";
}

export interface FertilizePlotInput {
  playerId: string;
  plotIndex: number;
  fertilizerCode: string;
}

// Bón phân: 1 lần/vụ, chỉ ô đang lớn, cắt phần thời gian còn lại theo loại phân
export class FertilizePlotUseCase {
  constructor(
    private readonly repo: FarmingRepository,
    private readonly config: ConfigReader,
  ) {}

  async execute(input: FertilizePlotInput, now = new Date()) {
    const { data: care } = await this.config.get("care");
    const { data: energy } = await this.config.get("energy");
    const fert = care.fertilizers[input.fertilizerCode];
    if (!fert) {
      throw new ValidationError(
        `Phân bón không tồn tại: ${input.fertilizerCode}`,
      );
    }

    const data = await this.repo.getPlot(input.playerId, input.plotIndex);
    if (!data) {
      throw new NotFoundError(
        "Ô đất hoặc người chơi",
        `${input.playerId}:${input.plotIndex}`,
      );
    }
    const { player, plot, hasItemInInventory } = data;

    if (
      resolvePlotStatus(plot, now, care) !== "GROWING" ||
      !plot.harvestDueAt
    ) {
      throw new ValidationError("Chỉ bón phân cho cây đang lớn");
    }
    if (plot.fertilized) {
      throw new ValidationError("Ô đất này đã bón phân trong vụ này");
    }
    if (player.energy < energy.CARE_PLOT_COST) {
      throw new ValidationError(
        `Không đủ thể lực để bón phân (Cần ${energy.CARE_PLOT_COST} thể lực)`,
      );
    }
    if (!hasItemInInventory(fert.code)) {
      throw new ValidationError(`Không có ${fert.name} trong túi đồ`);
    }

    return this.repo.fertilizePlot({
      playerId: input.playerId,
      plotIndex: input.plotIndex,
      fertilizerCode: fert.code,
      energyCost: energy.CARE_PLOT_COST,
      expectedDueAt: plot.harvestDueAt,
      harvestDueAt: fertilizedHarvestDue(
        plot.harvestDueAt,
        now,
        fert.reduction,
      ),
    });
  }
}

export type BatchFarmAction = BatchFarmRequest["action"];

export interface BatchFarmResult {
  plotIndex: number;
  action: CropCareAction | "HARVEST" | "PLANT";
  ok: boolean;
  error?: string;
  /** Thu hoạch: nông sản và số lượng nhận được. */
  itemCode?: string;
  quantity?: number;
  guildXpBonus?: number;
}

/**
 * Thu/chăm/gieo cả vườn (PD-21): duyệt ô theo thứ tự, mỗi ô tốn đúng Thể lực như làm tay;
 * gặp lỗi đầu tiên (hết TL/hạt/chỗ túi) thì dừng và trả kết quả từng ô đã chạy.
 */
export class BatchFarmUseCase {
  private readonly plots: GetHomePlotsUseCase;
  private readonly plant: PlantCropUseCase;
  private readonly care: CarePlotUseCase;
  private readonly harvest: HarvestCropUseCase;

  constructor(
    repo: FarmingRepository,
    private readonly config: ConfigReader,
  ) {
    this.plots = new GetHomePlotsUseCase(repo, config);
    this.plant = new PlantCropUseCase(repo, config);
    this.care = new CarePlotUseCase(repo, config);
    this.harvest = new HarvestCropUseCase(repo, config);
  }

  // shortcut: mỗi ô 1 transaction (dùng lại use case đơn) thay vì cả lô 1 transaction; ô đã xong vẫn đúng
  // khi lô dừng giữa chừng, Idempotency-Key chặn chạy lại. Cần 1 transaction nếu muốn "tất cả hoặc không".
  async execute(
    input: { playerId: string; action: BatchFarmAction; seedCode?: string },
    now = new Date(),
  ): Promise<{ results: BatchFarmResult[]; stopped?: string }> {
    const { player, plots } = await this.plots.execute(input.playerId, now);
    const { batchUnlockLevel } = (await this.config.get("care")).data;
    if (player.level < batchUnlockLevel)
      throw new ValidationError(`Thao tác hàng loạt mở ở Cấp ${batchUnlockLevel}`);
    if (input.action === "PLANT" && !input.seedCode)
      throw new ValidationError("Chọn hạt giống để gieo hàng loạt");

    const steps: [number, BatchFarmResult["action"]][] = [];
    for (const p of [...plots].sort((a, b) => a.plotIndex - b.plotIndex)) {
      if (input.action === "HARVEST" && p.status === "READY")
        steps.push([p.plotIndex, "HARVEST"]);
      if (input.action === "PLANT" && p.status === "EMPTY")
        steps.push([p.plotIndex, "PLANT"]);
      if (input.action === "CARE" && p.status === "GROWING") {
        if (!p.hasWater) steps.push([p.plotIndex, "WATER"]);
        if (p.hasBug) steps.push([p.plotIndex, "CURE_BUG"]);
        if (p.hasWeed) steps.push([p.plotIndex, "WEED"]);
      }
    }

    const results: BatchFarmResult[] = [];
    for (const [plotIndex, action] of steps) {
      try {
        if (action === "HARVEST") {
          const r = await this.harvest.execute(
            { playerId: input.playerId, plotIndex },
            now,
          );
          results.push({
            plotIndex,
            action,
            ok: true,
            itemCode: r.harvestedCrop.code,
            quantity: r.harvestedCrop.quantity,
            ...(r.guildXpBonus ? { guildXpBonus: r.guildXpBonus } : {}),
          });
        } else if (action === "PLANT") {
          await this.plant.execute(
            { playerId: input.playerId, plotIndex, cropKey: input.seedCode! },
            now,
          );
          results.push({ plotIndex, action, ok: true });
        } else {
          await this.care.execute(
            { playerId: input.playerId, plotIndex, action },
            now,
          );
          results.push({ plotIndex, action, ok: true });
        }
      } catch (error) {
        // Ô đã lọc sẵn đủ điều kiện nên lỗi nghiệp vụ ở đây là hết tài nguyên: dừng cả lô.
        // Lỗi hệ thống (DB…) không có status 4xx thì ném tiếp, không lộ ra kết quả.
        const status = (error as { getStatus?: () => number }).getStatus?.();
        if (!(error instanceof ValidationError) && !(status && status < 500))
          throw error;
        const message = error instanceof Error ? error.message : String(error);
        results.push({ plotIndex, action, ok: false, error: message });
        return { results, stopped: message };
      }
    }
    return { results };
  }
}
