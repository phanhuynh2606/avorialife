import {
  Body,
  Controller,
  Get,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiRoutes,
  PetAdoptSchema,
  PetRenameSchema,
  PetWalkSchema,
  type PetAdopt,
  type PetRename,
  type PetWalk,
} from "@avoria/contracts";
import { requireIdempotencyKey } from "../../common/idempotency";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { JwtPayload } from "../auth/strategies/jwt.strategy";
import { PetsService } from "./pets.service";

@Controller()
@UseGuards(JwtAuthGuard)
export class PetsController {
  constructor(private readonly pets: PetsService) {}

  @Get(ApiRoutes.PETS)
  list(@CurrentUser() u: JwtPayload) {
    return this.pets.list(u.playerId);
  }

  @Post(ApiRoutes.PETS)
  adopt(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(PetAdoptSchema)) body: PetAdopt,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.adopt(u.playerId, body, requireIdempotencyKey(key));
  }

  @Post(`${ApiRoutes.PETS}/walk`)
  walk(
    @CurrentUser() u: JwtPayload,
    @Body(new ZodValidationPipe(PetWalkSchema)) body: PetWalk,
  ) {
    return this.pets.walk(u.playerId, body.petId);
  }

  @Post(`${ApiRoutes.PETS}/:id/rename`)
  rename(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(PetRenameSchema)) body: PetRename,
  ) {
    return this.pets.rename(u.playerId, id, body.name);
  }

  @Post(`${ApiRoutes.PETS}/:id/pet`)
  pet(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.pet(u.playerId, id, requireIdempotencyKey(key));
  }

  @Post(`${ApiRoutes.PETS}/:id/feed`)
  feed(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.feed(u.playerId, id, requireIdempotencyKey(key));
  }

  @Post(`${ApiRoutes.PETS}/:id/upgrade`)
  upgrade(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.upgrade(u.playerId, id, requireIdempotencyKey(key));
  }

  @Get(ApiRoutes.SOCIAL.DOG)
  dog(@CurrentUser() u: JwtPayload) {
    return this.pets.dog(u.playerId);
  }

  @Post(`${ApiRoutes.SOCIAL.DOG}/:action`)
  async dogAction(
    @CurrentUser() u: JwtPayload,
    @Param("action") action: string,
    @Headers("idempotency-key") key?: string,
  ) {
    if (action !== "buy" && action !== "feed" && action !== "upgrade") {
      throw new NotFoundException("Không có thao tác chó canh này");
    }
    const { tier, fedUntil, createdAt } = await this.pets.dogAction(
      u.playerId,
      action,
      requireIdempotencyKey(key),
    );
    return { playerId: u.playerId, tier, fedUntil, createdAt };
  }
}
