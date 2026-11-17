import { describe, it, expect } from "vitest";
import { wrapBubbleLines } from "../src/speechBubble";

// Giả lập mỗi ký tự rộng 16 px để kiểm tra deterministic không cần DOM Canvas
const monoMeasure = (s: string) => s.length * 16;

describe("Speech bubble wrapping (Task 54 / P2)", () => {
  it("chuỗi 200 ký tự liền nhau phải cắt đúng 3 dòng và kết thúc bằng …", () => {
    const longWord = "a".repeat(200);
    const lines = wrapBubbleLines(monoMeasure, longWord, 420, 3);
    expect(lines).toHaveLength(3);
    expect(lines[2]!.endsWith("…")).toBe(true);
    for (const line of lines) {
      expect(monoMeasure(line)).toBeLessThanOrEqual(420);
    }
  });

  it("văn bản nhiều từ quá 3 dòng cũng giữ tối đa 3 dòng kèm …", () => {
    const msg = Array.from({ length: 30 }, (_, i) => `chữ${i}`).join(" ");
    const lines = wrapBubbleLines(monoMeasure, msg, 240, 3);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.at(-1)!.endsWith("…")).toBe(true);
    for (const line of lines) {
      expect(monoMeasure(line)).toBeLessThanOrEqual(240);
    }
  });

  it("tin nhắn ngắn giữ nguyên không thêm …", () => {
    const lines = wrapBubbleLines(monoMeasure, "Chào mọi người", 420, 3);
    expect(lines).toEqual(["Chào mọi người"]);
  });
});
