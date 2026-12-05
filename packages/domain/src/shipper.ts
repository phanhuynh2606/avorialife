import { routeLength, type Point, type ShipperConfig } from "@avoria/game-config";

export const shipperDistance = (route: readonly Point[]): number =>
  routeLength(route);

export function shipperDeadlineSeconds(
  distanceM: number,
  speedMps: number,
  rule: { minSeconds: number },
  timeMultiplier: number,
): number {
  return Math.max(
    rule.minSeconds,
    Math.ceil((distanceM / speedMps) * timeMultiplier),
  );
}

export const SHIPPER_RANK = { NORMAL: "NORMAL", VIP: "VIP" } as const;
export const shipperRank = (reputation: number, threshold: number) =>
  reputation >= threshold ? SHIPPER_RANK.VIP : SHIPPER_RANK.NORMAL;

export const shipperExpired = (nowMs: number, deadlineMs: number): boolean =>
  nowMs >= deadlineMs;
export const shipperSpeedTip = (
  elapsedMs: number,
  durationMs: number,
  tipBefore: number,
): boolean => elapsedMs < durationMs * tipBefore;

export interface ShipperQuote {
  baseXu: number;
  distanceM: number;
  xuPerMeter: number;
  goodsXu: number;
  multiplier: number;
  tipPct: number;
  tipBefore: number;
}

export function shipperRewardXu(
  quote: ShipperQuote,
  elapsedMs?: number,
  durationMs?: number,
): number {
  const fast =
    elapsedMs !== undefined &&
    durationMs !== undefined &&
    shipperSpeedTip(elapsedMs, durationMs, quote.tipBefore);
  const deliveryFee =
    quote.baseXu + Math.round(quote.distanceM * quote.xuPerMeter);
  return (
    quote.goodsXu +
    Math.round(deliveryFee * quote.multiplier * (fast ? 1 + quote.tipPct : 1))
  );
}

export interface ShipperPathSample {
  at: number;
  x: number;
  y: number;
  meters: number;
  cityVisit: string;
}

export const shipperPathKey = (orderId: string) => "shipper:path:" + orderId;
export const shipperMotionKey = (orderId: string) => "shipper:motion:" + orderId;

export function shipperStoppedAt(
  samples: readonly ShipperPathSample[],
  point: { x: number; y: number },
  cityVisit: string,
  since: number,
  now: number,
  cfg: Pick<ShipperConfig, "arrivalRadiusM" | "arrivalMaxSpeed" | "arrivalHoldSeconds" | "arrivalSampleMs">,
): boolean {
  const maxGap = cfg.arrivalSampleMs * 2;
  const inside = (p: ShipperPathSample) =>
    p.at >= since &&
    p.cityVisit === cityVisit &&
    Math.hypot(p.x - point.x, p.y - point.y) <= cfg.arrivalRadiusM;
  const [latest] = samples;
  if (!latest || latest.at > now || now - latest.at > maxGap || !inside(latest)) return false;

  for (let i = 1; i < samples.length; i++) {
    const previous = samples[i]!;
    const next = samples[i - 1]!;
    const elapsed = next.at - previous.at;
    const distance = next.meters - previous.meters;
    if (!inside(previous) || elapsed <= 0 || elapsed > maxGap ||
        !Number.isFinite(distance) || distance < 0 || distance * 1000 > cfg.arrivalMaxSpeed * elapsed)
      return false;
    if (latest.at - previous.at >= cfg.arrivalHoldSeconds * 1000) return true;
  }

  return false;
}
