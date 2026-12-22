import type { PrismaClient } from "@avoria/database";
import {
  drivingPathKey,
  gradeDrivingPractice,
  type DrivingTraceSample,
} from "@avoria/domain";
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
import type Redis from "ioredis";
import { afterEach, expect, it, vi } from "vitest";
import { createLicenseRuntime } from "../src/shipper/license-runtime";
import type { GameSocket } from "../src/socket-auth";
import { createPositionPublisher } from "../src/zone/area-of-interest";

afterEach(() => vi.useRealTimers());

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

it("bắt việc rời vạch trước mẫu thi đầu tiên dù không có đơn Shipper", async () => {
  const start = 10_000;
  vi.useFakeTimers().setSystemTime(start);
  const { shipper, vehicles } = DEFAULT_GAMEPLAY_CONFIG;
  const { arrivalSampleMs: sampleMs, drivingExam } = shipper;
  const course = drivingExam.courses.A1;
  const deadline = start + drivingExam.practicalSeconds * 1000;
  const db = {
    drivingExamAttempt: {
      findMany: async () => [
        {
          id: "attempt",
          playerId: "player",
          license: "A1",
          startedAt: new Date(start),
          deadlineAt: new Date(deadline),
        },
      ],
    },
  };
  const samples: DrivingTraceSample[] = [];
  const batch = {
    length: 1,
    lpush: vi.fn((key: string, raw: string) => {
      expect(key).toBe(drivingPathKey("attempt"));
      samples.push(JSON.parse(raw));
      return batch;
    }),
    ltrim: vi.fn(() => batch),
    pexpire: vi.fn(() => batch),
    exec: async () => [[null, 1]],
  };
  const runtime = createLicenseRuntime(
    db as unknown as PrismaClient,
    { multi: () => batch } as unknown as Redis,
  );
  const first = course.checkpoints[0]!;
  const driver = () => ({
    ...first,
    attemptId: "attempt",
    meters: 0,
    cityVisit: "visit",
    vehicle: "motorbike",
  });
  await runtime.sample(() => ({ ...driver(), attemptId: "other" }), vehicles);
  expect(samples).toHaveLength(0);
  runtime.moved(
    "player",
    { ...driver(), x: first.x + 4, yaw: 1.2, at: start + 250 },
    "motorbike",
  );
  vi.setSystemTime(start + sampleMs);
  await runtime.sample(driver, vehicles);
  expect(samples[0]?.trail).toHaveLength(1);
  expect(samples[0]?.trail[0]?.yaw).toBe(1.2);
  expect(
    gradeDrivingPractice(
      samples,
      { course, start, deadline, cityVisit: "visit" },
      Date.now(),
    ).result,
  ).toBe("off_course");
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
      {} as Redis,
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
    {} as Redis,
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
