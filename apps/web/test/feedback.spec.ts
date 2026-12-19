import { expect, it } from "vitest";
import { matchesTitle } from "../src/components/feedback/constants";
it("khớp từ khóa đảo thứ tự và không dấu", () => {
  expect(matchesTitle("Đổi màu xe", "xe doi")).toBe(true);
  expect(matchesTitle("Đổi màu xe", "xe đạp")).toBe(false);
});
