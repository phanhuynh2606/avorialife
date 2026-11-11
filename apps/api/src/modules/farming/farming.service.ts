import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import {
  PlantCropUseCase,
  CarePlotUseCase,
  HarvestCropUseCase,
  GetHomePlotsUseCase,
  ClearPlotUseCase,
  ExpandPlotUseCase,
  CropCareAction,
} from "@avoria/domain";
import { DomainError, NotFoundError, ValidationError } from "@avoria/shared";
import { PrismaFarmingRepository } from "./repositories/prisma-farming.repository";

@Injectable()
export class FarmingService {
  private readonly plantCropUseCase: PlantCropUseCase;
  private readonly carePlotUseCase: CarePlotUseCase;
  private readonly harvestCropUseCase: HarvestCropUseCase;
  private readonly getHomePlotsUseCase: GetHomePlotsUseCase;
  private readonly clearPlotUseCase: ClearPlotUseCase;
  private readonly expandPlotUseCase: ExpandPlotUseCase;

  constructor(private readonly repo: PrismaFarmingRepository) {
    this.plantCropUseCase = new PlantCropUseCase(this.repo);
    this.carePlotUseCase = new CarePlotUseCase(this.repo);
    this.harvestCropUseCase = new HarvestCropUseCase(this.repo);
    this.getHomePlotsUseCase = new GetHomePlotsUseCase(this.repo);
    this.clearPlotUseCase = new ClearPlotUseCase(this.repo);
    this.expandPlotUseCase = new ExpandPlotUseCase(this.repo);
  }

  // Lấy danh sách ô đất kèm trạng thái thực tế tính theo timestamp
  async getPlots(playerId: string) {
    try {
      return await this.getHomePlotsUseCase.execute(playerId);
    } catch (error) {
      this.handleDomainError(error);
    }
  }

  // Gieo hạt giống lên ô đất trống
  async plantCrop(playerId: string, plotIndex: number, cropKey: string) {
    try {
      return await this.plantCropUseCase.execute({
        playerId,
        plotIndex,
        cropKey,
      });
    } catch (error) {
      this.handleDomainError(error);
    }
  }

  // Chăm sóc ô đất (tưới nước, bắt sâu, nhổ cỏ)
  async carePlot(playerId: string, plotIndex: number, action: CropCareAction) {
    try {
      return await this.carePlotUseCase.execute({
        playerId,
        plotIndex,
        action,
      });
    } catch (error) {
      this.handleDomainError(error);
    }
  }

  // Thu hoạch nông sản khi đã đến hạn chín
  async harvestCrop(playerId: string, plotIndex: number) {
    try {
      return await this.harvestCropUseCase.execute({ playerId, plotIndex });
    } catch (error) {
      this.handleDomainError(error);
    }
  }

  // Cuốc dọn cây héo úa để giải phóng ô đất về trạng thái trống
  async clearPlot(playerId: string, plotIndex: number) {
    try {
      return await this.clearPlotUseCase.execute({ playerId, plotIndex });
    } catch (error) {
      this.handleDomainError(error);
    }
  }

  // Khai hoang ô đất mới theo mốc Level và trả phí Xu + Thể lực
  async expandPlot(playerId: string, plotIndex: number) {
    try {
      const result = await this.expandPlotUseCase.execute({
        playerId,
        plotIndex,
      });
      return {
        ...result,
        remainingGold: result.remainingGold.toString(),
      };
    } catch (error) {
      this.handleDomainError(error);
    }
  }

  private handleDomainError(error: unknown): never {
    if (error instanceof NotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (error instanceof ValidationError || error instanceof DomainError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}
