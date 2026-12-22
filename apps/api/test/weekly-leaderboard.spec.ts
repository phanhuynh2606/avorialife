import { GUARDS_METADATA } from "@nestjs/common/constants";
import { describe, expect, it, vi } from "vitest";
import { WeeklyBoardSchema } from "@avoria/contracts";
import type { PrismaClient } from "@avoria/database";
import { WEEKLY_BOARDS } from "@avoria/game-config";
import { JwtAuthGuard } from "../src/modules/auth/guards/jwt-auth.guard";
import { LeaderboardController } from "../src/modules/leaderboard/leaderboard.controller";
import { LeaderboardService } from "../src/modules/leaderboard/leaderboard.service";

describe("UPG-04 BXH tuần cá nhân", () => {
  it("route v1/leaderboards/:board có guard và chỉ nhận mã của hai bảng mới", () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, LeaderboardController),
    ).toContain(JwtAuthGuard);
    for (const board of Object.values(WEEKLY_BOARDS))
      expect(WeeklyBoardSchema.safeParse(board).success).toBe(true);
    expect(WeeklyBoardSchema.safeParse("shipper").success).toBe(false);
    expect(WeeklyBoardSchema.safeParse("guild").success).toBe(false);
  });

  it("service trả Top 10 và hạng của chính mình theo tuần game giờ VN", async () => {
    // Chủ nhật 23:30 giờ VN vẫn là tuần cũ
    const now = new Date("2026-12-20T16:30:00Z");
    const leaders = Array.from({ length: 10 }, (_, i) => ({
      playerId: `p${i}`,
      name: `Người ${i}`,
      score: 20 - i,
    }));
    const query = vi.fn(async (strings: TemplateStringsArray) =>
      strings.join("?").includes("LIMIT") ? leaders : [{ rank: 23, score: 4 }],
    );
    const db = { $queryRaw: query } as unknown as PrismaClient;
    const result = await new LeaderboardService(db).weekly(
      WEEKLY_BOARDS.FARMER,
      "me",
      now,
    );
    expect(result).toMatchObject({
      board: "farmer",
      minScore: 1,
      me: { rank: 23, score: 4 },
    });
    expect(result.entries[0]).toEqual({ rank: 1, name: "Người 0", score: 20 });
    expect(result.entries).toHaveLength(10);
    expect(result.weekStart).toBe("2026-12-13T17:00:00.000Z");
    expect(result.weekEnd).toBe("2026-12-20T17:00:00.000Z");
    // Cả hai truy vấn đều khoá theo đầu tuần và đúng bảng
    expect(query).toHaveBeenCalledTimes(2);
    for (const call of query.mock.calls)
      expect(call.slice(1)).toEqual(
        expect.arrayContaining(["farmer", "2026-12-13T17:00:00.000"]),
      );
  });
});
