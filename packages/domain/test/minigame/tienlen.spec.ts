import { describe, expect, it } from "vitest";
import { MINIGAME_CONFIG } from "@avoria/game-config";
import {
  beats,
  classify,
  instantWin,
  thoiDetail,
  thoiPoints,
  tienlenGame as g,
  type TienLenState,
} from "../../src/minigame/games/tienlen";
import { playToEnd, seededRng } from "../../src";

// Viết lá bài dễ đọc: "3s" = 3♠, "2h" = 2♥, "10d" = 10♦ (s ‹ c ‹ d ‹ h)
const RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
const c = (txt: string) => RANKS.indexOf(txt.slice(0, -1)) * 4 + "scdh".indexOf(txt.slice(-1));
const cs = (txt: string) => txt.split(" ").map(c);
const opts = g.parseOpts(MINIGAME_CONFIG.games.tienlen.opts);

// Dựng ván với tay bài cố định để test luật vòng/về
function deal(hands: string[], o = opts): TienLenState {
  const s = g.create(hands.length, o, seededRng(1));
  s.hands = hands.map((h) => cs(h).sort((a, b) => a - b));
  s.mustInclude = -1;
  s.turn = 0;
  s.toiTrang = null;
  return s;
}
const play = (s: TienLenState, seat: number, txt: string) => {
  const r = g.apply(s, seat, { type: "play", cards: cs(txt) }, seededRng(1));
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const pass = (s: TienLenState, seat: number) => {
  const r = g.apply(s, seat, { type: "pass" }, seededRng(1));
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

describe("Tiến Lên — nhận bộ & so bài", () => {
  it("nhận đúng loại bộ", () => {
    expect(classify(cs("5s 5h"))?.type).toBe("pair");
    expect(classify(cs("3s 4c 5d"))?.type).toBe("straight");
    expect(classify(cs("3s 3c 4d 4h 5s 5c"))?.type).toBe("pairseq");
    expect(classify(cs("Ks As 2s"))).toBeNull(); // sảnh không có heo
    expect(classify(cs("3s 5c"))).toBeNull();
  });

  it("so chất khi cùng rank: ♥ lớn nhất", () => {
    expect(beats(classify(cs("7d"))!, classify(cs("7h"))!)).toBe(true);
    expect(beats(classify(cs("7h"))!, classify(cs("7d"))!)).toBe(false);
    expect(beats(classify(cs("3s 4s 5s"))!, classify(cs("3c 4c 5h"))!)).toBe(true);
    expect(beats(classify(cs("3s 4s 5s"))!, classify(cs("4c 5c 6h 7h"))!)).toBe(false); // khác độ dài
  });

  it("chặt heo và chặt chồng", () => {
    const heo = classify(cs("2s"))!;
    const doiHeo = classify(cs("2s 2c"))!;
    const ba = classify(cs("3s 3c 4d 4h 5s 5c"))!;
    const tuQuy = classify(cs("9s 9c 9d 9h"))!;
    const bon = classify(cs("3s 3c 4d 4h 5s 5c 6d 6h"))!;
    expect(beats(heo, ba)).toBe(true);
    expect(beats(doiHeo, ba)).toBe(false);
    expect(beats(doiHeo, tuQuy)).toBe(true);
    expect(beats(ba, tuQuy)).toBe(true);
    expect(beats(tuQuy, bon)).toBe(true);
    expect(beats(ba, tuQuy, false)).toBe(false); // tắt chặt chồng
  });

  it("tới trắng", () => {
    expect(instantWin(cs("2s 2c 2d 2h 3s 4s 5s 6s 7s 8s 9s 10s Js"))).toBe("Tứ quý heo");
    expect(instantWin(cs("3s 4s 5s 6s 7s 8s 9s 10s Js Qs Ks As 2h"))).toBe("Sảnh rồng");
    expect(instantWin(cs("3s 3c 5s 5c 7s 7c 9s 9c Js Jc Ks Kc 2h"))).toBe("Sáu đôi");
    expect(instantWin(cs("3s 3c 4s 4c 5s 5c 6s 6c 7s 7c Ks Ad 2h"))).toBe("Năm đôi thông");
    expect(instantWin(cs("3s 3c 5s 7c 9s Jc Ks 2h 4d 6h 8d 10h Qd"))).toBeNull();
    expect(instantWin(cs("3s 3c 3d 3h 5s 7c 9s Jc Ks 2h 4d 6h 8d"))).toBe("Tứ quý 3");
  });

  it("đồng màu và không J/Q/K chỉ tính khi bật toiTrangExtra", () => {
    const black = cs("3s 3c 4c 5s 6c 8s 9c 10s Js Qc Ks As 2c");
    const noFace = cs("3s 3c 4d 5h 6s 7c 8d 9h 10s As 2d 4h 6d");
    expect(instantWin(black)).toBeNull();
    expect(instantWin(black, true)).toBe("Đồng màu");
    expect(instantWin(noFace)).toBeNull();
    expect(instantWin(noFace, true)).toBe("Không có J, Q, K");
  });

  it("bàn Xu không bật được tới trắng mở rộng", () => {
    const cfg = MINIGAME_CONFIG.games.tienlen;
    expect(cfg.opts["toiTrangExtra"]).toBe(false);
    expect(cfg.tweaks["toiTrangExtra"]).toEqual([false, true]);
  });

  it("thối heo/hàng và cóng tính điểm phạt", () => {
    expect(thoiPoints(cs("2s 2h"), false)).toBe(3);
    expect(thoiPoints(cs("5s 5c 6s 6c 7s 7c"), false)).toBe(3);
    expect(thoiPoints(cs("9s 9c 9d 9h 4s"), true)).toBe(6);
    expect(thoiPoints(cs("3s 3c 4s 4c 5s 5c 6s 6c"), false)).toBe(5);
    expect(thoiPoints(cs("4s 8c"), false)).toBe(0);
  });

  it("tách tứ quý trước rồi mới gom đôi thông; 5 đôi thông = 6 phần; cóng cộng dồn", () => {
    // 55 6666 77 88: tách tứ quý 6 thì 5-7-8 không còn liền → chỉ phạt tứ quý
    expect(thoiDetail(cs("5s 5c 6s 6c 6d 6h 7s 7c 8s 8c"), false)).toEqual([{ label: "Thối tứ quý", pts: 4 }]);
    expect(thoiPoints(cs("3s 3c 4s 4c 5s 5c 6s 6c 7s 7c"), false)).toBe(6);
    expect(thoiPoints(cs("2s 2h 3s 3c 4s 4c 5s 5c"), true)).toBe(1 + 2 + 3 + 2);
  });

  it("đủ 7 trường hợp tới trắng theo thứ tự ưu tiên", () => {
    expect(instantWin(cs("3s 4s 5s 6s 7s 8s 9s 10s Js Qs Ks As 2h"))).toBe("Sảnh rồng");
    expect(instantWin(cs("2s 2c 2d 2h 3s 3c 4s 4c 5s 5c 6s 6c 7s"))).toBe("Tứ quý heo");
    expect(instantWin(cs("3s 3c 4s 4c 5s 5c 6s 6c 7s 7c Ks Ad 2h"))).toBe("Năm đôi thông");
    expect(instantWin(cs("3s 3c 5s 5c 7s 7c 9s 9c Js Jc Ks Kc 2h"))).toBe("Sáu đôi");
    expect(instantWin(cs("3s 3c 4c 5s 6c 8s 9c 10s Js Qc Ks As 2c"), true)).toBe("Đồng màu");
    expect(instantWin(cs("3s 3c 4d 5h 6s 7c 8d 9h 10s As 2d 4h 6d"), true)).toBe("Không có J, Q, K");
    expect(instantWin(cs("3s 3c 3d 3h 5s 7c 9s Jc Ks 2h 4d 6h 8d"))).toBe("Tứ quý 3");
  });

  it("tới trắng: mỗi người còn lại trả 4 phần", () => {
    const s = g.create(3, opts, seededRng(1));
    s.toiTrang = { seat: 1, kind: "Sảnh rồng" };
    expect(g.view(s, 0).penalties).toEqual([4, 0, 4]);
  });
});

describe("Tiến Lên — vòng chơi", () => {
  it("nước đầu phải có lá nhỏ nhất đã chia", () => {
    const s = g.create(4, opts, seededRng(7));
    if (s.toiTrang) return;
    const hand = s.hands[s.turn]!;
    const other = hand.find((x) => x !== s.mustInclude)!;
    expect(g.apply(s, s.turn, { type: "play", cards: [other] }, seededRng(1)).ok).toBe(false);
    expect(g.apply(s, s.turn, { type: "play", cards: [s.mustInclude] }, seededRng(1)).ok).toBe(true);
  });

  it("bỏ lượt là mất vòng; người đánh cuối mở vòng mới", () => {
    let s = deal(["3s 9s", "4s 10s", "5s Js"]);
    s = play(s, 0, "3s");
    s = play(s, 1, "4s");
    s = pass(s, 2);
    s = pass(s, 0);
    expect(s.table).toBeNull();
    expect(s.turn).toBe(1);
    // Người đã bỏ lượt không được đánh lại trong vòng cũ
    expect(g.apply(s, 0, { type: "play", cards: cs("9s") }, seededRng(1)).ok).toBe(false);
  });

  it("người về khi vòng chưa xong thì người kế hưởng sái", () => {
    let s = deal(["3s", "4s 10s", "5s Js"]);
    s = play(s, 0, "3s");
    expect(s.finished).toEqual([0]);
    s = pass(s, 1);
    s = pass(s, 2);
    expect(s.table).toBeNull();
    expect(s.turn).toBe(1);
  });

  it("về bằng heo bị xếp chót, kết quả có ranks", () => {
    let s = deal(["2h", "4s 10s", "5s Js"]);
    s = play(s, 0, "2h");
    expect(s.penalized).toEqual([0]);
    s = pass(s, 1);
    s = pass(s, 2);
    s = play(s, 1, "4s");
    s = play(s, 2, "5s");
    s = pass(s, 1);
    s = play(s, 2, "Js");
    const r = g.result(s)!;
    expect(r.winners).toEqual([2]);
    expect(r.ranks).toEqual([2, 1, 0]);
  });

  it("apply không mutate state cũ", () => {
    const s = deal(["3s 9s", "4s 10s"]);
    const snap = structuredClone(s);
    play(s, 0, "3s");
    expect(s).toEqual(snap);
  });

  it("view không lộ bài người khác", () => {
    const s = deal(["3s 9s", "4s 10s"]);
    const v = g.view(s, 0);
    expect(v.hand).toEqual(cs("3s 9s"));
    expect(JSON.stringify(v)).not.toContain(String(c("10s")));
    expect(g.view(s, null).hand).toBeNull();
    expect(v.counts).toEqual([2, 2]);
  });

  it("bỏ cuộc ở bàn 2 người kết thúc ván", () => {
    const s = g.forfeit(deal(["3s 9s", "4s 10s"]), 1);
    expect(g.result(s)?.winners).toEqual([0]);
  });

  it("playToEnd 50 ván 2–4 người đều kết thúc", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const seats = 2 + (seed % 3);
      const { result } = playToEnd(g, seats, MINIGAME_CONFIG.games.tienlen.opts, seededRng(seed));
      expect(result.ranks).toHaveLength(seats);
      expect(new Set(result.ranks).size).toBe(seats);
    }
  });

  it("bot mọi mức chỉ ra nước hợp lệ", () => {
    for (const level of [1, 2, 3] as const) {
      let s = g.create(4, opts, seededRng(level));
      for (let step = 0; step < 400 && !g.result(s); step++) {
        const seat = g.actors(s)[0]!;
        const r = g.apply(s, seat, g.bot(g.view(s, seat), seat, level, seededRng(step)), seededRng(1));
        expect(r.ok).toBe(true);
        if (r.ok) s = r.state;
      }
      expect(g.result(s)).not.toBeNull();
    }
  });
});

