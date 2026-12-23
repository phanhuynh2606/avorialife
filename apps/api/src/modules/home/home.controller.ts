import {
  Query,
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  RoomActionSchema,
  type RoomAction,
  GardenCollectionSchema,
  PlaqueRequestSchema,
  type PlaqueRequest,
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

  @Get(ApiRoutes.HOME.ROOM)
  room(@CurrentUser() user: JwtPayload, @Query("owner") owner?: string) {
    return this.decor.room(user.playerId, owner);
  }
  @Post(ApiRoutes.HOME.ROOM)
  changeRoom(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(RoomActionSchema)) body: RoomAction,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.decor.changeRoom(
      user.playerId,
      body,
      requireIdempotencyKey(key),
    );
  }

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

  @Get(ApiRoutes.HOME.GARDEN)
  public async garden(@CurrentUser() user: JwtPayload) {
    return GardenCollectionSchema.parse(
      await this.decor.collection(user.playerId),
    );
  }

  @Post(ApiRoutes.HOME.PLAQUE)
  public engrave(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(PlaqueRequestSchema)) body: PlaqueRequest,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.decor.engrave(user.playerId, body, requireIdempotencyKey(key));
  }

  @Get(ApiRoutes.HOME.DECOR)
  public async listDecor(@CurrentUser() user: JwtPayload): Promise<unknown> {
    return this.decor.list(user.playerId);
  }

  @Post(ApiRoutes.HOME.DECOR_PLACE)
  public async placeDecor(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(DecorPlaceRequestSchema))
    body: DecorPlaceRequest,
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
