import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaClient } from "@avoria/database";
import { UpdateCharacterAppearance } from "@avoria/contracts";

@Injectable()
export class CharacterService {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Lấy hồ sơ người chơi hiện tại gồm: thông tin cá nhân, nhân vật, ví tiền và nông trại.
   */
  public async getMyProfile(playerId: string) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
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

  /**
   * Cập nhật tùy biến ngoại hình cho nhân vật của người chơi.
   */
  public async updateAppearance(
    playerId: string,
    data: UpdateCharacterAppearance,
  ) {
    const character = await this.prisma.character.update({
      where: { playerId },
      data: {
        ...(data.gender && { gender: data.gender }),
        ...(data.skinTone && { skinTone: data.skinTone }),
        ...(data.hairStyle && { hairStyle: data.hairStyle }),
        ...(data.hairColor && { hairColor: data.hairColor }),
        ...(data.faceExpression && { faceExpression: data.faceExpression }),
      },
    });

    return character;
  }
}
