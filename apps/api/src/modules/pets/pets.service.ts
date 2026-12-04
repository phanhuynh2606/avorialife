import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  PET_CHANGED_CHANNEL,
  PetNameSchema,
  type PetAdopt,
  type PetsView,
} from "@avoria/contracts";
import { applyLedger, PrismaClient, type Prisma } from "@avoria/database";
import {
  maskBannedWords,
  nextPetFeeding,
  petBond,
  petBuffActive,
  petLooks,
  petIsFed,
  pettingStatus,
} from "@avoria/domain";
import {
  DEFAULT_BANNED_WORDS,
  FISHING_CONFIG,
  getGameDayKey,
  isPetSpecies,
  PET_ROLE,
  POIS,
  POI_SERVICE,
  type PetsConfig,
} from "@avoria/game-config";
import { withIdempotency } from "../../common/idempotency";
import {
  addInventoryItem,
  countInventoryItem,
  removeInventoryItem,
  withCurrentPrice,
} from "../../common/inventory";
import {
  gainMood,
  getEffectiveEnergy,
  lockPlayer,
} from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { GameConfigService } from "../game-config/game-config.service";
import { QuestService } from "../quest/quest.service";

type Tx = Prisma.TransactionClient;

function opensEnergyBuff(pet: { species: string; affection: number }, gain: number, config: PetsConfig) {
  return isPetSpecies(pet.species) &&
    config.species[pet.species].energyRegenBonus > 0 &&
    petBond(pet.affection, config) < config.buffMinBond &&
    petBond(pet.affection + gain, config) >= config.buffMinBond;
}

@Injectable()
export class PetsService {
  constructor(
    private readonly db: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
    @Optional() private readonly quest?: QuestService,
  ) {}

  private async assertAtClinic(ownerId: string) {
    const clinic = POIS.find((poi) => poi.services?.includes(POI_SERVICE.VET));
    if (!clinic) throw new NotFoundException("Không tìm thấy Phòng khám Thú Y");
    await assertNearPoi(this.redis, ownerId, clinic.code);
  }

  private async verifyName(input: string) {
    const name = PetNameSchema.safeParse(input);
    if (!name.success)
      throw new BadRequestException(
        "Tên thú cưng phải có từ 2 đến 20 ký tự hợp lệ",
      );
    const rows = await this.db.chatBannedWord.findMany({
      select: { word: true },
    });
    if (
      maskBannedWords(name.data, [
        ...DEFAULT_BANNED_WORDS,
        ...rows.map(({ word }) => word),
      ]) !== name.data
    )
      throw new BadRequestException("Tên thú cưng có từ cấm");
    return name.data;
  }

  private async notify(ownerId: string) {
    await this.redis
      ?.publish(PET_CHANGED_CHANNEL, ownerId)
      .catch(() => undefined);
  }

  async list(ownerId: string): Promise<PetsView> {
    const [{ data: config }, player, { data: steal }] = await Promise.all([
      this.config.get("pets"),
      this.db.player.findUniqueOrThrow({
        where: { id: ownerId },
        select: {
          walkingPetId: true,
          pets: { orderBy: { createdAt: "asc" } },
        },
      }),
      this.config.get("steal"),
    ]);
    const tickets = await countInventoryItem(this.db, ownerId, config.renameTicket.code);
    const now = new Date();
    const walking = player.pets.find(({ id }) => id === player.walkingPetId);
    return {
      config,
      guardTiers: steal.dog.tiers,
      pets: player.pets.map((p) => {
        const { stage, scale, bestie } = petLooks(
          p.affection,
          isPetSpecies(p.species) ? config.species[p.species].growthScale : [1, 1, 1],
          config,
        );
        return {
        id: p.id,
        species: p.species,
        name: p.name,
        tier: p.tier,
        fedUntil: p.fedUntil?.toISOString() ?? null,
        role: p.role,
        affection: p.affection,
        bond: petBond(p.affection, config),
        nextBondAt: config.bondLevels.find((min) => min > p.affection) ?? null,
        buffActive: petBuffActive(p, now, config),
        giftReady: this.giftReady(p, now, config),
        stage,
        scale,
        bestie,
        nextPetAt:
          pettingStatus(
            p.lastPettedAt,
            p.pettedToday,
            now,
            config,
          ).nextPetAt?.toISOString() ?? null,
        };
      }),
      walkingPetId: walking?.id ?? null,
      walkingSpeedBonus:
        walking && petBuffActive(walking, now, config) && isPetSpecies(walking.species)
          ? config.species[walking.species].walkSpeedBonus
          : 0,
      renameTickets: tickets,
      serverTime: now.toISOString(),
    };
  }

