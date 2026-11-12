import { BadRequestException, Injectable, Optional } from "@nestjs/common";
import { PrismaClient, Prisma } from "@avoria/database";
import {
  countInventoryItem,
  removeInventoryItem,
} from "../../common/inventory";
import { eatFood } from "../../common/food";
import { withIdempotency } from "../../common/idempotency";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  // Ăn sống 1 nông sản trong túi (Cà Rốt, Dâu Tây…): chung trần ăn và tiêu hóa, bị từ chối thì không mất đồ
  public async eatItem(
    playerId: string,
    itemCode: string,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const [{ data: energy }, { data: food }] = await Promise.all([
      this.config.get("energy"),
      this.config.get("food"),
    ]);
    const gain = food.raw[itemCode];
    if (!gain) {
      throw new BadRequestException(
        `Vật phẩm này không ăn sống được: ${itemCode}`,
      );
    }
    return withIdempotency(
      this.redis,
      "eat-item",
      playerId,
      idempotencyKey,
      () =>
        this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          if ((await countInventoryItem(tx, playerId, itemCode)) < 1) {
            throw new BadRequestException(`Không có ${itemCode} trong túi đồ`);
          }
          const eaten = await eatFood(
            tx,
            playerId,
            gain,
            { energy, food },
            now,
          );
          await removeInventoryItem(tx, playerId, itemCode, 1);
          return { itemCode, ...eaten };
        }),
    );
  }
}
