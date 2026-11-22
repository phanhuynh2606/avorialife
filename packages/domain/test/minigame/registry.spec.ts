import {
  ActIntentSchema,
  CmdIntentSchema,
  CreateIntentSchema,
  EconomyModeSchema,
  JoinIntentSchema,
  LeaveIntentSchema,
  LobbyIntentSchema,
  MinigameCodeSchema,
  MinigameVenueSchema,
  RealtimeEvents,
} from "@avoria/contracts";
import {
  ECONOMY_MODES,
  MINIGAME_CODES,
  MINIGAME_VENUES,
} from "@avoria/game-config";
import { describe, expect, it } from "vitest";
import { playToEnd, seededRng, type MinigameDefinition } from "../../src";

interface CounterState {
  count: number;
  hidden: number;
}

const counterGame: MinigameDefinition<CounterState, number, number> = {
  code: "caro",
  parseOpts: (raw) => Number(raw),
  create: (_seats, start, rng) => ({ count: start, hidden: rng() }),
  apply: (state, seat, action) =>
    seat === state.count % 2 && action === "count"
      ? { ok: true, state: { ...state, count: state.count + 1 } }
      : { ok: false, reason: "Sai lượt hoặc hành động" },
  view: (state) => state.count,
  actors: (state) => (state.count >= 3 ? [] : [state.count % 2]),
  result: (state) => (state.count >= 3 ? { winners: [0], draw: false } : null),
  bot: (view, seat, level) => {
    expect(typeof view).toBe("number");
    expect(seat).toBe(view % 2);
    expect(level).toBe(2);
    return "count";
  },
  forfeit: (state) => ({ ...state, count: 3 }),
};

describe("Engine Khu Trò Chơi", () => {
  it("sinh cùng dãy số trong [0, 1) cho cùng seed", () => {
    const first = seededRng(1);
    const second = seededRng(1);
    const values = [first(), first(), first()];
    expect(values).toEqual([second(), second(), second()]);
    expect(new Set(values).size).toBe(values.length);
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
  });

  it("cho bot chơi theo view đến hết ván kể cả ở bước giới hạn cuối", () => {
    const { result, state, steps } = playToEnd(
      counterGame,
      2,
      "0",
      seededRng(1),
      3,
    );
    expect(result.winners).toHaveLength(1);
    expect(steps).toBe(3);
    expect(state.count).toBe(3);
  });

  it("dừng khi ván chưa kết thúc mà đã hết giới hạn bước", () => {
    expect(() => playToEnd(counterGame, 2, 0, seededRng(1), 2)).toThrow(
      /giới hạn/,
    );
  });
});

describe("Contracts Khu Trò Chơi", () => {
  it("khớp mã game, chế độ kinh tế và venue trong contracts", () => {
    expect(MinigameCodeSchema.options).toEqual(MINIGAME_CODES);
    expect(EconomyModeSchema.options).toEqual(ECONOMY_MODES);
    expect(MinigameVenueSchema.options).toEqual(MINIGAME_VENUES);
  });

  it("kiểm tra venue, lệnh bàn, chỉ số ghế và payload rời bàn", () => {
    expect(LobbyIntentSchema.safeParse({ venue: "khu_tro_choi" }).success).toBe(
      true,
    );
    expect(LobbyIntentSchema.safeParse({ venue: "venue_la" }).success).toBe(
      false,
    );
    expect(CmdIntentSchema.safeParse({ cmd: "sit", seat: 0 }).success).toBe(
      true,
    );
    expect(CmdIntentSchema.safeParse({ cmd: "sit", seat: -1 }).success).toBe(
      false,
    );
    expect(LeaveIntentSchema.safeParse(undefined).success).toBe(true);
    expect(LeaveIntentSchema.safeParse({ tableId: "table-1" }).success).toBe(
      false,
    );
  });

  it("kiểm tra mã bàn và chỉ cho phép một cách chọn bàn", () => {
    expect(RealtimeEvents.MINIGAME_JOIN).toBe("minigame:join");
    expect(
      JoinIntentSchema.safeParse({ code: "AB2Z9", spectate: true }).success,
    ).toBe(true);
    expect(JoinIntentSchema.safeParse({ code: "ABI09" }).success).toBe(false);
    expect(
      JoinIntentSchema.safeParse({ tableId: "table-1", code: "AB2Z9" }).success,
    ).toBe(false);
  });

  it("đo action bằng byte UTF-8 và từ chối thiếu action", () => {
    expect(
      ActIntentSchema.safeParse({ turn: 0, action: "é".repeat(2047) }).success,
    ).toBe(true);
    expect(
      ActIntentSchema.safeParse({ turn: 0, action: "é".repeat(2048) }).success,
    ).toBe(false);
    expect(ActIntentSchema.safeParse({ turn: 0 }).success).toBe(false);
  });

  it("từ chối seed do client gửi vào intent mở bàn", () => {
    const intent = { venue: "cong_vien", game: "caro", economy: "free_chips" };
    expect(CreateIntentSchema.safeParse(intent).success).toBe(true);
    expect(CreateIntentSchema.safeParse({ ...intent, seed: 1 }).success).toBe(
      false,
    );
  });
});
