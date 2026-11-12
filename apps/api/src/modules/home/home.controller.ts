import { Controller, Get, Headers, Post, UseGuards } from "@nestjs/common";
import { ApiRoutes } from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { requireIdempotencyKey } from "../../common/idempotency";
import { HomeService } from "./home.service";

@Controller(ApiRoutes.HOME.BASE)
@UseGuards(JwtAuthGuard)
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get(ApiRoutes.HOME.HOUSE)
  public async getHouse(@CurrentUser() user: JwtPayload) {
    return this.home.getHouse(user.playerId);
  }

  @Post(ApiRoutes.HOME.HOUSE_UPGRADE)
  public async upgradeHouse(
    @CurrentUser() user: JwtPayload,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.home.upgradeHouse(user.playerId, requireIdempotencyKey(key));
  }
}
