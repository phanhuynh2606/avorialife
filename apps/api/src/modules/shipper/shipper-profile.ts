import { BadRequestException, ConflictException } from "@nestjs/common";
import { SHIPPER_PROFILE_OP, type ShipperProfileOp } from "@avoria/contracts";
import {
  applyLedger,
  closeShipperShift,
  type Prisma,
  type PrismaClient,
} from "@avoria/database";
import {
  SHIPPER_CLASS_LICENSE,
  SHIPPER_GEAR_POI,
  SHIPPER_MISSION,
  SHIPPER_REGISTER_POI,
  shipperClassAtLeast,
  shipperUnlockLevel,
  type ShipperClass,
  type ShipperConfig,
} from "@avoria/game-config";
import { withIdempotency } from "../../common/idempotency";
import { lockPlayer } from "../../common/player-state";
import { assertNearPoi } from "../../common/poi-range";
import type { RedisTokenService } from "../auth/services/redis-token.service";
import type { GameConfigService } from "../game-config/game-config.service";
import { advanceShipperPractice } from "./shipper-practice";

export function ownedShipperVehicles(
  tx: Prisma.TransactionClient,
  playerId: string,
) {
  return tx.playerVehicle.findMany({
    where: { playerId },
    select: { kind: true },
  });
}

export function requireShipperClassLevel(
  cfg: ShipperConfig,
  rank: ShipperClass,
  level: number,
) {
  const unlock = shipperUnlockLevel(cfg, rank);
  if (level < unlock)
    throw new BadRequestException(`Hạng xe này mở ở Cấp ${unlock}`);
}

/** Hồ sơ nghề: đăng ký, nhận đồ nghề, nâng hạng, tạm nghỉ/quay lại. */
export function updateShipperProfile(
  prisma: PrismaClient,
  config: GameConfigService,
  redis: RedisTokenService,
  playerId: string,
  op: ShipperProfileOp,
  key: string,
  vehicleClass?: Exclude<ShipperClass, "BIKE">,
) {
  return withIdempotency(
    redis,
    `shipper-profile-${op}`,
    playerId,
    key,
    async (ledgerKey) => {
      if (op === SHIPPER_PROFILE_OP.REGISTER)
        await assertNearPoi(redis, playerId, SHIPPER_REGISTER_POI);
      if (op === SHIPPER_PROFILE_OP.GEAR)
        await assertNearPoi(redis, playerId, SHIPPER_GEAR_POI);
      if (op === SHIPPER_PROFILE_OP.RANK)
        await assertNearPoi(redis, playerId, SHIPPER_REGISTER_POI);
      const [{ data: cfg }, { data: vehicles }] = await Promise.all([
        config.get("shipper"),
        config.get("vehicles"),
      ]);
      await prisma.$transaction(async (tx) => {
        const player = await lockPlayer(tx, playerId);
        const profile = await tx.shipperProfile.findUnique({
          where: { playerId },
        });
        const now = new Date();
        if (op === SHIPPER_PROFILE_OP.REGISTER) {
          if (profile?.registeredAt)
            throw new ConflictException("Bạn đã đăng ký nghề Shipper");
          if (player.level < cfg.unlockLevel)
            throw new BadRequestException(
              `Shipper mở ở cấp ${cfg.unlockLevel}`,
            );
          const owned = await ownedShipperVehicles(tx, playerId);
          if (!owned.some(({ kind }) => Object.hasOwn(vehicles, kind)))
            throw new BadRequestException(
              "Bạn cần có xe (xe đạp trở lên) để đăng ký nghề",
            );
          if (cfg.registrationFeeXu > 0)
            await applyLedger(
              tx,
              playerId,
              [{ currency: "GOLD", delta: -BigInt(cfg.registrationFeeXu) }],
              "SHIPPER_REGISTRATION",
              { type: "shipper", id: "register" },
              ledgerKey,
            );
          return tx.shipperProfile.upsert({
            where: { playerId },
            create: { playerId, registeredAt: now },
            update: { registeredAt: now },
          });
        }
        if (!profile?.registeredAt)
          throw new BadRequestException(
            "Bạn chưa đăng ký nghề Shipper ở Văn phòng Phường",
          );
        if (op === SHIPPER_PROFILE_OP.PRACTICE) {
          if (!profile.gearIssuedAt)
            throw new BadRequestException(
              "Hãy nhận đồ nghề từ Chú Bảy trước khi chạy thử.",
            );
          const tutorialStep = await advanceShipperPractice(
            redis,
            playerId,
            profile.tutorialStep,
            now.getTime(),
            cfg,
          );
          if (tutorialStep !== profile.tutorialStep)
            await tx.shipperProfile.update({
              where: { playerId },
              data: { tutorialStep },
            });
          return;
        }
        if (op === SHIPPER_PROFILE_OP.GEAR) {
          if (profile.gearIssuedAt) return;
          return tx.shipperProfile.update({
            where: { playerId },
            data: { gearIssuedAt: now },
          });
        }
        if (
          op === SHIPPER_PROFILE_OP.PAUSE ||
          op === SHIPPER_PROFILE_OP.RESUME
        ) {
          if (op === SHIPPER_PROFILE_OP.PAUSE) {
            const shift = await tx.shipperShift.findFirst({
              where: { playerId, endedAt: null },
            });
            if (shift) await closeShipperShift(tx, shift, now);
          }
          return tx.shipperProfile.update({
            where: { playerId },
            data: {
              pausedAt:
                op === SHIPPER_PROFILE_OP.PAUSE
                  ? (profile.pausedAt ?? now)
                  : null,
            },
          });
        }
        // Nâng hạng: cần bằng lái tương ứng (thi ở Trung tâm sát hạch, S2-13)
        if (!vehicleClass) throw new BadRequestException("Thiếu hạng cần nâng");
        requireShipperClassLevel(cfg, vehicleClass, player.level);
        if (profile.missionStep < SHIPPER_MISSION.M5)
          throw new BadRequestException(
            "Hoàn thành bốn nhiệm vụ nhập môn trước khi nâng hạng",
          );
        if (
          shipperClassAtLeast(
            profile.vehicleClass as ShipperClass,
            vehicleClass,
          )
        )
          throw new ConflictException("Hồ sơ đã ở hạng này");
        const license = SHIPPER_CLASS_LICENSE[vehicleClass];
        if (!player.drivingLicenses.includes(license))
          throw new BadRequestException(`Cần bằng lái ${license} để nâng hạng`);
        const fee = cfg.rankUpFeeXu[vehicleClass];
        if (fee > 0)
          await applyLedger(
            tx,
            playerId,
            [{ currency: "GOLD", delta: -BigInt(fee) }],
            "SHIPPER_REGISTRATION",
            { type: "shipper", id: `rank:${vehicleClass}` },
            ledgerKey,
          );
        return tx.shipperProfile.update({
          where: { playerId },
          data: { vehicleClass, boardExpiresAt: null },
        });
      });
      return { op };
    },
  );
}
