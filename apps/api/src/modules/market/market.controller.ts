import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  MarketBuy,
  MarketBuySchema,
  MarketList,
  MarketListSchema,
  MarketNpcBuy,
  MarketNpcBuySchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";
import { MarketService } from "./market.service";

// Chợ Trời (PD-14): treo bán / mua / hủy quầy, Quầy Bác Ba. Thao tác động tới Xu hoặc túi cần Idempotency-Key
@Controller(ApiRoutes.MARKET.BASE)
@UseGuards(JwtAuthGuard)
export class MarketController {
  constructor(private readonly market: MarketService) {}

  @Get()
  public async browse(
    @CurrentUser() u: JwtPayload,
    @Query("itemCode") itemCode?: string,
  ): Promise<unknown> {
    return this.market.browse(u.playerId, itemCode);
  }

  @Get(ApiRoutes.MARKET.MINE)
  public async mine(@CurrentUser() u: JwtPayload): Promise<unknown> {
    return this.market.mine(u.playerId);
  }

  @Post(ApiRoutes.MARKET.LISTINGS)
  public async list(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(MarketListSchema)) b: MarketList,
    @Headers("idempotency-key") key?: string,
  ): Promise<unknown> {
    return this.market.list(u.playerId, b, requireIdempotencyKey(key));
  }

  @Post(`${ApiRoutes.MARKET.LISTINGS}/:id/buy`)
  public async buy(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(MarketBuySchema)) b: MarketBuy,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.market.buy(
      u.playerId,
      id,
      b.quantity,
      requireIdempotencyKey(key),
    );
  }

  @Post(`${ApiRoutes.MARKET.LISTINGS}/:id/cancel`)
  public async cancel(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.market.cancel(u.playerId, id);
  }

  @Get(ApiRoutes.MARKET.NPC)
  public async npc(@CurrentUser() u: JwtPayload) {
    return this.market.npcStall(u.playerId);
  }

  @Post(`${ApiRoutes.MARKET.NPC}/buy`)
  public async npcBuy(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(MarketNpcBuySchema)) b: MarketNpcBuy,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.market.npcBuy(
      u.playerId,
      b.itemCode,
      b.quantity,
      requireIdempotencyKey(key),
    );
  }
}
