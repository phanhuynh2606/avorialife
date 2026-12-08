import { expect, it } from "vitest";
import { pinChoices } from "../src/components/play/ShipperHandoffPanel";

it("ba mã nhận hàng khác nhau, luôn có mã đúng", () => {
  for (const pin of ["4821", "0000", "9999", "1233", "7007"]) {
    const codes = pinChoices(pin);
    expect(new Set(codes).size).toBe(3);
    expect(codes).toContain(pin);
    for (const code of codes) expect(code).toMatch(/^\d{4}$/);
  }
  expect(pinChoices("")).toEqual([]);
});
