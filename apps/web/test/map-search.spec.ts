import { expect, it } from "vitest";
import { foldVi } from "../src/components/city-map-view";

it("tìm địa điểm gõ không dấu", () => {
  expect(foldVi("Trà Đá Bà Tư")).toContain(foldVi("ba tu"));
  expect(foldVi("Đường Hàng Đào")).toBe("duong hang dao");
});