  async adopt(ownerId: string, body: PetAdopt, key: string, legacy = false) {
    return withIdempotency(
      this.redis,
      legacy ? "dog-buy" : "pet-adopt",
      ownerId,
      key,
      async (ledgerKey) => {
        await this.assertAtClinic(ownerId);
        const { data: config } = await this.config.get("pets");
        if (!isPetSpecies(body.species))
          throw new BadRequestException("Loài thú cưng không hợp lệ");
        const species = config.species[body.species];
        const name = await this.verifyName(body.name ?? species.defaultName);
        return this.db.$transaction(async (tx) => {
          const player = await lockPlayer(tx, ownerId);
          const pets = await tx.pet.findMany({
            where: { ownerId },
            select: { role: true },
          });
          if (pets.length >= config.maxPetsPerPlayer)
            throw new ConflictException("Đã đạt giới hạn thú cưng");
          if (player.level < species.unlockLevel)
            throw new BadRequestException(`Cần đạt Cấp ${species.unlockLevel}`);
          const hasGuard = pets.some(({ role }) => role === PET_ROLE.GUARD);
          const guard = body.guard ?? (species.canGuard && !hasGuard);
          if (guard && !species.canGuard)
            throw new BadRequestException("Loài này không thể canh vườn");
          if (guard && hasGuard) throw new ConflictException("Đã có chó canh");
          await this.pay(
            tx,
            ownerId,
            species.priceXu,
            "PET_BUY",
            body.species,
            ledgerKey,
          );
          const pet = await tx.pet.create({
            data: {
              ownerId,
              species: body.species,
              name,
              role: guard ? PET_ROLE.GUARD : null,
            },
          });
          if (guard)
            await this.quest?.track(ownerId, "dog_adopt", 1, undefined, tx);
          return pet;
        });
      },
    );
  }

  async walk(ownerId: string, petId: string | null) {
    await this.db.$transaction(async (tx) => {
      await lockPlayer(tx, ownerId);
      if (petId) await this.findOwned(tx, ownerId, petId);
      await tx.player.update({
        where: { id: ownerId },
        data: { walkingPetId: petId },
      });
    });
    await this.notify(ownerId);
    return { walkingPetId: petId };
  }

  /** Đổi tên sau khi nhận nuôi tốn 1 vé (mua ở Phòng khám Thú y); tên hiện công khai ngoài phố. */
  async rename(ownerId: string, petId: string, input: string, key: string) {
    const name = await this.verifyName(input);
    const { data: config } = await this.config.get("pets");
    const result = await withIdempotency(
      this.redis,
      `pet-rename:${petId}`,
      ownerId,
      key,
      () =>
        this.db.$transaction(async (tx) => {
          await lockPlayer(tx, ownerId);
          const pet = await this.findOwned(tx, ownerId, petId);
          if (pet.name === name) return { name };
          const ticket = config.renameTicket;
          if ((await countInventoryItem(tx, ownerId, ticket.code)) < 1)
            throw new BadRequestException(
              `Cần 1 ${ticket.name} (mua ở Phòng khám Thú y)`,
            );
          await removeInventoryItem(tx, ownerId, ticket.code, 1);
          await tx.pet.update({ where: { id: petId }, data: { name } });
          return { name };
        }),
    );
    await this.notify(ownerId);
    return result;
  }

