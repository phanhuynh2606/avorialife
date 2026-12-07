import type { PrismaClient } from "@avoria/database";
import {
  drivingPathKey,
  gradeDrivingPractice,
  type DrivingTraceSample,
} from "@avoria/domain";
import { DEFAULT_GAMEPLAY_CONFIG } from "@avoria/game-config";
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
