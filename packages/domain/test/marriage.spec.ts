import { describe, expect, it } from "vitest";
import {
  addIntimacy,
  coupleCareXp,
  coupleXp,
  marriagePair,
} from "../src/marriage";

describe("marriage rules", () => {
  it("normalizes pair order and applies the shared cap until midnight UTC+7", () => {
    expect(marriagePair("b", "a")).toEqual({ playerAId: "a", playerBId: "b" });
    const before = new Date("2026-12-01T16:59:59Z");
    const after = new Date("2026-12-01T17:00:00Z");
    const points = addIntimacy(
      { intimacyToday: 13, intimacyDay: before },
      5,
      15,
      before,
    );
    expect(points).toMatchObject({ earned: 2, intimacyToday: 15 });
    expect(addIntimacy(points, 5, 15, after)).toMatchObject({
      earned: 5,
      intimacyToday: 5,
    });
  });

  it("awards the same percentage of XP to every couple", () => {
    expect(coupleXp(100, 10)).toBe(110);
    expect(coupleXp(0, 10)).toBe(0);
  });

  it("preserves the 10% bonus over repeated low-XP care actions", () => {
    expect([1, 2, 3, 4, 5].map((count) => coupleCareXp(2, 10, count))).toEqual([
      2, 2, 2, 2, 3,
    ]);
  });
});
