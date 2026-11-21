import { Body, Controller, Get, Headers, Post, UseGuards } from "@nestjs/common";
import {
  ApiRoutes,
  DecorPlaceRequestSchema,
  DecorRemoveRequestSchema,
  type DecorPlaceRequest,
} from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { DecorService } from "./decor.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { requireIdempotencyKey } from "../../common/idempotency";
import { HomeService } from "./home.service";

@Controller(ApiRoutes.HOME.BASE)
@UseGuards(JwtAuthGuard)
export class HomeController {
  constructor(
    private readonly home: HomeService,
    private readonly decor: DecorService,
  ) {}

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

  @Get(ApiRoutes.HOME.DECOR)
  public async listDecor(@CurrentUser() user: JwtPayload): Promise<unknown> {
    return this.decor.list(user.playerId);
  }

  @Post(ApiRoutes.HOME.DECOR_PLACE)
  public async placeDecor(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(DecorPlaceRequestSchema)) body: DecorPlaceRequest,
  ): Promise<unknown> {
    return this.decor.place(user.playerId, body);
  }

  @Post(ApiRoutes.HOME.DECOR_REMOVE)
  public async removeDecor(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(DecorRemoveRequestSchema)) body: { id: string },
  ): Promise<unknown> {
    return this.decor.remove(user.playerId, body.id);
  }
}
