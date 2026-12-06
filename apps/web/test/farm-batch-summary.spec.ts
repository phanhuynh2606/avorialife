import { describe, expect, it } from "vitest";
import { summarizeFarmBatch } from "../src/lib/farm-batch-summary";

describe("summarizeFarmBatch", () => {
  it("tính cả hai ô chưa gieo khi túi chỉ đủ hạt cho bốn ô", () => {
    const stopped = "Không tìm thấy hạt giống Lúa Mì trong túi đồ";
    expect(
      summarizeFarmBatch("PLANT", [0, 1, 2, 3, 4, 5], {
        results: [
          ...[0, 1, 2, 3].map((plotIndex) => ({
            plotIndex,
            ok: true,
            action: "PLANT",
          })),
          { plotIndex: 4, ok: false, action: "PLANT" },
        ],
        stopped,
      }),
    ).toEqual({
      done: 4,
      message: "Đã gieo 4 ô · còn 2 ô chưa gieo vì hết hạt Lúa Mì",
    });
  });

  it("báo gieo xong khi đủ hạt cho tất cả các ô", () => {
    expect(
      summarizeFarmBatch("PLANT", [0, 1], {
        results: [0, 1].map((plotIndex) => ({
          plotIndex,
          ok: true,
          action: "PLANT",
        })),
      }),
    ).toEqual({ done: 2, message: "✓ Đã gieo 2 ô" });
  });

  it("giữ lý do thực tế khi server dừng gieo giữa chừng", () => {
    const stopped = "Không đủ thể lực để gieo hạt giống (Cần 2 thể lực)";
    expect(
      summarizeFarmBatch("PLANT", [0, 1, 2], {
        results: [
          { plotIndex: 0, ok: true, action: "PLANT" },
          { plotIndex: 1, ok: false, action: "PLANT" },
        ],
        stopped,
      }),
    ).toEqual({
      done: 1,
      message: `Đã gieo 1 ô · còn 2 ô chưa gieo: ${stopped}`,
    });
  });

  it("giữ số ô chưa thu và XP đã nhận khi server dừng lô thu hoạch", () => {
    expect(
      summarizeFarmBatch("HARVEST", [3, 4], {
        results: [
          { plotIndex: 3, ok: true, action: "HARVEST", guildXpBonus: 5 },
        ],
        stopped: "Túi đồ đã đầy",
      }),
    ).toEqual({
      done: 1,
      message:
        "Đã thu 1 ô · +5 XP phúc lợi HTX · còn 1 ô chưa làm: Túi đồ đã đầy",
    });
  });

  it("đếm một lần cho mỗi ô đã chăm xong và giữ ô còn bước bị lỗi", () => {
    expect(
      summarizeFarmBatch("CARE", [2, 3], {
        results: [
          { plotIndex: 2, ok: true, action: "WATER" },
          { plotIndex: 2, ok: true, action: "CURE_BUG" },
          { plotIndex: 3, ok: true, action: "WATER" },
          { plotIndex: 3, ok: false, action: "WEED" },
          { plotIndex: 1, ok: true, action: "WATER" },
        ],
        stopped: "Không đủ thể lực",
      }),
    ).toEqual({
      done: 1,
      message: "Đã chăm 1 ô · còn 1 ô chưa làm: Không đủ thể lực",
    });
  });
});
