import { SHIPPER_DRIVING_FAULT, type ShipperBoard } from "@avoria/contracts";
import {
  SHIPPER_CLASS,
  SHIPPER_CLASS_LICENSE,
  SHIPPER_CONFIG,
  SHIPPER_MISSION,
} from "@avoria/game-config";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ShipperPanel } from "../src/components/ShipperPanel";
import { ShipperDeliveryCard, ShipperShiftSummary } from "../src/components/play/ShipperEconomy";

it("hiện đúng một nút dẫn đường ở cấp mở hạng dù chưa xong nhập môn", () => {
  const cfg = SHIPPER_CONFIG;
  const board: ShipperBoard = {
    serverNow: "2026-12-08T00:00:00.000Z",
    shift: null,
    unlockLevel: cfg.unlockLevel,
    advancedUnlockLevel: cfg.advancedUnlockLevel,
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
  const html = renderToStaticMarkup(
    createElement(ShipperPanel, {
      board,
      clockOffset: 0,
      offer: null,
      bag: [],
      loadError: "",
      inCity: true,
      level: cfg.advancedUnlockLevel,
      embedded: true,
      onClose: vi.fn(),
      onOfferAnswered: vi.fn(),
      onRefresh: vi.fn(async () => {}),
      onChanged: vi.fn(),
      onNavigate: vi.fn(),
      onToast: vi.fn(),
    }),
  );

  expect(html.match(/Dẫn đường tới Văn phòng Phường/g)).toHaveLength(1);
  expect(html).toContain("hoàn thành M1–M4 trước khi nâng hạng");
  expect(html).toContain("5/5 · 7/10 · 7/20");
  expect(html).not.toMatch(/<button[^>]*>Nâng lên/);
});

it("hiện nhãn và số lần từ biên nhận và báo cáo kết ca, kể cả lỗi lái giật cục", () => {
  const drivingFaults = {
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
    expect(html).toContain("Va chạm · <b>2 lần</b>");
    expect(html).toContain("Leo vỉa hè · <b>1 lần</b>");
    expect(html).toContain("Phanh gấp · <b>1 lần</b>");
    expect(html).toContain("Lái giật cục · <b>4 lần</b>");
    expect(html).toContain("Chạy quá nhanh · <b>3 lần</b>");
  }
});
