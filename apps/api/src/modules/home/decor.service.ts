import { BadRequestException, ConflictException, Injectable, Optional, NotFoundException } from "@nestjs/common";
import { applyLedger, PrismaClient, Prisma } from "@avoria/database";
import { DEFAULT_BANNED_WORDS, DECOR_CONFIG, decorPlaceError, decorRect } from "@avoria/game-config";
import { maskBannedWords } from "@avoria/domain";
import { withIdempotency } from "../../common/idempotency";
import { RedisTokenService } from "../auth/services/redis-token.service";
import type { DecorPlaceRequest, PlaqueRequest, GardenCollection } from "@avoria/contracts";
import { GameConfigService } from "../game-config/game-config.service";
import { lockPlayerRow } from "../../common/player-state";
import { addInventoryItem, countInventoryItem, removeInventoryItem } from "../../common/inventory";

type Tx = Prisma.TransactionClient;

/** Đồ trang trí trong vườn (PD-41): đặt trừ 1 món trong túi, cất trả lại túi; không tốn Thể lực. */
@Injectable()
export class DecorService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  public async collection(playerId: string): Promise<GardenCollection> {
    const { sets, pointsPerItem, pointsPerSet, plaque, items } = DECOR_CONFIG;
    const codes = Object.keys(items);
    const [bag, placed, sign] = await this.prisma.$transaction([
      this.prisma.inventoryItem.findMany({
        where: { playerId, quantity: { gt: 0 }, itemDefinition: { code: { in: codes } },
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        select: { itemDefinition: { select: { code: true } } },
      }),
      this.prisma.decorPlacement.findMany({ where: { playerId, itemCode: { in: codes } }, select: { itemCode: true } }),
      this.prisma.gardenPlaque.findUnique({ where: { playerId } }),
    ], { isolationLevel: "RepeatableRead" });
    const owned = new Set([...bag.map(i => i.itemDefinition.code), ...placed.map(p => p.itemCode)]);
    const progress = sets.map(({ name, codes }) => ({
      name, missing: codes.filter(code => !owned.has(code)).map(code => items[code]!.name),
    }));
    return {
      points: owned.size * pointsPerItem + progress.filter(s => !s.missing.length).length * pointsPerSet,
      maxPoints: codes.length * pointsPerItem + sets.length * pointsPerSet,
      sets: progress,
      inscription: sign?.inscription ?? null,
      costXu: sign ? plaque.renameXu : plaque.buyXu,
    };
  }

  public engrave(playerId: string, { inscription, previous }: PlaqueRequest, key: string) {
    return withIdempotency(this.redis, "garden-plaque", playerId, key, ledgerKey =>
      this.prisma.$transaction(async tx => {
        await lockPlayerRow(tx, playerId);
        const where = { playerId };
        const sign = await tx.gardenPlaque.findUnique({ where });
        if ((sign?.inscription ?? null) !== previous)
          throw new ConflictException("Hoành Phi đã thay đổi. Hãy mở lại bộ sưu tập.");
        if (previous === inscription) throw new BadRequestException("Chữ khắc chưa thay đổi");
        const words = await tx.chatBannedWord.findMany({ select: { word: true } });
        if (maskBannedWords(inscription, [...DEFAULT_BANNED_WORDS, ...words.map(w => w.word)]) !== inscription)
          throw new BadRequestException("Chữ khắc chứa từ không phù hợp");
        const cost = sign ? DECOR_CONFIG.plaque.renameXu : DECOR_CONFIG.plaque.buyXu;
        await applyLedger(tx, playerId, [{ currency: "GOLD", delta: -BigInt(cost) }],
          "BUILD", { type: "garden-plaque", id: playerId }, ledgerKey);
        await tx.gardenPlaque.upsert({ where, create: { playerId, inscription }, update: { inscription } });
        return { inscription };
      }),
    );
  }

  public list(playerId: string) {
    return this.prisma.decorPlacement.findMany({
      where: { playerId },
      select: { id: true, itemCode: true, x: true, z: true, rot: true },
      orderBy: { createdAt: "asc" },
    });
  }

  public async place(playerId: string, req: DecorPlaceRequest) {
    const item = DECOR_CONFIG.items[req.itemCode];
    if (!item) throw new BadRequestException("Món này không phải đồ trang trí");
    await this.prisma.$transaction(async (tx: Tx) => {
      // khóa người chơi: 2 lần đặt song song không cùng chiếm 1 chỗ
      await lockPlayerRow(tx, playerId);
      const placed = await tx.decorPlacement.findMany({ where: { playerId } });
      const moving = req.id ? placed.find((p) => p.id === req.id) : undefined;
      if (req.id && (!moving || moving.itemCode !== req.itemCode)) throw new NotFoundException("Không tìm thấy món đã đặt");
      if (!moving && placed.length >= DECOR_CONFIG.maxPlaced)
        throw new BadRequestException(`Vườn đặt tối đa ${DECOR_CONFIG.maxPlaced} món trang trí`);
      const others = placed
        .filter((p) => p.id !== req.id && DECOR_CONFIG.items[p.itemCode])
        .map((p) => decorRect(DECOR_CONFIG.items[p.itemCode]!, p.x, p.z, p.rot));
      const err = decorPlaceError(decorRect(item, req.x, req.z, req.rot), others);
      if (err) throw new BadRequestException(err);
      if (moving) {
        await tx.decorPlacement.update({ where: { id: moving.id }, data: { x: req.x, z: req.z, rot: req.rot } });
        return;
      }
      if ((await countInventoryItem(tx, playerId, req.itemCode)) < 1)
        throw new BadRequestException(`Trong túi không có ${item.name}`);
      await removeInventoryItem(tx, playerId, req.itemCode, 1);
      await tx.decorPlacement.create({ data: { playerId, itemCode: req.itemCode, x: req.x, z: req.z, rot: req.rot } });
    });
    return this.list(playerId);
  }

  /** Cất món về túi; túi đầy thì addInventoryItem từ chối và món vẫn nằm ngoài vườn. */
  public async remove(playerId: string, id: string) {
    const inv = (await this.config.get("inventory")).data;
    await this.prisma.$transaction(async (tx: Tx) => {
      await lockPlayerRow(tx, playerId);
      const p = await tx.decorPlacement.findFirst({ where: { id, playerId } });
      if (!p) throw new NotFoundException("Không tìm thấy món đã đặt");
      await tx.decorPlacement.delete({ where: { id } });
      const name = DECOR_CONFIG.items[p.itemCode]?.name ?? p.itemCode;
      await addInventoryItem(tx, playerId, { code: p.itemCode, name: `${name} (trang trí)`, type: "MATERIAL", isTradeable: false }, 1, inv);
    });
    return this.list(playerId);
  }
}
