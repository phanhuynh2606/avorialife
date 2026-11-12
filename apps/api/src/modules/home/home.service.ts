import { BadRequestException, Injectable, Optional } from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import { GameplayConfig, getChestSlots } from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { withIdempotency } from "../../common/idempotency";
import { lockPlayer } from "../../common/player-state";
import { settleBuildJobs } from "../../common/build-jobs";

type Tx = Prisma.TransactionClient;
type HomeConfig = GameplayConfig["home"];

@Injectable()
export class HomeService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  /** Nhà hiện tại: cấp, số ô rương, tính năng đã mở, bậc kế và job đang xây; job tới giờ thì chốt luôn. */
  public async getHouse(playerId: string, now = new Date()) {
    const { data: cfg } = await this.config.get("home");
    return this.prisma.$transaction(async (tx: Tx) => {
      await settleBuildJobs(tx, playerId, now);
      return this.view(tx, playerId, cfg);
    });
  }

  // Bắt đầu nâng nhà lên bậc kế: trừ Xu ngay, xong sau buildMinutes; đang xây thì từ chối
  public async upgradeHouse(
    playerId: string,
    idempotencyKey: string,
    now = new Date(),
  ) {
    const { data: cfg } = await this.config.get("home");
    return withIdempotency(
      this.redis,
      "house-upgrade",
      playerId,
      idempotencyKey,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          await settleBuildJobs(tx, playerId, now);
          if (await this.activeJob(tx, playerId)) {
            throw new BadRequestException({
              message: "Nhà đang được xây",
              code: "BUILD_IN_PROGRESS",
            });
          }
          const house = await tx.home.findUniqueOrThrow({
            where: { playerId },
          });
          const next = cfg.houseLevels.find(
            (l) => l.level === house.houseLevel + 1,
          );
          if (!next) throw new BadRequestException("Nhà đã đạt cấp tối đa");
          if (player.level < next.unlockLevel) {
            throw new BadRequestException(
              `Cần đạt Cấp ${next.unlockLevel} (hiện tại Cấp ${player.level})`,
            );
          }

          await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -BigInt(next.costXu) }],
            "BUILD",
            { type: "house", id: house.id },
            ledgerKey,
          );
          await tx.buildJob.create({
            data: {
              playerId,
              target: "HOUSE",
              toLevel: next.level,
              startedAt: now,
              finishAt: new Date(now.getTime() + next.buildMinutes * 60_000),
            },
          });
          return this.view(tx, playerId, cfg);
        }),
    );
  }

  private activeJob(tx: Tx, playerId: string) {
    return tx.buildJob.findFirst({
      where: { playerId, target: "HOUSE", completedAt: null },
    });
  }

  private async view(tx: Tx, playerId: string, cfg: HomeConfig) {
    const house = await tx.home.findUniqueOrThrow({ where: { playerId } });
    const job = await this.activeJob(tx, playerId);
    const reached = cfg.houseLevels.filter((l) => l.level <= house.houseLevel);
    return {
      level: house.houseLevel,
      chestSlots: getChestSlots(cfg, house.houseLevel),
      unlocks: reached.flatMap((l) => l.unlocks),
      next:
        cfg.houseLevels.find((l) => l.level === house.houseLevel + 1) ?? null,
      building: job ? { toLevel: job.toLevel, finishAt: job.finishAt } : null,
    };
  }
}
