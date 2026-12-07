import { BadRequestException } from "@nestjs/common";
import { shipperPracticeId, shipperStoppedAt } from "@avoria/domain";
import {
  isNearPoi,
  SHIPPER_GEAR_POI,
  SHIPPER_PRACTICE_PARK,
  SHIPPER_PRACTICE_STEP,
  type ShipperConfig,
} from "@avoria/game-config";
import type { RedisTokenService } from "../auth/services/redis-token.service";
import { getCityVisit, readShipperPath } from "./shipper-shift";

const { MOUNT, DRIVE, PARK, APP } = SHIPPER_PRACTICE_STEP;

export async function advanceShipperPractice(
  redis: RedisTokenService,
  playerId: string,
  step: number,
  now: number,
  cfg: ShipperConfig,
) {
  if (step >= APP) return step;
  const visit = await getCityVisit(redis, playerId);
  if (!visit?.vehicle)
    throw new BadRequestException("Hãy lên xe ngoài phố để chạy thử.");

  if (step === MOUNT) {
    if (
      visit.x == null ||
      visit.y == null ||
      !isNearPoi({ x: visit.x, y: visit.y }, SHIPPER_GEAR_POI)
    )
      throw new BadRequestException("Hãy lên xe trước tiệm Chú Bảy.");
    return DRIVE;
  }

  const samples = await readShipperPath(
    redis,
    shipperPracticeId(playerId),
    visit.cityVisit,
  );
  const [latest] = samples;
  const point = SHIPPER_PRACTICE_PARK;
  if (step === DRIVE) {
    if (
      !latest ||
      latest.cityVisit !== visit.cityVisit ||
      !(latest.at <= now && now - latest.at <= cfg.arrivalSampleMs * 2) ||
      !(Math.hypot(latest.x - point.x, latest.y - point.y) <= point.radius)
    )
      throw new BadRequestException("Hãy lái xe tới vòng tròn cạnh cọc tiêu.");
    return PARK;
  }

  if (
    !shipperStoppedAt(samples, point, visit.cityVisit, 0, now, {
      ...cfg,
      arrivalRadiusM: point.radius,
    })
  )
    throw new BadRequestException(
      "Hãy dừng xe đủ thời gian trong vòng tròn rồi xác nhận.",
    );
  return APP;
}
