import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
} from "@nestjs/common";
import {
  PlantCropRequest,
  PlantCropRequestSchema,
  CarePlotRequest,
  CarePlotRequestSchema,
  HarvestCropRequest,
  HarvestCropRequestSchema,
} from "@avoria/contracts";
import { CropCareAction } from "@avoria/domain";
import { FarmingService } from "./farming.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";

@Controller("v1/farming")
@UseGuards(JwtAuthGuard)
export class FarmingController {
  constructor(private readonly farmingService: FarmingService) {}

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
    // Chuẩn hóa tên hành động chăm sóc
    let normalizedAction: CropCareAction = "WATER";
    if (body.action === "CURE_BUG" || body.action === "CATCH_BUG") {
      normalizedAction = "CURE_BUG";
    } else if (body.action === "WEED" || body.action === "PULL_WEED") {
      normalizedAction = "WEED";
    }

    const result = await this.farmingService.carePlot(
      user.playerId,
      body.plotIndex,
      normalizedAction,
    );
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
    return {
      success: true,
      data: result,
    };
  }
}
