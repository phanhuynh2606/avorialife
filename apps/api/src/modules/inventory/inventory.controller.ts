import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  EatItemRequest,
  EatItemRequestSchema,
  MoveItemRequest,
  MoveItemRequestSchema,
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

  @Get()
  public async list(@CurrentUser() user: JwtPayload) {
    return this.inventory.list(user.playerId);
  }

  @Post(ApiRoutes.INVENTORY.UPGRADE)
  public async upgrade(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.inventory.upgradeBag(user.playerId, requireIdempotencyKey(key));
  }

  @Post(ApiRoutes.INVENTORY.MOVE)
  public async move(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(MoveItemRequestSchema)) body: MoveItemRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.inventory.moveItem(
      user.playerId,
      body,
      requireIdempotencyKey(key),
    );
  }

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
