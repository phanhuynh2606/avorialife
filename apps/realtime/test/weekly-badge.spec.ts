import type { PrismaClient } from "@avoria/database";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  getGameWeekWindow,
} from "@avoria/game-config";
import type Redis from "ioredis";
import { afterEach, expect, it, vi } from "vitest";
import { createShipperRuntime } from "../src/shipper/runtime";

afterEach(() => vi.useRealTimers());

const WEEK = 7 * 86_400_000;
const flushed = () => vi.advanceTimersByTimeAsync(0);

/** Realtime đọc huy hiệu Vua Shipper và hai BXH mới rồi gộp thành một huy hiệu mỗi người. */
function fixture(
  snapshots: Record<
    number,
    { shippers?: string[]; boards?: { board: string; winners: string[] }[] }
  >,
) {
  const of = (where: { weekStart: Date }) => snapshots[+where.weekStart] ?? {};
  const db = {
    shipperShift: { findMany: async () => [] },
    shipperOrder: { findMany: async () => [] },
    shipperWeeklyRanking: {
      findUnique: async ({ where }: { where: { weekStart: Date } }) => {
        const { shippers } = of(where);
        return shippers ? { winners: shippers } : null;
      },
    },
    weeklyRanking: {
      findMany: async ({ where }: { where: { weekStart: Date } }) =>
        of(where).boards ?? [],
    },
  };
  const redis = {
    pipeline: () => ({ length: 0, exec: async () => [] }),
    set: vi.fn(),
    get: vi.fn(),
  };
  const runtime = createShipperRuntime(
    db as unknown as PrismaClient,
    redis as unknown as Redis,
    { get: async () => DEFAULT_GAMEPLAY_CONFIG.shipper },
    { get: async () => DEFAULT_GAMEPLAY_CONFIG.vehicles },
  );
  const syncBadges = vi.fn();
  const tick = async () => {
    await runtime.tick(
      () => null,
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      syncBadges,
    );
    await flushed();
  };
  return { tick, syncBadges };
}

it("mỗi người một huy hiệu: lấy hạng cao hơn, cùng hạng thì Vua Shipper giữ ưu tiên", async () => {
  const now = new Date("2026-12-22T10:00:00Z");
  vi.useFakeTimers().setSystemTime(now);
  const { start } = getGameWeekWindow(now);
  const { tick, syncBadges } = fixture({
    [+start]: {
      shippers: ["a", "b"],
      boards: [
        { board: "farmer", winners: ["a", "c"] },
        { board: "arcade", winners: ["d", "b"] },
      ],
    },
  });
  await tick();
  // Lần đầu runtime chưa biết tuần nên xoá một lần rồi mới đọc bản chốt
  expect(syncBadges).toHaveBeenCalledTimes(2);
  expect(syncBadges.mock.lastCall?.[0]).toEqual(
    new Map([
      ["d", { board: "arcade", rank: 1 }],
      // a là Vua Shipper #1 đồng thời Nông dân #1: cùng hạng thì Vua Shipper giữ ưu tiên
      ["a", { board: "shipper", rank: 1 }],
      ["b", { board: "shipper", rank: 2 }],
      ["c", { board: "farmer", rank: 2 }],
    ]),
  );
});

it("qua tuần mới thì gỡ huy hiệu cũ ngay, tuần sau chưa chốt thì không còn huy hiệu", async () => {
  const now = new Date("2026-12-22T10:00:00Z");
  vi.useFakeTimers().setSystemTime(now);
  const { start } = getGameWeekWindow(now);
  const { tick, syncBadges } = fixture({
    [+start]: {
      shippers: ["a"],
      boards: [{ board: "farmer", winners: ["c"] }],
    },
  });
  await tick();
  expect(syncBadges.mock.lastCall?.[0]).toEqual(
    new Map([
      ["a", { board: "shipper", rank: 1 }],
      ["c", { board: "farmer", rank: 1 }],
    ]),
  );
  vi.setSystemTime(new Date(+start + WEEK + 60_000));
  await tick();
  expect(syncBadges).toHaveBeenCalledTimes(4);
  expect(syncBadges).toHaveBeenLastCalledWith(new Map());
});
