import {
  SHIPPER_DRIVING_FAULT,
  type ShipperDrivingFault,
} from "@avoria/contracts";
import {
  HANOI_SIGNALS,
  SIGNAL_PHASE,
  signalPhase,
  HANOI_VEHICLE_FOOTPRINTS,
  hanoiSurfaceAt,
  sweepHanoiVehicle,
  SHIPPER_REVIEW_LINES,
  type ShipperConfig,
  type ShipperReviewKey,
} from "@avoria/game-config";
import type { ShipperPathSample } from "./shipper";

const { RED_LIGHT, CRASH, SIDEWALK, BRAKE, ROUGH, SPEEDING } =
  SHIPPER_DRIVING_FAULT;
export {
  SHIPPER_DRIVING_FAULT,
  type ShipperDrivingFault,
} from "@avoria/contracts";

export interface ShipperDrivingSample extends ShipperPathSample {
  vehicle: string | null;
}

export const shipperRatingKey = (orderId: string) =>
  "shipper:rating:" + orderId;

export function shipperDrivingFaults(
  samples: readonly ShipperDrivingSample[],
  cfg: Pick<
    ShipperConfig,
    "arrivalSampleMs" | "ratingRules" | "trafficSignals"
  >,
): ShipperDrivingFault[] {
  const [current, previous, earlier] = samples;
  if (!current || !previous) return [];
  const speed = speedBetween(previous, current, cfg.arrivalSampleMs);
  if (speed === null) return [];
  const previousSpeed = earlier
    ? speedBetween(earlier, previous, cfg.arrivalSampleMs)
    : null;
  const acceleration =
    earlier && previousSpeed !== null
      ? ((speed - previousSpeed) * 2000) / (current.at - earlier.at)
      : 0;
  const rules = cfg.ratingRules;
  const faults: ShipperDrivingFault[] = [];
  if (speed > cfg.trafficSignals.redLightSpeedMps) {
    for (const line of HANOI_SIGNALS) {
      const before =
        (previous.x - line.x) * line.ux + (previous.y - line.y) * line.uy;
      const after =
        (current.x - line.x) * line.ux + (current.y - line.y) * line.uy;
      // Half-open interval counts an exact stop on the line only on departure.
      if (before < 0 || after >= 0) continue;
      const t = before / (before - after);
      const dx = previous.x + t * (current.x - previous.x) - line.x;
      const dy = previous.y + t * (current.y - previous.y) - line.y;
      if (Math.abs(dx * line.uy - dy * line.ux) > line.halfWidth) continue;
      const at = previous.at + t * (current.at - previous.at);
      if (signalPhase(at, line.axis, cfg.trafficSignals) === SIGNAL_PHASE.RED)
        faults.push(RED_LIGHT);
    }
  }
  if (speed > rules.sidewalkSpeedMps && hanoiSurfaceAt(current) === "sidewalk")
    faults.push(SIDEWALK);
  if (speed > rules.speedLimitMps) faults.push(SPEEDING);
  if (Math.abs(acceleration) > rules.roughMps2) faults.push(ROUGH);
  if (acceleration < -rules.brakeMps2)
    faults.push(
      speed < rules.crashStopMps && earlier && blockedAhead(earlier, current)
        ? CRASH
        : BRAKE,
    );
  return faults;
}

// Khoảng dò trước đầu xe: xe đã bị game chặn sát vật cản nên chỉ cần nhích nhẹ là chạm.
const CRASH_PROBE_M = 0.3;

/** Game chặn xe ngay ở mép vật cản nên server không thấy bước đi xuyên tường; dò thẳng trước đầu xe theo hướng vừa chạy. */
function blockedAhead(from: ShipperDrivingSample, to: ShipperDrivingSample) {
  const vehicle = to.vehicle;
  if (!vehicle || !(vehicle in HANOI_VEHICLE_FOOTPRINTS)) return false;
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (!length) return false;
  const yaw = Math.atan2(dx, dy);
  const probe = {
    x: to.x + (dx / length) * CRASH_PROBE_M,
    y: to.y + (dy / length) * CRASH_PROBE_M,
    yaw,
  };
  return sweepHanoiVehicle(
    { x: to.x, y: to.y, yaw },
    probe,
    vehicle as keyof typeof HANOI_VEHICLE_FOOTPRINTS,
  ).hit;
}

