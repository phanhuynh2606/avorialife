import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  BarnRequest,
  BarnRequestSchema,
  BuyAnimalRequest,
  BuyAnimalRequestSchema,
  BuyFeedRequest,
  BuyFeedRequestSchema,
  CollectBarnRequest,
  CollectBarnRequestSchema,
  FillTroughRequest,
  FillTroughRequestSchema,
  ApiRoutes,
} from "@avoria/contracts";
import { LivestockService } from "./livestock.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";

@Controller(ApiRoutes.LIVESTOCK.BASE)
@UseGuards(JwtAuthGuard)
export class LivestockController {
  constructor(private readonly livestock: LivestockService) {}

  // Danh sách chuồng kèm máng ăn, vật nuôi và thời điểm xong chu kỳ
  @Get(ApiRoutes.LIVESTOCK.BARNS)
  public async barns(@CurrentUser() user: JwtPayload) {
    return await this.livestock.getBarns(user.playerId);
  }

  @Post(ApiRoutes.LIVESTOCK.BUILD)
  public async build(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(BarnRequestSchema)) body: BarnRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return await this.livestock.build(
      user.playerId,
      body.type,
      requireIdempotencyKey(key),
    );
  }

  @Post(ApiRoutes.LIVESTOCK.UPGRADE)
  public async upgrade(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(BarnRequestSchema)) body: BarnRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return await this.livestock.upgrade(
      user.playerId,
      body.type,
      requireIdempotencyKey(key),
    );
  }

  @Post(ApiRoutes.LIVESTOCK.ANIMALS_BUY)
  public async buyAnimal(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(BuyAnimalRequestSchema)) body: BuyAnimalRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return await this.livestock.buyAnimal(
      user.playerId,
      body.species,
      requireIdempotencyKey(key),
    );
  }

  @Post(ApiRoutes.LIVESTOCK.FEED_BUY)
  public async buyFeed(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(BuyFeedRequestSchema)) body: BuyFeedRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return await this.livestock.buyFeed(
      user.playerId,
      body.type,
      body.bags,
      requireIdempotencyKey(key),
    );
  }

  @Post(ApiRoutes.LIVESTOCK.FILL)
  public async fill(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(FillTroughRequestSchema))
    body: FillTroughRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return await this.livestock.fill(
      user.playerId,
      body.type,
      body.useCrops,
      requireIdempotencyKey(key),
    );
  }

  @Post(ApiRoutes.LIVESTOCK.COLLECT)
  public async collect(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(CollectBarnRequestSchema))
    body: CollectBarnRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return await this.livestock.collect(
      user.playerId,
      body.type,
      body.mode,
      requireIdempotencyKey(key),
    );
  }

  @Post(ApiRoutes.LIVESTOCK.BUTCHER)
  public async butcher(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(BarnRequestSchema)) body: BarnRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.livestock.butcher(user.playerId, body.type, requireIdempotencyKey(key));
  }
}
