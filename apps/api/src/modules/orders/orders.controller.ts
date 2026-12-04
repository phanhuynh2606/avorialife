import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiRoutes, SlotRequest, SlotRequestSchema } from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";
import { OrdersService } from "./orders.service";

@Controller(ApiRoutes.ORDERS.BASE)
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  public async getBoard(@CurrentUser() user: JwtPayload) {
    return this.orders.getBoard(user.playerId);
  }

  @Post(ApiRoutes.ORDERS.DELIVER)
  public async deliver(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(SlotRequestSchema)) body: SlotRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.orders.deliver(
      user.playerId,
      body.slot,
      requireIdempotencyKey(key),
      undefined,
      body.version,
    );
  }

  @Post(ApiRoutes.ORDERS.REROLL)
  public async reroll(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(SlotRequestSchema)) body: SlotRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.orders.reroll(
      user.playerId,
      body.slot,
      requireIdempotencyKey(key),
      undefined,
      body.version,
    );
  }
}
