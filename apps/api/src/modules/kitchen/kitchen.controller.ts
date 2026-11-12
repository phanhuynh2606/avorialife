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
  CookRequest,
  CookRequestSchema,
  StoveRequest,
  StoveRequestSchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";
import { KitchenService } from "./kitchen.service";

@Controller(ApiRoutes.KITCHEN.BASE)
@UseGuards(JwtAuthGuard)
export class KitchenController {
  constructor(private readonly kitchen: KitchenService) {}

  @Get()
  public async getKitchen(@CurrentUser() user: JwtPayload) {
    return this.kitchen.getKitchen(user.playerId);
  }

  @Post(ApiRoutes.KITCHEN.COOK)
  public async cook(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(CookRequestSchema)) body: CookRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.kitchen.cook(
      user.playerId,
      body.recipeCode,
      requireIdempotencyKey(key),
    );
  }

  @Post(ApiRoutes.KITCHEN.COLLECT)
  public async collect(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(StoveRequestSchema)) body: StoveRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.kitchen.collect(
      user.playerId,
      body.stove,
      requireIdempotencyKey(key),
    );
  }

  @Post(ApiRoutes.KITCHEN.CANCEL)
  public async cancel(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(StoveRequestSchema)) body: StoveRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.kitchen.cancel(
      user.playerId,
      body.stove,
      requireIdempotencyKey(key),
    );
  }
}
