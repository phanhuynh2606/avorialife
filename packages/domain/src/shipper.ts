import { routeLength, type Point } from "@avoria/game-config";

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
