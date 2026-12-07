import {
  shipperMotionKey,
  shipperPathKey,
  shipperPracticeId,
} from "@avoria/domain";
import {
  POIS,
  SHIPPER_CONFIG,
  SHIPPER_GEAR_POI,
  SHIPPER_PRACTICE_PARK,
  SHIPPER_PRACTICE_STEP,
} from "@avoria/game-config";
import { describe, expect, it, vi } from "vitest";
import { advanceShipperPractice } from "../src/modules/shipper/shipper-practice";

describe("Chạy thử Shipper", () => {
  const playerId = "p1";
  const cityVisit = "lan-ra-pho";
  const now = 10_000;
  const cfg = SHIPPER_CONFIG;
  const park = SHIPPER_PRACTICE_PARK;
  const shop = POIS.find(({ code }) => code === SHIPPER_GEAR_POI)!;
  const practiceId = shipperPracticeId(playerId);
  const { MOUNT, DRIVE, PARK, APP } = SHIPPER_PRACTICE_STEP;
  const stopSamples = Array.from(
    {
      length:
        1 + Math.ceil((cfg.arrivalHoldSeconds * 1000) / cfg.arrivalSampleMs),
    },
    (_, i) => ({
      cityVisit,
      at: now - i * cfg.arrivalSampleMs,
      meters: 80,
      x: park.x,
      y: park.y,
    }),
  );

  function run(
    step: number,
    samples = stopSamples,
    position = { ...shop.at, cityVisit, vehicle: "bicycle" },
    motion: (typeof stopSamples)[number] | null = null,
  ) {
    const redis = {
      get: vi.fn(async (key: string) => {
        if (key === "presence:" + playerId)
          return JSON.stringify({ zoneId: shop.zoneId, ...position });
        if (key === shipperMotionKey(practiceId) && motion)
          return JSON.stringify(motion);
        return null;
      }),
      readList: vi.fn(async (key: string) =>
        key === shipperPathKey(practiceId)
          ? samples.map((p) => JSON.stringify(p))
          : [],
      ),
    };
    return advanceShipperPractice(
      redis as unknown as Parameters<typeof advanceShipperPractice>[0],
      playerId,
      step,
      now,
      cfg,
    );
  }

  it("kiểm từng bước bằng vị trí ngoài phố và chuỗi mẫu của đúng lượt ra phố", async () => {
    await expect(run(MOUNT)).resolves.toBe(DRIVE);
    await expect(run(DRIVE)).resolves.toBe(PARK);
    await expect(run(PARK)).resolves.toBe(APP);
    await expect(
      run(DRIVE, [], { ...park, cityVisit, vehicle: "bicycle" }),
    ).rejects.toThrow(/cọc tiêu/);
    await expect(
      run(
        PARK,
        stopSamples.map((sample) => ({ ...sample, cityVisit: "lan-truoc" })),
      ),
    ).rejects.toThrow(/dừng xe/);
  });

  it("từ chối lướt qua ô đỗ hoặc chạy lại trước khi xác nhận", async () => {
    const moving = stopSamples.map((sample, i) => ({
      ...sample,
      meters: 80 - i,
    }));
    await expect(run(PARK, moving)).rejects.toThrow(/dừng xe/);
    await expect(
      run(PARK, stopSamples.slice(1), undefined, {
        ...stopSamples[0]!,
        meters: 81,
        x: park.x + 1,
      }),
    ).rejects.toThrow(/dừng xe/);
  });
});
