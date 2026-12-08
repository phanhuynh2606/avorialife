import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  ShipperParcelIdSchema,
  ShipperParcelPlaceSchema,
  ShipperParcelRequestSchema,
  type ShipperParcelPlace,
  type ShipperParcelRequest,
} from "@avoria/contracts";
import { requireIdempotencyKey } from "../../common/idempotency";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ShipperParcelService } from "./shipper-parcel.service";

@Controller(ApiRoutes.SHIPPER.BASE)
@UseGuards(JwtAuthGuard)
export class ShipperParcelController {
  constructor(private readonly parcels: ShipperParcelService) {}

  @Get(ApiRoutes.SHIPPER.PARCELS)
  board(@CurrentUser() user: JwtPayload) {
    return this.parcels.board(user.playerId);
  }

  @Post(ApiRoutes.SHIPPER.PARCEL_QUOTE)
  quote(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShipperParcelRequestSchema))
    body: ShipperParcelRequest,
  ) {
    return this.parcels.quote(user.playerId, body);
  }

  @Post(ApiRoutes.SHIPPER.PARCELS)
  place(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShipperParcelPlaceSchema))
    body: ShipperParcelPlace,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.parcels.place(user.playerId, body, requireIdempotencyKey(key));
  }

  @Post(ApiRoutes.SHIPPER.PARCEL_CANCEL)
  cancel(
    @CurrentUser() user: JwtPayload,
    @Param("id", new ZodValidationPipe(ShipperParcelIdSchema)) id: string,
  ) {
    return this.parcels.cancel(user.playerId, id);
  }
}
