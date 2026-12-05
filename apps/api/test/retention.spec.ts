import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";
import { expect, it, vi } from "vitest";
import { RetentionService } from "../src/modules/retention/retention.service";

it("quà điểm danh từ request cũ không lùi ngày đã nhận qua mốc 00:00 VN", async () => {
  const claimed = { playerId: "p1", lastClaimDay: "2026-12-07", dayIndex: 6 };
  const tx = {
    $queryRaw: vi.fn(),
    player: { findUnique: vi.fn().mockResolvedValue({ level: 1 }) },
    loginReward: {
      upsert: vi.fn().mockResolvedValue(claimed),
      update: vi.fn(),
    },
  };
  const service = new RetentionService(
    {
      $transaction: (callback: (input: typeof tx) => unknown) => callback(tx),
    } as unknown as ConstructorParameters<typeof RetentionService>[0],
    testConfigReader(DEFAULT_GAMEPLAY_CONFIG) as ConstructorParameters<
      typeof RetentionService
    >[1],
  );

  await expect(
    service.claimLogin("p1", new Date("2026-12-06T16:59:59.999Z")),
  ).rejects.toThrow(/đã nhận quà/);
  expect(tx.loginReward.update).not.toHaveBeenCalled();
});
