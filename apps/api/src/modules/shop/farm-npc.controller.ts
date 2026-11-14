import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  BuyFeedRequestSchema,
  ShopBuyRequestSchema,
  ShopSellRequestSchema,
  type BuyFeedRequest,
  type ShopBuyRequest,
  type ShopSellRequest,
} from "@avoria/contracts";
import { FARM_NPCS } from "@avoria/game-config";
import { requireIdempotencyKey } from "../../common/idempotency";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { type JwtPayload } from "../auth/strategies/jwt.strategy";
import { LivestockService } from "../livestock/livestock.service";
import { ShopService } from "./shop.service";

@Controller(ApiRoutes.FARM_NPCS.BASE)
@UseGuards(JwtAuthGuard)
export class FarmNpcController {
  constructor(
    private readonly shop: ShopService,
    private readonly livestock: LivestockService,
  ) {}

  @Get(ApiRoutes.FARM_NPCS.ITEMS)
  async items(@CurrentUser() user: JwtPayload) {
    return {
      npcs: FARM_NPCS,
      items: await this.shop.getFarmNpcItems(user.playerId),
      feed: await this.livestock.getFeedOffers(),
    };
  }

  @Post(ApiRoutes.FARM_NPCS.BUY)
  async buy(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShopBuyRequestSchema)) body: ShopBuyRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    const idempotencyKey = requireIdempotencyKey(key);
    if (
      !(await this.shop.getFarmNpcItems(user.playerId)).some(
        (item) => item.id === body.offerId,
      )
    )
      throw new BadRequestException("Món này không bán tại vườn");
    return this.shop.buyItem(user.playerId, body, idempotencyKey);
  }

  @Post(ApiRoutes.FARM_NPCS.FEED_BUY)
  async buyFeed(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(BuyFeedRequestSchema)) body: BuyFeedRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.livestock.buyFeed(
      user.playerId,
      body.type,
      body.bags,
      requireIdempotencyKey(key),
    );
  }

  @Post(ApiRoutes.FARM_NPCS.SELL)
  async sell(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShopSellRequestSchema)) body: ShopSellRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.shop.sellItem(
      user.playerId,
      body,
      requireIdempotencyKey(key),
      true,
    );
  }
}
