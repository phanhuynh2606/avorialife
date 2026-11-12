import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Headers,
} from "@nestjs/common";
import {
  ShopBuyRequest,
  ShopBuyRequestSchema,
  ShopSellRequest,
  ShopSellRequestSchema,
  ShopEatRequest,
  ShopEatRequestSchema,
  ApiRoutes,
} from "@avoria/contracts";
import { ShopService } from "./shop.service";
import { QuestEvents } from "@avoria/game-config";
import { QuestService } from "../quest/quest.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";

@Controller(ApiRoutes.SHOP.BASE)
@UseGuards(JwtAuthGuard)
export class ShopController {
  constructor(
    private readonly shopService: ShopService,
    private readonly questService: QuestService,
  ) {}

  // Lấy danh sách hạt giống và vật phẩm bày bán
  @Get(ApiRoutes.SHOP.ITEMS)
  public async getAvailableItems() {
    const items = await this.shopService.getAvailableItems();
    return items;
  }

  // Mua hạt giống/vật phẩm bằng Xu hoặc Lượng
  @Post(ApiRoutes.SHOP.BUY)
  public async buyItem(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShopBuyRequestSchema))
    body: ShopBuyRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return await this.shopService.buyItem(
      user.playerId,
      body,
      requireIdempotencyKey(idempotencyKey),
    );
  }

  // Bán nông sản trong túi đồ lấy Xu
  @Post(ApiRoutes.SHOP.SELL)
  public async sellItem(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShopSellRequestSchema))
    body: ShopSellRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return await this.shopService.sellItem(
      user.playerId,
      body,
      requireIdempotencyKey(idempotencyKey),
    );
    await this.questService.track(
      user.playerId,
      QuestEvents.SELL,
      body.quantity,
    );
  }

  // Mua và ăn ngay đồ ăn Tiệm tiện lợi (giới hạn shop.mealsDailyLimit bữa/ngày, config)
  @Post(ApiRoutes.SHOP.EAT)
  public async eatMeal(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShopEatRequestSchema))
    body: ShopEatRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return await this.shopService.eatMeal(
      user.playerId,
      body,
      requireIdempotencyKey(idempotencyKey),
    );
    await this.questService.track(user.playerId, QuestEvents.EAT);
  }
}
