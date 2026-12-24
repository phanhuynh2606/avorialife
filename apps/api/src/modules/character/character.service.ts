import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  OutfitSchema,
  OUTFIT_CHANGED_CHANNEL,
  type Outfit,
  type BuyWardrobe,
  type Wardrobe,
  type ProfileVisibility,
} from "@avoria/contracts";
import { getEffectiveEnergy, lockPlayer } from "../../common/player-state";
import { settleBuildJobs } from "../../common/build-jobs";
import { playPulse } from "../analytics/playtime";
import { z } from "zod";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { withIdempotency } from "../../common/idempotency";
import { QuestService } from "../quest/quest.service";
import {
  formatPlate,
  paintPrice,
  readVehiclePaint,
  vehicleUpgradeView,
  starterOutfit,
  resolveOutfit,
  outfitError,
  palettesFor,
  type WardrobeConfig,
  DEFAULT_GAMEPLAY_CONFIG,
  getGameDayStart,
  getRequiredXpForLevel,
  isDirty,
  PET_ROLE,
} from "@avoria/game-config";

/** Bộ đang mặc; tài khoản chưa chọn nhân vật thì tạm dùng bộ cho sẵn của nam. */
function savedOutfit(character: { outfit: Prisma.JsonValue } | null): Outfit {
  const saved = OutfitSchema.safeParse(character?.outfit);
  return saved.success ? saved.data : starterOutfit("nam");
}

function wardrobeOf(
  body: Outfit["body"],
  rows: { kind: string; code: string }[],
  cfg: WardrobeConfig,
): Wardrobe {
  const items = new Set(starterOutfit(body).items);
  const palettes = new Set<string>();
  const presets = new Set<string>();
  for (const row of rows) {
    if (row.kind === "item") items.add(row.code);
    if (row.kind === "palette") palettes.add(row.code);
    if (row.kind === "preset") presets.add(row.code);
  }
  for (const code of presets) {
    const preset = cfg.presets[code];
    if (!preset) continue;
    for (const item of preset.items) items.add(item);
    for (const [item, id] of Object.entries(preset.colors)) palettes.add(item + ":" + id);
  }
  for (const code of items)
    for (const [i, p] of palettesFor(code).entries()) {
      if (!i || cfg.items[code]?.starter || cfg.items[code]?.slot === "hair") palettes.add(code + ":" + p.id);
    }
  return { items: [...items], palettes: [...palettes], presets: [...presets] };
}

async function ownedWardrobe(
  tx: Prisma.TransactionClient,
  playerId: string,
  body: Outfit["body"],
  cfg: WardrobeConfig,
) {
  return wardrobeOf(
    body,
    await tx.playerWardrobe.findMany({ where: { playerId } }),
    cfg,
  );
}

