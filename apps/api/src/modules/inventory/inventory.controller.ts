import { Body, Controller, Headers, Post, UseGuards } from "@nestjs/common";
import {
  ApiRoutes,
  EatItemRequest,
  EatItemRequestSchema,
} from "@avoria/contracts";
import { InventoryService } from "./inventory.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";

@Controller(ApiRoutes.INVENTORY.BASE)
@UseGuards(JwtAuthGuard)
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Post(ApiRoutes.INVENTORY.EAT)
  public async eat(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(EatItemRequestSchema)) body: EatItemRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.inventory.eatItem(
      user.playerId,
      body.itemCode,
      requireIdempotencyKey(key),
    );
  }
}
