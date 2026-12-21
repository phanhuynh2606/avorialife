import {
  SHIPPER_DRIVING_FAULT, SHIPPER_GOODS_SOURCE, SHIPPER_HANDOFF,
  SHIPPER_INCIDENT_ACTION, SHIPPER_STATUS, ShipperOfferEventSchema, type ShipperBoard,
} from "@avoria/contracts";
import { createGameBridge } from "@avoria/game-client/bridge";
import {
  SHIPPER_CLASS,
  SHIPPER_CLASS_LICENSE,
  SHIPPER_CONFIG,
  SHIPPER_KIND,
  SHIPPER_MISSION,
} from "@avoria/game-config";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ShipperPanel } from "../src/components/ShipperPanel";
import { deliveryXpLabel, ShipperDeliveryCard, ShipperShiftSummary } from "../src/components/play/ShipperEconomy";
import { ShipperHud, ShipperOfferCard } from "../src/components/play/ShipperHud";

const cfg = SHIPPER_CONFIG;

it("tách phần XP đổi thành uy tín nhân vật khỏi XP thực nhận", () => {
  const delivery = {
    orderId: "order-1", rewardXu: 66, xpGained: 39, reputationGained: 5,
    firstTrip: false, remainingGold: 10066, level: 50,
  };
  expect(deliveryXpLabel(delivery)).toBe("+39 XP");
  expect(deliveryXpLabel({ ...delivery, xpConvertedToReputation: 9 }))
    .toBe("+30 XP · 9 XP đổi thành 9 uy tín nhân vật");
  expect(deliveryXpLabel({ ...delivery, xpConvertedToReputation: 39 }))
    .toBe("39 XP đổi thành 39 uy tín nhân vật");
});
const board: ShipperBoard = {
  serverNow: "2026-12-08T00:00:00.000Z",
  shift: null,
  unlockLevel: cfg.unlockLevel,
  motorbikeUnlockLevel: cfg.motorbikeUnlockLevel,
  carUnlockLevel: 18,
  unlocked: true,
  hasVehicle: true,
  canCarryPassenger: false,
  reputation: 0,
  vipReputation: cfg.vipReputation,
  averageRating: null,
  vipMinRating: cfg.vipMinRating,
  rank: "NORMAL",
  completedToday: 7,
  farePct: 1,
  fareTiers: cfg.fareTiers,
  dailyXpMilestones: cfg.dailyXpMilestones,
  registered: true,
  gearIssued: true,
  paused: false,
  vehicleClass: SHIPPER_CLASS.BIKE,
  requiredClass: SHIPPER_CLASS.MOTO,
  licenses: [SHIPPER_CLASS_LICENSE.MOTO],
  registrationFeeXu: cfg.registrationFeeXu,
  rankUpFeeXu: cfg.rankUpFeeXu,
  firstTripCompleted: true,
  firstTripReward: cfg.firstTrip,
  cooldownUntil: null,
  refreshAt: null,
  offers: [],
  active: null,
  onboarding: {
    mission: SHIPPER_MISSION.M4,
    streak: 3,
    canDrivePassengerMission: false,
    cargoBoxSkin: null,
  },
};

it("hiện đúng một nút dẫn đường ở cấp mở hạng dù chưa xong nhập môn", () => {
  const render = (requiredClass: ShipperBoard["requiredClass"]) => renderToStaticMarkup(
    createElement(ShipperPanel, {
      board: { ...board, requiredClass },
      clockOffset: 0,
      offer: null,
      bag: [],
      loadError: "",
      inCity: true,
      level: cfg.motorbikeUnlockLevel,
      embedded: true,
      onClose: vi.fn(),
      onOfferAnswered: vi.fn(),
      onRefresh: vi.fn(async () => {}),
      onChanged: vi.fn(),
      onNavigate: vi.fn(),
      onToast: vi.fn(),
    }),
  );

  expect(render(SHIPPER_CLASS.CAR)).toContain("Hạng Ô tô mở ở cấp 18");
  const html = render(SHIPPER_CLASS.MOTO);
  expect(html.match(/Dẫn đường tới Văn phòng Phường/g)).toHaveLength(1);
  expect(html).toContain("hoàn thành M1–M4 trước khi nâng hạng");
  expect(html).toContain("5/5 · 7/10 · 7/20");
  expect(html).not.toMatch(/<button[^>]*>Nâng lên/);
});

