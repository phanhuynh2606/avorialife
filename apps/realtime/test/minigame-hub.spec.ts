import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RealtimeEvents,
  type CreateIntent,
  type TableView,
} from "@avoria/contracts";
import { MINIGAMES, type MinigameDefinition } from "@avoria/domain";
import { HANOI_PARK_LANDMARKS, MINIGAME_CONFIG, MOLE_GAME_POI, PARK_POI_CODE, toHanoiWorld } from "@avoria/game-config";
import { registerMinigameHandlers } from "../src/minigame/gateway";
import { MinigameHub, type HubPlayer } from "../src/minigame/hub";
import type { MinigameWalletStore } from "../src/minigame/wallet-store";

const game: MinigameDefinition<number, { seat: number | null; count: number }> =
  {
    code: "caro",
    parseOpts: () => ({}),
    create: () => 0,
    apply: (count, _seat, action) =>
      action === "count"
        ? { ok: true, state: count + 1 }
        : { ok: false, reason: "Sai nước đi" },
    view: (count, seat) => ({ seat, count }),
    actors: (count) => (count < 0 || count >= 3 ? [] : [count % 2]),
    result: (count) =>
      count < 0 || count >= 3
        ? { winners: [count === -1 ? 1 : 0], draw: false }
        : null,
    bot: (view, seat) => (view.seat === seat ? "count" : null),
    forfeit: (_count, seat) => -1 - seat,
  };

const venue = PARK_POI_CODE;
const near = toHanoiWorld({ x: 170, y: 269 });
const pavilion = toHanoiWorld(HANOI_PARK_LANDMARKS.nha_bat_giac);

const player = (name: string): HubPlayer => ({
  playerId: name,
  name,
  ip: name,
  pos: near,
});

const host = player("An");
const guest = player("Bình");
const watcher = player("Cúc");
const createIntent: CreateIntent = {
  venue,
  game: "caro",
  economy: "free_chips",
};
const start = { cmd: "start" } as const;
const registeredGame = MINIGAMES.caro;
let config: typeof MINIGAME_CONFIG;
let hub: MinigameHub;
let views: Map<string, TableView>;
let played: string[][];
const balanceChanged = vi.fn();
const awardTickets = vi.fn<NonNullable<MinigameWalletStore["awardTickets"]>>();

beforeEach(() => {
  vi.useFakeTimers();
  MINIGAMES.caro = game;
  config = structuredClone(MINIGAME_CONFIG);
  config.games.caro.enabled = true;
  views = new Map();
  played = [];
  balanceChanged.mockClear();
  awardTickets.mockReset().mockResolvedValue({});
  hub = new MinigameHub({
    balanceChanged,
    played: (ids) => played.push(ids),
    config: { get: async () => config },
    emit: (id, view) => view ? views.set(id, view) : views.delete(id),
    now: Date.now,
    rng: () => 0,
    wallet: {
      checkWager: vi.fn().mockResolvedValue({ ok: true }),
      openMatch: vi.fn().mockResolvedValue({ matchId: "match" }),
      settle: vi.fn().mockResolvedValue({ deltas: {} }),
      recoverOpenMatches: vi.fn().mockResolvedValue(0),
      awardTickets,
    },
    setTimer: (fn, ms) => {
      const timer = setTimeout(fn, ms);
      return () => clearTimeout(timer);
    },
  });
});

afterEach(() => {
  if (registeredGame) MINIGAMES.caro = registeredGame;
  else delete MINIGAMES.caro;
  vi.useRealTimers();
});

async function withGuest() {
  const { tableId } = await hub.create(host, createIntent);
  await hub.join(guest, { tableId });
  return tableId;
}

