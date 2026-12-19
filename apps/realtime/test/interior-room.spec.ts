import { RealtimeEvents } from "@avoria/contracts";
import {
  DRIVING_GROUND,
  DRIVING_LEGACY,
  DRIVING_LOBBY_EXIT,
  DRIVING_YARDS,
  INTERIORS,
  LICENSE_CENTER_POI,
  POIS,
  drivingGroundZone,
  interiorOfZone,
  isNearPoi,
} from "@avoria/game-config";
import { describe, expect, it, vi } from "vitest";
import {
  pickRoom,
  registerInteriorHandlers,
  type InteriorSocketData,
  type InteriorDeps,
} from "../src/interior/gateway";

const sizes = (m: Record<number, number>) => (room: number) => m[room] ?? 0;

describe("pickRoom", () => {
  it("chưa ai thì vào tầng 1", () =>
    expect(pickRoom(40, 3, sizes({}))).toBe(1));
  it("vào tầng đông nhất còn chỗ", () =>
    expect(pickRoom(40, 3, sizes({ 1: 40, 2: 12, 3: 30 }))).toBe(3));
  it("tầng đầy thì lên tầng trống số nhỏ nhất", () =>
    expect(pickRoom(40, 3, sizes({ 1: 40, 3: 40 }))).toBe(2));
  it("cả 3 tầng đầy thì báo kín (0)", () =>
    expect(pickRoom(40, 3, sizes({ 1: 40, 2: 40, 3: 40 }))).toBe(0));
});

function driver(
  data: InteriorSocketData,
  examEntry?: InteriorDeps<{
    data: InteriorSocketData;
    on(): void;
  }>["examEntry"],
) {
  const handlers = new Map<string, (raw?: unknown) => unknown>();
  const enterZone = vi.fn(async (_socket: unknown, zone: string) => {
    data.zoneId = zone;
  });
  const fail = vi.fn();
  registerInteriorHandlers(
    { data, on: (event, fn) => handlers.set(event, fn) },
    {
      enterZone,
      fail,
      leaveZone: () => {
        data.zoneId = undefined;
      },
      zoneSize: () => 0,
      examEntry:
        examEntry ??
        (async () => ({
          attemptId: "exam",
          vehicle: "motorbike",
          spawn: { x: 22, y: 16 },
          yaw: 1,
          zoneId: drivingGroundZone("player"),
        })),
    },
  );
  return { handlers, fail };
}

it("kiểm tra vòng xanh sau khi realtime nhận vị trí đang chờ xử lý", async () => {
  const outside = {
    x: LICENSE_CENTER_POI.at.x - 20,
    y: LICENSE_CENTER_POI.at.y,
  };
  expect(isNearPoi(outside, LICENSE_CENTER_POI.code)).toBe(false);
  const data: InteriorSocketData = {
    pos: outside,
    zoneId: LICENSE_CENTER_POI.zoneId,
    riding: true,
    vehicle: "motorbike",
    lifecycle: 0,
    lastMoveAt: 0,
  };
  const entry = vi.fn(async () => {
    data.pos = LICENSE_CENTER_POI.at;
    return {
      attemptId: "exam",
      vehicle: "motorbike",
      spawn: { x: 22, y: 16 },
      yaw: 1,
      zoneId: drivingGroundZone("player"),
    };
  });
  const { handlers, fail } = driver(data, entry);
  await handlers.get(RealtimeEvents.INTERIOR_ENTER)!({
    code: DRIVING_GROUND.code,
  });
  expect(entry).toHaveBeenCalledOnce();
  expect(fail).not.toHaveBeenCalled();
  expect(data.zoneId).toBe(drivingGroundZone("player"));
});

it("ra phố đi bộ nếu xe cá nhân đang sạc khi kết thúc thi", async () => {
  const data: InteriorSocketData = {
    pos: LICENSE_CENTER_POI.at, zoneId: LICENSE_CENTER_POI.zoneId,
    vehicle: "ebike", riding: true, vehicleYaw: 2, lifecycle: 0, lastMoveAt: 0,
  };
  const { handlers } = driver(data);
  await handlers.get(RealtimeEvents.INTERIOR_ENTER)!({ code: DRIVING_GROUND.code });
  expect(data.interior?.exam?.vehicle).toBe("motorbike");
  data.chargeUntil = Date.now() + 60000;
  await handlers.get(RealtimeEvents.INTERIOR_LEAVE)!();
  expect(data).toMatchObject({ riding: false, vehicle: "ebike", zoneId: LICENSE_CENTER_POI.zoneId });
  expect(data.vehicleYaw).toBeUndefined();
});

