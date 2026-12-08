import {
  SHIPPER_GOODS_SOURCE,
  SHIPPER_CAR_KIND,
  SHIPPER_INCIDENT_ACTION as A,
  type ShipperIncidentAction,
  type ShipperOffer,
} from "@avoria/contracts";
import {
  SHIPPER_INCIDENT as I,
  SHIPPER_INCIDENT_TEXT,
  SHIPPER_KIND,
  SHIPPER_NO_SHOW_CALLS,
  SHIPPER_WAIT_GRACE_SECONDS,
  type ShipperConfig,
} from "@avoria/game-config";
import { z } from "zod";

export const SHIPPER_INCIDENT_PHASE = {
  ARMED: "armed",
  PROMPT: "prompt",
  WAIT: "wait",
  DETOUR: "detour",
  RETURN: "return",
  DONE: "done",
} as const;
const P = SHIPPER_INCIDENT_PHASE;
const count = z.number().int().nonnegative();
export const ShipperIncidentStateSchema = z.object({
  code: z.nativeEnum(I),
  phase: z.nativeEnum(P),
  lineIndex: count,
  readyAt: z.number().nullable().default(null),
  calls: count.default(0),
  absent: z.boolean().default(false),
  accepted: z.boolean().nullable().default(null),
  bonusXu: count.default(0),
  starDelta: z.number().int().default(0),
  tipDelta: z.number().int().default(0),
  speedMps: z.number().positive().nullable().default(null),
  waitSeconds: count.default(0),
  extraSeconds: count.default(0),
  compensationPct: z.number().min(0).max(1),
  noShowWaitSeconds: count,
  acceptXu: count.default(0),
  acceptStars: count.default(0),
  acceptTip: count.default(0),
  refuseTip: count.default(0),
  route: z
    .object({
      poi: z.string(),
      distanceM: z.number().positive(),
      rewardXu: z.number().int().positive(),
      durationSeconds: z.number().int().positive(),
    })
    .nullable()
    .default(null),
});
export type ShipperIncidentState = z.infer<typeof ShipperIncidentStateSchema>;

export function drawShipperIncident(
  cfg: ShipperConfig,
  offer: ShipperOffer,
  random: () => number,
) {
  if (offer.mission || random() >= cfg.incidentChance) return null;
  const { incidents } = cfg;
  const kind =
    offer.kind === SHIPPER_CAR_KIND.GROUP
      ? SHIPPER_KIND.PASSENGER
      : offer.kind === SHIPPER_CAR_KIND.BULKY
        ? SHIPPER_KIND.AGRI
        : offer.kind;
  const choices = Object.values(I).filter((code) => {
    if (offer.goodsSource === SHIPPER_GOODS_SOURCE.PARCEL &&
      (code === I.CHANGE_DROPOFF || code === I.EXTRA_STOP || code === I.SLOW_KITCHEN)) return false;
    const rule = incidents[code];
    const compatible =
      code === I.CARSICK
        ? kind === SHIPPER_KIND.PASSENGER
        : code === I.SLOW_KITCHEN
          ? kind === SHIPPER_KIND.FOOD
          : kind !== SHIPPER_KIND.PASSENGER;
    return compatible && rule.kinds.includes(kind) && rule.weight > 0;
  });
  const total = choices.reduce((sum, code) => sum + incidents[code].weight, 0);
  let draw = random() * total;
  const code = choices.find((entry) => (draw -= incidents[entry].weight) < 0);
  if (!code) return null;
  const initial = {
    code,
    phase: P.ARMED,
    lineIndex: Math.floor(random() * SHIPPER_INCIDENT_TEXT[code].prompt.length),
    compensationPct: incidents.NO_SHOW.accept.compensationPct,
    noShowWaitSeconds: incidents.NO_SHOW.accept.noShowWaitSeconds,
  };
  const terms = () => {
    switch (code) {
      case I.EXTRA_STOP:
        return {
          acceptXu: incidents.EXTRA_STOP.accept.bonusXu,
          acceptStars: incidents.EXTRA_STOP.accept.bonusStars,
          refuseTip: incidents.EXTRA_STOP.refuse.tipLossXu,
        };
      case I.BULKY:
        return {
          acceptXu: incidents.BULKY.accept.bonusXu,
          extraSeconds: incidents.BULKY.accept.extraSeconds,
        };
      case I.LATE_CUSTOMER: {
        const { absentChance, maxSeconds, waitSeconds, waitXuPerMin } =
          incidents.LATE_CUSTOMER.accept;
        const absent = random() < absentChance;
        const delay = absent ? maxSeconds : waitSeconds;
        return {
          absent,
          waitSeconds: delay,
          extraSeconds: delay,
          acceptXu: Math.round(
            (Math.max(0, delay - SHIPPER_WAIT_GRACE_SECONDS) * waitXuPerMin) /
              60,
          ),
        };
      }
      case I.SLOW_KITCHEN:
        return {
          acceptXu: incidents.SLOW_KITCHEN.accept.bonusXu,
          waitSeconds: incidents.SLOW_KITCHEN.accept.waitSeconds,
          extraSeconds: incidents.SLOW_KITCHEN.accept.extraSeconds,
        };
      case I.RAIN_COVER:
        return {
          acceptTip: incidents.RAIN_COVER.accept.tipBonusXu,
          refuseTip: incidents.RAIN_COVER.refuse.tipLossXu,
        };
      case I.CARSICK:
        return {
          waitSeconds: incidents.CARSICK.accept.restSeconds,
          extraSeconds: incidents.CARSICK.accept.restSeconds,
          acceptStars: incidents.CARSICK.accept.bonusStars,
          acceptTip: incidents.CARSICK.accept.tipBonusXu,
        };
      default:
        return {};
    }
  };
  const state = ShipperIncidentStateSchema.parse({
    ...initial, ...terms(),
    ...(offer.goodsSource === SHIPPER_GOODS_SOURCE.PARCEL && {
      compensationPct: 0, acceptXu: 0, acceptTip: 0, refuseTip: 0,
    }),
  });
  // Giữ giới hạn riêng để chỉ kích hoạt sau khi người chơi đồng ý.
  if (code === I.BULKY) state.speedMps = incidents.BULKY.accept.speedMps;
  return state;
}

