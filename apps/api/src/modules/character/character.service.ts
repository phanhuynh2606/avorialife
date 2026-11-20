import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
} from "@nestjs/common";
import { PrismaClient } from "@avoria/database";
import {
  Outfit,
  OutfitSchema,
  UpdateCharacterAppearance,
} from "@avoria/contracts";
import { getEffectiveEnergy, lockPlayer } from "../../common/player-state";
import { settleBuildJobs } from "../../common/build-jobs";
import { GameConfigService } from "../game-config/game-config.service";
import { QuestService } from "../quest/quest.service";
import {
  getGameDayStart,
  getRequiredXpForLevel,
  isDirty,
  DEFAULT_OUTFIT,
  OUTFIT_CATALOG,
} from "@avoria/game-config";

@Injectable()
export class CharacterService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly quest?: QuestService,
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
        character: { include: { equipment: true } },
        wallet: true,
        home: true,
        guardDog: { select: { playerId: true } },
        vehicles: { select: { kind: true, fuelM: true } },
        locationCheckpoint: { select: { inCity: true } },
      },
    });

    if (!player) {
      throw new NotFoundException("Không tìm thấy thông tin người chơi");
    }

    // Thể lực hiển thị đã cộng phần hồi tự nhiên; giá trị lưu DB chỉ đổi khi người chơi tiêu/hồi
    const energyCfg = (await this.config.get("energy")).data;
    player.energy = getEffectiveEnergy(player, energyCfg).newEnergy;
    const { needs } = energyCfg;

    const { equipment, ...character } = player.character ?? { equipment: [] };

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
        // Thanh chưa mở cấp thì null để HUD ẩn (28.6 mục 9b)
        hunger: player.level >= needs.hunger.unlockLevel ? Math.round(player.hunger) : null,
        mood: player.level >= needs.mood.unlockLevel ? Math.round(player.mood) : null,
        clean: player.level >= needs.clean.unlockLevel ? Math.round(player.clean) : null,
        dirty: isDirty(player.clean, player.level, needs),
        sad: player.level >= needs.mood.unlockLevel && player.mood < needs.mood.sadBelow,
        hungry: player.level >= needs.hunger.unlockLevel && player.hunger < needs.hunger.hungryBelow,
        happy: player.level >= needs.mood.unlockLevel && player.mood >= needs.mood.happyFrom,
        reputation: player.reputation,
        // Trạng thái ăn cho HUD: đồng hồ "No bụng" và phần trần ngày còn lại (sang ngày mới về 0)
        foodEnergyToday:
          player.foodEnergyResetAt?.getTime() === getGameDayStart().getTime()
            ? player.foodEnergyToday
            : 0,
        digestUntil: player.digestUntil,
        restUntil: player.restUntil,
        restMinutesToday:
          player.restDay?.getTime() === getGameDayStart().getTime()
            ? player.restMinutesToday
            : 0,
        activeVehicle: player.activeVehicle,
        vehicles: player.vehicles,
        hasDog: !!player.guardDog,
        inCity: !!player.locationCheckpoint?.inCity,
      },
      character: player.character
        ? {
            ...character,
            appearance: player.character.appearanceSetAt
              ? {
                  gender:
                    player.character.gender === "FEMALE" ? "female" : "male",
                  skin: player.character.skinTone,
                  hair: player.character.hairStyle,
                  hairColor: player.character.hairColor,
                }
              : null,
            outfit: this.toOutfit(equipment),
          }
        : null,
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
    return this.prisma.$transaction(async (tx) => {
      // Giữ thời điểm tạo đầu tiên khi người chơi sửa ngoại hình sau này.
      await tx.character.updateMany({
        where: { playerId, appearanceSetAt: null },
        data: { appearanceSetAt: new Date() },
      });
      const character = await tx.character.update({
        where: { playerId },
        data: {
          gender: data.gender === "female" ? "FEMALE" : "MALE",
          skinTone: data.skin,
          hairStyle: data.hair,
          hairColor: data.hairColor,
        },
      });
      // Chỉ thêm slot còn thiếu để không ghi đè đồ đã chọn.
      await tx.characterEquipment.createMany({
        skipDuplicates: true,
        data: Object.entries(DEFAULT_OUTFIT).map(([slot, part]) => ({
          characterId: character.id,
          slot,
          itemCode: `${slot}_${part.style}`,
          color: part.color,
        })),
      });
      return character;
    });
  }

  private toOutfit(
    equipment: { slot: string; itemCode: string; color: string }[],
  ): Outfit {
    if (!equipment.length) return DEFAULT_OUTFIT;
    const parts: Record<string, { style: string; color: string }> = {};
    for (const entry of equipment) {
      const item = OUTFIT_CATALOG.find(
        (candidate) =>
          candidate.itemCode === entry.itemCode &&
          candidate.slot === entry.slot,
      );
      if (item && item.colors.includes(entry.color))
        parts[entry.slot] = { style: item.style, color: entry.color };
    }
    return OutfitSchema.parse({ ...DEFAULT_OUTFIT, ...parts });
  }

  /** Tắm ở vườn: Sạch sẽ về đầy, miễn phí, không giới hạn lượt; nhà tắm thêm Tâm trạng (sự kiện bath, giới hạn lượt/ngày theo config). */
  public async wash(playerId: string, spot: "well" | "bath" = "well") {
    const { needs } = (await this.config.get("energy")).data;
    return this.prisma.$transaction(async (tx) => {
      const player = await lockPlayer(tx, playerId);
      if (player.level < needs.clean.unlockLevel)
        throw new BadRequestException(`Cấp ${needs.clean.unlockLevel} mới cần tắm giếng`);
      await tx.player.update({ where: { id: playerId }, data: { clean: needs.max } });
      if (spot === "bath") await this.quest?.track(playerId, "bath", 1, undefined, tx);
      return { clean: needs.max };
    });
  }

  public async updateOutfit(playerId: string, outfit: Outfit) {
    const equipment = Object.entries(outfit).map(([slot, part]) => {
      const item = OUTFIT_CATALOG.find(
        (candidate) =>
          candidate.slot === slot &&
          candidate.style === part.style &&
          candidate.colors.includes(part.color),
      );
      if (!item)
        throw new BadRequestException("Trang phục hoặc màu không được phép");
      return { slot, itemCode: item.itemCode, color: part.color };
    });
    return this.prisma.$transaction(async (tx) => {
      const character = await tx.character.findUniqueOrThrow({
        where: { playerId },
      });
      await tx.characterEquipment.deleteMany({
        where: { characterId: character.id },
      });
      await tx.characterEquipment.createMany({
        data: equipment.map((item) => ({ ...item, characterId: character.id })),
      });
      // Trang phục khởi đầu miễn phí nên "mua đồ" = thay bộ mới (S06 "Áo mới ra phố", nguồn Tâm trạng)
      await this.quest?.track(playerId, "fashion_buy", 1, undefined, tx);
      return outfit;
    });
  }
}