function speedBetween(
  from: ShipperDrivingSample,
  to: ShipperDrivingSample,
  sampleMs: number,
) {
  const elapsed = to.at - from.at;
  const distance = to.meters - from.meters;
  if (
    !from.vehicle ||
    from.vehicle !== to.vehicle ||
    from.cityVisit !== to.cityVisit ||
    elapsed <= 0 ||
    elapsed > sampleMs * 2 ||
    !Number.isFinite(distance) ||
    distance < 0
  )
    return null;
  return (distance * 1000) / elapsed;
}

export function shipperPromisedAt(
  acceptedAt: number,
  deadlineAt: number,
  cfg: Pick<ShipperConfig, "ratingRules">,
) {
  return acceptedAt + (deadlineAt - acceptedAt) * cfg.ratingRules.onTimePct;
}

export function rateShipperDelivery(
  faults: Partial<Record<ShipperDrivingFault, number>>,
  onTime: boolean,
  cfg: Pick<
    ShipperConfig,
    | "ratingWeights"
    | "ratingRules"
    | "ratingPenalties"
    | "reviewLines"
    | "refuseCourtesyLoss"
  >,
  random = Math.random,
  conduct?: {
    wrongPinShare: number;
    refusedIncident: boolean;
    bonusStars: number;
  },
) {
  const loss = (fault: ShipperDrivingFault) =>
    Math.min(1, (faults[fault] ?? 0) * cfg.ratingPenalties[fault]);
  const safetyLoss = Math.min(
    1,
    loss(RED_LIGHT) + loss(CRASH) + loss(SIDEWALK) + loss(BRAKE),
  );
  const comfortLoss = Math.min(1, loss(ROUGH) + loss(SPEEDING));
  const { safety, punctuality, comfort, courtesy } = cfg.ratingWeights;
  const pinLoss = conduct?.wrongPinShare ?? 0;
  const refusalLoss = conduct?.refusedIncident ? cfg.refuseCourtesyLoss : 0;
  const courtesyLoss = Math.min(1, pinLoss + refusalLoss);
  const score =
    (1 - safetyLoss) * safety +
    Number(onTime) * punctuality +
    (1 - comfortLoss) * comfort +
    (1 - courtesyLoss) * courtesy;
  const stars = Math.min(
    5,
    1 +
      (conduct?.bonusStars ?? 0) +
      cfg.ratingRules.starThresholds.filter(
        (threshold) => score + Number.EPSILON >= threshold,
      ).length,
  );
  const reasons: { key: ShipperReviewKey; loss: number }[] = [
    { key: "redLight", loss: loss(RED_LIGHT) * safety },
    { key: "crash", loss: loss(CRASH) * safety },
    { key: "sidewalk", loss: loss(SIDEWALK) * safety },
    { key: "rough", loss: loss(BRAKE) * safety + loss(ROUGH) * comfort },
    { key: "speeding", loss: loss(SPEEDING) * comfort },
    { key: "late", loss: onTime ? 0 : punctuality },
    {
      key: pinLoss >= refusalLoss ? "wrong_code" : "incident_declined",
      loss: courtesyLoss * courtesy,
    },
  ];
  const worst = reasons.reduce((a, b) => (b.loss > a.loss ? b : a));
  const key = worst.loss > 0 ? worst.key : "perfect";
  const lines = cfg.reviewLines[key] ?? SHIPPER_REVIEW_LINES[key];
  const genericLines = lines.filter((line) => !line.includes("{street}"));
  const choices = genericLines.length ? genericLines : lines;
  return {
    stars,
    review: choices[Math.floor(random() * choices.length)]!.replaceAll(
      "{street}",
      "vừa qua",
    ),
  };
}

export { shipperRatingTip } from "@avoria/game-config";