it("giữ xe và hướng ở cửa khi vào/ra bãi thi riêng", async () => {
  const data = {
    pos: LICENSE_CENTER_POI.at,
    zoneId: LICENSE_CENTER_POI.zoneId,
    vehicle: "motorbike",
    riding: true,
    vehicleYaw: 2,
    lifecycle: 0,
    lastMoveAt: 0,
  };
  const { handlers, fail } = driver(data);
  await handlers.get(RealtimeEvents.INTERIOR_ENTER)!({
    code: DRIVING_GROUND.code,
  });
  expect(fail).not.toHaveBeenCalled();
  expect(data).toMatchObject({
    riding: true,
    pos: { x: 22, y: 16 },
    zoneId: drivingGroundZone("player"),
  });
  expect(interiorOfZone(data.zoneId)).toEqual({
    code: DRIVING_LEGACY.code,
    room: 1,
  });
  data.riding = false;
  await handlers.get(RealtimeEvents.INTERIOR_LEAVE)!();
  expect(data).toMatchObject({
    riding: true,
    vehicleYaw: 2,
    pos: LICENSE_CENTER_POI.at,
    zoneId: LICENSE_CENTER_POI.zoneId,
  });
});

it.each(
  Object.entries(INTERIORS).filter(
    ([, def]) => def.kind === "showroom" || def.kind === "game_hall",
  ),
)("xuống xe khi vào %s", async (code, def) => {
  const poi = POIS.find((candidate) => candidate.code === def.poi)!;
  const data = {
    pos: poi.at,
    zoneId: poi.zoneId,
    riding: true,
    lifecycle: 0,
    lastMoveAt: 0,
  };
  const { handlers, fail } = driver(data);
  await handlers.get(RealtimeEvents.INTERIOR_ENTER)!({ code });
  expect(fail).not.toHaveBeenCalled();
  expect(data.riding).toBe(false);
});

it("chỉ mở cổng sân từ lối ra sảnh và giữ tọa độ cổng ngoài phố khi chuyển map", async () => {
  const data: InteriorSocketData = {
    pos: LICENSE_CENTER_POI.at,
    zoneId: LICENSE_CENTER_POI.zoneId,
    lifecycle: 0,
    lastMoveAt: 0,
  };
  const entry = vi.fn(async (_socket: unknown, destination: string) => {
    if (destination === DRIVING_LEGACY.code) return null;
    if (destination !== DRIVING_YARDS.A1.code) return "Sai sân";
    return {
      attemptId: "exam",
      vehicle: "motorbike",
      spawn: DRIVING_YARDS.A1.spawn,
      yaw: Math.PI,
      riding: false,
      zoneId: drivingGroundZone("player", destination),
    };
  });
  const { handlers, fail } = driver(data, entry);
  const enter = handlers.get(RealtimeEvents.INTERIOR_ENTER)!;
  await enter({ code: DRIVING_YARDS.A1.code });
  expect(fail).toHaveBeenCalledTimes(1);
  expect(entry).not.toHaveBeenCalled();
  await enter({ code: DRIVING_GROUND.code });
  expect(data.interior?.code).toBe(DRIVING_GROUND.code);
  await enter({ code: DRIVING_YARDS.A1.code });
  expect(fail).toHaveBeenCalledTimes(2);
  data.pos = DRIVING_LOBBY_EXIT;
  await enter({ code: DRIVING_YARDS.B.code });
  expect(fail).toHaveBeenCalledTimes(3);
  await enter({ code: DRIVING_YARDS.A1.code });
  expect(data.interior).toMatchObject({
    code: DRIVING_YARDS.A1.code,
    door: LICENSE_CENTER_POI.at,
  });
  expect(data.zoneId).toBe(drivingGroundZone("player", DRIVING_YARDS.A1.code));
});
