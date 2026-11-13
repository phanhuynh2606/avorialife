import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaClient } from "@avoria/database";
import { UpdateCharacterAppearance } from "@avoria/contracts";
import { getEffectiveEnergy } from "../../common/player-state";
import { settleBuildJobs } from "../../common/build-jobs";
import { GameConfigService } from "../game-config/game-config.service";
import { getGameDayStart, getRequiredXpForLevel } from "@avoria/game-config";

@Injectable()
export class CharacterService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
  ) {}

  /**
   * Lấy hồ sơ người chơi kèm tính toán hồi phục thể lực tự nhiên (Lazy recovery).
   */
  public async getMyProfile(playerId: string) {
    // Nhà xây xong trong lúc offline thì hồ sơ hiện ngay cấp mới
    await this.prisma.$transaction((tx) =>
      settleBuildJobs(tx, playerId, new Date()),
    );
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: {
        character: true,
        wallet: true,
        home: true,
      },
    });

    if (!player) {
      throw new NotFoundException("Không tìm thấy thông tin người chơi");
    }

    // Thể lực hiển thị đã cộng phần hồi tự nhiên; giá trị lưu DB chỉ đổi khi người chơi tiêu/hồi
    player.energy = getEffectiveEnergy(
      player,
      (await this.config.get("energy")).data,
    ).newEnergy;

    return {
      player: {
        id: player.id,
        username: player.username,
        displayName: player.displayName,
        level: player.level,
        currentXp: player.currentXp.toString(),
        // XP của cấp hiện tại (ADR-025, đếm lại từ 0 mỗi cấp) cho thanh XP trên HUD
        xpToNextLevel: getRequiredXpForLevel(player.level),
        energy: player.energy,
        maxEnergy: player.maxEnergy,
        reputation: player.reputation,
        // Trạng thái ăn cho HUD: đồng hồ "No bụng" và phần trần ngày còn lại (sang ngày mới về 0)
        foodEnergyToday:
          player.foodEnergyResetAt?.getTime() === getGameDayStart().getTime()
            ? player.foodEnergyToday
            : 0,
        digestUntil: player.digestUntil,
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
