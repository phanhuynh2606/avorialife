import { Body, Controller, Headers, Post, UseGuards } from "@nestjs/common";
import {
  ApiRoutes,
  CityRestStartRequest,
  CityRestStartRequestSchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { requireIdempotencyKey } from "../../common/idempotency";
import { CityService } from "./city.service";

@Controller(ApiRoutes.CITY.BASE)
@UseGuards(JwtAuthGuard)
export class CityController {
  constructor(private readonly city: CityService) {}

  @Post(ApiRoutes.CITY.REST_START)
  public async startRest(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(CityRestStartRequestSchema))
    body: CityRestStartRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.city.startRest(
      user.playerId,
      body.poiCode,
      requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post(ApiRoutes.CITY.BICYCLE_BUY)
  public async buyBicycle(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.city.buyBicycle(
      user.playerId,
      requireIdempotencyKey(idempotencyKey),
    );
  }
}