  /** Mua vé đổi tên ở Phòng khám Thú y; vé không bán lại được. */
  async buyRenameTicket(ownerId: string, key: string) {
    return withIdempotency(
      this.redis,
      "pet-rename-ticket",
      ownerId,
      key,
      async (ledgerKey) => {
        await this.assertAtClinic(ownerId);
        const [{ data: config }, { data: inv }] = await Promise.all([
          this.config.get("pets"),
          this.config.get("inventory"),
        ]);
        const ticket = config.renameTicket;
        return this.db.$transaction(async (tx) => {
          await lockPlayer(tx, ownerId);
          await applyLedger(
            tx,
            ownerId,
            [{ currency: "GOLD", delta: -BigInt(ticket.priceXu) }],
            "PET_TICKET",
            { type: "pet", id: ticket.code },
            ledgerKey,
          );
          await addInventoryItem(
            tx,
            ownerId,
            { code: ticket.code, name: ticket.name, type: "MATERIAL", isTradeable: false },
            1,
            inv,
          );
          return { code: ticket.code };
        });
      },
    );
  }

  async pet(ownerId: string, petId: string, key: string) {
    const result = await withIdempotency(
      this.redis,
      `pet-pet:${petId}`,
      ownerId,
      key,
      async () => {
        const [{ data: config }, { data: energy }] = await Promise.all([
          this.config.get("pets"),
          this.config.get("energy"),
        ]);
        return this.db.$transaction(async (tx) => {
          const player = await lockPlayer(tx, ownerId);
          const pet = await this.findOwned(tx, ownerId, petId);
          const now = new Date();
          const { today, nextPetAt } = pettingStatus(
            pet.lastPettedAt,
            pet.pettedToday,
            now,
            config,
          );
          if (nextPetAt)
            throw new ConflictException({
              message: "Thú cưng cần nghỉ trước khi được vuốt ve tiếp",
              nextPetAt,
            });
          if (petIsFed(pet, now)) {
            if (opensEnergyBuff(pet, config.affectionPerPet, config)) {
              const { newEnergy } = await getEffectiveEnergy(tx, player, energy, now);
              // Bắt đầu buff tại thời điểm lên bậc, tránh áp dụng cho phần hồi dở trước đó.
              await tx.player.update({
                where: { id: ownerId },
                data: { energy: newEnergy, energyUpdatedAt: now },
              });
            }
            await gainMood(
              tx,
              ownerId,
              `pet:${petId}`,
              {
                ...energy.needs,
                mood: {
                  ...energy.needs.mood,
                  sources: {
                    ...energy.needs.mood.sources,
                    [`pet:${petId}`]: {
                      unlockLevel: 1,
                      gain: config.moodPerPet,
                      perDay: config.petsPerDay,
                    },
                  },
                },
              },
              now,
            );
          }
          return tx.pet.update({
            where: { id: petId },
            data: {
              lastPettedAt: now,
              pettedToday: today + 1,
              affection: { increment: config.affectionPerPet },
            },
          });
        });
      },
    );
    await this.notify(ownerId);
    return result;
  }