it("hiện riêng tình huống tại điểm giao nhận, rồi hiện lại bước giao nhận", () => {
  const active: NonNullable<ShipperBoard["active"]> = {
    id: crypto.randomUUID(), kind: SHIPPER_KIND.FOOD, minVehicleTier: "bicycle",
    pickupPoi: "quan", dropoffPoi: "nha", distanceM: 100, durationSeconds: 60,
    goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT, goodsXu: 0, vip: false,
    item: null, rewardXu: 30, xp: 10, reputation: 1,
    pickedUp: false, status: SHIPPER_STATUS.AT_PICKUP, handoffEnabled: true,
    deadlineAt: new Date(Date.now() + 60_000).toISOString(),
    handoff: { door: false, actions: [SHIPPER_HANDOFF.TAKE] },
  };
  const render = (incident: typeof active.incident) => renderToStaticMarkup(createElement(ShipperHud, {
    board: { ...board, active: { ...active, incident } },
    bridge: createGameBridge(), arrivalKey: null, offer: null, clockOffset: 0, bag: [],
    onOpen: vi.fn(), onChanged: vi.fn(), onToast: vi.fn(), onOfferAnswered: vi.fn(),
    onRefresh: vi.fn(async () => {}),
  }));
  const incident = render({
    title: "Quán chậm món", line: "Em đợi thêm một chút nhé.",
    actions: [{ action: SHIPPER_INCIDENT_ACTION.ACCEPT, label: "Đợi món", effect: "Thêm thời gian" }],
    readyAt: null, waypoint: null, speedMps: null,
  });
  expect(incident).toContain("Đợi món");
  expect(incident).not.toContain('aria-label="Thao tác giao nhận Crab"');
  expect(render(null)).toContain('aria-label="Thao tác giao nhận Crab"');
  const now = Date.now();
  const event = { offer: { ...active, item: { code: "food", name: "Món ăn", quantity: 1 } }, expiresAt: new Date(now + 60_000).toISOString(), serverNow: new Date(now).toISOString() };
  const renderOffer = (offer: typeof event & { fareXu?: number }) => renderToStaticMarkup(createElement(ShipperOfferCard, {
    offer,
    clockOffset: 0, bag: [], onOfferAnswered: vi.fn(), onRefresh: vi.fn(async () => {}),
  }));
  const offerHtml = renderOffer({ ...event, fareXu: 23 });
  expect(offerHtml).toMatch(/Cước dự kiến <b>23 Xu<\/b> · 100 m.*Điểm lấy → Điểm giao.*Quán đưa hàng khi bạn tới điểm lấy.*Bỏ qua/);
  expect(ShipperOfferEventSchema.parse(event).fareXu).toBeUndefined();
});

it("hiện nhãn và số lần từ biên nhận và báo cáo kết ca, kể cả lỗi lái giật cục", () => {
  const drivingFaults = {
    [SHIPPER_DRIVING_FAULT.RED_LIGHT]: 2,
    [SHIPPER_DRIVING_FAULT.CRASH]: 2,
    [SHIPPER_DRIVING_FAULT.SIDEWALK]: 1,
    [SHIPPER_DRIVING_FAULT.BRAKE]: 1,
    [SHIPPER_DRIVING_FAULT.ROUGH]: 4,
    [SHIPPER_DRIVING_FAULT.SPEEDING]: 3,
  };
  const receipt = renderToStaticMarkup(createElement(ShipperDeliveryCard, {
    delivery: { orderId: "order-1", rewardXu: 100, xpGained: 1, reputationGained: 1, firstTrip: false,
      remainingGold: 100, level: 18, stars: 3, review: "Cảm ơn!", drivingFaults },
    embedded: true, onClose: vi.fn(),
  }));
  const report = renderToStaticMarkup(createElement(ShipperShiftSummary, {
    shift: { id: "shift-1", startedAt: "2026-12-08T00:00:00.000Z", endedAt: "2026-12-08T00:10:00.000Z",
      completedOrders: 1, fareXu: 100, tipXu: 0, drivingFaults },
    history: [], onToast: vi.fn(),
  }));
  for (const html of [receipt, report]) {
    expect(html).toContain("Vượt đèn đỏ · <b>2 lần</b>");
    expect(html).toContain("Va chạm · <b>2 lần</b>");
    expect(html).toContain("Leo vỉa hè · <b>1 lần</b>");
    expect(html).toContain("Phanh gấp · <b>1 lần</b>");
    expect(html).toContain("Lái giật cục · <b>4 lần</b>");
    expect(html).toContain("Chạy quá nhanh · <b>3 lần</b>");
  }
});
