import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MinigameInviteEventSchema,
  RealtimeEvents,
  type MinigameInvite,
  type TableView,
} from "@avoria/contracts";
import {
  HANOI_PARK_LANDMARKS,
  MINIGAME_CONFIG,
  MOLE_GAME_POI,
  PARK_POI_CODE,
  toHanoiWorld,
} from "@avoria/game-config";
import { registerMinigameHandlers } from "../src/minigame/gateway";
import { MinigameHub, type HubPlayer } from "../src/minigame/hub";
import { MinigameInvites } from "../src/minigame/invites";

const park = toHanoiWorld({ x: 170, y: 269 });
const otherPark = toHanoiWorld(HANOI_PARK_LANDMARKS.nha_bat_giac);
const setup = () => {
  const config = { get: async () => MINIGAME_CONFIG };
  const setTimer = (fn: () => void, ms: number) => {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  };
  const players = new Map<string, HubPlayer>();
  const tables = new Map<string, TableView>();
  const hub = new MinigameHub({
    config,
    now: Date.now,
    setTimer,
    rng: () => 0,
    emit: (id, view) => view ? tables.set(id, view) : tables.delete(id),
  });
  const received = new Map<string, MinigameInvite | null>();
  const isBlocked = vi.fn(async (_a: string, _b: string) => false);
  const emit = vi.fn((id: string, payload: MinigameInvite | null) => {
    received.set(id, MinigameInviteEventSchema.parse(payload));
  });
  const invites = new MinigameInvites(
    {
      config,
      setTimer,
      now: Date.now,
      player: (id) => players.get(id),
      isBlocked,
      emit,
    },
    hub,
  );
  const add = (name: string) => {
    const p: HubPlayer = { playerId: randomUUID(), name, ip: name, pos: park };
    players.set(p.playerId, p);
    return p;
  };
  const a = add("An");
  const b = add("Bình");
  return {
    a,
    b,
    add,
    emit,
    hub,
    invites,
    isBlocked,
    players,
    received,
    tables,
  };
};

