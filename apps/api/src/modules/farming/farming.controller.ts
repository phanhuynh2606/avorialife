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
  ApiRoutes,
} from "@avoria/contracts";
import { FarmingService } from "./farming.service";
import { QuestEvents } from "@avoria/game-config";
import { QuestService } from "../quest/quest.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";

@Controller(ApiRoutes.FARMING.BASE)
@UseGuards(JwtAuthGuard)
export class FarmingController {
  constructor(
    private readonly farmingService: FarmingService,
    private readonly questService: QuestService,
  ) {}

  // Lấy danh sách ô đất của người chơi kèm trạng thái tính theo server timestamp
  @Get(ApiRoutes.FARMING.PLOTS)
  public async getMyPlots(@CurrentUser() user: JwtPayload) {
    const result = await this.farmingService.getPlots(user.playerId);
    return {
      success: true,
      data: result,
    };
  }

  // Gieo hạt giống lên ô đất trống
  @Post(ApiRoutes.FARMING.PLANT)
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
    await this.questService.track(user.playerId, QuestEvents.PLANT);
    return {
      success: true,
      data: result,
    };
  }

  // Chăm sóc cây trồng (tưới nước, bắt sâu, làm cỏ)
  @Post(ApiRoutes.FARMING.CARE)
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
    await this.questService.track(user.playerId, QuestEvents.CARE);
    return {
      success: true,
      data: result,
    };
  }

  // Thu hoạch nông sản khi cây đã đến thời điểm chín
  @Post(ApiRoutes.FARMING.HARVEST)
  public async harvestCrop(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(HarvestCropRequestSchema))
    body: HarvestCropRequest,
  ) {
    const result = await this.farmingService.harvestCrop(
      user.playerId,
      body.plotIndex,
    );
    await this.questService.track(user.playerId, QuestEvents.HARVEST);
    return {
      success: true,
      data: result,
    };
  }

  // Cuốc dọn cây bị héo úa (WITHERED) để đưa ô đất về trạng thái trống
  @Post(ApiRoutes.FARMING.CLEAR)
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

  // Khai hoang ô đất mới: kiểm tra trần ô theo Level, chi phí theo calculatePlotUnlockCost
  @Post(ApiRoutes.FARMING.EXPAND)
  public async expandPlot(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ExpandPlotRequestSchema))
    body: ExpandPlotRequest,
  ) {
    const result = await this.farmingService.expandPlot(
      user.playerId,
      body.plotIndex,
    );
    await this.questService.track(user.playerId, QuestEvents.EXPAND);
    return {
      success: true,
      data: result,
    };
  }
}
