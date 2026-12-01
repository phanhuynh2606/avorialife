import type { BatchFarmRequest } from "@avoria/contracts";
import type { ConfigReader } from "@avoria/game-config";
import { ValidationError } from "@avoria/shared";
import {
  CarePlotUseCase,
  GetHomePlotsUseCase,
  HarvestCropUseCase,
  PlantCropUseCase,
} from "../farming";
import type { CropCareAction, FarmingRepository } from "../farming";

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
      throw new ValidationError(
        `Thao tác hàng loạt mở ở Cấp ${batchUnlockLevel}`,
      );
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
