import { BadRequestException } from "@nestjs/common";
import { SHIPPER_DRIVING_FAULT, SHIPPER_GOODS_SOURCE, SHIPPER_HANDOFF, SHIPPER_INCIDENT_ACTION as IA, SHIPPER_STATUS, ShipperDeliverySchema, ShipperOfferSchema, ShipperShiftSchema } from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";
import { createShipperHandoff, shipperMotionKey, shipperPathKey, ShipperIncidentStateSchema, SHIPPER_INCIDENT_PHASE as IP } from "@avoria/domain";
import { DEFAULT_GAMEPLAY_CONFIG, findCityRoute, POIS, routeLength, SHIPPER_APPRENTICE_TITLE, SHIPPER_CLASS, SHIPPER_INCIDENT as I, SHIPPER_KIND, SHIPPER_MISSION, SHIPPER_PRACTICE_STEP, SHIPPER_REVIEW_LINES, TEA_SHOP_POI, VEHICLES } from "@avoria/game-config";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RedisTokenService } from "../src/modules/auth/services/redis-token.service";
import type { GameConfigService } from "../src/modules/game-config/game-config.service";
import { ShipperService } from "../src/modules/shipper/shipper.service";
import { assertStopped } from "../src/modules/shipper/shipper-shift";
import { syncShipperIncident } from "../src/modules/shipper/shipper-incident";
import { assertShipperHandoffPosition, shipperArrivalView } from "../src/modules/shipper/shipper-handoff";

const {
  applyLedger,
  grantXp,
  getEffectiveEnergy,
  changeEnergy,
  lockPlayer,
  addInventoryItem,
  countInventoryItem,
  removeInventoryItem,
} = vi.hoisted(() => ({
  applyLedger: vi.fn(),
  grantXp: vi.fn(),
  getEffectiveEnergy: vi.fn(),
  changeEnergy: vi.fn(),
  lockPlayer: vi.fn(),
  addInventoryItem: vi.fn(),
  countInventoryItem: vi.fn(),
  removeInventoryItem: vi.fn(),
}));
vi.mock("@avoria/database", async (original) => ({
  ...(await original<typeof import("@avoria/database")>()),
  applyLedger,
}));
vi.mock("../src/common/player-state", () => ({ grantXp, lockPlayer, getEffectiveEnergy, changeEnergy }));
vi.mock("../src/common/inventory", () => ({
  addInventoryItem,
  countInventoryItem,
  removeInventoryItem,
}));

const acceptedAt = new Date("2026-12-01T03:00:00Z");
const orderId = "44969247-9e81-48ac-b54f-16e060d86bd7";
const offer = {
  id: orderId,
  kind: "AGRI",
  minVehicleTier: "bicycle",
  vip: false,
  pickupPoi: "cho_troi",
  dropoffPoi: "quan_an_vat",
  distanceM: 100,
  durationSeconds: 90,
  goodsSource: SHIPPER_GOODS_SOURCE.GARDEN,
  item: { code: "crop_wheat", name: "Lúa mì", quantity: 1 },
  rewardXu: 145,
  goodsXu: 0,
  xp: 35,
  reputation: 5,
};
const active = {
  id: orderId,
  status: "ACTIVE",
  offer,
  playerId: "p1",
  acceptedAt,
  deadlineAt: new Date(acceptedAt.getTime() + 90_000),
  pickedUpAt: null,
  firstTripReward: { xu: 200, xp: 50, reputation: 20 },
};
const bikeOffer = { ...offer, rewardXu: 60 };
const profile = {
  reputation: 0,
  firstTripCompleted: false,
  cooldownUntil: null,
  board: [bikeOffer],
  boardExpiresAt: new Date(acceptedAt.getTime() + 600_000),
  registeredAt: acceptedAt,
  gearIssuedAt: acceptedAt,
  tutorialStep: SHIPPER_PRACTICE_STEP.COMPLETE,
  missionStep: SHIPPER_MISSION.COMPLETE,
  missionStreak: 0,
  pausedAt: null,
  vehicleClass: "BIKE",
};

const tx = {
  inventoryItem: { deleteMany: vi.fn() },
  player: { update: vi.fn() },
  playerVehicle: { findMany: vi.fn() },
  itemDefinition: { findMany: vi.fn() },
  shipperProfile: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  shipperRegular: { findMany: vi.fn(), upsert: vi.fn() },
  npcAffinity: { upsert: vi.fn() },
  playerTitle: { count: vi.fn(), createMany: vi.fn() },
  questProgress: { findMany: vi.fn(async () => []) },
  careerShift: { findFirst: vi.fn() },
  shipperShift: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  npcRide: { findFirst: vi.fn().mockResolvedValue(null) },
  shipperOrder: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  maintenanceWindow: { count: vi.fn(async () => 0) },
};
const emptyShiftEconomy = {
  bonusXu: 0, compensationXu: 0, platformFeeXu: 0,
  fuelXu: 0, distanceM: 0, starsSum: 0, ratedOrders: 0,
};
const cache = new Map<string, string>();
const paths = new Map<string, string[]>();
const stoppedAt = new Date(acceptedAt.getTime() + 2_000);
const redis = {
  set: vi.fn(async (key: string, value: string, _ttl: number, nx?: boolean) => {
    if (nx && cache.has(key)) return false;
    cache.set(key, value);
    return true;
  }),
  get: vi.fn(async (key: string) => cache.get(key)),
  readList: vi.fn(async (key: string) => paths.get(key) ?? []),
  readHash: vi.fn<() => Promise<Record<string, string>>>(),
  del: vi.fn(async (key: string) => cache.delete(key)),
};
const prisma = {
  $transaction: async <T>(run: (client: typeof tx) => Promise<T>) => run(tx),
};
const config = {
  get: async (domain: keyof typeof DEFAULT_GAMEPLAY_CONFIG) => ({
    version: 1,
    data: domain === "shipper" ? { ...DEFAULT_GAMEPLAY_CONFIG.shipper, incidentChance: 0 } : DEFAULT_GAMEPLAY_CONFIG[domain],
  }),
};
const service = new ShipperService(
  prisma as unknown as PrismaClient,
  config as unknown as GameConfigService,
  redis as unknown as RedisTokenService,
);

function standAt(code: string, now = stoppedAt, moving = false) {
  const poi = POIS.find((p) => p.code === code)!;
  const cityVisit = "visit-1";
  cache.set("presence:p1", JSON.stringify({ ...poi.at, zoneId: poi.zoneId, cityVisit }));
  paths.set(shipperPathKey(orderId), Array.from({ length: 5 }, (_, i) => JSON.stringify({
    ...poi.at, cityVisit, at: now.getTime() - i * 500, meters: moving ? 4 - i : 0,
  })));
}

beforeEach(() => {
  vi.resetAllMocks();
  cache.clear();
  paths.clear();
  lockPlayer.mockResolvedValue({
    id: "p1",
    level: 18,
    activeVehicle: "bicycle",
    drivingLicenses: [],
  });
  tx.playerVehicle.findMany.mockResolvedValue([{ kind: "bicycle" }]);
  tx.itemDefinition.findMany.mockResolvedValue([]);
  tx.shipperProfile.findUnique.mockResolvedValue(profile);
  tx.shipperRegular.findMany.mockResolvedValue([]);
  tx.shipperRegular.upsert.mockResolvedValue({ deliveries: 1 });
  tx.playerTitle.count.mockResolvedValue(0);
  tx.shipperProfile.upsert.mockImplementation(async ({ create }) => ({
    ...profile,
    ...create,
  }));
  tx.shipperShift.findFirst.mockResolvedValue(null);
  tx.shipperShift.findMany.mockResolvedValue([]);
  tx.shipperOrder.findFirst.mockResolvedValue(null);
  tx.shipperOrder.findMany.mockResolvedValue([]);
  tx.shipperOrder.findUnique.mockResolvedValue(null);
  tx.shipperOrder.count.mockResolvedValue(0);
  tx.shipperOrder.updateMany.mockResolvedValue({ count: 1 });
  applyLedger.mockResolvedValue({ gold: 900n });
  redis.readHash.mockResolvedValue({});
  grantXp.mockResolvedValue({ player: { level: 18 }, xp: 94 });
  getEffectiveEnergy.mockResolvedValue({ newEnergy: 100, anchor: acceptedAt });
  countInventoryItem.mockResolvedValue(1);
  tx.inventoryItem.deleteMany.mockResolvedValue({ count: 1 });
});

