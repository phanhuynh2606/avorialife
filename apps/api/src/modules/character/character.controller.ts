import { Controller, Get, Post, Put, Body, UseGuards } from "@nestjs/common";
import {
  CharacterLook,
  CharacterLookSchema,
  BuyPreset,
  BuyPresetSchema,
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

  @Put(ApiRoutes.CHARACTERS.ME_LOOK)
  public async setLook(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(CharacterLookSchema)) body: CharacterLook,
  ) {
    return this.characterService.setLook(user.playerId, body);
  }

  @Post(ApiRoutes.CHARACTERS.ME_PRESET_BUY)
  public async buyPreset(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(BuyPresetSchema)) body: BuyPreset,
  ) {
    return this.characterService.buyPreset(user.playerId, body.preset);
  }

  @Post(ApiRoutes.CHARACTERS.ME_WASH)
  public async wash(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(WashRequestSchema)) body: WashRequest,
  ) {
    return this.characterService.wash(user.playerId, body.spot);
  }
}