describe("Tiến Lên — tiền chặt & tiền hạng", () => {
  it("chặt heo đỏ: người đánh heo trả người chặt 2 phần khi vòng đóng", () => {
    let s = deal(["2h 9s", "3s 3c 4s 4c 5s 5c Kd", "6d 7d"]);
    s = play(s, 0, "2h");
    s = play(s, 1, "3s 3c 4s 4c 5s 5c");
    expect(s.chain).toMatchObject({ from: 0, to: 1, pts: 2, label: "Bị chặt heo" });
    s = pass(s, 2);
    s = pass(s, 0);
    expect(s.chain).toBeNull();
    expect(s.chops).toEqual([{ from: 0, to: 1, pts: 2, label: "Bị chặt heo" }]);
  });

  it("chặt chồng: người bị chặt sau cùng trả cả dây (heo đen 1 + 3 đôi thông 3)", () => {
    let s = deal(["2s 9s", "3s 3c 4s 4c 5s 5c Kd", "8s 8c 8d 8h Qd"]);
    s = play(s, 0, "2s");
    s = play(s, 1, "3s 3c 4s 4c 5s 5c");
    s = play(s, 2, "8s 8c 8d 8h");
    expect(s.chain).toMatchObject({ from: 1, to: 2, pts: 4, label: "Bị chặt chồng" });
  });

  it("sổ cuối ván 3 người: tiền hạng ba → nhất 2, nhì → nhất 1; thối heo trả người về nhất", () => {
    let s = deal(["9s", "4s 6s", "2h 7c"]);
    s = play(s, 0, "9s");
    const v = g.view(s, 0);
    expect(v.over).toBe(false);
    s = pass(s, 1);
    s = pass(s, 2);
    // Ghế 0 hết bài trước; ghế 1, 2 còn bài → ván 3 người chưa xong, cho ghế 1 về nhì
    s = play(s, 1, "4s");
    s = pass(s, 2);
    s = play(s, 1, "6s");
    const end = g.view(s, 0).ledger!;
    expect(end.items).toContainEqual({ from: 2, to: 0, pts: 2, label: "Thối 1 heo đỏ" });
    expect(end.items).toContainEqual({ from: 2, to: 0, pts: 2, label: "Tiền hạng" });
    expect(end.items).toContainEqual({ from: 1, to: 0, pts: 1, label: "Tiền hạng" });
    expect(end.net.reduce((a, b) => a + b, 0)).toBe(0);
  });
});
