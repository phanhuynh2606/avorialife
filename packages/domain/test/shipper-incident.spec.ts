import { SHIPPER_INCIDENT_ACTION, ShipperOfferSchema } from "@avoria/contracts";
import {
  SHIPPER_CONFIG,
  SHIPPER_INCIDENT,
  SHIPPER_KIND,
} from "@avoria/game-config";
import { expect, it } from "vitest";
import {
  drawShipperIncident,
  shipperIncidentQuote,
  shipperIncidentView,
  SHIPPER_INCIDENT_PHASE,
} from "../src/shipper-incident";

const offer = ShipperOfferSchema.parse({
  id: "44969247-9e81-48ac-b54f-16e060d86bd7",
  kind: SHIPPER_KIND.FOOD,
  minVehicleTier: "bicycle",
  vip: false,
  pickupPoi: "quán",
  dropoffPoi: "khách",
  distanceM: 100,
  durationSeconds: 90,
  item: { code: "dish", name: "Món ăn", quantity: 1 },
  goodsXu: 20,
  rewardXu: 120,
  xp: 10,
  reputation: 1,
});

it("bốc đủ tám tình huống theo cấu hình và luôn cho biết tác động trước khi chọn", () => {
  for (const code of Object.values(SHIPPER_INCIDENT)) {
    const incidents = structuredClone(SHIPPER_CONFIG.incidents);
    for (const entry of Object.values(incidents)) entry.weight = 0;
    incidents[code].weight = 1;
    const kind =
      code === SHIPPER_INCIDENT.CARSICK ? SHIPPER_KIND.PASSENGER : offer.kind;
    const state = drawShipperIncident(
      { ...SHIPPER_CONFIG, incidentChance: 1, incidents },
      { ...offer, kind },
      () => 0,
    );
    expect(state?.code).toBe(code);
    const view = shipperIncidentView(
      { ...state!, phase: SHIPPER_INCIDENT_PHASE.PROMPT },
      offer,
      "Điểm mới",
      SHIPPER_CONFIG.refuseCourtesyLoss,
    );
    expect(view?.actions[0]).toMatchObject({
      action: SHIPPER_INCIDENT_ACTION.ACCEPT,
      effect: expect.any(String),
    });
    if (code === SHIPPER_INCIDENT.CHANGE_DROPOFF) {
      expect(view?.actions[1]?.effect).toBe(
        "Tiếp tục đơn · giảm điểm lịch sự.",
      );
    }
  }
});

it("không bốc cho đơn nhập môn và tiền bồi hoàn chỉ tính trên phần cước", () => {
  expect(
    drawShipperIncident(SHIPPER_CONFIG, { ...offer, mission: 1 }, () => 0),
  ).toBeNull();
  expect(drawShipperIncident(SHIPPER_CONFIG, offer, () => 0.9)).toBeNull();
  const state = drawShipperIncident(SHIPPER_CONFIG, offer, () => 0)!;
  expect(shipperIncidentQuote(state, offer)).toBe(50);
});
