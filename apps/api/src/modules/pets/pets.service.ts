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
  petIsFed,
  pettingStatus,
} from "@avoria/domain";
import {
  DEFAULT_BANNED_WORDS,
  isPetSpecies,
  PET_ROLE,
  POIS,
  POI_SERVICE,
} from "@avoria/game-config";
import { withIdempotency } from "../../common/idempotency";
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
    const now = new Date();
    const walking = player.pets.find(({ id }) => id === player.walkingPetId);
    return {
      config,
      guardTiers: steal.dog.tiers,
      pets: player.pets.map((p) => ({
        id: p.id,
        species: p.species,
        name: p.name,
        tier: p.tier,
        fedUntil: p.fedUntil?.toISOString() ?? null,
        role: p.role,
        affection: p.affection,
        nextPetAt:
          pettingStatus(
            p.lastPettedAt,
            p.pettedToday,
            now,
            config,
          ).nextPetAt?.toISOString() ?? null,
      })),
      walkingPetId: walking?.id ?? null,
      walkingSpeedBonus:
        walking && petIsFed(walking, now) && isPetSpecies(walking.species)
          ? config.species[walking.species].walkSpeedBonus
          : 0,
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

  async rename(ownerId: string, petId: string, input: string) {
    const name = await this.verifyName(input);
    await this.db.$transaction(async (tx) => {
      await lockPlayer(tx, ownerId);
      await this.findOwned(tx, ownerId, petId);
      await tx.pet.update({ where: { id: petId }, data: { name } });
    });
    await this.notify(ownerId);
    return { name };
  }

  async pet(ownerId: string, petId: string, key: string) {
    return withIdempotency(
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
          await lockPlayer(tx, ownerId);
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
  }

  async feed(ownerId: string, petId: string, key: string, legacy = false) {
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
          await this.pay(
            tx,
            ownerId,
            config.species[pet.species].foodPriceXu,
            "PET_FOOD",
            petId,
            ledgerKey,
          );
          if (pet.role === PET_ROLE.GUARD)
            await this.quest?.track(ownerId, "dog_feed", 1, undefined, tx, now);
          const alreadyFed = petIsFed(pet, now);
          if (
            !alreadyFed &&
            pet.fedSince &&
            config.species[pet.species].energyRegenBonus > 0
          ) {
            // Chốt kỳ no cũ trước khi thay mốc, giữ Thể lực đã hồi kể cả khi cho ăn lại sau nhiều giờ.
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
                energyUpdatedAt: energy.anchor,
              },
            });
          }
          return tx.pet.update({
            where: { id: petId },
            data: {
              fedUntil,
              fedSince: alreadyFed ? (pet.fedSince ?? now) : now,
            },
          });
        });
      },
    );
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
