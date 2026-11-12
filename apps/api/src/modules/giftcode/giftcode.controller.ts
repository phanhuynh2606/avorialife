import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import {
  ApiRoutes,
  GiftcodeRedeemRequest,
  GiftcodeRedeemRequestSchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { GiftcodeService } from "./giftcode.service";

@Controller(ApiRoutes.GIFTCODES.BASE)
@UseGuards(JwtAuthGuard)
export class GiftcodeController {
  constructor(private readonly giftcodes: GiftcodeService) {}

  // Đổi mã quà tặng; mỗi tài khoản 1 lần/mã, quà gửi vào Hộp thư
  @Post(ApiRoutes.GIFTCODES.REDEEM)
  public async redeem(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(GiftcodeRedeemRequestSchema))
    body: GiftcodeRedeemRequest,
  ) {
    return this.giftcodes.redeem(user.playerId, body.code);
  }
}
