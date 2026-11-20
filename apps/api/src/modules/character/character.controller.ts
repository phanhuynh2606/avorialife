import { Controller, Get, Patch, Post, Put, Body, UseGuards } from "@nestjs/common";
import {
  Outfit,
  OutfitSchema,
  UpdateCharacterAppearance,
  UpdateCharacterAppearanceSchema,
  ApiRoutes,
  WashRequest,
  WashRequestSchema,
} from "@avoria/contracts";
import { CharacterService } from "./character.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";

@Controller(ApiRoutes.CHARACTERS.BASE)
@UseGuards(JwtAuthGuard)
export class CharacterController {
  constructor(private readonly characterService: CharacterService) {}

  @Get(ApiRoutes.CHARACTERS.ME)
  public async getMyCharacter(@CurrentUser() user: JwtPayload) {
    return await this.characterService.getMyProfile(user.playerId);
  }

  @Patch(ApiRoutes.CHARACTERS.ME_APPEARANCE)
  public async updateAppearance(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(UpdateCharacterAppearanceSchema))
    body: UpdateCharacterAppearance,
  ) {
    return await this.characterService.updateAppearance(user.playerId, body);
  }
  @Put(ApiRoutes.CHARACTERS.ME_OUTFIT)
  public async updateOutfit(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(OutfitSchema)) body: Outfit,
  ) {
    return this.characterService.updateOutfit(user.playerId, body);
  }

  @Post(ApiRoutes.CHARACTERS.ME_WASH)
  public async wash(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(WashRequestSchema)) body: WashRequest,
  ) {
    return this.characterService.wash(user.playerId, body.spot);
  }
}
