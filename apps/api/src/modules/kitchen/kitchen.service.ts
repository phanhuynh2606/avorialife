import { BadRequestException, ConflictException, Injectable, Optional } from "@nestjs/common";
import type { StoveRequest } from "@avoria/contracts";
import { PrismaClient, Prisma } from "@avoria/database";
import { CHEF_TITLE, cookingSeconds, dishMastery, FISHING_CONFIG, QuestEvents, type GameplayConfig } from "@avoria/game-config";
import { QuestService } from "../quest/quest.service";
import { recordCollection } from "../retention/retention.service";
import { withAnalyticsTransaction } from "../analytics/record-event";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { withIdempotency } from "../../common/idempotency";
import { grantXp, lockPlayer } from "../../common/player-state";
import { settleBuildJobs } from "../../common/build-jobs";
import {
  addInventoryItem,
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";

type Tx = Prisma.TransactionClient;
/** Món chốt lúc bắt đầu nấu; nhận món dùng đúng số này dù config đổi giữa chừng. */
interface DishResult {
  code: string;
  name: string;
  sellXu: number;
  xp: number;
}

@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
    @Optional() private readonly quest?: QuestService,
  ) {}

  /** Các lò và món đang nấu, kèm công thức đã mở theo cấp người chơi. */
  public async getKitchen(playerId: string, now = new Date()) {
    const { data: cooking } = await this.config.get("cooking");
    const { level, capacity } = await this.prisma.$transaction(async (tx: Tx) => {
      const { level } = await tx.player.findUniqueOrThrow({
        where: { id: playerId },
        select: { level: true },
      });
      const capacity = level >= cooking.unlockLevel
        ? await this.stoveCapacity(tx, playerId, cooking, now)
        : 0;
      return { level, capacity };
    });
    const unlocked = capacity > 0;
    const jobs = await this.prisma.cookingJob.findMany({ where: { playerId } });
    // Số đang có + tên từng nguyên liệu để bảng Bếp hiện "có/cần" mà không phải gọi thêm API túi đồ
    const codes = [...new Set(Object.values(cooking.recipes).flatMap((r) => r.ingredients.flatMap((i) => i.codes)))];
    const [held, defs, counts] = await Promise.all([
      this.prisma.inventoryItem.findMany({
        where: { playerId, storageType: "INVENTORY", shipperOrderId: null, itemDefinition: { code: { in: codes } } },
        select: { quantity: true, itemDefinition: { select: { code: true } } },
      }),
      this.prisma.itemDefinition.findMany({ where: { code: { in: codes } }, select: { code: true, name: true } }),
      this.prisma.collectionEntry.findMany({
        where: { playerId, itemCode: { in: Object.keys(cooking.recipes) } },
        select: { itemCode: true, count: true },
      }),
    ]);
    const collected = new Map(counts.map(row => [row.itemCode, row.count]));
    const names = Object.fromEntries(defs.map((d) => [d.code, d.name]));
    // Vườn mới có thể chưa từng tạo ItemDefinition cho nguyên liệu còn thiếu.
    if (defs.length < codes.length) {
      const [crops, livestock] = await Promise.all([this.config.get("crops"), this.config.get("livestock")]);
      const catalog = [
        ...Object.values(crops.data).map((crop) => ({ code: crop.productCode, name: crop.name })),
        ...Object.values(livestock.data).flatMap((animal) => [animal?.product, animal?.meat?.cut, animal?.oldMeat]),
        ...FISHING_CONFIG.common,
      ];
      for (const item of catalog) {
        if (item && codes.includes(item.code)) names[item.code] ??= item.name;
      }
    }
    const have: Record<string, number> = {};
    for (const h of held) have[h.itemDefinition.code] = (have[h.itemDefinition.code] ?? 0) + h.quantity;
    return {
      unlocked,
      unlockLevel: cooking.unlockLevel,
      have,
      names,
      stoves: Array.from({ length: capacity }, (_, stove) => {
        const job = jobs.find((j) => j.stove === stove);
        return {
          stove,
          cooking: job
            ? {
                jobId: job.id,
                recipeCode: job.recipeCode,
                startedAt: job.startedAt,
                finishAt: job.finishAt,
                ready: job.finishAt <= now,
              }
            : null,
        };
      }),
      recipes: Object.values(cooking.recipes).map((r) => {
        const mastery = dishMastery(collected.get(r.code) ?? 0, cooking);
        return {
          ...r,
          mastery,
          cookSeconds: cookingSeconds(r.cookSeconds, mastery.reductionPct),
          unlocked: unlocked && level >= r.unlockLevel,
        };
      }),
    };
  }

  // Bắt đầu nấu ở lò trống đầu tiên: trừ nguyên liệu (mỗi nhóm lấy lần lượt từng mã) và tạo món trong cùng 1 transaction
  public async cook(
    playerId: string,
    recipeCode: string,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const { data: cooking } = await this.config.get("cooking");
    const recipe = cooking.recipes[recipeCode];
    if (!recipe) throw new BadRequestException(`Không có món ${recipeCode}`);

    return this.inTx(playerId, "kitchen-cook", idempotencyKey, async (tx) => {
      const player = await lockPlayer(tx, playerId);
      if (player.level < cooking.unlockLevel)
        throw new BadRequestException(`Bếp mở ở Cấp ${cooking.unlockLevel}`);
      if (player.level < recipe.unlockLevel)
        throw new BadRequestException(
          `Cần đạt Cấp ${recipe.unlockLevel} (hiện tại Cấp ${player.level})`,
        );

      const capacity = await this.stoveCapacity(tx, playerId, cooking, now);
      const busy = new Set(
        (await tx.cookingJob.findMany({ where: { playerId } })).map(
          (j) => j.stove,
        ),
      );
      const stove = Array.from({ length: capacity }, (_, i) => i).find(
        (i) => !busy.has(i),
      );
      if (stove === undefined)
        throw new BadRequestException({
          message:
            capacity === 1
              ? "Lò đang bận. Nâng nhà lên cấp 3 để mở lò thứ hai."
              : "Các lò đều đang nấu",
          code: "STOVES_BUSY",
        });

      const consumed: Record<string, number> = {};
      for (const ing of recipe.ingredients) {
        let need = ing.quantity;
        for (const code of ing.codes) {
          const take = Math.min(
            need,
            await countInventoryItem(tx, playerId, code),
          );
          if (take > 0) {
            await removeInventoryItem(tx, playerId, code, take);
            consumed[code] = (consumed[code] ?? 0) + take;
            need -= take;
          }
        }
        if (need > 0)
          throw new BadRequestException({
            message: `Thiếu nguyên liệu: cần ${ing.quantity} ${ing.codes.join(" hoặc ")}`,
            code: "MISSING_INGREDIENT",
          });
      }

      const entry = await tx.collectionEntry.findUnique({
        where: { playerId_itemCode: { playerId, itemCode: recipeCode } },
        select: { count: true },
      });
      const { reductionPct } = dishMastery(entry?.count ?? 0, cooking);
      const result: DishResult = {
        code: recipe.code,
        name: recipe.name,
        sellXu: recipe.sellXu,
        xp: recipe.xp,
      };
      const job = await tx.cookingJob.create({
        data: {
          playerId,
          stove,
          recipeCode,
          consumed,
          result: result as unknown as Prisma.InputJsonValue,
          startedAt: now,
          finishAt: new Date(now.getTime() + cookingSeconds(recipe.cookSeconds, reductionPct) * 1000),
        },
      });
      await this.quest?.track(playerId, QuestEvents.COOK, 1, recipeCode, tx);
      return { stove, jobId: job.id, recipeCode, consumed, finishAt: job.finishAt };
    });
  }

  // Nhận món đã chín vào túi + XP; túi đầy thì từ chối và món vẫn nằm trong lò
  public async collect(
    playerId: string,
    selection: StoveRequest,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const [{ data: inv }, { data: cooking }] = await Promise.all([
      this.config.get("inventory"),
      this.config.get("cooking"),
    ]);
    return this.inTx(
      playerId,
      "kitchen-collect",
      idempotencyKey,
      async (tx) => {
        await lockPlayer(tx, playerId);
        const job = await this.jobAt(tx, playerId, selection);
        if (job.finishAt > now) throw new BadRequestException("Món chưa chín");
        const dish = job.result as unknown as DishResult;
        await addInventoryItem(
          tx,
          playerId,
          {
            code: dish.code,
            name: dish.name,
            type: "FOOD",
            // Giá lấy từ config hiện hành: giá ghi vào item_definitions dùng chung, giá chốt cũ sẽ đè giá Admin vừa sửa
            sellPriceGold: cooking.recipes[dish.code]?.sellXu ?? dish.sellXu,
          },
          1,
          inv,
        );
        await tx.cookingJob.delete({ where: { id: job.id } });
        const { count } = await recordCollection(tx, playerId, dish.code, 1);
        if (count >= cooking.dishGold)
          await tx.playerTitle.createMany({
            data: [{ playerId, titleCode: CHEF_TITLE.code }],
            skipDuplicates: true,
          });
        const { player } = await grantXp(tx, playerId, dish.xp, (await this.config.get("energy")).data.needs);
        return {
          stove: job.stove,
          dish: dish.code,
          xpGained: dish.xp,
          level: player.level,
        };
      },
    );
  }

  // Hủy trước khi chín: trả đủ 100% đúng các nguyên liệu đã lấy
  public async cancel(
    playerId: string,
    selection: StoveRequest,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const { data: inv } = await this.config.get("inventory");
    return this.inTx(playerId, "kitchen-cancel", idempotencyKey, async (tx) => {
      await lockPlayer(tx, playerId);
      const job = await this.jobAt(tx, playerId, selection);
      if (job.finishAt <= now)
        throw new BadRequestException("Món đã chín, hãy nhận món");
      const consumed = job.consumed as Record<string, number>;
      for (const [code, qty] of Object.entries(consumed)) {
        const def = await tx.itemDefinition.findUniqueOrThrow({
          where: { code },
        });
        await addInventoryItem(
          tx,
          playerId,
          {
            code,
            name: def.name,
            type: def.type,
            sellPriceGold: Number(def.sellPriceGold),
            isTradeable: def.isTradeable,
          },
          qty,
          inv,
        );
      }
      await tx.cookingJob.delete({ where: { id: job.id } });
      return { stove: job.stove, refunded: consumed };
    });
  }

  private async stoveCapacity(
    tx: Tx,
    playerId: string,
    cooking: GameplayConfig["cooking"],
    now: Date,
  ) {
    await settleBuildJobs(tx, playerId, now);
    const house = await tx.home.findUniqueOrThrow({ where: { playerId } });
    const tier = house.houseLevel >= 3 ? 3 : house.houseLevel === 2 ? 2 : 1;
    return cooking.stovesByHouseTier[tier];
  }

  private async jobAt(tx: Tx, playerId: string, { stove, jobId }: StoveRequest) {
    const job = await tx.cookingJob.findUnique({
      where: { playerId_stove: { playerId, stove } },
    });
    if (!job) throw new BadRequestException("Lò này đang trống");
    // jobId tuỳ chọn: tab bản cũ chưa gửi vẫn chạy trong lúc deploy, client mới luôn gửi để chặn nhầm món
    if (jobId && job.id !== jobId)
      throw new ConflictException("Món trong lò đã thay đổi, hãy tải lại bếp");
    return job;
  }

  private inTx<T>(
    playerId: string,
    scope: string,
    idempotencyKey: string,
    run: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    return withIdempotency(this.redis, scope, playerId, idempotencyKey, () =>
      withAnalyticsTransaction(this.prisma, (tx: Tx) => run(tx)),
    );
  }
}
