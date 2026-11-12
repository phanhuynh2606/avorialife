import { describe, it, expect } from "vitest";
import {
  LIVESTOCK_CONFIG,
  LivestockConfigSet,
  getTroughCapacity,
  settleBarn,
} from "../src/index";

// Chỉ có 1 version: chu kỳ nào cũng dùng số mặc định
const v1 = (type: "CHICKEN" | "PIG"): LivestockConfigSet => ({
  version: 1,
  current: LIVESTOCK_CONFIG[type],
  byVersion: () => LIVESTOCK_CONFIG[type],
});

const t0 = new Date("2026-11-12T00:00:00Z");
const at = (min: number) => new Date(t0.getTime() + min * 60_000);

describe("settleBarn", () => {
  it("trough holds 2 cycles for a full barn", () => {
    expect(getTroughCapacity(LIVESTOCK_CONFIG.CHICKEN, 1)).toBe(8);
    expect(getTroughCapacity(LIVESTOCK_CONFIG.PIG, 1)).toBe(16);
  });

  it("starts idle animals when feed is available", () => {
    const r = settleBarn(
      v1("CHICKEN"),
      2,
      [{ id: "a", cycleStartedAt: null, pendingCycles: 0, configVersion: 1 }],
      t0,
    );
    expect(r.feedPortions).toBe(1);
    expect(r.animals[0]!.cycleStartedAt).toEqual(t0);
  });

  it("chains cycles from the trough and caps at 2 unclaimed cycles offline", () => {
    const r = settleBarn(
      v1("CHICKEN"),
      5,
      [{ id: "a", cycleStartedAt: t0, pendingCycles: 0, configVersion: 1 }],
      at(600),
    );
    expect(r.animals[0]!.pendingCycles).toBe(2);
    expect(r.animals[0]!.cycleStartedAt).toBeNull();
    expect(r.feedPortions).toBe(4); // chỉ ăn thêm 1 phần cho chu kỳ thứ 2
  });

  it("stops when the trough is empty", () => {
    const r = settleBarn(
      v1("CHICKEN"),
      0,
      [{ id: "a", cycleStartedAt: t0, pendingCycles: 0, configVersion: 1 }],
      at(60),
    );
    expect(r.animals[0]!.pendingCycles).toBe(1);
    expect(r.animals[0]!.cycleStartedAt).toBeNull();
  });

  it("gives the last portion to the animal that finished first", () => {
    const r = settleBarn(
      v1("CHICKEN"),
      1,
      [
        {
          id: "late",
          cycleStartedAt: at(5),
          pendingCycles: 0,
          configVersion: 1,
        },
        { id: "early", cycleStartedAt: t0, pendingCycles: 0, configVersion: 1 },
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
      v1("PIG"),
      10,
      [{ id: "p", cycleStartedAt: t0, pendingCycles: 0, configVersion: 1 }],
      at(500),
    );
    expect(r.animals[0]!.pendingCycles).toBe(1);
    expect(r.animals[0]!.cycleStartedAt).toBeNull();
    expect(r.feedPortions).toBe(10);
  });

  it("keeps the running cycle on its recorded version, new cycles use the published one", () => {
    // v2 rút chu kỳ gà từ 20 xuống 10 phút
    const v2 = { ...LIVESTOCK_CONFIG.CHICKEN, cycleMinutes: 10 };
    const cfgs: LivestockConfigSet = {
      version: 2,
      current: v2,
      byVersion: (v) => (v === 2 ? v2 : LIVESTOCK_CONFIG.CHICKEN),
    };
    const old = {
      id: "a",
      cycleStartedAt: t0,
      pendingCycles: 0,
      configVersion: 1,
    };
    // Phút 15: chu kỳ cũ (20 phút) chưa xong dù v2 chỉ cần 10 phút
    expect(settleBarn(cfgs, 5, [old], at(15)).animals[0]!.pendingCycles).toBe(
      0,
    );
    // Phút 20: xong chu kỳ cũ, chu kỳ kế chạy theo v2
    const r = settleBarn(cfgs, 5, [old], at(20));
    expect(r.animals[0]).toMatchObject({ pendingCycles: 1, configVersion: 2 });
    expect(r.animals[0]!.cycleStartedAt).toEqual(at(20));
  });
});
