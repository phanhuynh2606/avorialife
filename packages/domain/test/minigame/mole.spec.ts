import { describe, expect, it } from "vitest";
import { MINIGAME_CONFIG } from "@avoria/game-config";
import { moleSchedule, replayMoleRound } from "../../src";

const rules = MINIGAME_CONFIG.mole;

describe("Đuổi Chuột Đồng", () => {
  it("sinh lịch theo seed, đủ lượt và không chồng hai con đang hiện trên cùng ô", () => {
    const schedule = moleSchedule(42, rules);
    expect(schedule).toEqual(moleSchedule(42, rules));
    expect(schedule).not.toEqual(moleSchedule(43, rules));
    expect(schedule).toHaveLength(57);
    expect(schedule.at(-1)?.atMs).toBe(57_000);
    for (const [i, target] of schedule.entries()) {
      expect(target.cell).toBeLessThan(9);
      expect(
        schedule
          .slice(0, i)
          .some(
            (prior) =>
              prior.cell === target.cell &&
              prior.atMs + rules.visibleMs > target.atMs,
          ),
      ).toBe(false);
    }
  });

  it("replay tính điểm theo lượt bấm hợp lệ, bỏ bấm trùng/hết hạn và chặn điểm âm", () => {
    const schedule = moleSchedule(42, rules);
    const chick = schedule.find(({ kind }) => kind === "chick")!;
    const moles = schedule.filter(
      ({ kind, atMs }) => kind === "mole" && atMs > chick.atMs,
    );
    expect(replayMoleRound(42, rules, [chick, ...moles.slice(0, 10)])).toEqual({
      score: 100,
      tickets: 3,
    });
    expect(replayMoleRound(42, rules, [moles[0]!, moles[0]!])).toEqual({
      score: 10,
      tickets: 2,
    });
    expect(
      replayMoleRound(42, rules, [
        { cell: moles[0]!.cell, atMs: moles[0]!.atMs - 1 },
      ]),
    ).toEqual({ score: 0, tickets: 0 });
    expect(replayMoleRound(42, rules, [moles[0]!, chick])).toBeNull();
    expect(replayMoleRound(42, rules, [{ cell: 9, atMs: 1000 }])).toBeNull();
    expect(
      replayMoleRound(42, rules, [{ cell: 0, atMs: rules.durationMs }]),
    ).toBeNull();
  });

  it("tính đúng mốc 2–6 phiếu và không thưởng khi chưa trúng chuột", () => {
    const moles = moleSchedule(42, rules).filter(({ kind }) => kind === "mole");
    for (const [hits, tickets] of [
      [0, 0],
      [9, 2],
      [10, 3],
      [18, 4],
      [26, 5],
      [34, 6],
    ] as const) {
      expect(replayMoleRound(42, rules, moles.slice(0, hits))).toEqual({
        score: hits * 10,
        tickets,
      });
    }
  });
});