@Injectable()
export class CharacterService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly quest?: QuestService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  /**
   * Lấy hồ sơ người chơi kèm tính toán hồi phục thể lực tự nhiên (Lazy recovery).
   */
  public async getMyProfile(playerId: string, play?: string) {
    // Nhà xây xong trong lúc offline thì hồ sơ hiện ngay cấp mới
    await this.prisma.$transaction((tx) =>
      settleBuildJobs(tx, playerId, new Date()),
    );
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: {
        character: true,
        wardrobe: true,
        wallet: true,
        home: { select: { id: true, playerId: true, houseLevel: true, createdAt: true, updatedAt: true } },
        pets: { where: { role: PET_ROLE.GUARD }, select: { id: true } },
        vehicles: { select: { kind: true, fuelM: true, customization: true, upgrades: true, platePrefix: true, plateNumber: true, registeredAt: true } },
        locationCheckpoint: { select: { inCity: true } },
      },
    });

    if (!player) {
      throw new NotFoundException("Không tìm thấy thông tin người chơi");
    }

    // Thể lực hiển thị đã cộng phần hồi tự nhiên; giá trị lưu DB chỉ đổi khi người chơi tiêu/hồi
    const energyCfg = (await this.config.get("energy")).data;
    player.energy = (await getEffectiveEnergy(this.prisma, player, energyCfg)).newEnergy;
    const { needs } = energyCfg;

    const [{ data: fleet }, { data: upgradeCfg }] = await Promise.all([
      this.config.get("vehicles"),
      this.config.get("vehicleUpgrades"),
    ]);
    const cfg = (await this.config.get("wardrobe")).data;
    const activeTitleName = player.activeTitle
      ? ((await this.config.get("retention")).data.titles.find((title) => title.code === player.activeTitle)?.name
        ?? DEFAULT_GAMEPLAY_CONFIG.retention.titles.find((title) => title.code === player.activeTitle)?.name
        ?? null)
      : null;
    const outfit = resolveOutfit(savedOutfit(player.character), cfg);
    if (play && z.string().uuid().safeParse(play).success && player.character?.appearanceSetAt)
      void playPulse(this.prisma, playerId, player.level, play).catch(() => undefined);

    return {
      player: {
        id: player.id,
        username: player.username,
        displayName: player.displayName,
        activeTitleName,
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
        drivingLicenses: player.drivingLicenses,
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
        vehicles: player.vehicles.map(({ kind, fuelM, platePrefix, plateNumber, registeredAt, customization, upgrades }) => ({
          ...vehicleUpgradeView(fleet[kind], upgrades, upgradeCfg, player.level),
          customization: readVehiclePaint(customization),
          paintPrice: fleet[kind] ? paintPrice(fleet[kind]!) : undefined,
          kind, fuelM, plate: formatPlate(platePrefix, plateNumber), registeredAt: registeredAt?.toISOString(),
        })),
        hasDog: player.pets.length > 0,
        inCity: !!player.locationCheckpoint?.inCity,
        unlockedEmotes: player.unlockedEmotes,
      },
      character: player.character
        ? {
            outfit,
            wardrobe: wardrobeOf(outfit.body, player.wardrobe, cfg),
            // null = chưa qua màn chọn nhân vật
            appearanceSetAt: player.character.appearanceSetAt,
          }
        : null,
      wallet: player.wallet
        ? {
            gold: player.wallet.gold.toString(),
            gems: player.wallet.gems,
            tickets: player.wallet.tickets,
          }
        : null,
      home: player.home,
    };
  }

  async setOutfit(playerId: string, outfit: Outfit) {
    const cfg = (await this.config.get("wardrobe")).data;
    const error = outfitError(outfit, cfg);
    if (error) throw new BadRequestException(error);
    await this.prisma.$transaction(async (tx) => {
      await lockPlayer(tx, playerId);
      const c = await tx.character.findUniqueOrThrow({ where: { playerId } });
      if (c.appearanceSetAt && savedOutfit(c).body !== outfit.body)
        throw new BadRequestException("Không thể đổi giới tính");
      const owned = c.appearanceSetAt
        ? await ownedWardrobe(tx, playerId, outfit.body, cfg)
        : wardrobeOf(outfit.body, [], cfg);
      if (
        outfit.items.some((code) => !owned.items.includes(code)) ||
        Object.entries(outfit.colors).some(([code, id]) => !owned.palettes.includes(code + ":" + id))
      )
        throw new BadRequestException("Bạn chưa sở hữu món hoặc màu này");
      await tx.character.update({
        where: { playerId },
        data: { outfit, ...(!c.appearanceSetAt && { appearanceSetAt: new Date() }) },
      });
      if (c.appearanceSetAt) await this.quest?.track(playerId, "fashion_buy", 1, undefined, tx);
    });
    await this.redis?.publish(OUTFIT_CHANGED_CHANNEL, playerId).catch(() => undefined);
    return outfit;
  }

  async buyWardrobe(playerId: string, request: BuyWardrobe, key: string) {
    const cfg = (await this.config.get("wardrobe")).data;
    const { kind, code } = request;
    return withIdempotency(this.redis, "wardrobe", playerId, key, (ledgerKey) =>
      this.prisma.$transaction(async (tx) => {
        const player = await lockPlayer(tx, playerId);
        const c = await tx.character.findUniqueOrThrow({ where: { playerId } });
        if (!c.appearanceSetAt) throw new BadRequestException("Hãy chọn nhân vật trước");
        const { body } = savedOutfit(c);
        const owned = await ownedWardrobe(tx, playerId, body, cfg);
        const sale = kind === "preset" ? cfg.presets[code] : cfg.items[code];
        if (!sale?.enabled || ("body" in sale ? sale.body !== body : !sale.bodies.includes(body)))
          throw new BadRequestException("Không bán cho nhân vật này");
        const target = request.kind === "palette" ? code + ":" + request.palette : code;
        const already = kind === "preset" ? owned.presets : kind === "item" ? owned.items : owned.palettes;
        if (already.includes(target)) throw new ConflictException("Đã sở hữu");
        if (kind === "item" && "presetOnly" in sale && sale.presetOnly)
          throw new BadRequestException("Chỉ bán theo bộ");
        if (
          request.kind === "palette" &&
          (!owned.items.includes(code) || !palettesFor(code).some((p) => p.id === request.palette))
        )
          throw new BadRequestException("Chưa có món hoặc màu không hợp lệ");
        if (player.level < sale.unlockLevel) throw new BadRequestException("Chưa đủ cấp");
        const price =
          kind === "palette"
            ? cfg.palettePriceXu[cfg.specialPaletteItems.includes(code) ? "special" : "normal"]
            : sale.priceXu;
        const wallet = await applyLedger(
          tx,
          playerId,
          [{ currency: "GOLD", delta: -BigInt(price) }],
          "SHOP_BUY",
          { type: "wardrobe", id: target },
          ledgerKey,
        );
        const grants = [{ playerId, kind, code: target }];
        if ("items" in sale) {
          for (const item of sale.items) grants.push({ playerId, kind: "item", code: item });
          for (const [item, id] of Object.entries(sale.colors))
            grants.push({ playerId, kind: "palette", code: item + ":" + id });
        }
        await tx.playerWardrobe.createMany({ data: grants, skipDuplicates: true });
        await this.quest?.track(playerId, "fashion_buy", 1, undefined, tx);
        return { remainingGold: Number(wallet.gold), wardrobe: await ownedWardrobe(tx, playerId, body, cfg) };
      }),
    );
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

  /** Mức riêng tư hồ sơ/vườn đang chọn (UPG-13b). */
  public async getProfileVisibility(playerId: string) {
    const row = await this.prisma.player.findUnique({
      where: { id: playerId },
      select: { profileVisibility: true },
    });
    if (!row) throw new NotFoundException("Không tìm thấy thông tin người chơi");
    return { profileVisibility: row.profileVisibility };
  }

  /** Đặt ai được xem hồ sơ và vườn; cài đặt ghi đè nên không cần giao dịch hay Idempotency-Key. */
  public async setProfileVisibility(playerId: string, profileVisibility: ProfileVisibility) {
    const { count } = await this.prisma.player.updateMany({
      where: { id: playerId },
      data: { profileVisibility },
    });
    if (!count) throw new NotFoundException("Không tìm thấy thông tin người chơi");
    return { profileVisibility };
  }
}
