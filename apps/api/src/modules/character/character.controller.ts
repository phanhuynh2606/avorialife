import {
  Controller,
  Get,
  Patch,
  Body,
  UseGuards,
  NotFoundException,
} from "@nestjs/common";
import { PrismaClient } from "@avoria/database";
import {
  UpdateCharacterAppearance,
  UpdateCharacterAppearanceSchema,
} from "@avoria/contracts";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtPayload } from "../auth/strategies/jwt.strategy";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";

@Controller("v1/characters")
@UseGuards(JwtAuthGuard)
export class CharacterController {
  constructor(private readonly prisma: PrismaClient) {}

  @Get("me")
  public async getMyCharacter(@CurrentUser() user: JwtPayload) {
    const player = await this.prisma.player.findUnique({
      where: { id: user.playerId },
      include: {
        character: true,
        wallet: true,
        home: {
          include: {
            plots: {
              orderBy: { plotIndex: "asc" },
            },
          },
        },
      },
    });

    if (!player) {
      throw new NotFoundException("Không tìm thấy thông tin người chơi");
    }

    return {
      player: {
        id: player.id,
        username: player.username,
        displayName: player.displayName,
        level: player.level,
        currentXp: player.currentXp.toString(),
        energy: player.energy,
        maxEnergy: player.maxEnergy,
        reputation: player.reputation,
      },
      character: player.character,
      wallet: player.wallet
        ? {
            gold: player.wallet.gold.toString(),
            gems: player.wallet.gems,
          }
        : null,
      home: player.home,
    };
  }

  @Patch("me/appearance")
  public async updateAppearance(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(UpdateCharacterAppearanceSchema))
    body: UpdateCharacterAppearance,
  ) {
    const character = await this.prisma.character.update({
      where: { playerId: user.playerId },
      data: {
        ...(body.gender && { gender: body.gender }),
        ...(body.skinTone && { skinTone: body.skinTone }),
        ...(body.hairStyle && { hairStyle: body.hairStyle }),
        ...(body.hairColor && { hairColor: body.hairColor }),
        ...(body.faceExpression && { faceExpression: body.faceExpression }),
      },
    });

    return character;
  }
}
