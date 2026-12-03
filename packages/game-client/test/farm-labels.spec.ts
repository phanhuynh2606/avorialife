import { describe, expect, it } from "vitest";
import { countdownText } from "../src/farm/FarmLabels";

describe("countdownText", () => {
  it("định dạng giờ và giữ giây cuối cho tới khi hết hạn", () => {
    const build = { label: "Đang xây", finishAt: 5_025_000 };
    expect(countdownText(build, 0)).toBe("Đang xây · 1:23:45");
    expect(countdownText(build, 5_024_999)).toBe("Đang xây · 0:01");
    expect(countdownText(build, 5_025_000)).toBe("");
  });

  it("hiện món đã chín khi hết hạn và bỏ qua timestamp lỗi", () => {
    const dish = { label: "Canh", finishAt: 61_000, done: "Món đã chín" };
    expect(countdownText(dish, 0)).toBe("Canh · 1:01");
    expect(countdownText(dish, 61_000)).toBe("Món đã chín");
    expect(countdownText({ ...dish, finishAt: NaN }, 0)).toBe("");
  });
});
