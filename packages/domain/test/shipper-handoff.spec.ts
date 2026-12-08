import {
  SHIPPER_HANDOFF as H,
  SHIPPER_CAR_KIND,
  ShipperHandoffInputSchema,
  ShipperOfferSchema,
} from "@avoria/contracts";
import { SHIPPER_CONFIG, SHIPPER_KIND } from "@avoria/game-config";
import { expect, it } from "vitest";
import {
  advanceShipperHandoff,
  createShipperHandoff,
  shipperHandoffView,
  type ShipperHandoffState,
} from "../src/shipper-handoff";

const offer = (kind: keyof typeof SHIPPER_KIND) =>
  ShipperOfferSchema.parse({
    id: "806f269d-891c-4058-85bf-c25cccf45a4f",
    kind,
    minVehicleTier: "bicycle",
    vip: false,
    pickupPoi: "đón",
    dropoffPoi: "giao",
    distanceM: 100,
    durationSeconds: 90,
    rewardXu: 8,
    xp: 3,
    reputation: 1,
    item:
      kind === SHIPPER_KIND.PASSENGER
        ? null
        : { code: "hang", name: "Hàng", quantity: 2 },
  });
const fresh = () =>
  createShipperHandoff(SHIPPER_CONFIG, {
    defect: 0,
    bags: ["AB12", "CD34", "EF56"],
    ticket: "CD34",
    pin: "0123",
  });
const apply = (
  result: ReturnType<typeof advanceShipperHandoff>,
): ShipperHandoffState => {
  if ("error" in result) throw new Error(result.error);
  return result.state;
};

it("chỉ đón nhóm sau giờ lên xe và chuyển sang trả khách ở điểm giao", () => {
  const group = { ...offer(SHIPPER_KIND.PASSENGER), kind: SHIPPER_CAR_KIND.GROUP };
  const seconds = SHIPPER_CONFIG.carOrders.groupSeconds;
  const state = { ...fresh(), car: { seconds, total: 1, count: 0 } };
  const waiting = { ...state, readyAt: seconds * 1000 };
  expect(advanceShipperHandoff(state, group, false, { step: H.CAR_READY }, seconds * 1000)).toHaveProperty("error");
  expect(advanceShipperHandoff(waiting, group, false, { step: H.CAR_READY }, seconds * 1000 - 1)).toHaveProperty("error");
  const pickedUp = advanceShipperHandoff(waiting, group, false, { step: H.CAR_READY }, seconds * 1000);
  expect(pickedUp).toHaveProperty("finish", true);
  expect(shipperHandoffView(apply(pickedUp), group, true, false).actions).toEqual([H.EXIT_GROUP]);
  expect(advanceShipperHandoff(apply(pickedUp), group, true, { step: H.EXIT_GROUP }, seconds * 1000)).toHaveProperty("finish", true);
});

it("giao nhận một chạm, giữ thứ tự và vẫn đợi nếu quán có tình huống", () => {
  const food = offer(SHIPPER_KIND.FOOD);
  const state = { ...fresh(), full: false };
  expect(shipperHandoffView(state, food, false, false).actions).toEqual([H.TAKE]);
  expect(shipperHandoffView(state, food, true, true)).toMatchObject({ actions: [H.GIVE], door: true });
  expect(advanceShipperHandoff(state, food, false, { step: H.GIVE }, 0)).toHaveProperty("error");
  expect(advanceShipperHandoff(state, food, true, { step: H.TAKE }, 0)).toHaveProperty("error");
  expect(advanceShipperHandoff(state, food, false, { step: H.TAKE }, 0)).toMatchObject({ finish: true });
  expect(advanceShipperHandoff(state, food, true, { step: H.GIVE }, 0)).toMatchObject({ finish: true });
  expect(advanceShipperHandoff({ ...state, readyAt: 1000 }, food, false, { step: H.TAKE }, 999)).toHaveProperty("error");
});

