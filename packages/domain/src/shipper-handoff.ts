import {
  SHIPPER_HANDOFF as H,
  SHIPPER_CAR_KIND,
  type ShipperActive,
  type ShipperHandoffInput,
  type ShipperOffer,
} from "@avoria/contracts";
import { SHIPPER_KIND, type ShipperConfig } from "@avoria/game-config";
import { z } from "zod";

export const ShipperHandoffStateSchema = z.object({
  full: z.boolean().default(true),
  prepSeconds: z.number().int().positive(),
  readyAt: z.number().int().nonnegative().nullable(),
  defect: z.number().int().nonnegative(),
  inspected: z.number().int().nonnegative(),
  replaced: z.boolean(),
  bags: z.array(z.string()).length(3),
  ticket: z.string(),
  matched: z.boolean(),
  cupPacked: z.boolean(),
  foodPacked: z.boolean(),
  called: z.boolean(),
  pin: z.string().regex(/^\d{4}$/),
  pinLimit: z.number().int().positive(),
  wrongPins: z.number().int().nonnegative(),
  lastStep: z.nativeEnum(H).optional(),
  car: z.object({
    seconds: z.number().int().positive(),
    total: z.number().int().positive(),
    count: z.number().int().nonnegative(),
  }).optional(),
});
export type ShipperHandoffState = z.infer<typeof ShipperHandoffStateSchema>;

export function createShipperHandoff(
  cfg: Pick<
    ShipperConfig,
    "prepSeconds" | "pinWrongAttempts"
  >,
  choices: { defect: number; bags: string[]; ticket: string; pin: string },
): ShipperHandoffState {
  return {
    ...choices,
    full: true,
    prepSeconds: cfg.prepSeconds,
    readyAt: null,
    inspected: 0,
    replaced: false,
    matched: false,
    cupPacked: false,
    foodPacked: false,
    called: false,
    pinLimit: cfg.pinWrongAttempts,
    wrongPins: 0,
  };
}

export function shipperHandoffView(
  state: ShipperHandoffState,
  offer: ShipperOffer,
  dropoff: boolean,
  door: boolean,
): NonNullable<ShipperActive["handoff"]> {
  if (state.car) {
    const group = offer.kind === SHIPPER_CAR_KIND.GROUP;
    const action = group
      ? dropoff ? H.EXIT_GROUP : H.CAR_READY
      : state.car.count >= state.car.total ? H.CAR_READY
      : dropoff ? H.UNLOAD_BULKY : H.LOAD_BULKY;
    return { door, actions: [action], carProgress: state.car, readyAt: state.readyAt ?? undefined };
  }
  if (dropoff) {
    if (offer.kind === SHIPPER_KIND.PASSENGER)
      return { door, actions: [H.RETURN_HELMET, H.LEAVE_HELMET] };
    if (!state.full) return { door, actions: [H.GIVE], called: true };
    return {
      door,
      actions: [
        !state.called
          ? H.CALL
          : offer.kind === SHIPPER_KIND.FOOD
            ? H.PIN
            : H.GIVE,
      ],
      called: state.called,
      pin:
        state.called && offer.kind === SHIPPER_KIND.FOOD
          ? state.pin
          : undefined,
      wrongPins: state.wrongPins,
      callback: state.wrongPins >= state.pinLimit,
    };
  }
  if (offer.kind === SHIPPER_KIND.PASSENGER)
    return { door, actions: [H.LOAN_HELMET] };
  if (!state.full) return { door, actions: [H.TAKE], readyAt: state.readyAt ?? undefined };
  if (offer.kind === SHIPPER_KIND.AGRI) {
    const quantity = offer.item?.quantity ?? 1;
    const needsReplacement = !state.replaced && state.inspected > state.defect;
    return {
      door,
      quantity,
      inspected: state.inspected,
      actions: [
        needsReplacement
          ? H.REPLACE
          : state.inspected < quantity
            ? H.INSPECT
            : H.STRAP,
      ],
    };
  }
  return {
    door,
    actions: state.matched
      ? [!state.cupPacked ? H.PACK_CUP : H.PACK_FOOD]
      : [H.MATCH],
    readyAt: state.readyAt ?? undefined,
    prepSeconds: state.prepSeconds,
    choices: state.matched ? undefined : state.bags,
    ticket: state.matched ? undefined : state.ticket,
  };
}

export function advanceShipperHandoff(
  state: ShipperHandoffState,
  offer: ShipperOffer,
  dropoff: boolean,
  input: ShipperHandoffInput,
  now: number,
): { state: ShipperHandoffState; finish: boolean } | { error: string } {
  const { step } = input;
  if (!shipperHandoffView(state, offer, dropoff, false).actions.includes(step))
    return { error: "Thao tác này chưa đến lượt." };
  if (state.car) {
    if ((state.readyAt !== null && now < state.readyAt) || (step === H.CAR_READY && state.readyAt === null))
      return { error: "Hãy chờ thao tác hiện tại hoàn tất." };
    if (step === H.LOAD_BULKY || step === H.UNLOAD_BULKY) {
      if (input.index !== state.car.count) return { error: "Thao tác này đã được ghi nhận." };
      return {
        state: { ...state, car: { ...state.car, count: state.car.count + 1 }, readyAt: now + state.car.seconds * 1000 },
        finish: false,
      };
    }
    return { state: { ...state, car: { ...state.car, count: 0 }, readyAt: null }, finish: true };
  }
  switch (step) {
    case H.TAKE:
      return state.readyAt !== null && now < state.readyAt
        ? { error: "Quán vẫn đang chuẩn bị món." }
        : { state, finish: true };
    case H.INSPECT:
      return input.index === state.inspected
        ? { state: { ...state, inspected: state.inspected + 1 }, finish: false }
        : { error: "Hãy kiểm bao tiếp theo." };
    case H.REPLACE:
      return { state: { ...state, replaced: true }, finish: false };
    case H.MATCH:
      if (state.readyAt === null || now < state.readyAt)
        return { error: "Quán vẫn đang chuẩn bị món." };
      return state.bags[input.index] === state.ticket
        ? { state: { ...state, matched: true }, finish: false }
        : { error: "Mã trên túi chưa khớp. Hãy chọn túi khác." };
    case H.PACK_CUP:
      return { state: { ...state, cupPacked: true }, finish: false };
    case H.PACK_FOOD:
      return { state: { ...state, foodPacked: true }, finish: true };
    case H.CALL:
      return { state: { ...state, called: true }, finish: false };
    case H.PIN:
      return input.pin === state.pin
        ? { state, finish: true }
        : {
            state: {
              ...state,
              wrongPins: Math.min(state.pinLimit, state.wrongPins + 1),
            },
            finish: false,
          };
    default:
      return { state, finish: true };
  }
}
