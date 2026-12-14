import type { PrismaClient } from "@avoria/database";
import {
  drivingPathKey,
  gradeDrivingPractice,
  type DrivingTraceSample,
} from "@avoria/domain";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_LICENSE,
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

afterEach(() => vi.useRealTimers());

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
    { ...driver(), x: first.x + 4, at: start + 250 },
    "motorbike",
  );
  vi.setSystemTime(start + sampleMs);
  await runtime.sample(driver, vehicles);
  expect(samples[0]?.trail).toHaveLength(1);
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
      runtime.entry("player", vehicle, vehicles, false, code);
    await expect(enter(DRIVING_YARDS[license].code)).resolves.toEqual(
      expect.any(String),
    );
    row.phase = "SAFETY";
    await expect(enter(DRIVING_YARDS[other].code)).resolves.toEqual(
      expect.any(String),
    );
    await expect(enter(DRIVING_YARDS[license].code)).resolves.toMatchObject({
      attemptId: "attempt",
      vehicle,
      riding: false,
      spawn: DRIVING_YARDS[license].spawn,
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
    runtime.entry("player", "car", vehicles, false, DRIVING_YARDS.B.code),
  ).resolves.toEqual(expect.any(String));
  await expect(
    runtime.entry("player", "car", vehicles, false, DRIVING_FORMER_B.code),
  ).resolves.toMatchObject({
    attemptId: "attempt",
    spawn: DRIVING_FORMER_B.spawn,
    return: DRIVING_FORMER_B_RETURN,
  });
});
