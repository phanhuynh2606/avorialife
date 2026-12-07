import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  PET_CHANGED_CHANNEL,
  PET_REACTION_EVENT,
  PET_SPOUSE_CARE,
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
  petTrickUnlocked,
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
import { findPairBlock, lockMarriagePair } from "../marriage/marriage-progress";
import { QuestService } from "../quest/quest.service";

type Tx = Prisma.TransactionClient;

const streetPresence = (raw: string | null | undefined) => {
  try {
    const presence = JSON.parse(raw ?? "null") as { zoneId?: string; indoors?: boolean; x?: number; y?: number } | null;
    if (!presence?.zoneId || presence.indoors || typeof presence.x !== "number" || typeof presence.y !== "number"
      || !Number.isFinite(presence.x) || !Number.isFinite(presence.y)) return null;
    return { zoneId: presence.zoneId, x: presence.x, y: presence.y };
  } catch {
    return null;
  }
};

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

  private async assertAtClinic(ownerId: string, indoorsOnly = false) {
    const clinic = POIS.find((poi) => poi.services?.includes(POI_SERVICE.VET));
    if (!clinic) throw new NotFoundException("Không tìm thấy Phòng khám Thú Y");
    await assertNearPoi(this.redis, ownerId, clinic.code, { indoorsOnly });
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
        accessories: p.accessories,
        accessory: p.accessory,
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

  async buyAccessory(ownerId: string, petId: string, code: string, key: string) {
    const result = await withIdempotency(this.redis, `pet-accessory:${petId}`, ownerId, key, async (ledgerKey) => {
      await this.assertAtClinic(ownerId, true);
      const { data: config } = await this.config.get("pets");
      if (!Object.hasOwn(config.accessories, code)) throw new NotFoundException("Không tìm thấy phụ kiện");
      const item = config.accessories[code as keyof PetsConfig["accessories"]];
      return this.db.$transaction(async (tx) => {
        await lockPlayer(tx, ownerId);
        const pet = await this.findOwned(tx, ownerId, petId);
        if (pet.accessories.includes(code)) throw new ConflictException("Bé đã có phụ kiện này");
        if (petBond(pet.affection, config) < item.minBond)
          throw new BadRequestException(`Cần đạt bậc thân ${item.minBond} để mua ${item.name}`);
        await applyLedger(tx, ownerId, [{ currency: "GOLD", delta: -BigInt(item.priceXu) }],
          "PET_BUY", { type: "pet_accessory", id: petId }, ledgerKey);
        return tx.pet.update({ where: { id: petId }, data: { accessories: { push: code } } });
      });
    });
    return { id: result.id, accessories: result.accessories };
  }

  async equipAccessory(ownerId: string, petId: string, code: string | null) {
    const { data: config } = await this.config.get("pets");
    const result = await this.db.$transaction(async (tx) => {
      await lockPlayer(tx, ownerId);
      const pet = await this.findOwned(tx, ownerId, petId);
      if (code !== null && (!Object.hasOwn(config.accessories, code) || !pet.accessories.includes(code)))
        throw new BadRequestException("Bé chưa sở hữu phụ kiện này");
      return tx.pet.update({ where: { id: petId }, data: { accessory: code }, select: { id: true, accessory: true } });
    });
    await this.notify(ownerId);
    return result;
  }

  async streetCare(actorId: string, petId: string, key: string) {
    const target = await this.db.pet.findUnique({ where: { id: petId }, select: { ownerId: true } });
    if (!target || target.ownerId === actorId) throw new NotFoundException("Không tìm thấy thú cưng đi dạo");
    const ownerId = target.ownerId;
    const [{ data: config }, { data: energy }] = await Promise.all([this.config.get("pets"), this.config.get("energy")]);
    const rules = config.streetCare;
    const reactions = await this.db.$transaction(async (tx) => {
      const pair = await lockMarriagePair(tx, actorId, ownerId);
      if (await tx.petStreetCare.findUnique({ where: { actorId_commandKey: { actorId, commandKey: key } } })) return [];
      if (await findPairBlock(tx, actorId, ownerId)) throw new NotFoundException("Không tìm thấy thú cưng đi dạo");
      const [actorRaw, ownerRaw] = await Promise.all([
        this.redis?.get(`presence:${actorId}`), this.redis?.get(`presence:${ownerId}`),
      ]);
      const actorPosition = streetPresence(actorRaw);
      const ownerPosition = streetPresence(ownerRaw);
      if (!actorPosition || !ownerPosition || actorPosition.zoneId !== ownerPosition.zoneId ||
        Math.hypot(actorPosition.x - ownerPosition.x, actorPosition.y - ownerPosition.y) > rules.rangeM)
        throw new BadRequestException("Hãy dắt bé lại gần thú cưng của bạn ngoài phố");
      const [actor, owner] = await Promise.all([actorId, ownerId].map((id) => tx.player.findUniqueOrThrow({
        where: { id }, include: { walkingPet: true },
      })));
      if (!actor?.walkingPet || actor.walkingPet.ownerId !== actorId || owner?.walkingPet?.id !== petId)
        throw new BadRequestException("Cả hai cần đang dắt thú cưng đi dạo");

      const now = new Date();
      const day = getGameDayKey(now);
      const [together, actorTotal, ownerTotal] = await Promise.all([
        tx.petStreetCare.count({ where: { day, ...pair } }),
        ...[actorId, ownerId].map((id) => tx.petStreetCare.count({
          where: { day, OR: [{ playerAId: id }, { playerBId: id }] },
        })),
      ]);
      if (together! >= rules.pairPerDay || actorTotal! >= rules.totalPerDay || ownerTotal! >= rules.totalPerDay)
        throw new ConflictException("Đã hết lượt giao lưu thú cưng hôm nay");
      await tx.petStreetCare.create({ data: { ...pair, day, actorId, commandKey: key } });
      const result = [];
      for (const [player, pet] of [[actor, actor.walkingPet], [owner, owner.walkingPet]] as const) {
        const fed = petIsFed(pet, now);
        if (fed && opensEnergyBuff(pet, rules.affection, config)) {
          const { newEnergy } = await getEffectiveEnergy(tx, player, energy, now);
          await tx.player.update({ where: { id: player.id }, data: { energy: newEnergy, energyUpdatedAt: now } });
        }
        await tx.pet.update({ where: { id: pet.id }, data: { affection: { increment: rules.affection } } });
        result.push({ playerId: player.id, petId: pet.id, fed });
      }
      return result;
    });
    await Promise.all(reactions.map(async (event) => {
      await this.notify(event.playerId);
      await this.redis?.publish(PET_REACTION_EVENT, JSON.stringify(event)).catch(() => undefined);
    }));
    return { ok: true };
  }

  async trick(ownerId: string, petId: string, trick: string) {
    const { data: config } = await this.config.get("pets");
    const pet = await this.findOwned(this.db, ownerId, petId);
    if (!petTrickUnlocked(trick, pet.affection, config))
      throw new BadRequestException("Bé chưa mở trò này");
    if (this.redis && !(await this.redis.set(`pet-trick:${ownerId}`, "1", config.trickCooldownSeconds, true)))
      throw new ConflictException("Chờ bé nghỉ một chút trước khi chơi lại");
    const event = { playerId: ownerId, petId, fed: petIsFed(pet, new Date()), trick };
    await this.redis?.publish(PET_REACTION_EVENT, JSON.stringify(event)).catch(() => undefined);
    return event;
  }

  async careForSpouse(actorId: string, petId: string, key: string, request: { action: "pet" } | { action: "feed"; item?: string }) {
    const pet = await this.db.pet.findUnique({ where: { id: petId }, select: { ownerId: true } });
    if (!pet || pet.ownerId === actorId) throw new NotFoundException("Không tìm thấy thú cưng của bạn đời");
    return request.action === "pet"
      ? this.pet(pet.ownerId, petId, key, actorId)
      : this.feed(pet.ownerId, petId, key, false, request.item, actorId);
  }

  private async lockCarePlayers(tx: Tx, ownerId: string, actorId: string) {
    if (actorId === ownerId) return lockPlayer(tx, ownerId);
    const pair = await lockMarriagePair(tx, actorId, ownerId);
    const marriage = await tx.marriage.findFirst({ where: { ...pair, divorcedAt: null }, select: { id: true } });
    if (!marriage || await findPairBlock(tx, actorId, ownerId))
      throw new NotFoundException("Không tìm thấy thú cưng của bạn đời");
    return tx.player.findUniqueOrThrow({ where: { id: ownerId } });
  }

  async pet(ownerId: string, petId: string, key: string, actorId = ownerId) {
    const result = await withIdempotency(
      this.redis,
      `pet-pet:${petId}`,
      actorId,
      key,
      async () => {
        const [{ data: config }, { data: energy }] = await Promise.all([
          this.config.get("pets"),
          this.config.get("energy"),
        ]);
        return this.db.$transaction(async (tx) => {
          const player = await this.lockCarePlayers(tx, ownerId, actorId);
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
            if (actorId === ownerId) await gainMood(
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
          if (actorId !== ownerId) await tx.farmInteraction.create({
            data: { ownerId, actorId, kind: PET_SPOUSE_CARE.PET, detail: { petId, petName: pet.name }, createdAt: now },
          });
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
    actorId = ownerId,
  ) {
    const result = await withIdempotency(
      this.redis,
      legacy ? "dog-feed" : `pet-feed:${petId}`,
      actorId,
      key,
      async (ledgerKey) => {
        const { data: config } = await this.config.get("pets");
        return this.db.$transaction(async (tx) => {
          const player = await this.lockCarePlayers(tx, ownerId, actorId);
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
            if ((await countInventoryItem(tx, actorId, item)) < 1)
              throw new BadRequestException("Trong túi không còn món này");
            await removeInventoryItem(tx, actorId, item, 1);
          } else {
            await this.pay(
              tx,
              actorId,
              config.species[pet.species].foodPriceXu,
              "PET_FOOD",
              petId,
              ledgerKey,
            );
          }
          if (actorId === ownerId && pet.role === PET_ROLE.GUARD)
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
          if (actorId !== ownerId) await tx.farmInteraction.create({
            data: { ownerId, actorId, kind: PET_SPOUSE_CARE.FEED, detail: { petId, petName: pet.name }, createdAt: now },
          });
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