describe("ShipperService", () => {
  it("hồ sơ Ô tô có bằng B vẫn cần A1 khi chạy xe máy", async () => {
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "motorbike", drivingLicenses: ["B"] });
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "motorbike" }]);
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, vehicleClass: "CAR" });
    await expect(service.command("p1", "accept", orderId, "no-a1", acceptedAt)).rejects.toThrow(/A1/);
    expect(tx.shipperOrder.create).not.toHaveBeenCalled();
    expect((await service.getBoard("p1", acceptedAt)).offers).toEqual([]);
    tx.shipperOrder.findFirst.mockResolvedValue(active);
    await expect(service.command("p1", "arrive", orderId, "changed", stoppedAt)).rejects.toThrow(/A1/);
    expect(applyLedger).not.toHaveBeenCalled();
  });

  const makeIncident = (input: Record<string, unknown>) => ShipperIncidentStateSchema.parse({
    lineIndex: 0, compensationPct: 0.5, noShowWaitSeconds: 20, ...input,
  });

  it("chỉ hiện phủ bạt trong cửa sổ mưa do hệ thống thời tiết quyết định", async () => {
    const incident = makeIncident({ code: I.RAIN_COVER, phase: IP.ARMED });
    const order = { ...active, status: "CARRYING" as const, pickedUpAt: acceptedAt, incident, handoff: null };
    const weatherConfig = (rain: boolean) => ({
      get: async () => ({ data: { ...DEFAULT_GAMEPLAY_CONFIG.weather, weights: { SUNNY: rain ? 0 : 100, CLOUDY: 0, RAINY: rain ? 100 : 0, HEATWAVE: 0 } } }),
    }) as unknown as GameConfigService;
    const run = (rain: boolean) => syncShipperIncident(
      tx as unknown as Parameters<typeof syncShipperIncident>[0], weatherConfig(rain), order, ShipperOfferSchema.parse(offer),
      stoppedAt, DEFAULT_GAMEPLAY_CONFIG.shipper, 18, SHIPPER_CLASS.BIKE, VEHICLES.bicycle,
    );
    await expect(run(false)).resolves.toMatchObject({ phase: IP.ARMED });
    expect(tx.shipperOrder.update).not.toHaveBeenCalled();
    await expect(run(true)).resolves.toMatchObject({ phase: IP.PROMPT });
  });

  it("đổi điểm giao tính lại chiều dài tuyến đường và cước theo hạng xe", async () => {
    const incident = makeIncident({ code: I.CHANGE_DROPOFF, phase: IP.ARMED });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "CARRYING", pickedUpAt: acceptedAt, incident });
    await service.command("p1", "incident", orderId, "accept-change", stoppedAt, undefined, IA.ACCEPT);
    const edited = tx.shipperOrder.update.mock.lastCall?.[0].data.offer;
    expect(edited.dropoffPoi).not.toBe(offer.dropoffPoi);
    const from = POIS.find(({ code }) => code === offer.pickupPoi)!;
    const to = POIS.find(({ code }) => code === edited.dropoffPoi)!;
    expect(edited.distanceM).toBe(routeLength(findCityRoute(from.at, to.at, true)));
    expect(edited.rewardXu).toBeLessThanOrEqual(DEFAULT_GAMEPLAY_CONFIG.shipper.bikeOrders.maxFeeXu);
  });

  it("trừ điểm lịch sự khi từ chối một tình huống và bỏ qua sao trừ đã lưu kiểu cũ", async () => {
    const incident = makeIncident({ code: I.RAIN_COVER, phase: IP.PROMPT });
    const order = { ...active, status: "CARRYING" as const, pickedUpAt: acceptedAt, incident, handoff: null };
    tx.shipperOrder.findFirst.mockResolvedValue(order);
    await service.command("p1", "incident", orderId, "decline-cover", stoppedAt, undefined, IA.REFUSE);
    const refused = tx.shipperOrder.update.mock.lastCall?.[0].data.incident;
    expect(refused).toMatchObject({ phase: IP.DONE, accepted: false, starDelta: 0 });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...order, incident: { ...refused, starDelta: -1 } });
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, firstTripCompleted: true });
    standAt(offer.dropoffPoi);
    const delivery = await service.command("p1", "deliver", orderId, "decline-deliver", stoppedAt);
    expect(delivery).toMatchObject({ stars: 5 });
    expect(SHIPPER_REVIEW_LINES.incident_declined).toContain("review" in delivery ? delivery.review : undefined);
  });

  it("đồ ăn bị bom trả đúng nửa cước và chuyển suất quán thành đồ ăn dùng được một lần", async () => {
    const meal = { ...offer, kind: "FOOD", goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT, item: { code: "dish_banh_mi_nuong", name: "Bánh mì", quantity: 1 } };
    const incident = makeIncident({ code: I.NO_SHOW, phase: IP.WAIT, calls: 1, readyAt: +stoppedAt });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, offer: meal, status: "AT_DROPOFF", pickedUpAt: acceptedAt, incident });
    standAt(meal.dropoffPoi);
    const result = await service.command("p1", "incident", orderId, "meal-last-call", stoppedAt, undefined, IA.CONTINUE);
    expect(result).toEqual({ orderId, compensationXu: 73, retainedMeal: "Bánh mì" });
    expect(addInventoryItem).toHaveBeenCalledExactlyOnceWith(tx, "p1",
      { code: meal.item.code, name: meal.item.name, type: "FOOD" }, 1, DEFAULT_GAMEPLAY_CONFIG.inventory);
    expect(applyLedger).toHaveBeenCalledExactlyOnceWith(tx, "p1", [{ currency: "GOLD", delta: 73n }],
      "SHIPPER_COMPENSATION", { type: "shipper", id: orderId }, `shipper:no-show:${orderId}`);
    cache.clear();
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "FAILED", endReason: "CUSTOMER_NO_SHOW",
      deliveryKey: "meal-last-call", deliveryReceipt: result });
    await expect(service.command("p1", "incident", orderId, "meal-last-call", stoppedAt, undefined, IA.CONTINUE)).resolves.toEqual(result);
    expect(applyLedger).toHaveBeenCalledTimes(1);
    expect(addInventoryItem).toHaveBeenCalledTimes(1);
  });

  it("từ chối kiện cồng kềnh hủy đơn mà không đặt giờ chờ", async () => {
    const incident = makeIncident({ code: I.BULKY, phase: IP.PROMPT });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "AT_PICKUP", incident });
    await service.command("p1", "incident", orderId, "no-bulky", stoppedAt, undefined, IA.REFUSE);
    expect(tx.shipperOrder.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "CANCELLED", endReason: "MERCHANT_CANCELLED" }),
    }));
    expect(tx.shipperProfile.update).toHaveBeenCalledExactlyOnceWith({ where: { playerId: "p1" }, data: { boardExpiresAt: null } });
  });

  it("đồng ý chờ quán làm món kéo dài thời gian chuẩn bị lẫn hạn giao", async () => {
    const incident = makeIncident({ code: I.SLOW_KITCHEN, phase: IP.PROMPT, waitSeconds: 15, extraSeconds: 30, acceptXu: 8 });
    const handoff = createShipperHandoff(DEFAULT_GAMEPLAY_CONFIG.shipper,
      { defect: 0, bags: ["AB12", "CD34", "EF56"], ticket: "CD34", pin: "0123" });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, offer: { ...offer, kind: "FOOD" },
      status: "AT_PICKUP", incident, handoff: { ...handoff, readyAt: +stoppedAt + 10_000 } });
    await service.command("p1", "incident", orderId, "wait-kitchen", stoppedAt, undefined, IA.ACCEPT);
    expect(tx.shipperOrder.update).toHaveBeenCalledWith({
      where: { id: orderId }, data: expect.objectContaining({
        incident: expect.objectContaining({ phase: IP.DONE, bonusXu: 8 }),
        handoff: expect.objectContaining({ readyAt: +stoppedAt + 25_000 }),
        deadlineAt: new Date(+active.deadlineAt + 30_000),
      }),
    });
  });

  it("sau lần gọi thứ hai, đơn nông sản phải hoàn tại điểm lấy mới được bồi hoàn", async () => {
    const incident = makeIncident({ code: I.NO_SHOW, phase: IP.WAIT, calls: 1, readyAt: +stoppedAt });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "AT_DROPOFF", pickedUpAt: acceptedAt, incident });
    standAt(offer.dropoffPoi);
    await service.command("p1", "incident", orderId, "call-to-return", stoppedAt, undefined, IA.CONTINUE);
    expect(applyLedger).not.toHaveBeenCalled();
    expect(tx.shipperOrder.update.mock.lastCall?.[0].data).toMatchObject({ status: "RETURNING" });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "RETURNING", pickedUpAt: acceptedAt,
      endReason: "CUSTOMER_NO_SHOW", incident: { ...incident, phase: IP.RETURN } });
    standAt(offer.pickupPoi);
    await expect(service.command("p1", "arrive", orderId, "return-agri", stoppedAt))
      .resolves.toEqual({ orderId, compensationXu: 73, retainedMeal: null });
  });

  it("khách ra trễ quá giới hạn chuyển sang quy trình gọi khách vắng", async () => {
    const incident = makeIncident({ code: I.LATE_CUSTOMER, phase: IP.WAIT, absent: true,
      readyAt: +stoppedAt + 500, waitSeconds: 180, bonusXu: 16 });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "AT_DROPOFF", pickedUpAt: acceptedAt, incident });
    standAt(offer.dropoffPoi, stoppedAt);
    await expect(service.command("p1", "incident", orderId, "late-before-time", stoppedAt, undefined, IA.CONTINUE)).rejects.toThrow(/chờ đủ/);
    const end = new Date(+stoppedAt + 500);
    standAt(offer.dropoffPoi, end);
    await service.command("p1", "incident", orderId, "late-elapsed", end, undefined, IA.CONTINUE);
    expect(tx.shipperOrder.update.mock.lastCall?.[0].data).toMatchObject({
      incident: { code: I.NO_SHOW, phase: IP.PROMPT, calls: 0, bonusXu: 16 },
    });
    expect(applyLedger).not.toHaveBeenCalled();
  });

  it("đơn ghé thêm yêu cầu xác nhận ở điểm mới trước khi giao", async () => {
    const route = { poi: TEA_SHOP_POI, distanceM: 150, rewardXu: 55, durationSeconds: 95 };
    const incident = makeIncident({ code: I.EXTRA_STOP, phase: IP.PROMPT, route, acceptXu: 15 });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "CARRYING", pickedUpAt: acceptedAt, incident });
    await service.command("p1", "incident", orderId, "detour", stoppedAt, undefined, IA.ACCEPT);
    expect(tx.shipperOrder.update.mock.lastCall?.[0].data).toMatchObject({
      incident: { phase: IP.DETOUR, bonusXu: 15 }, offer: { distanceM: 150 },
    });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "CARRYING", pickedUpAt: acceptedAt, incident: { ...incident, phase: IP.DETOUR } });
    standAt(offer.dropoffPoi);
    await expect(service.command("p1", "arrive", orderId, "wrong-detour", stoppedAt)).rejects.toThrow(/dừng xe/);
    standAt(route.poi);
    await expect(service.command("p1", "arrive", orderId, "arrived-detour", stoppedAt)).resolves.toEqual({ orderId });
    expect(tx.shipperOrder.update.mock.lastCall?.[0].data).toMatchObject({ incident: { phase: IP.DONE } });
  });

  it("nghỉ cho khách say xe được kiểm bằng mẫu dừng đủ thời gian", async () => {
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "motorbike", drivingLicenses: ["A1"] });
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "motorbike" }]);
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, vehicleClass: "MOTO" });
    const end = new Date(+acceptedAt + 15_000);
    const incident = makeIncident({ code: I.CARSICK, phase: IP.WAIT, waitSeconds: 15, readyAt: +end, accepted: true });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "CARRYING", pickedUpAt: acceptedAt, incident,
      offer: { ...offer, kind: "PASSENGER", minVehicleTier: "motorbike", item: null } });
    standAt(offer.pickupPoi, end);
    cache.set("presence:p1", JSON.stringify({ ...JSON.parse(cache.get("presence:p1")!), vehicle: "motorbike" }));
    await expect(service.command("p1", "incident", orderId, "short-rest", end, undefined, IA.CONTINUE)).rejects.toThrow(/dừng xe đủ lâu/);
    const sample = JSON.parse(paths.get(shipperPathKey(orderId))![0]!);
    paths.set(shipperPathKey(orderId), Array.from({ length: 31 }, (_, i) => JSON.stringify({ ...sample, at: +end - 500 * i })));
    await expect(service.command("p1", "incident", orderId, "enough-rest", end, undefined, IA.CONTINUE)).resolves.toEqual({ orderId });
    expect(tx.shipperOrder.update.mock.lastCall?.[0].data).toMatchObject({ incident: { phase: IP.DONE } });
  });
  const H = SHIPPER_HANDOFF;
  const createHandoff = () => createShipperHandoff(DEFAULT_GAMEPLAY_CONFIG.shipper, {
    defect: 0, bags: ["AB12", "CD34", "EF56"], ticket: "CD34", pin: "0123",
  });

  it("đơn mới phải tới đúng điểm và thực hiện thao tác trước khi nhận hàng", async () => {
    const order = { ...active, handoff: createHandoff() };
    tx.shipperOrder.findFirst.mockResolvedValue(order);
    standAt(offer.pickupPoi);
    await expect(service.command("p1", "pickup", orderId, "bypass-handoff", stoppedAt)).rejects.toThrow(/thao tác giao nhận/);
    await expect(service.command("p1", "handoff", orderId, "bypass-stop", stoppedAt, { step: H.INSPECT, index: 0 })).rejects.toThrow(/xác nhận đã dừng/);
    tx.shipperOrder.findFirst.mockResolvedValue({ ...order, status: "AT_PICKUP" });
    standAt(offer.dropoffPoi);
    await expect(service.command("p1", "handoff", orderId, "far-handoff", stoppedAt, { step: H.INSPECT, index: 0 })).rejects.toThrow(/trong vùng/);
    expect(tx.shipperOrder.update).not.toHaveBeenCalled();
  });

  it("bắt đầu đếm thời gian chuẩn bị món ở lần dừng đầu tiên và giữ mốc khi xác nhận lại", async () => {
    const order = { ...active, offer: { ...offer, kind: "FOOD" }, handoff: createHandoff() };
    tx.shipperOrder.findFirst.mockResolvedValue(order);
    standAt(offer.pickupPoi);
    await service.command("p1", "arrive", orderId, "food-arrival", stoppedAt);
    const readyAt = +stoppedAt + order.handoff.prepSeconds * 1000;
    expect(tx.shipperOrder.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: orderId },
      data: { status: "AT_PICKUP", handoff: { ...order.handoff, readyAt } },
    });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...order, status: "AT_PICKUP", handoff: { ...order.handoff, readyAt } });
    await service.command("p1", "arrive", orderId, "food-arrival-repeat", stoppedAt);
    expect(tx.shipperOrder.update).toHaveBeenCalledTimes(1);
  });

  it("giao tận cửa phải đỗ đúng chỗ và xuống xe trước khi gọi khách", async () => {
    const order = { ...active, offer: { ...offer, dropoffPoi: TEA_SHOP_POI }, status: "CARRYING", pickedUpAt: acceptedAt, handoff: createHandoff() };
    tx.shipperOrder.findFirst.mockResolvedValue(order);
    standAt(TEA_SHOP_POI);
    const present = JSON.parse(cache.get("presence:p1")!);
    cache.set("presence:p1", JSON.stringify({ ...present, vehicle: "bicycle" }));
    await expect(service.command("p1", "arrive", orderId, "not-parking", stoppedAt)).rejects.toThrow(/dừng xe/);
    const parking = POIS.find((p) => p.code === TEA_SHOP_POI)!.shipperDoor!.parking;
    const doorPath = paths.get(shipperPathKey(orderId))!;
    paths.set(shipperPathKey(orderId), doorPath.map((sample) => JSON.stringify({ ...JSON.parse(sample), ...parking })));
    await expect(service.command("p1", "arrive", orderId, "parked", stoppedAt)).resolves.toEqual({ orderId });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...order, status: "AT_DROPOFF" });
    paths.set(shipperPathKey(orderId), doorPath);
    await expect(service.command("p1", "handoff", orderId, "still-riding", stoppedAt, { step: H.CALL })).rejects.toThrow(/xuống xe/);
    cache.set("presence:p1", JSON.stringify(present));
    await expect(service.command("p1", "handoff", orderId, "at-door", stoppedAt, { step: H.CALL })).resolves.toEqual({ orderId });
  });

  it("chỉ cho đón khách khi tài xế đang ngồi trên đúng xe", async () => {
    const passenger = { ...offer, kind: "PASSENGER", minVehicleTier: "motorbike", item: null };
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "motorbike", drivingLicenses: ["A1"] });
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "motorbike" }]);
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, vehicleClass: "MOTO" });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, offer: passenger, status: "AT_PICKUP", handoff: createHandoff() });
    standAt(passenger.pickupPoi);
    const present = JSON.parse(cache.get("presence:p1")!);
    cache.set("presence:p1", JSON.stringify({ ...present, vehicle: "bicycle" }));
    await expect(service.command("p1", "handoff", orderId, "wrong-ride", stoppedAt, { step: H.LOAN_HELMET })).rejects.toThrow(/xe đang chọn/);
    cache.set("presence:p1", JSON.stringify({ ...present, vehicle: "motorbike" }));
    await expect(service.command("p1", "handoff", orderId, "right-ride", stoppedAt, { step: H.LOAN_HELMET })).resolves.toEqual({ orderId });
    expect(tx.shipperOrder.update).toHaveBeenLastCalledWith({
      where: { id: orderId }, data: { status: "CARRYING", pickedUpAt: stoppedAt },
    });
  });

  it("vòng lấy/giao chờ đủ mẫu kể cả khi xe dừng ngay sau một nhịp realtime", async () => {
    const cfg = DEFAULT_GAMEPLAY_CONFIG.shipper;
    const parsed = ShipperOfferSchema.parse(offer);
    for (const pickedUp of [false, true]) {
      const status = pickedUp ? SHIPPER_STATUS.CARRYING : SHIPPER_STATUS.ACTIVE;
      const ring = shipperArrivalView(
        parsed,
        status,
        pickedUp,
        false,
        null,
        cfg,
      )!;
      const start = acceptedAt.getTime();
      const check = (seconds: number) => {
        const now = start + seconds * 1000;
        const samples = [];
        for (
          let at = start + cfg.arrivalSampleMs - 1;
          at <= now;
          at += cfg.arrivalSampleMs - 1
        )
          samples.unshift(
            JSON.stringify({
              x: ring.x,
              y: ring.y,
              cityVisit: "visit-1",
              at,
              meters: 0,
            }),
          );
        paths.set(shipperPathKey(orderId), samples);
        return assertStopped(
          redis as unknown as RedisTokenService,
          "p1",
          orderId,
          ring.poi,
          acceptedAt,
          new Date(now),
          cfg,
        );
      };
      standAt(ring.poi);
      await expect(check(cfg.arrivalHoldSeconds)).rejects.toThrow(/dừng xe/);
      await expect(check(ring.holdSeconds)).resolves.toBeUndefined();
    }
  });

  it("vòng trả khách và xác nhận tới nơi dùng cùng tọa độ và bán kính đỗ", async () => {
    const passenger = ShipperOfferSchema.parse({ ...offer, dropoffPoi: "tiem_may",
      kind: SHIPPER_KIND.PASSENGER, minVehicleTier: "motorbike", item: null });
    const cfg = DEFAULT_GAMEPLAY_CONFIG.shipper;
    const arrival = shipperArrivalView(passenger, SHIPPER_STATUS.CARRYING, true, true, null, cfg)!;
    expect(arrival).toMatchObject({ radius: cfg.handoffRadiusM, requiresVehicle: true });
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "motorbike", drivingLicenses: ["A1"] });
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "motorbike" }]);
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, vehicleClass: "MOTO" });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, offer: passenger,
      status: SHIPPER_STATUS.CARRYING, pickedUpAt: acceptedAt, handoff: createHandoff() });
    standAt(passenger.dropoffPoi);
    const present = JSON.parse(cache.get("presence:p1")!);
    cache.set("presence:p1", JSON.stringify({ ...present, vehicle: "motorbike" }));
    await expect(service.command("p1", "arrive", orderId, "old-poi", stoppedAt)).rejects.toThrow(/dừng xe/);
    const confirmHandoff = () => assertShipperHandoffPosition(redis as unknown as RedisTokenService,
      "p1", orderId, passenger, true, stoppedAt, cfg, "motorbike");
    await expect(confirmHandoff()).rejects.toThrow();
    const path = paths.get(shipperPathKey(orderId))!;
    paths.set(shipperPathKey(orderId), path.map((sample) =>
      JSON.stringify({ ...JSON.parse(sample), x: arrival.x, y: arrival.y })));
    await expect(service.command("p1", "arrive", orderId, "at-curb", stoppedAt)).resolves.toEqual({ orderId });
    await expect(confirmHandoff()).resolves.toBeUndefined();
  });

  it("sai mã lần ba làm khách gọi lại, chấm lịch sự và giữ nguyên cước lẫn boa nếu sao không đổi", async () => {
    const initial = createHandoff();
    const order = {
      ...active, offer: { ...offer, kind: "FOOD" }, status: "AT_DROPOFF", pickedUpAt: acceptedAt,
      handoff: { ...initial, called: true, wrongPins: initial.pinLimit - 1 },
    };
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, firstTripCompleted: true });
    tx.shipperOrder.findFirst.mockResolvedValue(order);
    tx.shipperOrder.update.mockImplementation(async ({ data }) => {
      if (data.handoff) order.handoff = data.handoff;
      return order;
    });
    standAt(offer.dropoffPoi);
    const wrong = { step: H.PIN, pin: "9999" } as const;
    await service.command("p1", "handoff", orderId, "wrong-third", stoppedAt, wrong);
    await service.command("p1", "handoff", orderId, "wrong-third", stoppedAt, wrong);
    expect(tx.shipperOrder.update).toHaveBeenCalledTimes(1);
    await service.command("p1", "handoff", orderId, "wrong-fourth", stoppedAt, wrong);
    expect(order.handoff.wrongPins).toBe(initial.pinLimit);
    expect(applyLedger).not.toHaveBeenCalled();
    const review = "Cháu kiểm tra lại mã nhận hàng nhé.";
    const getConfig = config.get;
    const override = vi.spyOn(config, "get").mockImplementation((domain) => domain === "shipper"
      ? Promise.resolve({
          version: 1,
          data: { ...DEFAULT_GAMEPLAY_CONFIG.shipper, reviewLines: { wrong_code: [review] } },
        })
      : getConfig(domain));
    await expect(service.command("p1", "handoff", orderId, "valid", stoppedAt, { step: H.PIN, pin: "0123" })
      .finally(() => override.mockRestore()))
      .resolves.toMatchObject({ stars: 5, rewardXu: 174, tipXu: 29, review });
  });
  it("ở cấp 5 chỉ hiện đơn M1 và từ chối mã đơn thường cũ cho đến khi kết thúc M4", async () => {
    lockPlayer.mockResolvedValue({ id: "p1", level: 5, activeVehicle: "bicycle", drivingLicenses: [] });
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, missionStep: SHIPPER_MISSION.M1 });
    await expect(service.command("p1", "accept", bikeOffer.id, "stale-normal", acceptedAt)).rejects.toThrow(/nhập môn/);
    const board = await service.getBoard("p1", acceptedAt);
    expect(board.offers).toEqual([expect.objectContaining({
      mission: SHIPPER_MISSION.M1,
      goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT,
      item: expect.any(Object),
    })]);
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, missionStep: SHIPPER_MISSION.M2 });
    const foodBoard = await service.getBoard("p1", acceptedAt);
    expect(foodBoard.offers).toEqual([expect.objectContaining({
      mission: SHIPPER_MISSION.M2, kind: "FOOD", pickupPoi: "quan_an_vat",
      goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT,
    })]);
    expect(tx.shipperOrder.create).not.toHaveBeenCalled();
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, missionStep: SHIPPER_MISSION.M5 });
    await expect(service.command("p1", "accept", bikeOffer.id, "after-training", acceptedAt)).resolves.toEqual({ orderId });
  });

  it("M5 yêu cầu hồ sơ Hạng Máy, bằng A1 và xe Hạng Máy", async () => {
    const passengerMission = { ...bikeOffer, mission: SHIPPER_MISSION.M5, kind: "PASSENGER", minVehicleTier: "motorbike", item: null };
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "ebike" }]);
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, missionStep: SHIPPER_MISSION.M5, board: [passengerMission], vehicleClass: "MOTO" });
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "ebike", drivingLicenses: [] });
    await expect(service.command("p1", "accept", orderId, "mission-no-license", acceptedAt)).rejects.toThrow(/bằng A1/);
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "ebike", drivingLicenses: ["A1"] });
    tx.shipperProfile.findUnique.mockResolvedValueOnce({ ...profile, missionStep: SHIPPER_MISSION.M5, board: [passengerMission] });
    await expect(service.command("p1", "accept", orderId, "mission-no-rank", acceptedAt)).rejects.toThrow(/Hạng Máy/);
    await expect(service.command("p1", "accept", orderId, "mission-with-rank", acceptedAt)).resolves.toEqual({ orderId });
  });

  it("kết ca có thu nhập từ đơn tập sự mở M5 và màu cam trong cùng giao dịch", async () => {
    const shift = { ...emptyShiftEconomy, id: "shift-m4", playerId: "p1", cityVisit: "visit-1", startedAt: acceptedAt, endedAt: null, completedOrders: 1, fareXu: 24, tipXu: 0 };
    tx.shipperShift.findFirst.mockResolvedValue(shift);
    tx.shipperShift.update.mockImplementation(async ({ data }) => ({ ...shift, ...data }));
    tx.shipperOrder.findFirst.mockResolvedValue({ id: orderId });
    await service.setShift("p1", false, "finish-m4");
    expect(tx.shipperProfile.updateMany).toHaveBeenCalledWith({
      where: { playerId: "p1", missionStep: SHIPPER_MISSION.M4 },
      data: { missionStep: SHIPPER_MISSION.M5, boardExpiresAt: null },
    });
    tx.shipperProfile.updateMany.mockClear();
    tx.shipperShift.update.mockImplementation(async ({ data }) => ({ ...shift, fareXu: 0, ...data }));
    await service.setShift("p1", false, "finish-m4-zero");
    expect(tx.shipperProfile.updateMany).not.toHaveBeenCalled();
  });

  it("chuyến M3 đủ sao thứ ba trao danh hiệu và thưởng đã chốt trên đơn đúng một lần", async () => {
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, firstTripCompleted: true, missionStep: SHIPPER_MISSION.M3, missionStreak: 2 });
    const mission = { ...bikeOffer, mission: SHIPPER_MISSION.M3, rewardXu: 24, xp: 12, missionBonus: { xu: 20, xp: 0 } };
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, offer: mission, pickedUpAt: acceptedAt });
    standAt(mission.dropoffPoi);
    const receipt = await service.command("p1", "deliver", orderId, "m3-last", stoppedAt);
    expect(receipt).toMatchObject({ stars: 5, rewardXu: 49 });
    expect(tx.shipperProfile.update).toHaveBeenCalledWith({
      where: { playerId: "p1" },
      data: expect.objectContaining({ missionStep: SHIPPER_MISSION.M4, missionStreak: 3 }),
    });
    expect(tx.playerTitle.createMany).toHaveBeenCalledExactlyOnceWith({
      data: [{ playerId: "p1", titleCode: SHIPPER_APPRENTICE_TITLE.code }],
      skipDuplicates: true,
    });
    expect(applyLedger).toHaveBeenNthCalledWith(1, tx, "p1", [{ currency: "GOLD", delta: 24n }],
      "SHIPPER_REWARD", { type: "shipper", id: orderId }, `shipper:${orderId}`);
    expect(applyLedger).toHaveBeenNthCalledWith(3, tx, "p1", [{ currency: "GOLD", delta: 20n }],
      "SHIPPER_BONUS", { type: "shipper", id: orderId }, `shipper:bonus:${orderId}`);
    await expect(service.command("p1", "deliver", orderId, "m3-last", stoppedAt)).resolves.toEqual(receipt);
    expect(tx.playerTitle.createMany).toHaveBeenCalledTimes(1);
    expect(changeEnergy).toHaveBeenCalledExactlyOnceWith(tx, "p1", -DEFAULT_GAMEPLAY_CONFIG.shipper.energyPerOrder,
      DEFAULT_GAMEPLAY_CONFIG.energy, stoppedAt, { allowPartialSpend: true });
  });
  it("bật ca cần đang ngồi đúng xe; kết ca giữ đơn đang chạy", async () => {
    const shift = {
      id: "shift-1", cityVisit: "visit-1", startedAt: acceptedAt, endedAt: null,
      completedOrders: 0, fareXu: 0, tipXu: 0,
    };
    standAt(offer.pickupPoi);
    await expect(service.setShift("p1", true, "start")).rejects.toThrow("lên xe");
    const key = "presence:p1";
    const presence = JSON.parse(cache.get(key)!);
    cache.set(key, JSON.stringify({ ...presence, vehicle: "bicycle" }));
    tx.careerShift.findFirst
      .mockResolvedValueOnce({ endsAt: new Date(Date.now() + 60000) })
      .mockResolvedValueOnce({ endsAt: new Date(Date.now() - 1) });
    await expect(service.setShift("p1", true, "overlap")).rejects.toThrow("kết thúc ca nghề");
    expect(tx.shipperShift.create).not.toHaveBeenCalled();
    tx.shipperShift.create.mockResolvedValue(shift);
    await expect(service.setShift("p1", true, "start")).resolves.toMatchObject({ id: shift.id, endedAt: null });
    tx.shipperShift.findFirst.mockResolvedValue(shift);
    tx.shipperShift.update.mockImplementation(async ({ data }) => ({ ...shift, ...data }));
    await expect(service.setShift("p1", false, "end")).resolves.toMatchObject({ endedAt: expect.any(String) });
    tx.shipperShift.findFirst.mockResolvedValue({ ...shift, id: "shift-2" });
    await expect(service.setShift("p1", false, "end")).resolves.toMatchObject({ id: shift.id });
    expect(tx.shipperShift.update).toHaveBeenCalledTimes(1);
    expect(tx.shipperOrder.update).not.toHaveBeenCalled();
    expect(tx.shipperOrder.updateMany.mock.calls.every(([query]) => query.where.status === "OFFERED")).toBe(true);
  });

  it("nhận đơn đã chốt, chặn chuyến thứ hai và chặn khi chưa đăng ký/tạm nghỉ", async () => {
    await expect(
      service.command("p1", "accept", orderId, "accept1", acceptedAt),
    ).resolves.toEqual({ orderId });
    expect(tx.shipperOrder.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: orderId,
        deadlineAt: active.deadlineAt,
        offer: bikeOffer,
      }),
    });
    tx.shipperOrder.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...active, id: "other" });
    await expect(
      service.command("p1", "accept", orderId, "accept2", acceptedAt),
    ).rejects.toThrow("đang có đơn");
    tx.shipperProfile.findUnique.mockResolvedValueOnce({ ...profile, registeredAt: null });
    await expect(
      service.command("p1", "accept", orderId, "accept3", acceptedAt),
    ).rejects.toThrow("chưa đăng ký");
    tx.shipperProfile.findUnique.mockResolvedValueOnce({ ...profile, gearIssuedAt: null });
    await expect(
      service.command("p1", "accept", orderId, "accept4", acceptedAt),
    ).rejects.toThrow("đồ nghề");
    tx.shipperProfile.findUnique.mockResolvedValueOnce({ ...profile, pausedAt: acceptedAt });
    await expect(
      service.command("p1", "accept", orderId, "accept5", acceptedAt),
    ).rejects.toThrow("tạm nghỉ");
  });

  it("mở bảng hạng Đạp ở cấp 5, chỉ phát đơn gần và chặn đơn cũ vượt trần cước", async () => {
    lockPlayer.mockResolvedValue({ id: "p1", level: 4, activeVehicle: "bicycle", drivingLicenses: [] });
    expect(await service.getBoard("p1", acceptedAt)).toMatchObject({ unlocked: false, offers: [] });
    lockPlayer.mockResolvedValue({ id: "p1", level: 5, activeVehicle: "bicycle", drivingLicenses: [] });
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, board: [offer] });
    await expect(service.command("p1", "accept", orderId, "too-expensive", acceptedAt)).rejects.toThrow(/không phù hợp/);
    const board = await service.getBoard("p1", acceptedAt);
    expect(board.unlocked).toBe(true);
    expect(board.offers.length).toBeGreaterThan(0);
    for (const item of board.offers) {
      expect(item.minVehicleTier).toBe("bicycle");
      expect(item.distanceM).toBeLessThanOrEqual(450);
      expect(item.rewardXu - item.goodsXu).toBeLessThanOrEqual(60);
    }
    lockPlayer.mockResolvedValue({ id: "p1", level: 17, activeVehicle: "motorbike", drivingLicenses: ["A1"] });
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "motorbike" }]);
    expect(await service.getBoard("p1", acceptedAt)).toMatchObject({ unlocked: true, canCarryPassenger: false, offers: [] });
  });

  it("hạng Máy tạo bốn đơn thường hoặc sáu đơn khi mở VIP", async () => {
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "motorbike", drivingLicenses: ["A1"] });
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "motorbike" }]);
    tx.shipperProfile.findUnique
      .mockResolvedValueOnce({ ...profile, boardExpiresAt: null, vehicleClass: "MOTO" })
      .mockResolvedValueOnce({
        ...profile,
        vehicleClass: "MOTO",
        boardExpiresAt: null,
        reputation: 100,
      });
    tx.shipperOrder.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ stars: 5 }, { stars: 4 }]);
    const normal = await service.getBoard("p1", acceptedAt);
    const vip = await service.getBoard("p1", acceptedAt);
    expect(normal.offers).toHaveLength(4);
    expect(new Set(normal.offers.map((o) => o.kind))).toEqual(
      new Set(["AGRI", "FOOD", "PASSENGER"]),
    );
    expect(vip.offers).toHaveLength(6);
    expect(vip.averageRating).toBe(4.5);
    expect(tx.shipperOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({
      take: 50, where: { playerId: "p1", status: "COMPLETED", stars: { not: null } },
    }));
    expect(vip.offers.filter((o) => o.vip)).toHaveLength(2);
  });

  it("chốt đơn VIP với tiền hoàn giá hàng nằm ngoài hệ số cước VIP", async () => {
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "motorbike", drivingLicenses: ["A1"] });
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "motorbike" }]);
    tx.shipperProfile.findUnique.mockResolvedValue({
      ...profile,
      vehicleClass: "MOTO",
      boardExpiresAt: null,
      reputation: 100,
    });
    tx.shipperOrder.findMany.mockResolvedValue([{ stars: 5 }]);
    tx.itemDefinition.findMany.mockImplementation(
      async ({ where }: { where: { code: { in: string[] } } }) =>
        where.code.in.map((code) => ({ code, sellPriceGold: 1_000n })),
    );
    const getConfig = config.get;
    const override = vi.spyOn(config, "get").mockImplementation((domain) => domain === "shipper"
      ? Promise.resolve({ version: 1, data: { ...DEFAULT_GAMEPLAY_CONFIG.shipper, gardenOrderShare: 1 } })
      : getConfig(domain));
    const board = await service.getBoard("p1", acceptedAt).finally(() => override.mockRestore());
    const vip = board.offers.find((offer) => offer.vip && offer.item)!;
    const cfg = DEFAULT_GAMEPLAY_CONFIG.shipper;
    const fee =
      cfg.rules[vip.kind].baseXu + Math.round(vip.distanceM * cfg.rules[vip.kind].xuPerMeter);
    const goodsXu = vip.item!.quantity * 1_000;
    expect(vip.rewardXu).toBe(goodsXu + Math.round(fee * cfg.vip.multiplier));
  });

  it("từ chối nhận đơn VIP từ bảng cũ nếu sao trung bình đã xuống dưới ngưỡng", async () => {
    tx.shipperProfile.findUnique.mockResolvedValue({
      ...profile, reputation: 100, board: [{ ...bikeOffer, vip: true }],
    });
    tx.shipperOrder.findMany.mockResolvedValue([{ stars: 4 }]);
    await expect(service.command("p1", "accept", orderId, "vip", acceptedAt))
      .rejects.toThrow("Cần đủ uy tín và sao trung bình");
    expect(tx.shipperOrder.create).not.toHaveBeenCalled();
  });

  it("đổi đơn hết hạn ngay khi ACCEPT và từ chối mã đơn đã dùng", async () => {
    const replacementId = "e76935b5-04c8-43d9-9330-2a180ec6d197";
    tx.shipperOrder.findFirst.mockImplementation(async ({ where }) => where.status === "OFFERED" ? null : active);
    tx.shipperOrder.findUnique.mockResolvedValueOnce({ id: orderId });
    tx.shipperProfile.findUnique.mockResolvedValue({
      ...profile,
      board: [bikeOffer, { ...bikeOffer, id: replacementId }],
    });
    await expect(
      service.command("p1", "accept", orderId, "old", active.deadlineAt),
    ).rejects.toThrow("Bảng đơn đã đổi");
    await expect(
      service.command("p1", "accept", replacementId, "new", active.deadlineAt),
    ).resolves.toEqual({ orderId: replacementId });
    expect(tx.shipperOrder.update).toHaveBeenLastCalledWith({
      where: { id: orderId },
      data: { status: "EXPIRED", endReason: "DEADLINE_PASSED" },
    });
    expect(tx.shipperOrder.update).toHaveBeenCalledBefore(
      tx.shipperOrder.create,
    );
  });

  it("nhận song song hai đơn chỉ tạo một đơn khi giữ khóa Player", async () => {
    const anotherId = "e76935b5-04c8-43d9-9330-2a180ec6d197";
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, board: [bikeOffer, { ...bikeOffer, id: anotherId }] });
    let stored: typeof active | null = null;
    tx.shipperOrder.findFirst.mockImplementation(async ({ where }) => where.status === "OFFERED" ? null : stored);
    tx.shipperOrder.create.mockImplementation(async ({ data }) => {
      stored = { ...active, ...data };
      return stored;
    });
    // Mô phỏng ranh giới transaction giữ khóa PostgreSQL đến lúc commit.
    let tail: Promise<unknown> = Promise.resolve();
    const serializedPrisma = {
      $transaction: <T>(run: (client: typeof tx) => Promise<T>) => {
        const result = tail.then(() => run(tx));
        tail = result.catch(() => undefined);
        return result;
      },
    };
    const lockedService = new ShipperService(
      serializedPrisma as unknown as PrismaClient,
      config as unknown as GameConfigService,
      redis as unknown as RedisTokenService,
    );
    const results = await Promise.allSettled([
      lockedService.command("p1", "accept", orderId, "race1", acceptedAt),
      lockedService.command("p1", "accept", anotherId, "race2", acceptedAt),
    ]);
    expect(lockPlayer).toHaveBeenCalledTimes(2);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(tx.shipperOrder.create).toHaveBeenCalledTimes(1);
  });

  it("lời mời hết hạn đúng mốc lease và ghi EXPIRED/OFFER_TIMEOUT", async () => {
    const deadlineAt = new Date(acceptedAt.getTime() + DEFAULT_GAMEPLAY_CONFIG.shipper.offerLeaseSeconds * 1000);
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "OFFERED", deadlineAt });
    await expect(service.command("p1", "accept", orderId, "late", deadlineAt)).rejects.toThrow("hết hạn");
    expect(tx.shipperOrder.updateMany).toHaveBeenCalledWith({
      where: { id: orderId, status: "OFFERED" }, data: { status: "EXPIRED", endReason: "OFFER_TIMEOUT" },
    });
    expect(tx.shipperOrder.create).not.toHaveBeenCalled();
  });

  it("từ chối nhận khách bằng xe đạp và nhận bằng xe máy đã chọn và sở hữu", async () => {
    tx.shipperProfile.findUnique.mockResolvedValue({
      ...profile,
      board: [
        {
          ...offer,
          item: null,
          kind: "PASSENGER",
          minVehicleTier: "motorbike",
        },
      ],
    });
    await expect(
      service.command("p1", "accept", orderId, "passenger1", acceptedAt),
    ).rejects.toThrow("xe máy hoặc ô tô");
    lockPlayer.mockResolvedValue({
      id: "p1",
      level: 18,
      activeVehicle: "motorbike",
      drivingLicenses: ["A1"],
    });
    await expect(
      service.command("p1", "accept", orderId, "passenger2", acceptedAt),
    ).rejects.toThrow("xe máy hoặc ô tô");
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "motorbike" }]);
    await expect(
      service.command("p1", "accept", orderId, "passenger3", acceptedAt),
    ).rejects.toThrow("Hạng Máy");
    tx.shipperProfile.findUnique.mockResolvedValue({
      ...profile,
      vehicleClass: "MOTO",
      board: [{ ...offer, item: null, kind: "PASSENGER", minVehicleTier: "motorbike" }],
    });
    await expect(
      service.command("p1", "accept", orderId, "passenger4", acceptedAt),
    ).resolves.toEqual({ orderId });
  });

  it("chặn đón ngoài khoảng cách, đón đúng POI và không trừ hàng", async () => {
    tx.shipperOrder.findFirst.mockResolvedValue(active);
    standAt(offer.dropoffPoi);
    await expect(
      service.command("p1", "pickup", orderId, "pickup1", stoppedAt),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.shipperOrder.update).not.toHaveBeenCalled();
    standAt(offer.pickupPoi, stoppedAt, true);
    await expect(service.command("p1", "arrive", orderId, "moving", stoppedAt))
      .rejects.toThrow("dừng xe");
    standAt(offer.pickupPoi);
    const movedAt = new Date(stoppedAt.getTime() + 100);
    const point = POIS.find((entry) => entry.code === offer.pickupPoi)!.at;
    cache.set(shipperMotionKey(orderId), JSON.stringify({
      ...point, at: movedAt.getTime(), cityVisit: "visit-1", meters: 1,
    }));
    await expect(service.command("p1", "arrive", orderId, "resumed-moving", movedAt))
      .rejects.toThrow("dừng xe");
    cache.delete(shipperMotionKey(orderId));
    await expect(service.command("p1", "arrive", orderId, "stopped", stoppedAt))
      .resolves.toEqual({ orderId });
    expect(tx.shipperOrder.update).toHaveBeenLastCalledWith({
      where: { id: orderId },
      data: { status: "AT_PICKUP" },
    });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, status: "AT_PICKUP" });
    await expect(
      service.command("p1", "pickup", orderId, "pickup2", stoppedAt),
    ).resolves.toEqual({ orderId });
    expect(tx.shipperOrder.update).toHaveBeenCalledWith({
      where: { id: orderId },
      data: { pickedUpAt: stoppedAt, status: "CARRYING" },
    });
    expect(removeInventoryItem).not.toHaveBeenCalled();
  });

  it("cho xác nhận điểm lấy, báo thiếu Cốm Làng Vòng khi giao và trả biên nhận khi đủ hàng", async () => {
    const item = { code: "crop_green_rice", name: "Cốm Làng Vòng", quantity: 1 };
    const order = { ...active, offer: { ...offer, item }, shiftId: "shift-1" };
    tx.shipperOrder.findFirst.mockResolvedValue(order);
    countInventoryItem.mockResolvedValue(0);
    standAt(offer.pickupPoi);
    await service.command("p1", "arrive", orderId, "pickup-arrival", stoppedAt);
    await service.command("p1", "pickup", orderId, "pickup", stoppedAt);
    expect(countInventoryItem).not.toHaveBeenCalled();

    tx.shipperOrder.findFirst.mockResolvedValue({ ...order, status: "CARRYING", pickedUpAt: stoppedAt });
    const doneAt = new Date(acceptedAt.getTime() + 30_000);
    standAt(offer.dropoffPoi, doneAt);
    await service.command("p1", "arrive", orderId, "dropoff-arrival", doneAt);
    tx.shipperOrder.findFirst.mockResolvedValue({ ...order, status: "AT_DROPOFF", pickedUpAt: stoppedAt });
    await expect(service.command("p1", "deliver", orderId, "complete", doneAt))
      .rejects.toThrow("Túi đồ chưa có đủ 1 × Cốm Làng Vòng. Hãy chuẩn bị hàng rồi thử giao lại.");
    expect(removeInventoryItem).not.toHaveBeenCalled();
    expect(applyLedger).not.toHaveBeenCalled();
    expect(tx.shipperShift.update).not.toHaveBeenCalled();

    countInventoryItem.mockResolvedValue(1);
    tx.shipperShift.update.mockResolvedValue({ endedAt: null });
    await expect(service.command("p1", "deliver", orderId, "complete", doneAt))
      .resolves.toMatchObject({ orderId, stars: 5, tipXu: expect.any(Number), review: expect.any(String) });
    expect(removeInventoryItem).toHaveBeenCalledExactlyOnceWith(tx, "p1", item.code, item.quantity);
    expect(tx.shipperShift.update).toHaveBeenCalledTimes(2);
    expect(tx.shipperShift.update).toHaveBeenLastCalledWith({
      where: { id: "shift-1" }, data: { report: expect.objectContaining({ drivingFaults: {} }) },
    });
  });

  it("đơn giao hàng cấp stack khóa khi lấy, giao đúng stack và chỉ trả cước", async () => {
    const merchant = { ...bikeOffer, goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT };
    countInventoryItem.mockResolvedValue(0);
    tx.shipperProfile.findUnique.mockResolvedValue({ ...profile, board: [merchant], firstTripCompleted: true });
    await service.command("p1", "accept", orderId, "merchant-accept", acceptedAt);
    const order = { ...active, offer: merchant, status: "AT_PICKUP" };
    tx.shipperOrder.findFirst.mockResolvedValue(order);
    standAt(offer.pickupPoi);
    await service.command("p1", "pickup", orderId, "merchant-pickup", stoppedAt);
    tx.shipperOrder.findFirst.mockResolvedValue({ ...order, status: "CARRYING", pickedUpAt: stoppedAt });
    await service.command("p1", "pickup", orderId, "merchant-pickup-retry", stoppedAt);
    expect(addInventoryItem).toHaveBeenCalledExactlyOnceWith(
      tx, "p1", expect.objectContaining({ code: offer.item.code }), offer.item.quantity,
      DEFAULT_GAMEPLAY_CONFIG.inventory, orderId,
    );
    const doneAt = new Date(acceptedAt.getTime() + 85_000);
    standAt(offer.dropoffPoi, doneAt);
    await expect(service.command("p1", "deliver", orderId, "merchant-deliver", doneAt))
      .resolves.toMatchObject({ rewardXu: merchant.rewardXu, tipXu: 0 });
    expect(tx.inventoryItem.deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: { playerId: "p1", shipperOrderId: orderId },
    });
    expect(countInventoryItem).not.toHaveBeenCalled();
    expect(removeInventoryItem).not.toHaveBeenCalled();
  });

  it("chặn nhận đơn vườn khi túi thiếu hàng và kiểm lại nếu hàng đã bán giữa đường", async () => {
    countInventoryItem.mockResolvedValue(0);
    await expect(service.command("p1", "accept", orderId, "garden-accept", acceptedAt))
      .rejects.toThrow("Túi đồ chưa có đủ 1 × Lúa mì. Hãy chuẩn bị hàng rồi thử nhận lại.");
    expect(tx.shipperOrder.create).not.toHaveBeenCalled();
    countInventoryItem.mockResolvedValueOnce(1);
    await service.command("p1", "accept", orderId, "garden-accept-ready", acceptedAt);
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, pickedUpAt: acceptedAt });
    standAt(offer.dropoffPoi);
    await expect(service.command("p1", "deliver", orderId, "garden-deliver", stoppedAt))
      .rejects.toThrow("Túi đồ chưa có đủ 1 × Lúa mì. Hãy chuẩn bị hàng rồi thử giao lại.");
    expect(applyLedger).not.toHaveBeenCalled();
    expect(addInventoryItem).not.toHaveBeenCalled();
  });

  it.each(["cancel", "return", "expired"] as const)("thu hồi hàng quán sau khi lấy: %s", async (ending) => {
    tx.shipperOrder.findFirst.mockResolvedValue({
      ...active,
      offer: { ...offer, goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT },
      pickedUpAt: acceptedAt,
      status: ending === "return" ? "RETURNING" : "CARRYING",
    });
    if (ending === "return") {
      standAt(offer.pickupPoi);
      await service.command("p1", "deliver", orderId, "merchant-return", stoppedAt);
    } else if (ending === "expired") {
      await expect(service.command("p1", "cancel", orderId, "merchant-expired", new Date(+active.deadlineAt + 90_000)))
        .resolves.toEqual({ orderId, endReason: "CUSTOMER_REFUSED" });
      expect(tx.shipperOrder.update.mock.lastCall?.[0].data).toMatchObject({ status: "FAILED", endReason: "CUSTOMER_REFUSED" });
      expect(tx.shipperProfile.update).toHaveBeenCalledExactlyOnceWith({
        where: { playerId: "p1" }, data: { boardExpiresAt: null },
      });
    } else {
      await service.command("p1", "cancel", orderId, "merchant-cancel", stoppedAt);
    }
    expect(tx.inventoryItem.deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: { playerId: "p1", shipperOrderId: orderId },
    });
    expect(applyLedger).not.toHaveBeenCalled();
  });

  it("giao đúng POI, trừ hàng, thưởng qua ledger và replay chính xác cả khi Redis đã mất cache", async () => {
    tx.shipperOrder.findFirst.mockResolvedValue({
      ...active,
      pickedUpAt: acceptedAt,
    });
    standAt(offer.pickupPoi);
    await expect(
      service.command("p1", "deliver", orderId, "far", acceptedAt),
    ).rejects.toThrow();
    expect(removeInventoryItem).not.toHaveBeenCalled();
    const doneAt = new Date(acceptedAt.getTime() + 44_999);
    standAt(offer.dropoffPoi, doneAt);
    const first = await service.command(
      "p1",
      "deliver",
      orderId,
      "deliver",
      doneAt,
    );
    const cached = await service.command(
      "p1",
      "deliver",
      orderId,
      "deliver",
      doneAt,
    );
    expect(first).toEqual({
      orderId,
      rewardXu: 374,
      fareXu: 145,
      bonusXu: 200,
      platformFeeXu: 0,
      tipXu: 29,
      stars: 5,
      review: expect.any(String),
      drivingFaults: {},
      xpGained: 94,
      reputationGained: 25,
      firstTrip: true,
      remainingGold: 900,
      level: 18,
    });
    expect(cached).toEqual(first);
    expect(removeInventoryItem).toHaveBeenCalledExactlyOnceWith(
      tx,
      "p1",
      "crop_wheat",
      1,
    );
    expect(applyLedger).toHaveBeenNthCalledWith(1,
      tx,
      "p1",
      [{ currency: "GOLD", delta: 145n }],
      "SHIPPER_REWARD",
      { type: "shipper", id: orderId },
      `shipper:${orderId}`,
    );
    expect(applyLedger).toHaveBeenNthCalledWith(2,
      tx, "p1", [{ currency: "GOLD", delta: 29n }], "SHIPPER_TIP",
      { type: "shipper", id: orderId }, `shipper:tip:${orderId}`,
    );
    expect(tx.shipperOrder.update).toHaveBeenLastCalledWith({
      where: { id: orderId },
      data: expect.objectContaining({ stars: 5, review: expect.any(String) }),
    });
    expect(grantXp).toHaveBeenCalledExactlyOnceWith(
      tx,
      "p1",
      85,
      DEFAULT_GAMEPLAY_CONFIG.energy.needs,
    );
    expect(tx.player.update).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: { reputation: { increment: 25 } },
    });
    expect(tx.shipperProfile.update).toHaveBeenCalledWith({
      where: { playerId: "p1" },
      data: expect.objectContaining({
        firstTripCompleted: true,
        reputation: { increment: 25 },
      }),
    });
    cache.clear();
    tx.shipperOrder.findFirst.mockResolvedValue({
      ...active,
      status: "COMPLETED",
      deliveryKey: "deliver",
      deliveryReceipt: first,
    });
    await expect(
      service.command("p1", "deliver", orderId, "deliver", doneAt),
    ).resolves.toEqual(first);
    expect(applyLedger).toHaveBeenCalledTimes(3);
    expect(changeEnergy).toHaveBeenCalledExactlyOnceWith(tx, "p1", -DEFAULT_GAMEPLAY_CONFIG.shipper.energyPerOrder,
      DEFAULT_GAMEPLAY_CONFIG.energy, doneAt, { allowPartialSpend: true });
  });

  it("lưu lỗi từ realtime trong biên nhận và cộng một lần vào báo cáo ca đã kết thúc", async () => {
    const { CRASH, SIDEWALK, BRAKE, SPEEDING } = SHIPPER_DRIVING_FAULT;
    const shiftId = "shift-1";
    const shift = {
      ...emptyShiftEconomy, id: shiftId, endedAt: acceptedAt, completedOrders: 2,
      ratedOrders: 2, starsSum: 7, fareXu: 100, tipXu: 0,
      report: { drivingFaults: { [CRASH]: 1, [SIDEWALK]: 2 } },
    };
    tx.shipperShift.update.mockResolvedValue(shift);
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, shiftId, pickedUpAt: acceptedAt });
    redis.readHash.mockResolvedValue({ [CRASH]: "2", [BRAKE]: "1", [SPEEDING]: "-1", other: "99" });
    standAt(offer.dropoffPoi);

    const deliver = () => service.command("p1", "deliver", orderId, "delivery-with-faults", stoppedAt);
    const receipt = ShipperDeliverySchema.parse(await deliver());
    expect(receipt).toMatchObject({ stars: 3, drivingFaults: { [CRASH]: 2, [BRAKE]: 1 } });
    expect(Object.keys(receipt.drivingFaults!)).toHaveLength(2);
    expect(tx.shipperOrder.update).toHaveBeenCalledWith({
      where: { id: orderId }, data: expect.objectContaining({ deliveryReceipt: receipt }),
    });
    await expect(deliver()).resolves.toEqual(receipt);
    expect(tx.shipperShift.update).toHaveBeenCalledTimes(2);
    const { report } = tx.shipperShift.update.mock.calls[1]![0].data;
    expect(ShipperShiftSchema.shape.drivingFaults.parse(report.drivingFaults))
      .toEqual({ [CRASH]: 3, [SIDEWALK]: 2, [BRAKE]: 1 });
  });

  it("giữ hệ số lúc nhận qua mốc hết cao điểm, thu phí trên cước đơn 31 và tách hoàn giá hàng", async () => {
    const dryConfig = {
      get: async (domain: keyof typeof DEFAULT_GAMEPLAY_CONFIG) => domain === "weather"
        ? { data: { ...DEFAULT_GAMEPLAY_CONFIG.weather, weights: { SUNNY: 100, CLOUDY: 0, RAINY: 0, HEATWAVE: 0 } } }
        : config.get(domain),
    };
    const crab = new ShipperService(prisma as unknown as PrismaClient,
      dryConfig as unknown as GameConfigService, redis as unknown as RedisTokenService);
    const start = new Date("2026-12-07T06:29:58Z");
    const done = new Date("2026-12-07T06:30:03Z");
    const garden = { ...offer, rewardXu: 182, goodsXu: 37 };
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "motorbike", drivingLicenses: ["A1"] });
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "motorbike" }]);
    tx.shipperProfile.findUnique.mockResolvedValue({
      ...profile, firstTripCompleted: true, vehicleClass: SHIPPER_CLASS.MOTO,
      board: [garden], boardExpiresAt: new Date(+start + 600_000),
    });
    await crab.command("p1", "accept", orderId, "peak-accept", start);
    const stored = tx.shipperOrder.create.mock.calls[0]![0].data;
    expect(stored).toMatchObject({ fareMultiplier: 1.1, platformFeePct: 0.1, fareCapXu: null });
    tx.shipperOrder.count.mockResolvedValue(30);
    tx.shipperOrder.findFirst.mockResolvedValue({
      ...active, ...stored, handoff: null, pickedUpAt: start,
    });
    standAt(garden.dropoffPoi, done);
    const receipt = await crab.command("p1", "deliver", orderId, "peak-deliver", done);
    expect(receipt).toMatchObject({ fareXu: 16, platformFeeXu: 2, tipXu: 3, stars: 5, rewardXu: 54 });
    expect(applyLedger).toHaveBeenCalledWith(tx, "p1", [{ currency: "GOLD", delta: -2n }],
      "SHIPPER_PLATFORM_FEE", { type: "shipper", id: orderId }, `shipper:fee:${orderId}`);
  });

  it("chỉ từ chối giao trễ sau khi đã dừng xe tại điểm giao", async () => {
    tx.shipperOrder.findFirst.mockResolvedValue({
      ...active,
      pickedUpAt: acceptedAt,
      status: "CARRYING",
    });
    const late = new Date(+active.deadlineAt + 1);
    standAt(offer.dropoffPoi, late, true);
    await expect(service.command("p1", "arrive", orderId, "moving", late)).rejects.toThrow("dừng xe");
    expect(tx.shipperOrder.update).not.toHaveBeenCalled();
    standAt(offer.dropoffPoi, late);
    const refusal = { orderId, endReason: "CUSTOMER_REFUSED" };
    await expect(service.command("p1", "arrive", orderId, "late", late)).resolves.toEqual(refusal);
    expect(tx.shipperOrder.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: orderId },
      data: expect.objectContaining({ status: "FAILED", endReason: "CUSTOMER_REFUSED", deliveryReceipt: refusal }),
    });
    expect(removeInventoryItem).not.toHaveBeenCalled();
    expect(applyLedger).not.toHaveBeenCalled();
  });

  it("đơn giao trễ có giá hàng quay lại điểm lấy, giữ hàng và lý do từ chối", async () => {
    const garden = { ...offer, goodsXu: 40 };
    const carrying = { ...active, status: "CARRYING", pickedUpAt: acceptedAt, offer: garden };
    tx.shipperOrder.findFirst.mockResolvedValue(carrying);
    const late = new Date(+active.deadlineAt + 1);
    standAt(offer.dropoffPoi, late);
    await service.command("p1", "arrive", orderId, "return-required", late);
    const returned = tx.shipperOrder.update.mock.lastCall?.[0].data;
    expect(returned).toMatchObject({ status: "RETURNING", endReason: "CUSTOMER_REFUSED" });
    tx.shipperOrder.findFirst.mockResolvedValue({ ...carrying, ...returned, incident: null });
    const back = new Date(+late + 3_000);
    standAt(offer.pickupPoi, back);
    await service.command("p1", "arrive", orderId, "returned", back);
    expect(tx.shipperOrder.update.mock.lastCall?.[0].data).toMatchObject({ status: "FAILED" });
    expect(removeInventoryItem).not.toHaveBeenCalled();
    expect(applyLedger).not.toHaveBeenCalled();
  });

  it("hủy không mất hàng và đặt cooldown 5 phút", async () => {
    tx.shipperOrder.findFirst.mockResolvedValue(active);
    await service.command("p1", "cancel", orderId, "cancel", acceptedAt);
    expect(tx.shipperProfile.update).toHaveBeenCalledWith({
      where: { playerId: "p1" },
      data: {
        cooldownUntil: new Date(acceptedAt.getTime() + 300_000),
        boardExpiresAt: null,
      },
    });
    expect(removeInventoryItem).not.toHaveBeenCalled();
    expect(applyLedger).not.toHaveBeenCalled();
  });

  it("FIX-02: đơn dính lịch bảo trì thì hủy không bị chờ phạt", async () => {
    tx.shipperOrder.findFirst.mockResolvedValue(active);
    tx.maintenanceWindow.count.mockResolvedValueOnce(1);
    await service.command("p1", "cancel", orderId, "cancel-maint", acceptedAt);
    expect(tx.shipperOrder.update).toHaveBeenLastCalledWith({
      where: { id: orderId },
      data: { status: "CANCELLED", endReason: "MAINTENANCE" },
    });
    expect(tx.shipperProfile.update).toHaveBeenLastCalledWith({
      where: { playerId: "p1" },
      data: { cooldownUntil: null, boardExpiresAt: null },
    });
  });

  it("cước giảm dần: đơn thứ 16 nhận 50% cước, tiền hoàn hàng và thưởng chuyến đầu giữ nguyên", async () => {
    tx.shipperOrder.findFirst.mockResolvedValue({
      ...active,
      offer: { ...offer, goodsXu: 5 },
      pickedUpAt: acceptedAt,
    });
    tx.shipperOrder.count.mockResolvedValue(15);
    standAt(offer.dropoffPoi, new Date(acceptedAt.getTime() + 44_999));
    const result = await service.command(
      "p1",
      "deliver",
      orderId,
      "deliver16",
      new Date(acceptedAt.getTime() + 44_999),
    );
    expect(result).toMatchObject({ rewardXu: 289, tipXu: 14 });
  });

  it("giao sau giờ hẹn nhưng còn hạn: sao thấp giữ nguyên cước và không ghi boa", async () => {
    tx.shipperOrder.findFirst.mockResolvedValue({ ...active, pickedUpAt: acceptedAt });
    const doneAt = new Date(acceptedAt.getTime() + 85_000);
    standAt(offer.dropoffPoi, doneAt);
    await expect(service.command("p1", "deliver", orderId, "late", doneAt))
      .resolves.toMatchObject({ stars: 3, rewardXu: 345, tipXu: 0 });
    expect(applyLedger).not.toHaveBeenCalledWith(
      tx, "p1", expect.any(Array), "SHIPPER_TIP", expect.any(Object), expect.any(String),
    );
  });

  it("đăng ký nghề ở Văn phòng Phường thu phí qua ledger; nâng hạng cần bằng lái", async () => {
    tx.shipperProfile.findUnique.mockResolvedValue(null);
    await expect(service.profileOp("p1", "register", "reg0")).rejects.toThrow();
    standAt("van_phong_phuong");
    await expect(service.profileOp("p1", "register", "reg1")).resolves.toEqual({ op: "register" });
    expect(applyLedger).toHaveBeenCalledWith(
      tx,
      "p1",
      [{ currency: "GOLD", delta: -BigInt(DEFAULT_GAMEPLAY_CONFIG.shipper.registrationFeeXu) }],
      "SHIPPER_REGISTRATION",
      { type: "shipper", id: "register" },
      expect.any(String),
    );
    tx.shipperProfile.findUnique.mockResolvedValue(profile);
    await expect(service.profileOp("p1", "register", "reg2")).rejects.toThrow("đã đăng ký");
    await expect(service.profileOp("p1", "rank", "rank1", "MOTO")).rejects.toThrow("bằng lái A1");
    lockPlayer.mockResolvedValue({ id: "p1", level: 17, activeVehicle: "bicycle", drivingLicenses: ["A1"] });
    await expect(service.profileOp("p1", "rank", "rank-locked", "MOTO")).rejects.toThrow("mở ở Cấp 18");
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "bicycle", drivingLicenses: ["A1"] });
    await expect(service.profileOp("p1", "rank", "rank2", "MOTO")).resolves.toEqual({ op: "rank" });
    expect(tx.shipperProfile.update).toHaveBeenLastCalledWith({
      where: { playerId: "p1" },
      data: { vehicleClass: "MOTO", boardExpiresAt: null },
    });
  });

  it("nhận đơn bằng xe đạp rồi đổi sang xe máy khi hồ sơ Hạng Đạp thì không đón/giao được", async () => {
    tx.shipperOrder.findFirst.mockResolvedValue(active);
    tx.playerVehicle.findMany.mockResolvedValue([{ kind: "bicycle" }, { kind: "motorbike" }]);
    lockPlayer.mockResolvedValue({ id: "p1", level: 18, activeVehicle: "motorbike", drivingLicenses: [] });
    standAt(offer.pickupPoi);
    await expect(
      service.command("p1", "pickup", orderId, "swap1", acceptedAt),
    ).rejects.toThrow("Hạng Máy");
    expect(tx.shipperOrder.update).not.toHaveBeenCalled();
  });
});
