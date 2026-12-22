import { randomUUID } from "node:crypto";
import { describe, expect, it, vi, afterEach } from "vitest";
import { RealtimeEvents as E, type VoicePeer } from "@avoria/contracts";
import {
  MINIGAME_CONFIG,
  PARK_POI_CODE,
  toHanoiWorld,
  SOCIAL_AUDIO,
} from "@avoria/game-config";
import { socialAudio, volume } from "../src/voice";
import type { GameSocket } from "../src/socket-auth";
import { MinigameHub } from "../src/minigame/hub";
import { minigamePlayer } from "../src/minigame/gateway";

function setup() {
  vi.useFakeTimers();
  const config = { get: async () => MINIGAME_CONFIG };
  const hub = new MinigameHub({
    config,
    now: Date.now,
    rng: () => 0,
    emit: () => {},
    setTimer: () => () => {},
  });
  const online = new Map<string, GameSocket>();
  const blocked = vi.fn(async () => false);
  const audio = socialAudio(online, hub, config, blocked, async () => true, {
    getModerationState: async () => ({ accountStatus: "ACTIVE" }),
  } as unknown as Parameters<typeof socialAudio>[5]);
  function add() {
    const id = randomUUID();
    const handlers = new Map<string, (...args: unknown[]) => void>();
    const emit = vi.fn();
    const socket = {
      data: {
        playerId: id,
        username: id,
        zoneId: "city",
        pos: toHanoiWorld({ x: 170, y: 269 }),
      },
      connected: true,
      handshake: { address: id },
      emit,
      on: (event: string, handler: () => void) => handlers.set(event, handler),
    } as unknown as GameSocket;
    online.set(id, socket);
    audio.register(socket);
    const send = (event: string, ...args: unknown[]) =>
      handlers.get(event)!(...args);
    return {
      socket,
      id,
      emit,
      send,
      listen: (channel = "street") => send(E.VOICE_CHANNEL, channel, vi.fn()),
      peers: () =>
        emit.mock.calls.filter((c) => c[0] === E.VOICE_PEERS).at(-1)?.[1] as
          VoicePeer[] | undefined,
    };
  }
  return { add, blocked, hub, a: add(), b: add() };
}
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});
describe("voice", () => {
  it("attenuates linearly and isolates zones", () => {
    const { a, b } = setup();
    expect(volume(a.socket.data, b.socket.data)).toBe(1);
    b.socket.data.pos!.x += SOCIAL_AUDIO.range / 2;
    expect(volume(a.socket.data, b.socket.data)).toBeCloseTo(0.5);
    b.socket.data.zoneId = "other";
    expect(volume(a.socket.data, b.socket.data)).toBe(0);
  });
  it("relays once within the authorised pair and rejects movement out of range", async () => {
    const { a, b } = setup();
    a.listen();
    b.listen();
    await vi.advanceTimersByTimeAsync(1200);
    const [from, to] = a.peers()![0]!.offer ? [a, b] : [b, a];
    const msg = {
      peer: to.id,
      link: from.peers()![0]!.link,
      type: "offer",
      sdp: "v=0",
    };
    from.send(E.VOICE_SIGNAL, { ...msg, peer: from.id });
    from.send(E.VOICE_SIGNAL, { ...msg, link: randomUUID() });
    from.send(E.VOICE_SIGNAL, msg);
    from.send(E.VOICE_SIGNAL, msg);
    expect(to.emit.mock.calls.filter((c) => c[0] === E.VOICE_SIGNAL)).toEqual([
      [E.VOICE_SIGNAL, { ...msg, peer: from.id }],
    ]);
    to.socket.data.pos!.y += 100;
    to.send(E.VOICE_SIGNAL, { ...msg, type: "answer", peer: from.id });
    expect(from.emit).not.toHaveBeenCalledWith(
      E.VOICE_SIGNAL,
      expect.anything(),
    );
    await vi.advanceTimersByTimeAsync(500);
    expect(from.peers()).toEqual([]);
  });
  it("excludes blocks and limits street peers", async () => {
    const { a, b, add, blocked } = setup();
    a.listen();
    b.listen();
    blocked.mockResolvedValue(true);
    await vi.advanceTimersByTimeAsync(1400);
    expect(a.peers()).toBeUndefined();
    blocked.mockResolvedValue(false);
    for (let i = 0; i < 9; i++) add().listen();
    await vi.advanceTimersByTimeAsync(7000);
    expect(a.peers()).toHaveLength(SOCIAL_AUDIO.peers);
  });
  it.each(["expired", "declined", "full", "closed"])(
    "rejects %s invitations",
    async (state) => {
      const { a, b, add, hub } = setup();
      await hub.create(minigamePlayer(a.socket), {
        venue: PARK_POI_CODE,
        game: "caro",
        economy: "free_chips",
      });
      const tableId = hub.tableOf(a.id)!;
      await a.send(E.TABLE_INVITE, b.id, vi.fn());
      const invite = b.emit.mock.calls.find((c) => c[0] === E.TABLE_INVITE)![1];
      if (state === "expired")
        await vi.advanceTimersByTimeAsync(
          SOCIAL_AUDIO.tableInviteSeconds * 1000,
        );
      if (state === "declined")
        await b.send(E.TABLE_REPLY, invite.id, false, vi.fn());
      if (state === "full")
        await hub.join(minigamePlayer(add().socket), { tableId });
      if (state === "closed") hub.leave(a.id);
      const reply = vi.fn();
      await b.send(E.TABLE_REPLY, invite.id, true, reply);
      expect(reply).toHaveBeenCalledWith(expect.stringMatching(/.+/));
      expect(hub.tableOf(b.id)).toBeNull();
    },
  );
  it("joins by invitation and excludes spectators and departing seats", async () => {
    const { a, b, add, hub } = setup();
    await hub.create(minigamePlayer(a.socket), {
      venue: PARK_POI_CODE,
      game: "caro",
      economy: "free_chips",
    });
    const tableId = hub.tableOf(a.id)!;
    await a.send(E.TABLE_INVITE, b.id, vi.fn());
    const invite = b.emit.mock.calls.find((c) => c[0] === E.TABLE_INVITE)![1];
    await b.send(E.TABLE_REPLY, invite.id, true, vi.fn());
    expect(hub.tableOf(b.id)).toBe(tableId);
    const c = add();
    await hub.join(minigamePlayer(c.socket), { tableId, spectate: true });
    for (const user of [a, b, c]) user.listen(tableId);
    await vi.advanceTimersByTimeAsync(1300);
    expect(a.peers()?.map((p) => p.peer)).toEqual([b.id]);
    expect(c.peers()).toBeNull();
    hub.leave(b.id);
    await vi.advanceTimersByTimeAsync(500);
    expect(a.peers()).toEqual([]);
  });
});