  async feed(
    ownerId: string,
    petId: string,
    key: string,
    legacy = false,
    item?: string,
  ) {
    const result = await withIdempotency(
      this.redis,
      legacy ? "dog-feed" : `pet-feed:${petId}`,
      ownerId,
      key,
      async (ledgerKey) => {
        const { data: config } = await this.config.get("pets");
        return this.db.$transaction(async (tx) => {
          const player = await lockPlayer(tx, ownerId);
          const pet = await this.findOwned(tx, ownerId, petId);
          if (!isPetSpecies(pet.species))
            throw new BadRequestException("Loài thú cưng không hợp lệ");
          const now = new Date();
          const fedUntil = nextPetFeeding(pet.fedUntil, now, config);
          if (!fedUntil)
            throw new BadRequestException(
              `Chỉ có thể cho ăn trước tối đa ${config.maxFedDays} ngày`,
            );
          if (item) {
            // Món nhà làm ra (nông sản/cá) thay cho thức ăn mua bằng Xu
            if (!config.species[pet.species].foods.includes(item))
              throw new BadRequestException("Thú cưng này không ăn món đó");
            if ((await countInventoryItem(tx, ownerId, item)) < 1)
              throw new BadRequestException("Trong túi không còn món này");
            await removeInventoryItem(tx, ownerId, item, 1);
          } else {
            await this.pay(
              tx,
              ownerId,
              config.species[pet.species].foodPriceXu,
              "PET_FOOD",
              petId,
              ledgerKey,
            );
          }
          if (pet.role === PET_ROLE.GUARD)
            await this.quest?.track(ownerId, "dog_feed", 1, undefined, tx, now);
          const alreadyFed = petIsFed(pet, now);
          // Món nhà làm chỉ cộng điểm thân feedAffectionPerDay lần mỗi ngày game; vẫn no như thường
          const today = getGameDayKey(now);
          const feedCount = pet.feedBondDay === today ? pet.feedBondCount : 0;
          const bondFeed = !!item && feedCount < config.feedAffectionPerDay;
          const unlockBuff = alreadyFed && bondFeed && opensEnergyBuff(pet, config.feedItemAffection, config);
          if (
            unlockBuff ||
            (!alreadyFed && pet.fedSince && config.species[pet.species].energyRegenBonus > 0)
          ) {
            // Giữ Thể lực đã hồi trước khi thay mốc no hoặc bắt đầu buff.
            const energy = await getEffectiveEnergy(
              tx,
              player,
              (await this.config.get("energy")).data,
              now,
            );
            await tx.player.update({
              where: { id: ownerId },
              data: {
                energy: energy.newEnergy,
                energyUpdatedAt: unlockBuff ? now : energy.anchor,
              },
            });
          }
          return tx.pet.update({
            where: { id: petId },
            data: {
              fedUntil,
              fedSince: alreadyFed ? (pet.fedSince ?? now) : now,
              ...(bondFeed && {
                affection: { increment: config.feedItemAffection },
                feedBondDay: today,
                feedBondCount: feedCount + 1,
              }),
            },
          });
        });
      },
    );
    await this.notify(ownerId);
    return result;
  }

  private giftReady(
    pet: { lastGiftDay: string | null; fedUntil: Date | null; affection: number },
    now: Date,
    config: { bondLevels: number[]; giftMinBond: number },
  ) {
    return (
      petIsFed(pet, now) &&
      petBond(pet.affection, config) >= config.giftMinBond &&
      pet.lastGiftDay !== getGameDayKey(now)
    );
  }

  /** Quà hằng ngày: chó đào hạt, mèo tha cá, thỏ đào củ — 1 lần/ngày game khi no và đủ bậc thân. */
  async gift(ownerId: string, petId: string) {
    const [{ data: config }, { data: inv }, { data: crops }] = await Promise.all([
      this.config.get("pets"),
      this.config.get("inventory"),
      this.config.get("crops"),
    ]);
    // Giá bán theo config như lúc thu hoạch/câu được; vật phẩm chưa từng có trong game không bị tạo với giá 0
    const prices = new Map<string, number>([
      ...Object.values(crops).map(({ productCode, sellXuPerUnit }) => [productCode, sellXuPerUnit] as const),
      ...FISHING_CONFIG.common.map(({ code, sellXu }) => [code, sellXu] as const),
    ]);
    const result = await this.db.$transaction(async (tx) => {
      await lockPlayer(tx, ownerId);
      const pet = await this.findOwned(tx, ownerId, petId);
      if (!isPetSpecies(pet.species))
        throw new BadRequestException("Loài thú cưng không hợp lệ");
      const now = new Date();
      if (pet.lastGiftDay === getGameDayKey(now))
        throw new ConflictException("Hôm nay bé đã tặng quà rồi");
      if (!this.giftReady(pet, now, config))
        throw new BadRequestException(
          `Cần cho ăn no và đạt bậc thân ${config.giftMinBond} để nhận quà`,
        );
      // Từ bậc thân giftBonusBond quà nhân giftBonusMultiplier
      const times =
        petBond(pet.affection, config) >= config.giftBonusBond
          ? config.giftBonusMultiplier
          : 1;
      const gifts = config.species[pet.species].gifts.map((g) => ({
        ...g,
        qty: g.qty * times,
      }));
      // Túi đầy thì addInventoryItem từ chối và cả lượt rollback, ngày mai vẫn nhận lại được
      for (const { qty, ...def } of gifts) {
        const sellPriceGold = prices.get(def.code);
        await addInventoryItem(
          tx,
          ownerId,
          sellPriceGold === undefined ? await withCurrentPrice(tx, def) : { ...def, sellPriceGold },
          qty,
          inv,
        );
      }
      await tx.pet.update({
        where: { id: petId },
        data: { lastGiftDay: getGameDayKey(now) },
      });
      return { gifts: gifts.map(({ code, name, qty }) => ({ code, name, qty })) };
    });
    await this.notify(ownerId);
    return result;
  }

