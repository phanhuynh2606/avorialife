import { expect, it } from "vitest";
import { foldVi } from "../city-map-view";
it("tìm chủ đề tiếng Việt khi gõ không dấu", () => {
  expect(foldVi("Câu cá")).toContain("ca");
  expect(foldVi("ĐIỀU KHIỂN")).toBe("dieu khien");
});