describe("MinigameHub", () => {
  it("shares park tables across both gardens and rejects create/join from the road", async () => {
    const road = { ...watcher, pos: toHanoiWorld({ x: 171, y: 285 }) };
    await expect(hub.create(road, createIntent)).rejects.toMatchObject({ code: "NOT_IN_RANGE" });
    const eastGuest = { ...guest, pos: pavilion };
    const { tableId } = await hub.create(eastGuest, createIntent);
    expect((await hub.lobby(host.playerId, venue)).tables).toEqual([
      expect.objectContaining({ id: tableId, filled: 1, status: "waiting" }),
    ]);
    await expect(hub.join(road, { tableId })).rejects.toMatchObject({ code: "NOT_IN_RANGE" });
    const eastRoad = { ...watcher, pos: toHanoiWorld({ x: 388, y: 58 }) };
    await expect(hub.join(eastRoad, { tableId })).rejects.toMatchObject({ code: "NOT_IN_RANGE" });
    await hub.join(host, { tableId });
    expect(hub.tableOf(host.playerId)).toBe(tableId);
  });

  it("keeps the Bầu Cua deadline through bets, clears and partial ready", async () => {
    const { tableId } = await hub.create(host, { ...createIntent, game: "baucua" });
    await hub.join(guest, { tableId });
    await hub.cmd(host.playerId, start);
    const windowMs = config.games.baucua.turnSec * 1000;
    const deadline = Date.now() + windowMs;
    const view = () => views.get(host.playerId)!;
    const act = (action: unknown) => hub.act(host.playerId, { turn: view().turn, action });
    expect(view().deadline).toBe(deadline);
    await vi.advanceTimersByTimeAsync(windowMs - 1000);
    act({ type: "bet", face: "nai", chip: 5 });
    expect(view().deadline).toBe(deadline);
    act({ type: "clear" });
    expect(view().deadline).toBe(deadline);
    act({ type: "ready" });
    expect(views.get(guest.playerId)?.deadline).toBe(deadline);
    expect(view().view).toMatchObject({ round: 1, ready: [true, false] });

    await vi.advanceTimersByTimeAsync(1000);
    expect(view().view).toMatchObject({ round: 2, ready: [false, false] });
    expect(view().deadline).toBe(deadline + windowMs);
    await vi.advanceTimersByTimeAsync(windowMs);
    expect(view().view).toMatchObject({ round: 3, ready: [false, false] });
    expect(view().deadline).toBe(deadline + 2 * windowMs);
  });

  it("chỉ hiện Đuổi Chuột Đồng ở Khu Trò Chơi và theo config đang publish", async () => {
    expect((await hub.lobby(host.playerId, MOLE_GAME_POI)).moleEnabled).toBe(true);
    expect((await hub.lobby(host.playerId, "cong_vien")).moleEnabled).toBe(false);
    config.mole.enabled = false;
    expect((await hub.lobby(host.playerId, MOLE_GAME_POI)).moleEnabled).toBe(false);
  });

  it("ván đang chơi dùng trần phiếu mới nhất và giữ mức thưởng lúc mở bàn", async () => {
    const finishedAt = new Date("2026-12-06T16:59:59.999Z");
    vi.setSystemTime(new Date(+finishedAt - 30_000));
    await withGuest();
    await hub.cmd(host.playerId, start);
    const win = config.economy.ticket.win;
    config = structuredClone(config);
    config.economy.ticket.dailyCap = 12;
    config.economy.ticket.win = win + 1;
    vi.setSystemTime(finishedAt);
    for (const who of [host, guest, host]) {
      hub.act(who.playerId, { turn: views.get(who.playerId)!.turn, action: "count" });
    }
    vi.setSystemTime(new Date(+finishedAt + 2));
    await vi.advanceTimersByTimeAsync(0);
    expect(balanceChanged).toHaveBeenCalledWith(host.playerId);
    expect(balanceChanged).toHaveBeenCalledWith(guest.playerId);
    expect(awardTickets).toHaveBeenCalledWith(expect.objectContaining({
      cfg: expect.objectContaining({ dailyCap: 12, win }),
      now: finishedAt,
    }));
  });

  it("ván cược kết thúc quá sớm không phát Phiếu Giải Trí", async () => {
    const { tableId } = await hub.create(host, { ...createIntent, economy: "xu_wager", stake: config.economy.xu_wager.stakes[0] });
    await hub.join(guest, { tableId });
    await hub.cmd(host.playerId, start);
    for (const who of [host, guest, host]) {
      hub.act(who.playerId, { turn: views.get(who.playerId)!.turn, action: "count" });
    }
    await vi.advanceTimersByTimeAsync(0);
    expect(awardTickets).not.toHaveBeenCalled();
  });

  it("vào nhanh chỉ vào bàn đang chờ còn ghế đúng trò + loại bàn; không có thì báo NO_OPEN_TABLE", async () => {
    const quick = { venue, game: "caro", economy: "free_chips", stake: 0 } as const;
    const { tableId } = await hub.create(host, createIntent);
    await expect(hub.join(guest, { quick: { ...quick, economy: "xu_reward" } })).rejects.toMatchObject({ code: "NO_OPEN_TABLE" });
    await hub.join(guest, { quick });
    expect(hub.tableOf(guest.playerId)).toBe(tableId);
    // bàn caro 2 ghế đã đầy
    await expect(hub.join(watcher, { quick })).rejects.toMatchObject({ code: "NO_OPEN_TABLE" });
  });

  it("bàn nhận preset + tweaks hợp lệ, hiện nhãn luật; preset lạ hoặc tweak ngoài danh sách bị từ chối", async () => {
    await hub.create(host, { ...createIntent, preset: "tu_do", tweaks: { size: 19 } });
    expect(views.get(host.playerId)).toMatchObject({ rules: "Tự do" });
    await expect(hub.create(guest, { ...createIntent, preset: "zing" })).rejects.toMatchObject({ code: "BAD_RULES" });
    await expect(hub.create(guest, { ...createIntent, tweaks: { size: 99 } })).rejects.toMatchObject({ code: "BAD_RULES" });
  });

  it("mỗi trò chỉ mở tới maxTablesPerGame bàn trong một địa điểm", async () => {
    config.runtime.maxTablesPerGame = 1;
    await hub.create(host, createIntent);
    await expect(hub.create(guest, createIntent)).rejects.toMatchObject({ code: "VENUE_FULL" });
  });

  it("bàn 3D Cung Giải Trí: mỗi chỗ 1 bàn, ngồi vào thì vào ghế, đang chơi thì xem, sai phòng bị từ chối", async () => {
    const inHall = (name: string, room = 1): HubPlayer => ({ ...player(name), pos: { x: 1, y: 1 }, interior: { code: "khu_tro_choi", room } });
    const spot = { room: 1, slot: 3 }; // bàn caro
    const spotIntent: CreateIntent = { ...createIntent, venue: "khu_tro_choi", spot };
    const [a, b, c] = [inHall("A"), inHall("B"), inHall("C")];
    await expect(hub.create(inHall("X", 2), spotIntent)).rejects.toMatchObject({ code: "NOT_IN_RANGE" });
    await expect(hub.create(a, { ...spotIntent, spot: { room: 1, slot: 0 } })).rejects.toMatchObject({ code: "BAD_SPOT" });
    await expect(hub.join(a, { spot })).rejects.toMatchObject({ code: "TABLE_NOT_FOUND" });
    const { tableId } = await hub.create(a, spotIntent);
    await expect(hub.create(b, spotIntent)).rejects.toMatchObject({ code: "SPOT_TAKEN" });
    await hub.join(b, { spot });
    expect(views.get("B")).toMatchObject({ mySeat: 1, spot });
    // sảnh báo ai ngồi ghế nào để cả phòng vẽ họ ngồi đúng ghế
    expect((await hub.lobby("A", "khu_tro_choi")).tables[0]).toMatchObject({ spot, players: ["A", "B"] });
    await hub.cmd("A", start);
    await hub.join(c, { spot });
    expect(views.get("C")).toMatchObject({ id: tableId, mySeat: null });
  });

  it("bàn 3D: bàn đầy thì vào xem; cùng chỗ ở 2 tầng là 2 bàn riêng; mã bạn bè vào được từ tầng khác", async () => {
    const inHall = (name: string, room = 1): HubPlayer => ({ ...player(name), pos: { x: 1, y: 1 }, interior: { code: "khu_tro_choi", room } });
    const spot1 = { room: 1, slot: 3 };
    const spot2 = { room: 2, slot: 3 };
    const intent = (spot: { room: number; slot: number }): CreateIntent => ({ ...createIntent, venue: "khu_tro_choi", spot });
    const t1 = await hub.create(inHall("A"), intent(spot1));
    await hub.join(inHall("B"), { spot: spot1 }); // caro 2 ghế: đủ người, vẫn đang chờ
    await hub.join(inHall("C"), { spot: spot1 });
    expect(views.get("C")).toMatchObject({ id: t1.tableId, mySeat: null, status: "waiting" });
    // cùng bàn caro ở tầng 2 là bàn khác
    const t2 = await hub.create(inHall("D", 2), intent(spot2));
    expect(t2.tableId).not.toBe(t1.tableId);
    // bạn ở tầng 2 vào bàn tầng 1 bằng mã: được xem
    await hub.join(inHall("E", 2), { code: views.get("A")!.code, spectate: true });
    hub.leaveSpectator("E", { code: "khu_tro_choi", room: 1 });
    expect(views.get("E")).toMatchObject({ id: t1.tableId });
    hub.leaveSpectator("E", { code: "khu_tro_choi", room: 2 });
    expect(views.has("E")).toBe(false);
    expect(hub.tableOf("E")).toBeNull();
    // người ngoài phố không vào được bàn trong Cung Giải Trí
    await expect(hub.join(player("F"), { tableId: t2.tableId })).rejects.toMatchObject({ code: "NOT_IN_RANGE" });
  });

  it("bàn 3D: rời ghế thì bàn giải phóng chỗ khi hết người", async () => {
    const a: HubPlayer = { ...player("A"), pos: { x: 1, y: 1 }, interior: { code: "khu_tro_choi", room: 1 } };
    const spot = { room: 1, slot: 3 };
    await hub.create(a, { ...createIntent, venue: "khu_tro_choi", spot });
    hub.disconnect("A");
    vi.advanceTimersByTime(config.runtime.seatHoldMs + 1);
    expect(views.has("A")).toBe(false);
    // hết giữ ghế, bàn bị xoá nên chỗ trống mở được bàn mới
    await expect(hub.create(a, { ...createIntent, venue: "khu_tro_choi", spot })).resolves.toMatchObject({ tableId: expect.any(String) });
  });

  it("mở bàn từ sảnh trong Cung Giải Trí: tự gắn bàn 3D trống, ưu tiên tầng mình rồi tầng khác, hết thì báo", async () => {
    const at = (name: string, room: number): HubPlayer => ({ ...player(name), pos: { x: 1, y: 1 }, interior: { code: "khu_tro_choi", room } });
    const hallIntent: CreateIntent = { ...createIntent, venue: "khu_tro_choi" };
    await hub.create(at("A", 2), hallIntent);
    expect(views.get("A")).toMatchObject({ spot: { room: 2, slot: 3 } }); // caro chỉ có 1 bàn mỗi tầng
    await hub.create(at("B", 2), hallIntent);
    expect(views.get("B")!.spot).toEqual({ room: 1, slot: 3 });
    await hub.create(at("C", 2), hallIntent);
    expect(views.get("C")!.spot).toEqual({ room: 3, slot: 3 });
    await expect(hub.create(at("D", 2), hallIntent)).rejects.toMatchObject({ code: "VENUE_FULL" });
    // bàn đá Công Viên vẫn là bàn không gắn chỗ
    await hub.create(player("E"), createIntent);
    expect(views.get("E")!.spot).toBeUndefined();
  });

  it("tạo bàn ngoài vùng POI bị từ chối", async () => {
    expect(near).toBeDefined();
    await expect(
      hub.create({ ...host, pos: null }, createIntent),
    ).rejects.toMatchObject({
      code: "NOT_IN_RANGE",
    });
  });

  it("game bị tắt không tạo được bàn nhưng bàn đang chơi vẫn tiếp tục", async () => {
    await withGuest();
    await hub.cmd(host.playerId, start);
    config.games.caro.enabled = false;
    await expect(hub.create(watcher, createIntent)).rejects.toMatchObject({
      code: "GAME_UNAVAILABLE",
    });
    const turn = views.get(host.playerId)!.turn;
    hub.act(host.playerId, { turn, action: "count" });
    expect(views.get(host.playerId)?.turn).toBe(turn + 1);
  });

  it("thêm bot rồi start chuyển bàn Xu sang free_chips", async () => {
    await hub.create(host, {
      ...createIntent,
      economy: "xu_wager",
      stake: config.economy.xu_wager.stakes[0]!,
    });
    await hub.cmd(host.playerId, { cmd: "addBot" });
    await hub.cmd(host.playerId, start);
    expect(views.get(host.playerId)).toMatchObject({
      economy: "free_chips",
      stake: 0,
      notice: "Bàn có Bot nên không chơi bằng Xu",
    });
  });

  it("act sai turn bị từ chối và không áp lại action cũ", async () => {
    await withGuest();
    await hub.cmd(host.playerId, start);
    const turn = views.get(host.playerId)!.turn;
    hub.act(host.playerId, { turn, action: "count" });
    expect(() => hub.act(host.playerId, { turn, action: "count" })).toThrow(
      expect.objectContaining({ code: "STALE_TURN" }),
    );
    expect(views.get(guest.playerId)?.view).toEqual({ seat: 1, count: 1 });
  });

  it("bot tự đi tới khi có result với view của đúng ghế", async () => {
    await hub.create(host, createIntent);
    await hub.cmd(host.playerId, { cmd: "addBot" });
    await hub.cmd(host.playerId, start);
    hub.act(host.playerId, {
      turn: views.get(host.playerId)!.turn,
      action: "count",
    });
    await vi.advanceTimersByTimeAsync(config.runtime.botDelayMs[0]);
    expect(views.get(host.playerId)?.view).toEqual({ seat: 0, count: 2 });
    hub.act(host.playerId, {
      turn: views.get(host.playerId)!.turn,
      action: "count",
    });
    expect(views.get(host.playerId)).toMatchObject({
      status: "ended",
      result: { winners: [0] },
    });
    // Chỉ người thật được tính nhiệm vụ/Tâm trạng, đúng 1 lần
    expect(played).toEqual([[host.playerId]]);
  });

  it("bot tính ở luồng phụ: nước trả về sau vẫn được đi, nước đã cũ thì bỏ", async () => {
    const calls: ((a: unknown) => void)[] = [];
    hub = new MinigameHub({
      config: { get: async () => config },
      emit: (id, view) => view ? views.set(id, view) : views.delete(id),
      now: Date.now,
      rng: () => 0,
      botMove: () => new Promise((resolve) => calls.push(resolve)),
      setTimer: (fn, ms) => {
        const timer = setTimeout(fn, ms);
        return () => clearTimeout(timer);
      },
    });
    await hub.create(host, createIntent);
    await hub.cmd(host.playerId, { cmd: "addBot" });
    await hub.cmd(host.playerId, start);
    hub.act(host.playerId, { turn: views.get(host.playerId)!.turn, action: "count" });
    await vi.advanceTimersByTimeAsync(config.runtime.botDelayMs[1]);
    expect(calls).toHaveLength(1);
    // Chưa trả nước thì ván đứng yên, luồng chính vẫn rảnh
    expect(views.get(host.playerId)?.view).toEqual({ seat: 0, count: 1 });
    calls[0]!("count");
    await vi.advanceTimersByTimeAsync(0);
    expect(views.get(host.playerId)?.view).toEqual({ seat: 0, count: 2 });
    // Người chơi bỏ cuộc trong lúc bot đang nghĩ: nước bot về sau bị bỏ
    hub.act(host.playerId, { turn: views.get(host.playerId)!.turn, action: "count" });
    expect(views.get(host.playerId)).toMatchObject({ status: "ended" });
  });

  it("khán giả thế chỗ ghế Bot giữa ván; ghế người thật thì không được", async () => {
    const { tableId } = await hub.create(host, createIntent);
    await hub.cmd(host.playerId, { cmd: "addBot" });
    await hub.cmd(host.playerId, start);
    await hub.join(watcher, { tableId, spectate: true });
    expect(views.get(watcher.playerId)).toMatchObject({ mySeat: null });
    await expect(hub.cmd(watcher.playerId, { cmd: "sit", seat: 0 })).rejects.toMatchObject({ code: "SEAT_TAKEN" });
    hub.act(host.playerId, { turn: views.get(host.playerId)!.turn, action: "count" });
    await hub.cmd(watcher.playerId, { cmd: "sit", seat: 1 });
    expect(views.get(watcher.playerId)).toMatchObject({ mySeat: 1, seatList: [{ kind: "human" }, { kind: "human" }] });
    // Bot đã bị thay: hết giờ chờ bot cũng không tự đi thay người mới ngồi
    await vi.advanceTimersByTimeAsync(config.runtime.botDelayMs[1]);
    expect(views.get(watcher.playerId)?.view).toEqual({ seat: 1, count: 1 });
    hub.act(watcher.playerId, { turn: views.get(watcher.playerId)!.turn, action: "count" });
    expect(views.get(watcher.playerId)?.view).toEqual({ seat: 1, count: 2 });
    hub.act(host.playerId, { turn: views.get(host.playerId)!.turn, action: "count" });
    await vi.advanceTimersByTimeAsync(0);
    expect(awardTickets).not.toHaveBeenCalled();
  });

  it("reconnect giữ ghế và gửi state ngay", async () => {
    const tableId = await withGuest();
    await hub.cmd(host.playerId, start);
    hub.disconnect(guest.playerId);
    expect(views.get(host.playerId)?.seatList[1]).toMatchObject({
      connected: false,
      away: true,
    });
    views.delete(guest.playerId);
    expect((await hub.lobby(guest.playerId, venue)).myTableId).toBe(tableId);
    expect(views.get(guest.playerId)).toMatchObject({
      mySeat: 1,
      seatList: [{ kind: "human" }, { connected: true, away: false }],
    });
  });

  it("bàn 2 người rớt mạng quá awayMs thì forfeit kể cả khi chưa đến lượt", async () => {
    await withGuest();
    await hub.cmd(host.playerId, start);
    hub.disconnect(guest.playerId);
    await vi.advanceTimersByTimeAsync(config.runtime.awayMs);
    expect(views.get(host.playerId)).toMatchObject({
      status: "ended",
      result: { winners: [0] },
    });
  });

  it("khán giả nhận view(null) và có thể ngồi khi waiting", async () => {
    const { tableId } = await hub.create(host, createIntent);
    await hub.join(watcher, { tableId, spectate: true });
    await hub.cmd(watcher.playerId, { cmd: "sit" });
    expect(views.get(watcher.playerId)?.mySeat).toBe(1);
    await hub.cmd(host.playerId, start);
    await hub.join(guest, { tableId, spectate: true });
    expect(views.get(guest.playerId)).toMatchObject({
      mySeat: null,
      view: { seat: null },
    });
  });

  it("chủ bàn rời khi waiting thì chuyển chủ sau seatHoldMs", async () => {
    await withGuest();
    hub.leave(host.playerId);
    await vi.advanceTimersByTimeAsync(config.runtime.seatHoldMs);
    expect(views.get(guest.playerId)?.hostId).toBe(guest.playerId);
    expect(hub.tableOf(host.playerId)).toBeNull();
  });

  it("từ chối payload sai và chấp nhận leave chỉ có Socket.IO ack", async () => {
    await withGuest();
    const handlers = new Map<
      string,
      (payload?: unknown, ack?: unknown) => void
    >();
    registerMinigameHandlers(
      {
        connected: true,
        handshake: { address: host.ip },
        data: { playerId: host.playerId, username: host.name },
        on: (event, listener) => handlers.set(event, listener),
      },
      hub,
    );
    const ack = vi.fn();
    await handlers.get(RealtimeEvents.MINIGAME_ACT)!(ack);
    expect(ack).toHaveBeenLastCalledWith(
      expect.objectContaining({ ok: false, code: "BAD_INTENT" }),
    );
    await handlers.get(RealtimeEvents.MINIGAME_LEAVE)!(ack);
    expect(ack).toHaveBeenLastCalledWith({ ok: true });
    // rời chủ động khi bàn đang chờ: nhả ghế ngay, khách lên làm chủ
    expect(views.get(guest.playerId)?.seatList[0]).toMatchObject({ kind: "empty" });
    expect(views.get(guest.playerId)?.hostId).toBe(guest.playerId);
  });

  it("rời bàn rồi đọc sảnh không bị kéo lại bàn cũ", async () => {
    await withGuest();
    hub.leave(guest.playerId);
    const lobby = await hub.lobby(guest.playerId, "khu_tro_choi");
    expect(lobby.myTableId).toBeNull();
    expect(hub.tableOf(guest.playerId)).toBeNull();
  });

  it("chuyển chủ ngay và không giữ ghế cũ khi chơi lại", async () => {
    const tableId = await withGuest();
    await hub.cmd(host.playerId, start);
    hub.leave(host.playerId);
    expect(views.get(guest.playerId)?.hostId).toBe(guest.playerId);
    await hub.cmd(guest.playerId, { cmd: "rematch" });
    await hub.join(host, { tableId });
    await vi.advanceTimersByTimeAsync(config.runtime.seatHoldMs + 1);
    expect(hub.tableOf(host.playerId)).toBe(tableId);
  });

  it("đóng Bầu Cua có Bot khi người cuối rời và xóa màn hình khán giả", async () => {
    const { tableId } = await hub.create(host, { ...createIntent, game: "baucua" });
    await hub.cmd(host.playerId, { cmd: "addBot" });
    await hub.cmd(host.playerId, start);
    await hub.join(watcher, { tableId, spectate: true });
    hub.leave(host.playerId);
    expect(views.has(watcher.playerId)).toBe(false);
    expect((await hub.lobby(host.playerId, venue)).tables).toHaveLength(0);
  });

  it("rời giữa ván 2 người là bỏ cuộc, bàn kết thúc", async () => {
    await withGuest();
    await hub.cmd(host.playerId, start);
    hub.leave(guest.playerId);
    expect(views.get(host.playerId)?.status).toBe("ended");
    expect(hub.tableOf(guest.playerId)).toBeNull();
  });

  it("ghế người hết deadline được xử lý bằng timeoutAction đã lọc view", async () => {
    const withTimeout: typeof game = {
      ...game,
      timeoutAction: (view) => (view.seat === 0 ? "count" : null),
    };
    MINIGAMES.caro = withTimeout;
    await withGuest();
    await hub.cmd(host.playerId, start);
    await vi.advanceTimersByTimeAsync(config.games.caro.turnSec * 1000);
    expect(views.get(host.playerId)?.view).toEqual({ seat: 0, count: 1 });
  });

  it("bàn kết thúc tự xoá và giải phóng ghế sau TTL", async () => {
    await withGuest();
    await hub.cmd(host.playerId, start);
    hub.disconnect(guest.playerId);
    await vi.advanceTimersByTimeAsync(
      config.runtime.awayMs + config.runtime.endedTableTtlMs,
    );
    expect(views.has(host.playerId)).toBe(false);
    expect(hub.tableOf(host.playerId)).toBeNull();
    expect(hub.tableOf(guest.playerId)).toBeNull();
  });

  it("bàn nhiều người chờ hết awayMs rồi để bot đi thay ghế rớt mạng", async () => {
    config.games.caro.players = [3, 3];
    const tableId = await withGuest();
    await hub.join(watcher, { tableId });
    await hub.cmd(host.playerId, start);
    hub.act(host.playerId, {
      turn: views.get(host.playerId)!.turn,
      action: "count",
    });
    hub.disconnect(guest.playerId);
    await vi.advanceTimersByTimeAsync(config.runtime.awayMs);
    expect(views.get(host.playerId)?.view).toEqual({ seat: 0, count: 1 });
    await vi.advanceTimersByTimeAsync(config.runtime.botDelayMs[0]);
    expect(views.get(host.playerId)?.view).toEqual({ seat: 0, count: 2 });
  });

  it("giới hạn act theo người trong cửa sổ một giây dù action sai", async () => {
    config.runtime.actRatePerSec = 1;
    await withGuest();
    await hub.cmd(host.playerId, start);
    const turn = views.get(host.playerId)!.turn;
    expect(() => hub.act(host.playerId, { turn, action: "wrong" })).toThrow(
      expect.objectContaining({ code: "BAD_ACTION" }),
    );
    expect(() => hub.act(host.playerId, { turn, action: "count" })).toThrow(
      expect.objectContaining({ code: "RATE_LIMITED" }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    hub.act(host.playerId, { turn, action: "count" });
    expect(views.get(host.playerId)?.turn).toBe(turn + 1);
  });
});
