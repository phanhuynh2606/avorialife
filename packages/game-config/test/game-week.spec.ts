import { describe, it, expect } from "vitest";
import { getGameWeekKey, getGameWeekStart } from "../src";

describe("Tuần game (ISO, giờ VN)", () => {
  it("đổi tuần lúc 00:00 thứ Hai giờ VN", () => {
    expect(getGameWeekKey(new Date("2026-11-29T16:59:00Z"))).toBe("2026-W48");
    expect(getGameWeekKey(new Date("2026-11-29T17:00:00Z"))).toBe("2026-W49");
    expect(
      getGameWeekStart(new Date("2026-12-02T03:00:00Z")).toISOString(),
    ).toBe("2026-11-29T17:00:00.000Z");
  });

  it("tuần đầu năm theo thứ Năm (ISO)", () => {
    expect(getGameWeekKey(new Date("2026-01-01T03:00:00Z"))).toBe("2026-W01");
    expect(getGameWeekKey(new Date("2027-01-01T03:00:00Z"))).toBe("2026-W53");
  });
});