it("kiểm đúng từng bao, đổi bao lỗi và chằng thùng trước khi nhận nông sản", () => {
  const agri = offer(SHIPPER_KIND.AGRI);
  const take = (
    state: ShipperHandoffState,
    input: Parameters<typeof advanceShipperHandoff>[3],
  ) => advanceShipperHandoff(state, agri, false, input, 0);
  expect(take(fresh(), { step: H.STRAP })).toHaveProperty("error");
  const inspected = apply(take(fresh(), { step: H.INSPECT, index: 0 }));
  expect(shipperHandoffView(inspected, agri, false, false).actions).toEqual([
    H.REPLACE,
  ]);
  const replaced = apply(take(inspected, { step: H.REPLACE }));
  expect(take(replaced, { step: H.INSPECT, index: 0 })).toHaveProperty("error");
  const ready = apply(take(replaced, { step: H.INSPECT, index: 1 }));
  expect(take(ready, { step: H.STRAP })).toMatchObject({ finish: true });
});

it("quán chỉ giao đúng túi khi đã chuẩn bị xong rồi mới cho xếp ly và hộp", () => {
  const food = offer(SHIPPER_KIND.FOOD);
  const preparing = { ...fresh(), readyAt: 10_000 };
  expect(
    advanceShipperHandoff(
      preparing,
      food,
      false,
      { step: H.MATCH, index: 1 },
      9_999,
    ),
  ).toHaveProperty("error");
  expect(
    advanceShipperHandoff(
      preparing,
      food,
      false,
      { step: H.MATCH, index: 0 },
      10_000,
    ),
  ).toHaveProperty("error");
  const matched = apply(
    advanceShipperHandoff(
      preparing,
      food,
      false,
      { step: H.MATCH, index: 1 },
      10_000,
    ),
  );
  expect(
    advanceShipperHandoff(matched, food, false, { step: H.PACK_FOOD }, 10_000),
  ).toHaveProperty("error");
  const packed = apply(
    advanceShipperHandoff(matched, food, false, { step: H.PACK_CUP }, 10_000),
  );
  expect(
    advanceShipperHandoff(packed, food, false, { step: H.PACK_FOOD }, 10_000),
  ).toMatchObject({ finish: true });
});

it("mã chỉ hiện sau khi gọi khách, đếm lỗi tới ngưỡng và vẫn cần mã đúng", () => {
  const food = offer(SHIPPER_KIND.FOOD);
  expect(shipperHandoffView(fresh(), food, true, true).pin).toBeUndefined();
  let called = apply(
    advanceShipperHandoff(fresh(), food, true, { step: H.CALL }, 0),
  );
  for (let i = 0; i < called.pinLimit + 1; i++)
    called = apply(
      advanceShipperHandoff(
        called,
        food,
        true,
        { step: H.PIN, pin: "9999" },
        0,
      ),
    );
  expect(shipperHandoffView(called, food, true, true)).toMatchObject({
    pin: "0123",
    callback: true,
    wrongPins: called.pinLimit,
  });
  expect(
    advanceShipperHandoff(called, food, true, { step: H.PIN, pin: "9999" }, 0),
  ).toMatchObject({ finish: false });
  expect(
    advanceShipperHandoff(called, food, true, { step: H.PIN, pin: "0123" }, 0),
  ).toMatchObject({ finish: true });
  expect(
    ShipperHandoffInputSchema.safeParse({ step: H.PIN, pin: "123" }).success,
  ).toBe(false);
});

it("cho khách mượn mũ lúc đón và cho phép kết thúc chuyến nếu bỏ qua thu mũ", () => {
  const guest = offer(SHIPPER_KIND.PASSENGER);
  expect(
    advanceShipperHandoff(fresh(), guest, false, { step: H.LEAVE_HELMET }, 0),
  ).toHaveProperty("error");
  expect(
    advanceShipperHandoff(fresh(), guest, false, { step: H.LOAN_HELMET }, 0),
  ).toMatchObject({ finish: true });
  expect(
    advanceShipperHandoff(fresh(), guest, true, { step: H.RETURN_HELMET }, 0),
  ).toMatchObject({ finish: true });
  expect(
    advanceShipperHandoff(fresh(), guest, true, { step: H.LEAVE_HELMET }, 0),
  ).toMatchObject({ finish: true });
});
