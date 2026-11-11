import { Controller, Get, Post, Body, UseGuards } from "@nestjs/common";
import {
  PlantCropRequest,
  PlantCropRequestSchema,
  CarePlotRequest,
  CarePlotRequestSchema,
  HarvestCropRequest,
  HarvestCropRequestSchema,
  ClearPlotRequest,
  ClearPlotRequestSchema,
  ExpandPlotRequest,
  ExpandPlotRequestSchema,
} from "@avoria/contracts";
import { FarmingService } from "./farming.service";
import { QuestService } from "../quest/quest.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";

@Controller("v1/farming")
@UseGuards(JwtAuthGuard)
export class FarmingController {
  constructor(
    private readonly farmingService: FarmingService,
    private readonly questService: QuestService,
  ) {}

  // Lấy danh sách ô đất của người chơi kèm trạng thái tính theo server timestamp
  @Get("plots")
  public async getMyPlots(@CurrentUser() user: JwtPayload) {
    const result = await this.farmingService.getPlots(user.playerId);
    return {
      success: true,
      data: result,
    };
  }

  // Gieo hạt giống lên ô đất trống
  @Post("plant")
  public async plantCrop(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(PlantCropRequestSchema))
    body: PlantCropRequest,
  ) {
    const result = await this.farmingService.plantCrop(
      user.playerId,
      body.plotIndex,
      body.seedItemCode,
    );
    await this.questService.track(user.playerId, "plant");
    return {
      success: true,
      data: result,
    };
  }

  // Chăm sóc cây trồng (tưới nước, bắt sâu, làm cỏ)
  @Post("care")
  public async carePlot(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(CarePlotRequestSchema))
    body: CarePlotRequest,
  ) {
    const result = await this.farmingService.carePlot(
      user.playerId,
      body.plotIndex,
      body.action,
    );
    await this.questService.track(user.playerId, "care");
    return {
      success: true,
      data: result,
    };
  }

  // Thu hoạch nông sản khi cây đã đến thời điểm chín
  @Post("harvest")
  public async harvestCrop(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(HarvestCropRequestSchema))
    body: HarvestCropRequest,
  ) {
    const result = await this.farmingService.harvestCrop(
      user.playerId,
      body.plotIndex,
    );
    await this.questService.track(user.playerId, "harvest");
    return {
      success: true,
      data: result,
    };
  }

  // Cuốc dọn cây bị héo úa (WITHERED) để đưa ô đất về trạng thái trống
  @Post("clear")
  public async clearPlot(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ClearPlotRequestSchema))
    body: ClearPlotRequest,
  ) {
    const result = await this.farmingService.clearPlot(
      user.playerId,
      body.plotIndex,
    );
    return {
      success: true,
      data: result,
    };
  }

  // Khai hoang ô đất mới: Kiểm tra trần Level, trừ Xu (plotIndex * 25) và 5 thể lực
  @Post("expand")
  public async expandPlot(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ExpandPlotRequestSchema))
    body: ExpandPlotRequest,
  ) {
    const result = await this.farmingService.expandPlot(
      user.playerId,
      body.plotIndex,
    );
    await this.questService.track(user.playerId, "expand");
    return {
      success: true,
      data: result,
    };
  }
}
