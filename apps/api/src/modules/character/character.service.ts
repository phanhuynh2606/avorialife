import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaClient } from "@avoria/database";
import { UpdateCharacterAppearance } from "@avoria/contracts";
import { calculateLazyEnergyRecovery } from "@avoria/game-config";

@Injectable()
export class CharacterService {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Lấy hồ sơ người chơi kèm tính toán hồi phục thể lực tự nhiên (Lazy recovery).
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

    // Tự động hồi thể lực dựa trên thời gian offline (+1/5p, offline >= 6h hồi đầy)
    const { newEnergy, recovered } = calculateLazyEnergyRecovery(
      player.energy,
      player.maxEnergy,
      player.updatedAt,
    );

    if (recovered > 0) {
      await this.prisma.player.update({
        where: { id: playerId },
        data: { energy: newEnergy },
      });
      player.energy = newEnergy;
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
