import { BadRequestException } from "@nestjs/common";
import type { ShipperShift } from "@avoria/contracts";
import {
  shipperShiftReport,
  type ShipperShift as StoredShift,
} from "@avoria/database";
import {
  shipperMotionKey,
  shipperPathKey,
  shipperStoppedAt,
  type ShipperPathSample,
} from "@avoria/domain";
import { POIS, type Point, type ShipperConfig } from "@avoria/game-config";
import type { RedisTokenService } from "../auth/services/redis-token.service";

export function shiftView(shift: StoredShift): ShipperShift;
export function shiftView(shift: StoredShift | null): ShipperShift | null;
export function shiftView(shift: StoredShift | null): ShipperShift | null {
  return (
  shift && {
    id: shift.id,
    startedAt: shift.startedAt.toISOString(),
    endedAt: shift.endedAt?.toISOString() ?? null,
    ...shipperShiftReport(shift),
  });
}
export async function getCityVisit(redis: RedisTokenService, playerId: string) {
  const raw = await redis.get("presence:" + playerId);
  if (!raw) return null;
  const p: {
    cityVisit?: string;
    indoors?: boolean;
    zoneId?: string;
    vehicle?: string;
    x?: number;
    y?: number;
  } = JSON.parse(raw);
  return p.zoneId && !p.indoors && p.cityVisit
    ? { ...p, cityVisit: p.cityVisit }
    : null;
}

export async function assertStopped(
  redis: RedisTokenService,
  playerId: string,
  orderId: string,
  code: string,
  since: Date,
  now: Date | undefined,
  cfg: ShipperConfig,
  parking?: Point,
  vehicle?: string,
  stop?: Point,
) {
  const point = parking ?? stop ?? POIS.find((poi) => poi.code === code)?.at;
  const visit = await getCityVisit(redis, playerId);
  if (point && visit) {
    const samples = await readShipperPath(redis, orderId, visit.cityVisit);
    const wrongVehicle = vehicle === undefined ? -1 : samples.findIndex((sample) => sample.vehicle !== vehicle);
    if (shipperStoppedAt(wrongVehicle < 0 ? samples : samples.slice(0, wrongVehicle),
      point, visit.cityVisit, since.getTime(), (now ?? new Date()).getTime(),
      parking ? { ...cfg, arrivalRadiusM: cfg.handoffRadiusM } : cfg))
      return;
  }
  throw new BadRequestException(
    "Hãy dừng xe đủ thời gian trong vùng điểm lấy hoặc giao hàng",
  );
}

export async function readShipperPath(redis: RedisTokenService, orderId: string, cityVisit: string) {
  const samples = (await redis.readList(shipperPathKey(orderId))).map(
    (sample): ShipperPathSample => JSON.parse(sample),
  );
  const rawMotion = await redis.get(shipperMotionKey(orderId));
  const motion: ShipperPathSample | null = rawMotion ? JSON.parse(rawMotion) : null;
  const latest = samples[0];
  // Ghép chuyển động mới hơn để không xác nhận bằng mẫu dừng trước khi xe chạy lại.
  if (
    motion &&
    latest &&
    motion.cityVisit === cityVisit &&
    (motion.at > latest.at ||
      (motion.at === latest.at && motion.meters > latest.meters))
  ) {
    samples.unshift(motion);
  }
  return samples;
}
