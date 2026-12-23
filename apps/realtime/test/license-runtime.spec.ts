import type { PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_LICENSE,
  DRIVING_CHECK_IN,
  DRIVING_GROUND,
  DRIVING_YARDS,
  DRIVING_STATIONS,
  DRIVING_FORMER_B,
  DRIVING_FORMER_B_COURSE,
  DRIVING_FORMER_B_RETURN,
} from "@avoria/game-config";
import { drawDrivingTheory } from "@avoria/game-config/driving-theory";
import { expect, it, vi } from "vitest";
import { createLicenseRuntime } from "../src/shipper/license-runtime";
import type { GameSocket } from "../src/socket-auth";
import { createPositionPublisher } from "../src/zone/area-of-interest";

const course = DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses.B;
const start = { ...course.checkpoints[0]!, r: course.checkpointRadiusM };

it.each([
  ["quầy", DRIVING_CHECK_IN],
  ["bàn A1", DRIVING_STATIONS.A1.theory],
  ["bàn B", DRIVING_STATIONS.B.theory],
  ["vạch xuất phát", start],
] as const)("cập nhật vị trí ngay khi qua ranh giới %s", async (_, station) => {
  const interior = station === start
    ? { code: DRIVING_YARDS.B.code, exam: { start } }
    : { code: DRIVING_GROUND.code };
  const data = { interior, zoneId: "in:exam", presenceAt: 100, checkpointAt: 100 };
  const socket = { data, to: () => ({ emit: vi.fn() }) } as unknown as GameSocket;
  const writePresence = vi.fn().mockResolvedValue(undefined);
  const publish = createPositionPublisher(socket, {
    sendMoves: vi.fn(),
    writePresence,
    stateOf: vi.fn(),
    setCell: () => false,
    leaveZone: vi.fn(),
    enterZone: vi.fn(),
    isCurrent: () => true,
    saveCheckpoint: vi.fn(),
    trackedPoiCodes: () => [],
    refreshMs: 20_000,
    petRefreshMs: 1_000,
  });
  const outside = { x: station.x + station.r + 0.1, y: station.y };
  const inside = { x: station.x + station.r - 0.1, y: station.y };
  await publish(outside, inside, 200, 1);
  expect(writePresence).toHaveBeenCalledTimes(1);
  await publish(inside, station, 300, 1);
  expect(writePresence).toHaveBeenCalledTimes(1);
  await publish(station, outside, 400, 1);
  expect(writePresence).toHaveBeenCalledTimes(2);
});

it.each([
  ["A1", "motorbike", "B"],
  ["B", "car", "A1"],
] as const)(
  "chỉ cho lượt %s đã qua lý thuyết vào đúng sân và nhận đúng xe",
  async (license, vehicle, other) => {
    const {
      vehicles,
      shipper: { drivingExam },
    } = DEFAULT_GAMEPLAY_CONFIG;
    // Dựng snapshot giống API ghi khi đăng ký: đề thi do drawDrivingTheory sinh.
    const row = {
      id: "attempt",
      license,
      phase: "THEORY",
      snapshot: {
        ...drawDrivingTheory(drivingExam, license, () => 0),
        retryCooldown: drivingExam.retryCooldown,
        practicalSeconds:
          license === DRIVING_LICENSE.B
            ? drivingExam.practicalSecondsB
            : drivingExam.practicalSeconds,
        course: drivingExam.courses[license],
      },
    };
    const findFirst = vi.fn().mockResolvedValue(row);
    const runtime = createLicenseRuntime(
      { drivingExamAttempt: { findFirst } } as unknown as PrismaClient,
    );
    const enter = (code: string) =>
      runtime.entry("player", vehicles, code);
    await expect(enter(DRIVING_YARDS[license].code)).resolves.toEqual(
      expect.any(String),
    );
    row.phase = "SAFETY";
    findFirst.mockResolvedValueOnce(null);
    expect(await runtime.canReturn("player", row.id)).toBe(false);
    expect(findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ phase: { in: ["PASSED", "FAILED"] } }),
    }));
    await expect(enter(DRIVING_YARDS[other].code)).resolves.toEqual(
      expect.any(String),
    );
    await expect(enter(DRIVING_YARDS[license].code)).resolves.toMatchObject({
      attemptId: "attempt",
      vehicle,
      riding: false,
      spawn: DRIVING_YARDS[license].spawn,
      start: {
        ...drivingExam.courses[license].checkpoints[0],
        r: drivingExam.courses[license].checkpointRadiusM,
      },
      pickup: DRIVING_STATIONS[license].pickup,
      return: DRIVING_STATIONS[license].return,
    });
    expect(
      await runtime.canPickUp(
        "player",
        row.id,
        { x: 0, y: 0 },
        DRIVING_STATIONS[license].pickup,
      ),
    ).toBe(false);
  },
);

it("giữ lượt B đã trả phí trên mặt bằng B trước đây", async () => {
  const {
    vehicles,
    shipper: { drivingExam },
  } = DEFAULT_GAMEPLAY_CONFIG;
  const runtime = createLicenseRuntime(
    {
      drivingExamAttempt: {
        findFirst: vi.fn().mockResolvedValue({
          id: "attempt",
          license: "B",
          phase: "SAFETY",
          snapshot: {
            ...drawDrivingTheory(drivingExam, DRIVING_LICENSE.B, () => 0),
            retryCooldown: drivingExam.retryCooldown,
            practicalSeconds: drivingExam.practicalSecondsB,
            course: DRIVING_FORMER_B_COURSE,
          },
        }),
      },
    } as unknown as PrismaClient,
  );
  await expect(
    runtime.entry("player", vehicles, DRIVING_YARDS.B.code),
  ).resolves.toEqual(expect.any(String));
  await expect(
    runtime.entry("player", vehicles, DRIVING_FORMER_B.code),
  ).resolves.toMatchObject({
    attemptId: "attempt",
    spawn: DRIVING_FORMER_B.spawn,
    return: DRIVING_FORMER_B_RETURN,
  });
});
