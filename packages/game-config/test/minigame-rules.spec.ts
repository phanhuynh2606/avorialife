import { describe, expect, it } from "vitest";
import { MINIGAME_CONFIG, resolveTableRules, TableRulesError } from "../src";

const typhu = MINIGAME_CONFIG.games.typhu;

describe("resolveTableRules", () => {
  it("mặc định cổ điển 40 vòng, nhãn hiện ngoài sảnh", () => {
    const r = resolveTableRules(typhu, "free_chips");
    expect(r.opts["maxRounds"]).toBe(40);
    expect(r.label).toBe("🎲 Cổ điển · 40 vòng");
  });

  it("bàn Chơi vui được chỉnh số vòng trong danh sách cho phép", () => {
    expect(resolveTableRules(typhu, "free_chips", "vui_nhanh", { maxRounds: 50 }).opts["maxRounds"]).toBe(50);
    expect(() => resolveTableRules(typhu, "free_chips", undefined, { maxRounds: 7 })).toThrow(TableRulesError);
    expect(() => resolveTableRules(typhu, "free_chips", undefined, { startMoney: 9999 })).toThrow(TableRulesError);
  });

  it("bàn Xu bỏ qua tweaks, bàn cược ghép luật chặn giao dịch lệch", () => {
    const reward = resolveTableRules(typhu, "xu_reward", "co_dien", { maxRounds: 0 });
    expect(reward.opts["maxRounds"]).toBe(40);
    expect(reward.opts["tradeMaxSkew"]).toBe(0);
    expect(resolveTableRules(typhu, "xu_wager").opts["tradeMaxSkew"]).toBe(0.3);
  });

  it("preset lạ bị từ chối", () => {
    expect(() => resolveTableRules(typhu, "free_chips", "zing")).toThrow(TableRulesError);
  });
});
