import { Vector3 } from "three/webgpu";
import { useEffect } from "react";
import { toHanoiWorld, HANOI_VEHICLE_FOOTPRINTS } from "@avoria/game-config";
import { setDynamicGroup, vehicleHitsDynamic } from "../src/dynamic-colliders";
import { expect, it, vi } from "vitest";
import {
  correctedRideSpeed,
  setCityCorrectionOffset,
  useCityPlayerSync,
} from "../src/hooks/use-city-player-sync";
import { MOVEMENT_CORRECTION_REASON } from "@avoria/contracts";
import { createGameBridge } from "../src/bridge";
import { useRideRequest } from "../src/hooks/use-ride-request";

vi.mock("react", () => ({
  useCallback: <T>(fn: T) => fn,
  useState: <T>(initial: T) => [initial, vi.fn()],
  useEffect: vi.fn(),
  useMemo: <T>(create: () => T) => create(),
  useRef: <T>(current: T) => ({ current }),
}));

it("tách xe ngay khi cityCorrection đặt xe vào NPC dù chưa có thao tác lái", () => {
  const bridge = createGameBridge();
  const { x, y } = toHanoiWorld({ x: 130, y: 420 });
  const front = HANOI_VEHICLE_FOOTPRINTS.supercar![2];
  const pos = new Vector3(x, 0, y - front - 0.2);
  const speed = { current: 12 };
  const halfD = 2.8;
  setDynamicGroup("ambient", [{ kind: "box", x, z: y + halfD, halfD, halfL: 1.12, yaw: 0, height: 1.65 }]);
  try {
    vi.mocked(useEffect).mockImplementationOnce((effect) => { effect(); });
    const sync = useCityPlayerSync(bridge, true, pos, { current: 0 }, speed, { current: null }, vi.fn(), false, { current: "supercar" });
    bridge.send({ type: "cityCorrection", sequence: 1, riding: true, reason: MOVEMENT_CORRECTION_REASON.SPEED, x, y: y - front + 0.4 });
    expect(pos.z).toBeGreaterThan(y - front - 0.1);
    expect(vehicleHitsDynamic({ x: pos.x, y: pos.z, yaw: 0 }, "supercar")).toBe(false);
    expect(sync.correctionOffset.length()).toBe(0);
    expect(speed.current).toBe(0);
  } finally {
    setDynamicGroup("ambient", []);
  }
});

it("sends the seat and landing with their new riding state before React rerenders", () => {
  const bridge = createGameBridge();
  const listener = vi.fn();
  bridge.onEvent(listener);
  const ride = useRideRequest(bridge, true, "sport", false);
  const pos = new Vector3();
  const sync = useCityPlayerSync(bridge, true, pos, { current: 0 }, { current: 0 }, { current: null }, ride.setRiding);
  for (const mounted of [true, false]) {
    pos.set(mounted ? 0 : 1.37, 0, mounted ? 0 : -0.58);
    ride.setRiding(mounted);
    sync.sendPosition(0, ride.ridingRef.current);
  }
  expect(listener.mock.calls.map(([event]) => event)).toMatchObject([
    { x: 0, y: 0, riding: true },
    { x: 1.37, y: -0.58, riding: false },
  ]);
});

it("giữ trạng thái xe khi dựng lại bãi thi và vẫn gửi thao tác xuống xe thật", () => {
  const bridge = createGameBridge();
  const listener = vi.fn();
  bridge.onEvent(listener);
  const { sendPosition } = useCityPlayerSync(
    bridge,
    true,
    new Vector3(22, 0, 16),
    { current: 0 },
    { current: 0 },
    { current: null },
    vi.fn(),
    true,
  );

  sendPosition(0, false);
  expect(listener).not.toHaveBeenCalled();
  sendPosition(0, true);
  sendPosition(0, false);
  expect(listener.mock.calls.map(([event]) => event)).toEqual([
    expect.objectContaining({ type: "cityMove", riding: true }),
    expect.objectContaining({ type: "cityMove", riding: false }),
  ]);
});

