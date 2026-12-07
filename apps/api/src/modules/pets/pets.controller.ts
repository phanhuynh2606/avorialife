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
  PetBuyAccessorySchema,
  PetEquipAccessorySchema,
  PetFeedSchema,
  PetRenameSchema,
  PetTrickSchema,
  PetWalkSchema,
  type PetAdopt,
  type PetFeed,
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
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.rename(u.playerId, id, body.name, requireIdempotencyKey(key));
  }

  // Khai báo trước các route :id để "rename-ticket" không bị ParseUUIDPipe bắt
  @Post(`${ApiRoutes.PETS}/rename-ticket`)
  buyRenameTicket(
    @CurrentUser() u: JwtPayload,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.buyRenameTicket(u.playerId, requireIdempotencyKey(key));
  }

  @Post(`${ApiRoutes.PETS}/:id/pet`)
  pet(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.pet(u.playerId, id, requireIdempotencyKey(key));
  }

  @Post(`${ApiRoutes.PETS}/:id/accessories/buy`)
  buyAccessory(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(PetBuyAccessorySchema)) body: { code: string },
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.buyAccessory(u.playerId, id, body.code, requireIdempotencyKey(key));
  }

  @Post(`${ApiRoutes.PETS}/:id/street-care`)
  streetCare(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.streetCare(u.playerId, id, requireIdempotencyKey(key));
  }

  @Post(`${ApiRoutes.PETS}/:id/trick`)
  trick(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(PetTrickSchema)) body: { code: string },
  ) {
    return this.pets.trick(u.playerId, id, body.code);
  }

  @Post(`${ApiRoutes.PETS}/:id/accessories/equip`)
  equipAccessory(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(PetEquipAccessorySchema)) body: { code: string | null },
  ) {
    return this.pets.equipAccessory(u.playerId, id, body.code);
  }

  @Post(`${ApiRoutes.PETS}/:id/feed`)
  feed(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    // Client cũ gửi body rỗng = mua thức ăn bằng Xu
    @Body(new ZodValidationPipe(PetFeedSchema.default({}))) body: PetFeed,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.feed(u.playerId, id, requireIdempotencyKey(key), false, body.item);
  }

  @Post(`${ApiRoutes.PETS}/:id/spouse/feed`)
  feedForSpouse(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(PetFeedSchema.default({}))) body: PetFeed,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.careForSpouse(u.playerId, id, requireIdempotencyKey(key), { action: "feed", item: body.item });
  }

  @Post(`${ApiRoutes.PETS}/:id/spouse/pet`)
  petForSpouse(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    return this.pets.careForSpouse(u.playerId, id, requireIdempotencyKey(key), { action: "pet" });
  }

  @Post(`${ApiRoutes.PETS}/:id/gift`)
  gift(
    @CurrentUser() u: JwtPayload,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.pets.gift(u.playerId, id);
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