export function shipperIncidentQuote(
  state: ShipperIncidentState,
  offer: ShipperOffer,
) {
  const fare = Math.max(0, offer.rewardXu - offer.goodsXu);
  return Math.round(fare * state.compensationPct);
}

function acceptEffect(
  state: ShipperIncidentState,
  offer: ShipperOffer,
  poiName: string | null,
) {
  switch (state.code) {
    case I.EXTRA_STOP:
      return `Ghé ${poiName} trước khi giao · +${state.acceptXu} Xu, tối đa +${state.acceptStars} sao.`;
    case I.BULKY:
      return `Tối đa ${state.speedMps} m/s · thêm ${state.extraSeconds} giây và +${state.acceptXu} Xu sau khi giao.`;
    case I.LATE_CUSTOMER:
      return `Chờ khách tối đa ${state.waitSeconds} giây · +${state.acceptXu} Xu công chờ.`;
    case I.SLOW_KITCHEN:
      return `Chờ ${state.waitSeconds} giây · thêm ${state.extraSeconds} giây hạn giao và +${state.acceptXu} Xu.`;
    case I.CHANGE_DROPOFF:
      return `Giao ở ${poiName} · cước mới ${(state.route?.rewardXu ?? offer.rewardXu) - offer.goodsXu} Xu trước điều chỉnh trong ngày.`;
    case I.RAIN_COVER:
      return `Dừng để phủ bạt · +${state.acceptTip} Xu boa.`;
    case I.NO_SHOW: {
      const condition =
        offer.kind !== SHIPPER_KIND.FOOD
          ? "sau khi hoàn hàng"
          : offer.goodsSource === SHIPPER_GOODS_SOURCE.GARDEN
            ? "và giữ suất ăn nếu vẫn còn trong túi"
            : "và giữ suất ăn quán đã đưa";
      return `Chờ và gọi ${SHIPPER_NO_SHOW_CALLS} lần · nhận ${shipperIncidentQuote(state, offer)} Xu bồi hoàn ${condition}.`;
    }
    case I.CARSICK:
      return `Dừng nghỉ ${state.waitSeconds} giây · tối đa +${state.acceptStars} sao và +${state.acceptTip} Xu boa.`;
  }
}

export function shipperIncidentView(
  state: ShipperIncidentState,
  offer: ShipperOffer,
  poiName: string | null,
  refuseCourtesyLoss: number,
) {
  if (state.phase === P.ARMED) return null;
  const text = SHIPPER_INCIDENT_TEXT[state.code];
  const actions: {
    action: ShipperIncidentAction;
    label: string;
    effect: string;
  }[] = [];
  if (state.phase === P.PROMPT) {
    actions.push({
      action: A.ACCEPT,
      label: text.accept,
      effect: acceptEffect(state, offer, poiName),
    });
    if (text.refuse) {
      const effect =
        state.code === I.BULKY || state.code === I.SLOW_KITCHEN
          ? "Kết thúc đơn, không bị phạt."
          : [
              "Tiếp tục đơn",
              refuseCourtesyLoss ? "giảm điểm lịch sự" : "",
              state.refuseTip ? `giảm tối đa ${state.refuseTip} Xu boa` : "",
            ]
              .filter(Boolean)
              .join(" · ") + ".";
      actions.push({ action: A.REFUSE, label: text.refuse, effect });
    }
  }
  if (state.phase === P.WAIT)
    actions.push({
      action: A.CONTINUE,
      label:
        state.code === I.NO_SHOW
          ? `Gọi khách (${state.calls + 1}/${SHIPPER_NO_SHOW_CALLS})`
          : "Tiếp tục",
      effect: "",
    });
  const line =
    state.phase === P.RETURN
      ? "Khách vẫn vắng. Hãy mang hàng về điểm lấy."
      : state.phase === P.DETOUR
        ? `Hãy dừng tại ${poiName} trước khi giao.`
        : state.phase === P.DONE
          ? state.accepted
            ? text.afterAccept
            : text.afterRefuse
          : state.code === I.NO_SHOW &&
              state.phase === P.WAIT &&
              state.calls > 0
            ? "Khách chưa nghe máy. Chờ rồi gọi lại nhé."
            : state.code === I.LATE_CUSTOMER
              ? "Khách có thể ra trễ. Em chờ ở điểm giao nhé."
              : state.code === I.CHANGE_DROPOFF
                ? `Khách nhờ giao sang ${poiName}.`
                : text.prompt[state.lineIndex % text.prompt.length];
  return {
    title: `${state.code === I.BULKY || state.code === I.SLOW_KITCHEN ? "Chủ quán" : "Khách"} · ${text.title}`,
    line: line ?? text.title,
    actions,
    readyAt: state.readyAt,
    waypoint: state.phase === P.DETOUR ? (state.route?.poi ?? null) : null,
    speedMps: state.accepted ? state.speedMps : null,
  };
}

export const blocksShipperIncident = (state: ShipperIncidentState | null) =>
  state?.phase === P.PROMPT || state?.phase === P.WAIT;

export const shipperIncidentSpeed = (raw: unknown) => {
  const parsed = ShipperIncidentStateSchema.safeParse(raw);
  return parsed.success && parsed.data.accepted ? parsed.data.speedMps : null;
};