describe("lời mời minigame", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("kiểm tra payload Socket.IO, gửi đúng người rồi xếp cả hai ghế trước khi phát bàn", async () => {
    const { a, b, emit, hub, invites, received, tables } = setup();
    function socketFor(player: HubPlayer) {
      const handlers = new Map<
        string,
        (payload?: unknown, ack?: unknown) => void
      >();
      registerMinigameHandlers(
        {
          connected: true,
          data: {
            playerId: player.playerId,
            username: player.name,
            zoneId: "park",
            pos: player.pos,
          },
          handshake: { address: player.ip },
          on: (event, listener) => handlers.set(event, listener),
        },
        hub,
        invites,
      );
      return (event: string, payload: unknown) =>
        new Promise((ack) => handlers.get(event)!(payload, ack));
    }
    const from = socketFor(a);
    const to = socketFor(b);
    expect(
      await from(RealtimeEvents.MINIGAME_INVITE_SEND, {
        targetId: b.playerId,
        game: "caro",
        venue: PARK_POI_CODE,
      }),
    ).toMatchObject({ ok: false, code: "BAD_INTENT" });
    expect(
      await from(RealtimeEvents.MINIGAME_INVITE_SEND, {
        targetId: b.playerId,
        game: "caro",
      }),
    ).toEqual({ ok: true });
    const invite = received.get(b.playerId)!;
    expect(emit).toHaveBeenCalledExactlyOnceWith(
      b.playerId,
      expect.objectContaining({
        inviterName: a.name,
        expiresAt: Date.now() + 30_000,
      }),
    );
    expect(
      await from(RealtimeEvents.MINIGAME_INVITE_REPLY, {
        id: invite.id,
        accept: true,
      }),
    ).toMatchObject({ ok: false, code: "INVITE_EXPIRED" });
    expect(
      await to(RealtimeEvents.MINIGAME_INVITE_REPLY, {
        id: invite.id,
        accept: true,
      }),
    ).toMatchObject({ ok: true, tableId: expect.any(String) });
    expect(received.get(b.playerId)).toBeNull();
    expect(tables.get(a.playerId)).toMatchObject({
      venue: PARK_POI_CODE,
      filled: 2,
      mySeat: 0,
      economy: "free_chips",
    });
    expect(tables.get(b.playerId)).toMatchObject({
      id: hub.tableOf(a.playerId),
      filled: 2,
      mySeat: 1,
    });
  });

  it("gộp lời mời trùng, giữ một lời mời đến và giữ cooldown sau khi từ chối", async () => {
    const { a, b, add, emit, hub, invites, received } = setup();
    await Promise.all([
      invites.send(a, b.playerId, "caro"),
      invites.send(a, b.playerId, "caro"),
    ]);
    const invite = received.get(b.playerId)!;
    await invites.send(a, b.playerId, "oanquan");
    expect(emit).toHaveBeenCalledTimes(1);
    await expect(
      invites.send(add("Cúc"), b.playerId, "caro"),
    ).rejects.toMatchObject({ code: "INVITE_UNAVAILABLE" });
    await invites.reply(b, invite.id, false);
    expect(received.get(b.playerId)).toBeNull();
    expect(hub.tableOf(a.playerId)).toBeNull();
    await expect(invites.send(a, b.playerId, "caro")).rejects.toMatchObject({
      code: "INVITE_COOLDOWN",
    });
    await vi.advanceTimersByTimeAsync(60_000);
    await invites.send(a, b.playerId, "caro");
    expect(received.get(b.playerId)?.id).not.toBe(invite.id);
  });

  it("hết hạn lời mời, vẫn chờ đủ cooldown và chỉ giữ tối đa 3 lời mời gửi", async () => {
    const { a, b, add, invites, received } = setup();
    await invites.send(a, b.playerId, "caro");
    const invite = received.get(b.playerId)!;
    for (const name of ["Cúc", "Dung"])
      await invites.send(a, add(name).playerId, "caro");
    const e = add("Em");
    await expect(invites.send(a, e.playerId, "caro")).rejects.toMatchObject({
      code: "INVITES_FULL",
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(received.get(b.playerId)).toBeNull();
    await expect(invites.reply(b, invite.id, true)).rejects.toMatchObject({
      code: "INVITE_EXPIRED",
    });
    await expect(invites.send(a, b.playerId, "caro")).rejects.toMatchObject({
      code: "INVITE_COOLDOWN",
    });
    await expect(invites.send(a, e.playerId, "caro")).resolves.toBeUndefined();
  });

  it("kiểm tra lại công viên gốc và không xem hai công viên dùng chung sảnh là cùng khu", async () => {
    const { a, b, invites, received, hub } = setup();
    b.pos = null;
    await expect(invites.send(a, b.playerId, "caro")).rejects.toMatchObject({
      code: "NOT_IN_RANGE",
    });
    b.pos = otherPark;
    await expect(invites.options(a, b.playerId)).resolves.toEqual({
      ok: true,
      venue: null,
      games: [],
    });
    b.pos = park;
    await invites.send(a, b.playerId, "caro");
    a.pos = b.pos = otherPark;
    await expect(
      invites.reply(b, received.get(b.playerId)!.id, true),
    ).rejects.toMatchObject({ code: "NOT_IN_RANGE" });
    expect(hub.tableOf(a.playerId)).toBeNull();
  });

  it("mở đúng bàn theo tầng Cung Giải Trí", async () => {
    const { a, b, invites, received, tables } = setup();
    a.interior = { code: MOLE_GAME_POI, room: 1 };
    b.interior = { code: MOLE_GAME_POI, room: 2 };
    await expect(invites.send(a, b.playerId, "caro")).rejects.toMatchObject({
      code: "NOT_IN_RANGE",
    });
    b.interior = { ...a.interior };
    await invites.send(a, b.playerId, "caro");
    await invites.reply(b, received.get(b.playerId)!.id, true);
    expect(tables.get(b.playerId)).toMatchObject({
      venue: MOLE_GAME_POI,
      spot: { room: 1 },
      filled: 2,
    });
  });

  it("lọc trò nhiều người từ số ghế tối đa và từ chối gửi ngay cả khi gọi trực tiếp", async () => {
    const { a, b, invites } = setup();
    const options = await invites.options(a, b.playerId);
    expect(options.games).toContainEqual({
      code: "caro",
      name: MINIGAME_CONFIG.games.caro.name,
    });
    expect(
      options.games.every(
        ({ code }) => MINIGAME_CONFIG.games[code].players[1] === 2,
      ),
    ).toBe(true);
    await expect(invites.send(a, b.playerId, "tala")).rejects.toMatchObject({
      code: "INVITE_GAME_UNAVAILABLE",
    });
  });

  it("ẩn trạng thái bị chặn và kiểm tra lại nếu bị chặn trong lúc đợi", async () => {
    const { a, b, emit, invites, received, isBlocked, players } = setup();
    isBlocked.mockResolvedValueOnce(true);
    const error = await invites
      .send(a, b.playerId, "caro")
      .catch((e: Error) => e);
    expect(emit).not.toHaveBeenCalled();
    players.delete(b.playerId);
    await expect(invites.send(a, b.playerId, "caro")).rejects.toMatchObject(
      error!,
    );
    players.set(b.playerId, b);
    await invites.send(a, b.playerId, "caro");
    isBlocked.mockResolvedValueOnce(true);
    await expect(
      invites.reply(b, received.get(b.playerId)!.id, true),
    ).rejects.toMatchObject(error!);
    expect(received.get(b.playerId)).toBeNull();
  });

  it.each(["offline", "at-table"])(
    "báo rõ khi người mời %s trước khi đồng ý",
    async (reason) => {
      const { a, b, hub, invites, players, received } = setup();
      await invites.send(a, b.playerId, "caro");
      if (reason === "offline") players.delete(a.playerId);
      else
        await hub.create(a, {
          venue: PARK_POI_CODE,
          game: "caro",
          economy: "free_chips",
        });
      await expect(
        invites.reply(b, received.get(b.playerId)!.id, true),
      ).rejects.toMatchObject({
        code: reason === "offline" ? "INVITER_OFFLINE" : "INVITER_AT_TABLE",
      });
      expect(hub.tableOf(b.playerId)).toBeNull();
    },
  );
});
