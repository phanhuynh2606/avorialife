import { expect, it } from "vitest";
import { foldVi, scaleBar } from "../src/components/city-map-view";

it("tìm địa điểm gõ không dấu", () => {
  expect(foldVi("Trà Đá Bà Tư")).toContain(foldVi("ba tu"));
  expect(foldVi("Đường Hàng Đào")).toBe("duong hang dao");
});

it("thước tỉ lệ chọn mốc tròn không dài quá khung", () => {
  // 5 m/px, tối đa 90 px → 200 m (40 px); 500 m sẽ dài 100 px
  expect(scaleBar(5, 90)).toEqual({ meters: 200, px: 40 });
  expect(scaleBar(0.5, 90).meters).toBe(20);
});
