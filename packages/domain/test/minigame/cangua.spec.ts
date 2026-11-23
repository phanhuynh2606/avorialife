import { MINIGAME_CONFIG, resolveTableRules } from "@avoria/game-config";
import { describe, expect, it } from "vitest";

import { canguaGame as game, legalMoves, type CaNguaState } from "../../src/minigame/games/cangua";
import { playToEnd, seededRng } from "../../src/minigame/testing";

const cfg = MINIGAME_CONFIG.games.cangua;
const preset = (key: string) => game.parseOpts(resolveTableRules(cfg, "free_chips", key).opts);

/** Ván 2 ghế, ghế 0 đang ở pha đi với xúc xắc cho trước. */
function at(dice: number[], horses: number[][], key = "truyen_thong", extra: Record<string, unknown> = {}): CaNguaState {
  const s = game.create(2, { ...preset(key), ...extra }, () => 0);
  return { ...s, horses, turn: 0, phase: "move", dice, used: [] };
}
const off = [-1, -1, -1, -1];
const tos = (s: CaNguaState) => legalMoves(s).map((m) => m.to);

describe("Cờ Cá Ngựa", () => {
  it("2 preset parse được, mặc định Truyền thống 1 xúc xắc", () => {
    expect(resolveTableRules(cfg, "xu_reward").preset).toBe("truyen_thong");
    expect(preset("truyen_thong")).toMatchObject({ dice: 1, homeRule: "vn", fun: false });
    expect(preset("vui_nhon")).toMatchObject({ dice: 2, homeRule: "thru", fun: true });
  });

  it("1 xúc xắc: chỉ ra 6 mới xuất quân; exit1 16 cho ra cả 1", () => {
    expect(tos(at([5], [off, off]))).toEqual([]);
    expect(tos(at([6], [off, off]))).toEqual([0]);
    expect(tos(at([1], [off, off], "truyen_thong", { exit1: "16" }))).toEqual([0]);
  });

  it("đứng trúng ngựa địch thì đá về chuồng", () => {
    // Ghế 1 màu 2: tiến độ 26 của nó = ô 54 = tiến độ 54 của ghế 0
    const s = at([4], [[50, -1, -1, -1], [26, -1, -1, -1]]);
    const m = legalMoves(s).find((x) => x.to === 54)!;
    expect(m.kick).toEqual({ seat: 1, horse: 0 });
    const r = game.apply(s, 0, { type: "move", i: legalMoves(s).findIndex((x) => x.to === 54) }, () => 0);
    expect(r.ok && r.state.horses[1]![0]).toBe(-1);
  });

  it("cấm nhảy qua đầu ngựa khác", () => {
    const s = at([5], [[10, 12, -1, -1], off]);
    expect(tos(s)).not.toContain(15);
    expect(tos(s)).toContain(17);
  });

  it("luật vn: phải dừng đúng cửa, ra n lên bậc n, bậc k lên k+1", () => {
    // ra 6 chỉ còn nước xuất quân, ngựa 52 không được vượt cửa
    expect(tos(at([6], [[52, -1, -1, -1], off]))).toEqual([0]);
    expect(tos(at([3], [[52, -1, -1, -1], off]))).toEqual([55]);
    expect(tos(at([4], [[55, -1, -1, -1], off]))).toEqual([59]);
    expect(tos(at([5], [[59, -1, -1, -1], off]))).toEqual([60]);
    expect(tos(at([3], [[59, -1, -1, -1], off]))).toEqual([]);
  });

  it("luật thru: đếm thẳng vào chuồng, trong chuồng đổ đôi lên 1 bậc", () => {
    const s = at([3, 4], [[52, -1, -1, -1], off], "vui_nhon");
    expect(tos(s)).toContain(59);
    expect(tos(at([3, 4], [[57, -1, -1, -1], off], "vui_nhon"))).toEqual([]);
    expect(tos(at([2, 2], [[57, -1, -1, -1], off], "vui_nhon"))).toEqual([58, 0]);
  });

  it("Vui nhộn: cổng +14 và ô an toàn không bị đá", () => {
    const s = at([1, 2], [[0, -1, -1, -1], off], "vui_nhon");
    expect(legalMoves(s).some((m) => m.to === 17 && m.portal)).toBe(true);
    // Ghế 1 đứng ô an toàn 7 (tiến độ 35 của nó)
    const safe = at([3, 4], [[0, -1, -1, -1], [35, -1, -1, -1]], "vui_nhon");
    expect(legalMoves(safe).find((m) => m.to === 7)?.kick).toBeUndefined();
  });

  it("cổng +14: tại p=45 không vụt được (quá cửa 55); cổng ra có ngựa nhà thì cấm, có ngựa địch thì đá", () => {
    // Ghế 0 đứng p=42, ra 3 → đáp cổng p=45: 45+14 > 55 nên chỉ có nước thường
    expect(legalMoves(at([1, 2], [[42, -1, -1, -1], off], "vui_nhon")).some((m) => m.portal)).toBe(false);
    // Đáp cổng p=3 (ra 1+2): cổng ra p=17 có ngựa nhà → không có nước vụt
    expect(legalMoves(at([1, 2], [[0, 17, -1, -1], off], "vui_nhon")).some((m) => m.portal)).toBe(false);
    // Cổng ra p=17 của ghế 0 = ô 17 = tiến độ 45 của ghế 1 (màu 2): vụt cổng đá ngựa địch
    const jump = legalMoves(at([1, 2], [[0, -1, -1, -1], [45, -1, -1, -1]], "vui_nhon")).find((m) => m.portal)!;
    expect(jump.kick).toEqual({ seat: 1, horse: 0 });
  });

  it("ô an toàn: xuất quân không đá ngựa địch đứng ở ô xuất quân, không chắn đường noJump", () => {
    // Ghế 1 (màu 2) tiến độ 28 = ô 0 = ô xuất quân ghế 0
    const exit = legalMoves(at([6], [off, [28, -1, -1, -1]], "vui_nhon", { dice: 1 })).find((m) => m.to === 0)!;
    expect(exit.kick).toBeUndefined();
    // Ngựa địch đứng ô an toàn 7 không chắn ngựa ghế 0 đi từ 5 tới 9
    expect(tos(at([1, 3], [[5, -1, -1, -1], [35, -1, -1, -1]], "vui_nhon"))).toContain(9);
    // Không bật fun thì cùng thế đó bị chắn
    expect(tos(at([4], [[5, -1, -1, -1], [35, -1, -1, -1]]))).not.toContain(9);
  });

  it("luật count: vào chuồng cộng đúng số bước, trong chuồng đi tiếp, không vượt bậc 6", () => {
    expect(tos(at([5], [[53, -1, -1, -1], off], "truyen_thong", { homeRule: "count" }))).toEqual([58]);
    expect(tos(at([2], [[58, -1, -1, -1], off], "truyen_thong", { homeRule: "count" }))).toEqual([60]);
    expect(tos(at([5], [[58, -1, -1, -1], off], "truyen_thong", { homeRule: "count" }))).toEqual([]);
  });

  it("thắng khi 4 ngựa ở bậc 3–6", () => {
    // Bậc 4–6 đã có ngựa, ngựa ở cửa ra 3 lên bậc 3
    const s = at([3], [[61, 59, 60, 55], off]);
    const i = legalMoves(s).findIndex((m) => m.to === 58);
    const r = game.apply(s, 0, { type: "move", i }, () => 0);
    expect(r.ok && game.result(r.state)?.winners).toEqual([0]);
  });

  it("bot chơi hết ván cả 2 preset, 2–4 ghế", () => {
    for (const key of ["truyen_thong", "vui_nhon"])
      for (const n of [2, 3, 4]) {
        const { result } = playToEnd(game, n, resolveTableRules(cfg, "free_chips", key).opts, seededRng(n * 7), 50_000);
        expect(result.ranks).toHaveLength(n);
      }
  });

  it("bot Khó dồn bước cho ngựa dẫn đầu", () => {
    // Ngựa 1 ở ô 40, ngựa 2 ở ô 5: đổ 3 thì bot Khó đi ngựa dẫn đầu
    const s = at([3], [[40, 5, -1, -1], off]);
    const v = game.view(s, 0);
    const pick = game.bot(v, 0, 3, () => 0) as { i: number };
    expect(v.moves[pick.i]!.horse).toBe(0);
  });

  it("bỏ cuộc ở ván 2 người thì người còn lại thắng", () => {
    const s = game.forfeit(game.create(2, preset("truyen_thong"), () => 0), 0);
    expect(game.result(s)?.winners).toEqual([1]);
  });
});
