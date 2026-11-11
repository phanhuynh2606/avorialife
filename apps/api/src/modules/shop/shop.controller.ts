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
} from "@avoria/contracts";
import { ShopService } from "./shop.service";
import { QuestService } from "../quest/quest.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";

@Controller("v1/shop")
@UseGuards(JwtAuthGuard)
export class ShopController {
  constructor(
    private readonly shopService: ShopService,
    private readonly questService: QuestService,
  ) {}

  // Lấy danh sách hạt giống và vật phẩm bày bán
  @Get("items")
  public async getAvailableItems() {
    const items = await this.shopService.getAvailableItems();
    return {
      success: true,
      data: items,
    };
  }

  // Mua hạt giống/vật phẩm bằng Xu hoặc Lượng
  @Post("buy")
  public async buyItem(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShopBuyRequestSchema))
    body: ShopBuyRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    const result = await this.shopService.buyItem(
      user.playerId,
      body,
      idempotencyKey,
    );
    return {
      success: true,
      data: result,
      idempotencyKey: idempotencyKey || null,
    };
  }

  // Bán nông sản trong túi đồ lấy Xu
  @Post("sell")
  public async sellItem(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShopSellRequestSchema))
    body: ShopSellRequest,
  ) {
    const result = await this.shopService.sellItem(user.playerId, body);
    await this.questService.track(user.playerId, "sell", body.quantity);
    return {
      success: true,
      data: result,
    };
  }

  // Mua và ăn ngay đồ ăn Tiệm tiện lợi (tối đa 3 bữa/ngày)
  @Post("eat")
  public async eatMeal(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShopEatRequestSchema))
    body: ShopEatRequest,
  ) {
    const result = await this.shopService.eatMeal(user.playerId, body);
    await this.questService.track(user.playerId, "eat");
    return {
      success: true,
      data: result,
    };
  }
}
