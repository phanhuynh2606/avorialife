import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { PrismaClient, Prisma, applyLedger } from "@avoria/database";
import {
  REST_CONFIG,
  WORLD_CONFIG,
  getGameDayStart,
} from "@avoria/game-config";
import { GameConfigService } from "../game-config/game-config.service";
import { RedisTokenService } from "../auth/services/redis-token.service";
import { withIdempotency } from "../../common/idempotency";
import { getEffectiveEnergy, lockPlayer } from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";

type Tx = Prisma.TransactionClient;

@Injectable()
export class CityService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: GameConfigService,
    private readonly redis: RedisTokenService,
  ) {}

  /** Bắt đầu 1 khối nghỉ 10 phút hồi Thể lực ×2 tại Trà Đá Bà Tư (5 Xu) hoặc Công Viên Bến Sen (Lv 13, miễn phí). */
  public async startRest(
    playerId: string,
    poiCode: "tra_da_ba_tu" | "cong_vien",
    idempotencyKey: string,
    now = new Date(),
  ) {
    await assertNearPoi(this.redis, playerId, poiCode);
    const { data: energyCfg } = await this.config.get("energy");
    return withIdempotency(
      this.redis,
      `city-rest-${poiCode}`,
      playerId,
      idempotencyKey,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          if (poiCode === "cong_vien" && player.level < REST_CONFIG.parkUnlockLevel) {
            throw new BadRequestException(
              `Ghế đá Công Viên mở ở Cấp ${REST_CONFIG.parkUnlockLevel}`,
            );
          }
          if (player.restUntil && player.restUntil > now) {
            throw new BadRequestException("Đang trong lượt nghỉ, chờ hết lượt rồi bấm lại");
          }
          const dayStart = getGameDayStart(now);
          const used =
            player.restDay?.getTime() === dayStart.getTime()
              ? player.restMinutesToday
              : 0;
          if (used + REST_CONFIG.blockMinutes > REST_CONFIG.maxMinutesPerDay) {
            throw new BadRequestException(
              `Hôm nay đã nghỉ đủ ${REST_CONFIG.maxMinutesPerDay} phút`,
            );
          }

          // Chốt phần hồi trước đó và kiểm Thể lực trước khi trừ Xu / tính phút nghỉ
          const eff = getEffectiveEnergy(player, energyCfg, now);
          if (eff.newEnergy >= player.maxEnergy) {
            throw new BadRequestException("Thể lực đang đầy, chưa cần nghỉ ngơi");
          }

          let remainingGold: number | undefined;
          if (poiCode === "tra_da_ba_tu") {
            const wallet = await applyLedger(
              tx,
              playerId,
              [{ currency: "GOLD", delta: -BigInt(REST_CONFIG.teaPriceXu) }],
              "REST_BUY",
              { type: "rest", id: poiCode },
              ledgerKey,
            );
            remainingGold = Number(wallet.gold);
          }

          const restUntil = new Date(
            now.getTime() + REST_CONFIG.blockMinutes * 60_000,
          );
          const restMinutesToday = used + REST_CONFIG.blockMinutes;
          await tx.player.update({
            where: { id: playerId },
            data: {
              energy: eff.newEnergy,
              energyUpdatedAt: eff.anchor,
              restUntil,
              restMinutesToday,
              restDay: dayStart,
            },
          });
          return {
            poiCode,
            restUntil,
            restMinutesToday,
            maxMinutesPerDay: REST_CONFIG.maxMinutesPerDay,
            remainingGold,
          };
        }),
    );
  }

  /** Mua xe đạp 800 Xu tại Tiệm Xe Đạp Chú Bảy (Lv 6, mua 1 lần). */
  public async buyBicycle(
    playerId: string,
    idempotencyKey: string,
    now = new Date(),
  ) {
    await assertNearPoi(this.redis, playerId, "tiem_xe_dap");
    return withIdempotency(
      this.redis,
      "city-bicycle",
      playerId,
      idempotencyKey,
      (ledgerKey) =>
        this.prisma.$transaction(async (tx: Tx) => {
          const player = await lockPlayer(tx, playerId);
          if (player.bicycleAt) {
            throw new ConflictException("Bạn đã có xe đạp rồi");
          }
          if (player.level < WORLD_CONFIG.bicycleMinLevel) {
            throw new BadRequestException(
              `Xe đạp mở ở Cấp ${WORLD_CONFIG.bicycleMinLevel}`,
            );
          }
          const wallet = await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -BigInt(REST_CONFIG.bicyclePriceXu) }],
            "SHOP_BUY",
            { type: "bicycle", id: "bicycle" },
            ledgerKey,
          );
          await tx.player.update({
            where: { id: playerId },
            data: { bicycleAt: now },
          });
          return {
            bicycleAt: now,
            remainingGold: Number(wallet.gold),
          };
        }),
    );
  }
}
