import { describe, it, expect } from "vitest";
import { settleBarn, getTroughCapacity } from "../src/index";

const t0 = new Date("2026-11-12T00:00:00Z");
const at = (min: number) => new Date(t0.getTime() + min * 60_000);

describe("settleBarn", () => {
  it("trough holds 2 cycles for a full barn", () => {
    expect(getTroughCapacity("CHICKEN", 1)).toBe(8);
    expect(getTroughCapacity("PIG", 1)).toBe(16);
  });

  it("starts idle animals when feed is available", () => {
    const r = settleBarn(
      "CHICKEN",
      2,
      [{ id: "a", cycleStartedAt: null, pendingCycles: 0 }],
      t0,
    );
    expect(r.feedPortions).toBe(1);
    expect(r.animals[0]!.cycleStartedAt).toEqual(t0);
  });

  it("chains cycles from the trough and caps at 2 unclaimed cycles offline", () => {
    const r = settleBarn(
      "CHICKEN",
      5,
      [{ id: "a", cycleStartedAt: t0, pendingCycles: 0 }],
      at(600),
    );
    expect(r.animals[0]!.pendingCycles).toBe(2);
    expect(r.animals[0]!.cycleStartedAt).toBeNull();
    expect(r.feedPortions).toBe(4); // chỉ ăn thêm 1 phần cho chu kỳ thứ 2
  });

  it("stops when the trough is empty", () => {
    const r = settleBarn(
      "CHICKEN",
      0,
      [{ id: "a", cycleStartedAt: t0, pendingCycles: 0 }],
      at(60),
    );
    expect(r.animals[0]!.pendingCycles).toBe(1);
    expect(r.animals[0]!.cycleStartedAt).toBeNull();
  });

  it("gives the last portion to the animal that finished first", () => {
    const r = settleBarn(
      "CHICKEN",
      1,
      [
        { id: "late", cycleStartedAt: at(5), pendingCycles: 0 },
        { id: "early", cycleStartedAt: t0, pendingCycles: 0 },
      ],
      at(30),
    );
    expect(r.animals.find((a) => a.id === "early")!.cycleStartedAt).toEqual(
      at(20),
    );
    expect(r.animals.find((a) => a.id === "late")!.cycleStartedAt).toBeNull();
  });

  it("pig grows once (90 min, 2 portions) then waits to be sold", () => {
    const r = settleBarn(
      "PIG",
      10,
      [{ id: "p", cycleStartedAt: t0, pendingCycles: 0 }],
      at(500),
    );
    expect(r.animals[0]!.pendingCycles).toBe(1);
    expect(r.animals[0]!.cycleStartedAt).toBeNull();
    expect(r.feedPortions).toBe(10);
  });
});
