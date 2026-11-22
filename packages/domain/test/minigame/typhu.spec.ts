import { describe, expect, it } from "vitest";
import { MINIGAME_CONFIG } from "@avoria/game-config";
import { rentOf, typhuGame as g, type TyPhuState } from "../../src/minigame/games/typhu";
import { playToEnd, seededRng, type Rng } from "../../src";

const raw = MINIGAME_CONFIG.games.typhu.opts as Record<string, unknown>;
const opts = g.parseOpts(raw);
const fast = g.parseOpts({ ...raw, preset: "vui_nhanh" });

// RNG cố định ra xúc xắc mong muốn: mỗi viên = 1 + floor(r*6)
const dice = (...faces: number[]): Rng => {
  let k = 0;
  return () => (faces[k++ % faces.length]! - 1) / 6 + 0.01;
};
const act = (s: TyPhuState, seat: number, a: unknown, rng: Rng = seededRng(1)) => {
  const r = g.apply(s, seat, a, rng);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const fresh = (n = 2, o = opts) => g.create(n, o, seededRng(1));
const own = (s: TyPhuState, seat: number, ...tiles: number[]) => {
  for (const t of tiles) s.tiles[t]!.owner = seat;
  return s;
};

describe("Cờ Tỷ Phú — bàn cờ & di chuyển", () => {
  it("config hợp lệ: 40 ô, 16+16 thẻ, 22 ô phố", () => {
    expect(opts.board).toHaveLength(40);
    expect(opts.cards.tin).toHaveLength(16);
    expect(opts.cards.quy).toHaveLength(16);
    expect(opts.board.filter((t) => t.kind === "street")).toHaveLength(22);
  });

  it("đi qua Xuất Phát nhận lương", () => {
    const s = fresh();
    s.players[0]!.pos = 38;
    const cash = s.players[0]!.cash;
    const r = act(s, 0, { type: "roll" }, dice(1, 2)); // 38 + 3 = ô 1 (đất thường, tránh ô rút thẻ)
    expect(r.players[0]!.pos).toBe(1);
    expect(r.players[0]!.cash).toBe(cash + opts.presets.co_dien.goSalary);
    expect(r.moves[0]!.path).toEqual([39, 0, 1]);
  });

  it("đổ đôi được đổ tiếp; đôi 3 lần liền vào tù", () => {
    let s = fresh();
    s = act(s, 0, { type: "roll" }, dice(1, 1)); // ô 2 (Quỹ Xóm) — thẻ có thể di chuyển, chỉ kiểm lượt
    if (s.phase.t === "roll") {
      s.doubles = 2;
      s = act(s, 0, { type: "roll" }, dice(2, 2));
      expect(s.players[0]!.jailed).toBe(true);
    }
  });

  it("ở tù quá 3 lượt bắt buộc nộp phạt rồi đi", () => {
    const s = fresh();
    Object.assign(s.players[0]!, { jailed: true, jailTurns: 2, pos: 10 });
    const cash = s.players[0]!.cash;
    const r = act(s, 0, { type: "roll" }, dice(1, 2)); // không đôi, lượt thứ 3
    expect(r.players[0]!.jailed).toBe(false);
    expect(r.players[0]!.pos).toBe(13);
    expect(r.players[0]!.cash).toBeLessThanOrEqual(cash - opts.presets.co_dien.jailFine);
  });
});

describe("Cờ Tỷ Phú — mua, thuê, đấu giá", () => {
  it("thuê ×2 khi đủ bộ chưa xây", () => {
    const s = own(fresh(), 1, 1, 3); // bộ nâu: ô 1 và 3
    const base = (opts.board[1] as { rent: number[] }).rent[0]!;
    expect(rentOf(s, 1, 7)).toBe(base * 2);
    s.tiles[3]!.owner = null;
    expect(rentOf(s, 1, 7)).toBe(base);
  });

  it("từ chối mua thì đấu giá, người trả cao nhất được đất", () => {
    let s = act(fresh(3), 0, { type: "roll" }, dice(1, 2)); // ô 3 Xóm Cổng Vườn
    expect(s.phase.t).toBe("buy");
    s = act(s, 0, { type: "decline" });
    expect(s.phase.t).toBe("auction");
    s = act(s, 1, { type: "bid", amount: 40 });
    s = act(s, 2, { type: "passBid" });
    s = act(s, 0, { type: "passBid" });
    expect(s.tiles[3]!.owner).toBe(1);
    expect(s.players[1]!.cash).toBe(opts.presets.co_dien.startMoney - 40);
  });
});

describe("Cờ Tỷ Phú — xây nhà", () => {
  const ready = () => {
    const s = own(fresh(), 0, 1, 3);
    s.phase = { t: "manage" };
    return s;
  };

  it("phải đủ bộ và xây đều", () => {
    const half = own(fresh(), 0, 1);
    half.phase = { t: "manage" };
    expect(g.apply(half, 0, { type: "build", tile: 1 }, seededRng(1)).ok).toBe(false);
    let s = act(ready(), 0, { type: "build", tile: 1 });
    expect(g.apply(s, 0, { type: "build", tile: 1 }, seededRng(1)).ok).toBe(false); // xây lệch
    s = act(s, 0, { type: "build", tile: 3 });
    expect(s.tiles[1]!.houses + s.tiles[3]!.houses).toBe(2);
  });

  it("kho hết nhà thì không xây được", () => {
    const s = ready();
    s.bank.houses = 0;
    expect(g.apply(s, 0, { type: "build", tile: 1 }, seededRng(1))).toMatchObject({ ok: false, reason: "Kho đã hết nhà" });
  });

  it("thẻ sửa nhà tính theo số nhà/khách sạn", () => {
    let s = own(fresh(), 0, 1, 3);
    s.tiles[1]!.houses = 2;
    s.tiles[3]!.houses = 5;
    s.players[0]!.pos = 5;
    const repairs = opts.cards.tin.findIndex((c) => c.fx === "repairs");
    s.decks.tin = [repairs];
    const card = opts.cards.tin[repairs]!;
    const cash = s.players[0]!.cash;
    s = act(s, 0, { type: "roll" }, dice(1, 1)); // 5 + 2 = ô 7 Tin Phố
    expect(s.players[0]!.cash).toBe(cash - (2 * card.perHouse! + card.perHotel!));
  });
});

describe("Cờ Tỷ Phú — nợ & phá sản", () => {
  it("không trả nổi tiền thuê thì phá sản, tài sản về chủ nợ", () => {
    let s = own(fresh(), 1, 39);
    s.tiles[39]!.houses = 5;
    s.players[0]!.pos = 36;
    s.players[0]!.cash = 10;
    own(s, 0, 6);
    s = act(s, 0, { type: "roll" }, dice(1, 2)); // 36 + 3 = 39 Quảng Trường có khách sạn
    expect(s.phase.t).toBe("debt");
    expect(g.apply(s, 0, { type: "payDebt" }, seededRng(1)).ok).toBe(false);
    s = act(s, 0, { type: "autoPayDebt" });
    expect(s.players[0]!.bankrupt).toBe(true);
    expect(s.tiles[6]!.owner).toBe(1);
    expect(g.result(s)).toMatchObject({ winners: [1], draw: false });
  });

  it("vui_nhanh: độc quyền 4 bến xe thắng ngay", () => {
    let s = own(fresh(2, fast), 0, 5, 15, 25);
    s.players[0]!.pos = 33;
    s = act(s, 0, { type: "roll" }, dice(1, 1)); // 33 + 2 = 35 bến xe cuối
    s = act(s, 0, { type: "buy" });
    expect(g.result(s)).toMatchObject({ winners: [0] });
  });
});

describe("Cờ Tỷ Phú — luật chung", () => {
  it("apply không mutate state cũ; view bỏ thứ tự chồng thẻ", () => {
    const s = fresh();
    const snap = JSON.stringify(s);
    act(s, 0, { type: "roll" }, dice(3, 4));
    expect(JSON.stringify(s)).toBe(snap);
    expect(g.view(s, 1)).not.toHaveProperty("decks");
  });

  it("sai lượt bị từ chối", () => {
    expect(g.apply(fresh(), 1, { type: "roll" }, seededRng(1)).ok).toBe(false);
  });

  it("bot tự đấu: vui_nhanh 20 ván 2–6 người luôn kết thúc", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const seats = 2 + (seed % 5);
      const { result } = playToEnd(g, seats, { ...raw, preset: "vui_nhanh" }, seededRng(seed), 20_000);
      expect(result.winners.length + (result.draw ? 1 : 0)).toBeGreaterThan(0);
    }
  });
});
