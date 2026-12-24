import { describe, expect, it, vi } from "vitest";
import { MoleFinishRequestSchema } from "@avoria/contracts";
import { moleSchedule } from "@avoria/domain";
import { MINIGAME_CONFIG, MOLE_GAME_POI, POIS } from "@avoria/game-config";
import { MoleService } from "../src/modules/city/mole.service";

describe("Đuổi Chuột Đồng qua API", () => {
  it("chỉ nhận roundId và thao tác, từ chối trường điểm do client gửi", () => {
    const body = {
      roundId: "e6170aad-3c65-494b-8149-04144e30e043",
      inputs: [{ cell: 1, atMs: 1000 }],
    };
    expect(MoleFinishRequestSchema.safeParse(body).success).toBe(true);
    expect(
      MoleFinishRequestSchema.safeParse({ ...body, score: 999 }).success,
    ).toBe(false);
  });

  it("khóa lượt đang chơi theo người, chỉ quyết toán khi hết giờ và trả kết quả cũ khi gửi lại", async () => {
    const poi = POIS.find(({ code }) => code === MOLE_GAME_POI)!;
    const presence = JSON.stringify({ zoneId: poi.zoneId, ...poi.at });
    const keys = new Map([
      ["presence:p", presence],
      ["presence:q", presence],
    ]);
    const redis = {
      get: async (key: string) => keys.get(key) ?? null,
      set: async (key: string, value: string, _ttl: number, nx?: boolean) => {
        if (nx && keys.has(key)) return false;
        keys.set(key, value);
        return true;
      },
      deleteIfEqual: async (key: string, expected: string) => {
        if (keys.get(key) === expected) keys.delete(key);
      },
      del: async (key: string) => {
        keys.delete(key);
      },
    };
    const tx = {
      $queryRaw: vi.fn(),
      ledgerTransaction: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "tx" }),
      },
      ledgerEntry: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 29n } }),
      },
      wallet: {
        findUniqueOrThrow: vi
          .fn()
          .mockResolvedValue({ gold: 0n, gems: 0, tickets: 29 }),
      },
    };
    const minigameMatch = {
      create: vi.fn().mockRejectedValueOnce(new Error("thống kê hỏng")).mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    };
    const db = {
      minigameMatch,
      player: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({ level: 10 }).mockResolvedValueOnce({ level: 9 }),
      },
      $transaction: vi.fn((fn) =>
        fn({
          ...tx,
          ledgerEntry: { ...tx.ledgerEntry, create: vi.fn() },
          wallet: {
            ...tx.wallet,
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
        }),
      ),
    };
    const config = {
      ...MINIGAME_CONFIG,
      mole: { ...MINIGAME_CONFIG.mole, moleChance: 1 },
    };
    const service = new MoleService(
      db as never,
      { get: async () => ({ data: config }) } as never,
      redis as never,
    );
    const endBeforeMidnight = Date.parse("2026-12-06T16:59:59.900Z");
    const now = endBeforeMidnight - config.mole.durationMs;
    expect(poi.minLevel).toBe(1);
    await expect(service.start("p", now)).rejects.toThrow("Cấp 10");
    const canceled = await service.start("p", now);
    await service.finish("p", { roundId: canceled.roundId, cancel: true, inputs: [] }, now);
    // Lượt hủy giữ trạng thái bỏ dở; lỗi ghi thống kê không chặn người chơi.
    expect(minigameMatch.updateMany).not.toHaveBeenCalled();
    const round = await service.start("p", now);
    expect(minigameMatch.create).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ id: round.roundId, game: "mole", stake: 0, status: "REFUNDED" }),
    }));
    const { cell, atMs } = moleSchedule(round.seed, round.rules)[0]!;
    const input = { roundId: round.roundId, inputs: [{ cell, atMs }] };
    const endsAt = now + round.rules.durationMs;
    await expect(service.start("p", now)).rejects.toThrow("đang có một lượt");
    await expect(service.finish("q", input, endsAt)).rejects.toThrow(
      "không tồn tại",
    );
    await expect(service.finish("p", input, endsAt - 1)).rejects.toThrow(
      "chưa kết thúc",
    );
    await expect(service.finish("p", input, endsAt + 200)).resolves.toEqual({
      score: 10,
      tickets: 1,
    });
    await expect(service.finish("p", input, endsAt)).resolves.toEqual({
      score: 10,
      tickets: 1,
    });
    expect(minigameMatch.updateMany).toHaveBeenLastCalledWith({ where: { id: round.roundId }, data: { status: "SETTLED" } });
    await service.start("p", endsAt + 300);
    await service.finish("p", input, endsAt + 400);
    await expect(service.start("p", endsAt + 500)).rejects.toThrow("đang có");
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.ledgerTransaction.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ createdAt: new Date(endBeforeMidnight) }),
    }));
    expect(tx.ledgerEntry.aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      transaction: expect.objectContaining({ createdAt: { gte: new Date("2026-12-05T17:00:00Z"), lt: new Date("2026-12-06T17:00:00Z") } }),
    }) }));
  });
});
