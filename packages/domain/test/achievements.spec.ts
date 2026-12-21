import { it, expect } from "vitest";
import { achievementProgress } from "../src";
it("giới hạn tiến độ ở mốc, giữ mốc đã nhận khi số bạn giảm", () => {
  expect(achievementProgress(4, 5, false)).toBe(4);
  expect(achievementProgress(5, 5, false)).toBe(5);
  expect(achievementProgress(6, 5, false)).toBe(5);
  expect(achievementProgress(2, 5, true)).toBe(5);
});
