import { getGameDayKey, getGameWeekKey } from "@avoria/game-config";
import { expect, it, vi } from "vitest";
import { MinigamePlayedWorker } from "../src/modules/quest/minigame-played.worker";

it("tính ván kết thúc trước nửa đêm Chủ Nhật vào ngày và tuần cũ dù hàng đợi xử lý sau", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-06T17:00:01.000Z"));
  const playedAt = "2026-12-06T16:59:59.999Z";
  const playerId = "123e4567-e89b-42d3-a456-426614174000";
  const legacyPlayerId = "123e4567-e89b-42d3-a456-426614174001";
  const track = vi.fn();
  const client = {
    brpop: vi
      .fn()
      .mockResolvedValueOnce([
        "minigame:played:timed",
        JSON.stringify({ playerId, playedAt }),
      ])
      .mockResolvedValueOnce(["minigame:played", legacyPlayerId])
      .mockImplementation(() => new Promise(() => undefined)),
    disconnect: vi.fn(),
  };
  const worker = new MinigamePlayedWorker(
    { blockingClient: () => client } as unknown as ConstructorParameters<
      typeof MinigamePlayedWorker
    >[0],
    { track } as unknown as ConstructorParameters<
      typeof MinigamePlayedWorker
    >[1],
  );
  try {
    worker.onModuleInit();
    await vi.waitFor(() => expect(track).toHaveBeenCalledTimes(2));
    expect(client.brpop).toHaveBeenCalledWith(
      "minigame:played",
      "minigame:played:timed",
      5,
    );
    expect(track).toHaveBeenNthCalledWith(
      1,
      playerId,
      "minigame_play",
      1,
      undefined,
      undefined,
      new Date(playedAt),
    );
    const period = track.mock.calls[0]?.[5];
    expect(getGameDayKey(period)).toBe("2026-12-06");
    expect(getGameWeekKey(period)).not.toBe(getGameWeekKey());
    expect(track).toHaveBeenNthCalledWith(2, legacyPlayerId, "minigame_play");
  } finally {
    await worker.onModuleDestroy();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  }
});
