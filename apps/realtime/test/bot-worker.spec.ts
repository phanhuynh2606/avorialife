import { describe, expect, it } from "vitest";
import { createBotPool } from "../src/minigame/bot-worker";

describe("luồng phụ chạy bot", () => {
  it("trả nước đi hợp lệ của Cờ Vua từ worker thread", async () => {
    const run = createBotPool(1);
    const board = "rnbqkbnrpppppppp" + ".".repeat(32) + "PPPPPPPPRNBQKBNR";
    const view = { board: [...board].map((c) => (c === "." ? null : c)), turn: 0, castle: "KQkq", ep: -1 };
    const move = (await run("covua", view, 0, 1)) as { from: number; to: number };
    expect(move.from).toBeGreaterThanOrEqual(48);
  }, 30_000);
});