  async upgrade(ownerId: string, petId: string, key: string, legacy = false) {
    return withIdempotency(
      this.redis,
      legacy ? "dog-upgrade" : `pet-upgrade:${petId}`,
      ownerId,
      key,
      async (ledgerKey) => {
        await this.assertAtClinic(ownerId);
        const { data: config } = await this.config.get("steal");
        return this.db.$transaction(async (tx) => {
          const player = await lockPlayer(tx, ownerId);
          const pet = await this.findOwned(tx, ownerId, petId);
          if (pet.role !== PET_ROLE.GUARD)
            throw new BadRequestException("Chỉ nâng bậc chó canh");
          const next = config.dog.tiers[pet.tier];
          if (!next) throw new BadRequestException("Chó đã ở bậc cao nhất");
          if (player.level < next.unlockLevel)
            throw new BadRequestException(`Cần đạt Cấp ${next.unlockLevel}`);
          await this.pay(
            tx,
            ownerId,
            next.upgradeXu,
            "PET_BUY",
            petId,
            ledgerKey,
          );
          return tx.pet.update({
            where: { id: petId },
            data: { tier: { increment: 1 } },
          });
        });
      },
    );
  }

  async dog(ownerId: string) {
    const [{ data: config }, { data: pets }, dog] = await Promise.all([
      this.config.get("steal"),
      this.config.get("pets"),
      this.db.pet.findFirst({ where: { ownerId, role: PET_ROLE.GUARD } }),
    ]);
    const guarding = !!dog && petIsFed(dog, new Date());
    const species =
      dog && isPetSpecies(dog.species)
        ? pets.species[dog.species]
        : Object.values(pets.species).find((entry) => entry.canGuard);
    return {
      owned: !!dog,
      tier: dog?.tier ?? 0,
      fedUntil: dog?.fedUntil ?? null,
      guarding,
      catchChance:
        guarding && dog
          ? (config.dog.tiers[dog.tier - 1]?.catchChance ?? 0)
          : 0,
      config: {
        ...config.dog,
        ...(species && {
          unlockLevel: species.unlockLevel,
          priceXu: species.priceXu,
          foodPriceXu: species.foodPriceXu,
        }),
        foodHours: pets.foodHours,
        maxFedDays: pets.maxFedDays,
      },
    };
  }

  async dogAction(
    ownerId: string,
    action: "buy" | "feed" | "upgrade",
    key: string,
  ) {
    if (action === "buy") {
      const { data: config } = await this.config.get("pets");
      const guardSpecies = Object.keys(config.species).find(
        (code) => isPetSpecies(code) && config.species[code].canGuard,
      );
      if (!guardSpecies)
        throw new NotFoundException("Chưa có loài có thể canh vườn");
      return this.adopt(
        ownerId,
        { species: guardSpecies, guard: true },
        key,
        true,
      );
    }
    if (action === "upgrade") await this.assertAtClinic(ownerId);
    const dog = await this.db.pet.findFirst({
      where: { ownerId, role: PET_ROLE.GUARD },
    });
    if (!dog) throw new NotFoundException("Chưa có chó canh");
    return action === "feed"
      ? this.feed(ownerId, dog.id, key, true)
      : this.upgrade(ownerId, dog.id, key, true);
  }

  private async findOwned(tx: Tx, ownerId: string, id: string) {
    const pet = await tx.pet.findFirst({ where: { id, ownerId } });
    if (!pet) throw new NotFoundException("Không tìm thấy thú cưng");
    return pet;
  }

  private pay(
    tx: Tx,
    playerId: string,
    xu: number,
    reason: "PET_BUY" | "PET_FOOD",
    id: string,
    key: string,
  ) {
    return applyLedger(
      tx,
      playerId,
      [{ currency: "GOLD", delta: -BigInt(xu) }],
      reason,
      { type: "pet", id },
      key,
    );
  }
}
