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
  FertilizePlotRequest,
  FertilizePlotRequestSchema,
  ApiRoutes,
} from "@avoria/contracts";
import {
  PlantCropUseCase,
  CarePlotUseCase,
  HarvestCropUseCase,
  GetHomePlotsUseCase,
  ClearPlotUseCase,
  ExpandPlotUseCase,
  FertilizePlotUseCase,
} from "@avoria/domain";
import { QuestEvents } from "@avoria/game-config";
import { PrismaFarmingRepository } from "./repositories/prisma-farming.repository";
import { QuestService } from "../quest/quest.service";
import { recordCollection } from "../retention/retention.service";
import { PrismaClient } from "@avoria/database";
import { GameConfigService } from "../game-config/game-config.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";

// Controller gọi thẳng use case của packages/domain; lỗi DomainError do DomainExceptionFilter đổi sang HTTP
@Controller(ApiRoutes.FARMING.BASE)
@UseGuards(JwtAuthGuard)
export class FarmingController {
  private readonly getPlots: GetHomePlotsUseCase;
  private readonly plant: PlantCropUseCase;
  private readonly care: CarePlotUseCase;
  private readonly harvest: HarvestCropUseCase;
  private readonly clear: ClearPlotUseCase;
  private readonly expand: ExpandPlotUseCase;
  private readonly fertilize: FertilizePlotUseCase;

  constructor(
    repo: PrismaFarmingRepository,
    private readonly questService: QuestService,
    config: GameConfigService,
    private readonly prisma: PrismaClient,
  ) {
    this.getPlots = new GetHomePlotsUseCase(repo, config);
    this.plant = new PlantCropUseCase(repo, config);
    this.care = new CarePlotUseCase(repo, config);
    this.harvest = new HarvestCropUseCase(repo, config);
    this.clear = new ClearPlotUseCase(repo, config);
    this.expand = new ExpandPlotUseCase(repo);
    this.fertilize = new FertilizePlotUseCase(repo, config);
  }

  // Danh sách ô đất kèm trạng thái tính theo server timestamp
  @Get(ApiRoutes.FARMING.PLOTS)
  public async getMyPlots(@CurrentUser() user: JwtPayload) {
    return this.getPlots.execute(user.playerId);
  }

  // Gieo hạt giống lên ô đất trống
  @Post(ApiRoutes.FARMING.PLANT)
  public async plantCrop(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(PlantCropRequestSchema))
    body: PlantCropRequest,
  ) {
    const result = await this.plant.execute({
      playerId: user.playerId,
      plotIndex: body.plotIndex,
      cropKey: body.seedItemCode,
    });
    await this.questService.track(user.playerId, QuestEvents.PLANT);
    return result;
  }

  // Chăm sóc cây trồng (tưới nước, bắt sâu, làm cỏ)
  @Post(ApiRoutes.FARMING.CARE)
  public async carePlot(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(CarePlotRequestSchema))
    body: CarePlotRequest,
  ) {
    const result = await this.care.execute({
      playerId: user.playerId,
      plotIndex: body.plotIndex,
      action: body.action,
    });
    await this.questService.track(user.playerId, QuestEvents.CARE);
    return result;
  }

  // Thu hoạch nông sản khi cây đã đến thời điểm chín
  @Post(ApiRoutes.FARMING.HARVEST)
  public async harvestCrop(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(HarvestCropRequestSchema))
    body: HarvestCropRequest,
  ) {
    const result = await this.harvest.execute({
      playerId: user.playerId,
      plotIndex: body.plotIndex,
    });
    await recordCollection(
      this.prisma,
      user.playerId,
      result.harvestedCrop.code,
      result.harvestedCrop.quantity,
    );
    await this.questService.track(
      user.playerId,
      QuestEvents.HARVEST,
      1,
      result.harvestedCrop.code,
    );
    return result;
  }

  // Cuốc dọn cây bị héo úa (WITHERED) để đưa ô đất về trạng thái trống
  @Post(ApiRoutes.FARMING.CLEAR)
  public async clearPlot(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ClearPlotRequestSchema))
    body: ClearPlotRequest,
  ) {
    return this.clear.execute({
      playerId: user.playerId,
      plotIndex: body.plotIndex,
    });
  }

  // Bón phân cho ô đang lớn: 1 lần/vụ, lấy 1 bao phân trong túi
  @Post(ApiRoutes.FARMING.FERTILIZE)
  public async fertilizePlot(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(FertilizePlotRequestSchema))
    body: FertilizePlotRequest,
  ) {
    const result = await this.fertilize.execute({
      playerId: user.playerId,
      plotIndex: body.plotIndex,
      fertilizerCode: body.fertilizerCode,
    });
    await this.questService.track(user.playerId, QuestEvents.FERTILIZE);
    return result;
  }

  // Khai hoang ô đất mới: kiểm tra trần ô theo Level, chi phí theo calculatePlotUnlockCost
  @Post(ApiRoutes.FARMING.EXPAND)
  public async expandPlot(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ExpandPlotRequestSchema))
    body: ExpandPlotRequest,
  ) {
    const result = await this.expand.execute({
      playerId: user.playerId,
      plotIndex: body.plotIndex,
    });
    await this.questService.track(user.playerId, QuestEvents.EXPAND);
    return result;
  }
}