it("keeps momentum after a short timing correction and brakes for physical corrections", () => {
  const { SPEED, TURN, COLLISION } = MOVEMENT_CORRECTION_REASON;
  expect(correctedRideSpeed(10, true, SPEED, true)).toBe(10);
  expect(correctedRideSpeed(-3, true, SPEED, true)).toBe(-3);
  expect(correctedRideSpeed(10, true, SPEED, false)).toBe(0);
  expect(correctedRideSpeed(10, true, COLLISION, true)).toBe(0);
  expect(correctedRideSpeed(10, true, TURN, true)).toBe(0);
  expect(correctedRideSpeed(10, false, SPEED, true)).toBe(0);
  expect(correctedRideSpeed(10, true, undefined, true)).toBe(0);
});

it("keeps the rendered vehicle continuous for a small authoritative correction", () => {
  const offset = new Vector3(0.2, 0, 0);
  const before = new Vector3(10, 0, 20);
  const corrected = new Vector3(9.4, 0, 20.4);
  setCityCorrectionOffset(offset, before, corrected.x, corrected.z, true);

  expect(corrected.clone().add(offset).x).toBeCloseTo(10.2);
  expect(corrected.clone().add(offset).z).toBeCloseTo(20);
});

it("keeps the rendered pose and momentum for the reported 2.14 m speed correction at 36 km/h", () => {
  const before = new Vector3(10, 0, 20);
  const authoritative = new Vector3(7.86, 0, 20);
  const offset = new Vector3();
  const reason = MOVEMENT_CORRECTION_REASON.SPEED;
  const smoothed = setCityCorrectionOffset(
    offset,
    before,
    authoritative.x,
    authoritative.z,
    true,
    reason,
    10,
  );

  expect(authoritative.add(offset).x).toBeCloseTo(before.x);
  expect(correctedRideSpeed(10, true, reason, smoothed)).toBe(10);
});

it("still snaps a 2.14 m collision and bounds accumulated speed corrections", () => {
  const before = new Vector3(10, 0, 20);
  const offset = new Vector3();
  const { COLLISION, SPEED } = MOVEMENT_CORRECTION_REASON;
  expect(
    setCityCorrectionOffset(offset, before, 7.86, 20, true, COLLISION, 10),
  ).toBe(false);
  offset.set(1, 0, 0);
  expect(
    setCityCorrectionOffset(offset, before, 7.86, 20, true, SPEED, 10),
  ).toBe(false);
  expect(offset.lengthSq()).toBe(0);
});

it("snaps large or cumulative offsets and clears offsets when dismounting", () => {
  const before = new Vector3(10, 0, 20);
  const offset = new Vector3(1, 0, 0);
  setCityCorrectionOffset(offset, before, 9, 20, true);
  expect(offset.lengthSq()).toBe(0);
  setCityCorrectionOffset(offset, before, 7, 20, true);
  expect(offset.lengthSq()).toBe(0);
  offset.set(0.3, 0, 0);
  setCityCorrectionOffset(offset, before, 9.9, 20, false);
  expect(offset.lengthSq()).toBe(0);
});

it("gửi cờ vault chỉ khi vượt rào server, còn lộn qua đồ client thì gửi vị trí đáp thường không kèm cờ", () => {
  const bridge = createGameBridge();
  const events: unknown[] = [];
  bridge.onEvent((event) => events.push(event));
  const pos = new Vector3(10, 0, 20);
  const { sendPosition } = useCityPlayerSync(
    bridge,
    true,
    pos,
    { current: 0 },
    { current: 0 },
    { current: null },
    vi.fn(),
  );
  // Bắt đầu lộn, rồi đáp qua vật cản client ngay sau đó: vẫn vượt qua throttle nhưng không đính vault: true
  sendPosition(0, false, "start");
  pos.set(12, 0, 20);
  sendPosition(0, false, "client-land");
  pos.set(14, 0, 20);
  sendPosition(0, false, "land");
  expect(events).toEqual([
    expect.objectContaining({ type: "cityMove", x: 10, y: 20 }),
    expect.objectContaining({ type: "cityMove", x: 12, y: 20 }),
    expect.objectContaining({ type: "cityMove", x: 14, y: 20, vault: true }),
  ]);
  expect((events[1] as { vault?: boolean }).vault).toBeUndefined();
});
