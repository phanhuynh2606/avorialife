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
  ShipperActionSchema,
  ShipperCommandSchema,
  ShipperProfileOpSchema,
  ShipperRankUpSchema,
  ShipperShiftCommandSchema,
  type ShipperProfileOp,
  type ShipperRankUp,
  type ShipperAction,
  type ShipperCommand,
} from "@avoria/contracts";
import { requireIdempotencyKey } from "../../common/idempotency";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ShipperService } from "./shipper.service";

@Controller(ApiRoutes.SHIPPER.BASE)
@UseGuards(JwtAuthGuard)
export class ShipperController {
  constructor(private readonly shipper: ShipperService) {}

  @Get()
  getBoard(@CurrentUser() user: JwtPayload) {
    return this.shipper.getBoard(user.playerId);
  }

  @Get(ApiRoutes.SHIPPER.LEADERBOARD)
  leaderboard() {
    return this.shipper.leaderboard();
  }

  // Khai báo trước route :action để "profile/..." không bị bắt nhầm
  @Post(ApiRoutes.SHIPPER.PROFILE)
  profile(
    @CurrentUser() user: JwtPayload,
    @Param("op", new ZodValidationPipe(ShipperProfileOpSchema))
    op: ShipperProfileOp,
    // Chỉ thao tác "rank" cần vehicleClass; các thao tác khác gửi body rỗng
    @Body(new ZodValidationPipe(ShipperRankUpSchema.partial().default({})))
    body: Partial<ShipperRankUp>,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.shipper.profileOp(
      user.playerId,
      op,
      requireIdempotencyKey(key),
      body.vehicleClass,
    );
  }

  @Post(ApiRoutes.SHIPPER.SHIFT)
  shift(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ShipperShiftCommandSchema)) body: { receiving: boolean },
    @Headers("idempotency-key") key?: string,
  ) {
    return this.shipper.setShift(user.playerId, body.receiving, requireIdempotencyKey(key));
  }

  @Post(ApiRoutes.SHIPPER.ACTION)
  command(
    @CurrentUser() user: JwtPayload,
    @Param("action", new ZodValidationPipe(ShipperActionSchema))
    action: ShipperAction,
    @Body(new ZodValidationPipe(ShipperCommandSchema)) body: ShipperCommand,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.shipper.command(
      user.playerId,
      action,
      body.orderId,
      requireIdempotencyKey(key),
      undefined,
      body.handoff,
      body.incident,
      body.arrival,
    );
  }
}
