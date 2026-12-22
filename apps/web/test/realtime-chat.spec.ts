import { describe, it, expect, vi, afterEach } from "vitest";
import { DRIVING_YARDS, drivingGroundZone } from "@avoria/game-config";
import { EventEmitter } from "node:events";
import { RealtimeEvents } from "@avoria/contracts";
import { CHAT_ACK_TIMEOUT_MS, createRealtimeClient } from "../src/lib/realtime";
import { changePassword, login, logout } from "../src/lib/api";

function makeFakeSocket() {
  const ee = new EventEmitter() as EventEmitter & {
    connected: boolean;
    connect: () => typeof ee;
    disconnect: () => typeof ee;
    removeAllListeners: () => void;
    emitted: { ev: string; payload: unknown; cb?: (ack: any) => void }[];
  };
  ee.connected = true;
  ee.emitted = [];
  ee.connect = vi.fn(() => {
    ee.connected = true;
    return ee;
  });
  ee.disconnect = vi.fn(() => {
    const wasConnected = ee.connected;
    ee.connected = false;
    if (wasConnected) ee.emit("disconnect");
    return ee;
  });
  const origEmit = ee.emit.bind(ee);
  (ee as any).emit = (
    ev: string,
    payload?: unknown,
    cb?: (ack: any) => void,
  ) => {
    if (
      ev === RealtimeEvents.MINIGAME_LOBBY ||
      ev === RealtimeEvents.CHAT_SEND ||
      ev === RealtimeEvents.ZONE_JOIN ||
      ev === RealtimeEvents.ZONE_LEAVE ||
      ev === RealtimeEvents.PLAYER_EMOTE
    ) {
      ee.emitted.push({ ev, payload, cb });
      return true;
    }
    return origEmit(ev, payload);
  };
  (ee as any).trigger = (ev: string, data: unknown) => origEmit(ev, data);
  return ee;
}

describe("Web realtime chat client (R7)", () => {
  it("updates the convoy marker only while the leader is visible", () => {
    const sock = makeFakeSocket();
    const rt = createRealtimeClient({
      onSnapshot: vi.fn(), onSpawn: vi.fn(), onMoved: vi.fn(), onDespawn: vi.fn(),
      onCorrection: vi.fn(), onReplaced: vi.fn(), onReconnecting: vi.fn(), onError: vi.fn(),
    }, () => sock as unknown as ReturnType<NonNullable<Parameters<typeof createRealtimeClient>[1]>>);
    sock.emit(RealtimeEvents.PLAYER_SPAWN, {playerId:"lead",x:1,y:1});
    sock.emit(RealtimeEvents.PLAYER_MOVED, [{id:"lead",x:2,y:3,riding:true}]);
    expect(rt.nearbyPlayer("lead")).toMatchObject({x:2,y:3,riding:true});
    sock.emit(RealtimeEvents.PLAYER_DESPAWN, {playerId:"lead"});
    expect(rt.nearbyPlayer("lead")).toBeUndefined();
  });
  it("xóa bàn hết hạn khi nối lại và tải số dư sau tất toán", () => {
    const sock = makeFakeSocket();
    const onMinigameState = vi.fn();
    const onMinigameBalance = vi.fn();
    const rt = createRealtimeClient({
      onSnapshot: vi.fn(), onSpawn: vi.fn(), onMoved: vi.fn(), onDespawn: vi.fn(),
      onCorrection: vi.fn(), onReplaced: vi.fn(), onReconnecting: vi.fn(), onError: vi.fn(),
      onMinigameState, onMinigameBalance,
    }, () => sock as unknown as ReturnType<NonNullable<Parameters<typeof createRealtimeClient>[1]>>);
    sock.emit(RealtimeEvents.MINIGAME_STATE, { venue: "cong_vien" });
    rt.joinZone();
    sock.emit(RealtimeEvents.ZONE_SNAPSHOT, { zoneId: "city", players: [] });
    sock.emitted.find((e) => e.ev === RealtimeEvents.MINIGAME_LOBBY)?.cb?.({ ok: true, myTableId: null });
    expect(onMinigameState).toHaveBeenLastCalledWith(null);
    sock.emit(RealtimeEvents.MINIGAME_BALANCE);
    expect(onMinigameBalance).toHaveBeenCalledOnce();
    rt.dispose();
  });

  it("reuses the exam resume key on reload and clears it on exit", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: storage.get.bind(storage), setItem: storage.set.bind(storage), removeItem: storage.delete.bind(storage),
    });
    const join = () => {
      const sock = makeFakeSocket();
      const rt = createRealtimeClient({
        onSnapshot: vi.fn(), onSpawn: vi.fn(), onMoved: vi.fn(), onDespawn: vi.fn(),
        onCorrection: vi.fn(), onReplaced: vi.fn(), onReconnecting: vi.fn(), onError: vi.fn(),
      }, () => sock as unknown as ReturnType<NonNullable<Parameters<typeof createRealtimeClient>[1]>>);
      rt.joinZone();
      return { sock, rt, payload: sock.emitted[0]!.payload };
    };
    try {
      const previous = join();
      previous.sock.emit(RealtimeEvents.ZONE_SNAPSHOT, { zoneId: drivingGroundZone("p", DRIVING_YARDS.B.code), players: [] });
      previous.rt.dispose();
      const restored = join();
      expect(restored.payload).toEqual(previous.payload);
      restored.sock.emit(RealtimeEvents.ZONE_SNAPSHOT, { zoneId: "city", players: [] });
      expect(storage.size).toBe(0);
      restored.rt.dispose();
    } finally { vi.unstubAllGlobals(); }
  });

  it("keeps nearby state across compact moves and drops it on despawn", () => {
    const sock = makeFakeSocket();
    const onMoved = vi.fn();
    const rt = createRealtimeClient({
      onSnapshot: vi.fn(), onSpawn: vi.fn(), onMoved, onDespawn: vi.fn(),
      onCorrection: vi.fn(), onReplaced: vi.fn(), onReconnecting: vi.fn(), onError: vi.fn(),
    }, () => sock as unknown as ReturnType<NonNullable<Parameters<typeof createRealtimeClient>[1]>>);
    rt.joinZone();
    const player = { playerId: "p", username: "An", x: 1, y: 1 };
    const move = { id: "p", x: 1.2, y: 1, yaw: 192, riding: false, t: 1 };
    sock.emit(RealtimeEvents.ZONE_SNAPSHOT, { zoneId: "city", self: { x: 0, y: 0 }, players: [player] });
    sock.emit(RealtimeEvents.PLAYER_MOVED, move);
    expect(onMoved).toHaveBeenCalledWith(expect.objectContaining({ username: "An", x: 1.2, npcRideYaw: -Math.PI / 2 }));
    sock.emit(RealtimeEvents.PLAYER_STATE, { ...player, vehicle: "bicycle", riding: true });
    sock.emit(RealtimeEvents.PLAYER_MOVED, [{ ...move, riding: true }]);
    expect(onMoved).toHaveBeenLastCalledWith(expect.objectContaining({ vehicle: "bicycle", vehicleYaw: -Math.PI / 2, npcRideYaw: undefined }));
    sock.emit(RealtimeEvents.PLAYER_DESPAWN, { playerId: "p" });
    sock.emit(RealtimeEvents.PLAYER_MOVED, move);
    expect(onMoved).toHaveBeenCalledTimes(2);
    rt.dispose();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("timeout ack sau 5 giây trả ACK_TIMEOUT và KHÔNG tự resend", async () => {
    vi.useFakeTimers();
    const sock = makeFakeSocket();
    const rt = createRealtimeClient(
      {
        onSnapshot: vi.fn(),
        onSpawn: vi.fn(),
        onMoved: vi.fn(),
        onDespawn: vi.fn(),
        onCorrection: vi.fn(),
        onReplaced: vi.fn(),
        onReconnecting: vi.fn(),
        onError: vi.fn(),
      },
      () => sock as any,
    );

    const promise = rt.sendChat("xin chào");
    expect(
      sock.emitted.filter((e) => e.ev === RealtimeEvents.CHAT_SEND),
    ).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(CHAT_ACK_TIMEOUT_MS + 10);
    const res = await promise;
    expect(res).toMatchObject({ ok: false, code: "ACK_TIMEOUT" });
    // Tuyệt đối không tự gửi lại
    expect(
      sock.emitted.filter((e) => e.ev === RealtimeEvents.CHAT_SEND),
    ).toHaveLength(1);
    rt.dispose();
  });

  it("chờ access token mới khi máy hiện tại vừa đổi mật khẩu", async () => {
    let respondToChange!: (response: Response) => void;
    const changeResponse = new Promise<Response>((resolve) => {
      respondToChange = resolve;
    });
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: { accessToken: "old-access" } }))
      .mockReturnValueOnce(changeResponse)
      .mockResolvedValueOnce(Response.json({ data: {} }));
    vi.stubGlobal("fetch", fetch);
    const sock = makeFakeSocket();
    const onReplaced = vi.fn();
    const onAuth = vi.fn();
    const rt = createRealtimeClient(
      {
        onSnapshot: vi.fn(),
        onSpawn: vi.fn(),
        onMoved: vi.fn(),
        onDespawn: vi.fn(),
        onCorrection: vi.fn(),
        onReplaced,
        onReconnecting: vi.fn(),
        onError: vi.fn(),
      },
      (_url, opts) => {
        const { auth } = opts as { auth: (cb: typeof onAuth) => void };
        sock.connect = vi.fn(() => { auth(onAuth); return sock; });
        return sock as unknown as ReturnType<NonNullable<Parameters<typeof createRealtimeClient>[1]>>;
      },
    );
    try {
      await login("test@example.com", "old-password");
      sock.connected = false;
      rt.joinZone();
      expect(onAuth).toHaveBeenLastCalledWith({ token: "old-access" });
      const changed = changePassword({
        currentPassword: "old-password",
        newPassword: "new-password",
      });
      sock.emit(RealtimeEvents.COMMAND_ERROR, { code: "SESSION_REPLACED", error: "Phiên đã thay đổi" });
      respondToChange(Response.json({ data: { accessToken: "new-access" } }));
      await changed;
      await vi.waitFor(() => expect(onAuth).toHaveBeenLastCalledWith({ token: "new-access" }));
      expect(onReplaced).not.toHaveBeenCalled();
    } finally {
      rt.dispose();
      await logout();
      vi.unstubAllGlobals();
    }
  });

  it("nhận ack thành công, không nhân đôi listener khi reconnect", async () => {
    const sock = makeFakeSocket();
    const onChat = vi.fn();
    const rt = createRealtimeClient(
      {
        onSnapshot: vi.fn(),
        onSpawn: vi.fn(),
        onMoved: vi.fn(),
        onDespawn: vi.fn(),
        onCorrection: vi.fn(),
        onChatMessage: onChat,
        onReplaced: vi.fn(),
        onReconnecting: vi.fn(),
        onError: vi.fn(),
      },
      () => sock as any,
    );

    const p = rt.sendChat("hello");
    const call = sock.emitted.find((e) => e.ev === RealtimeEvents.CHAT_SEND)!;
    call.cb!({ ok: true, id: "log_1", message: "hello", timestamp: 123 });
    expect(await p).toEqual({
      ok: true,
      id: "log_1",
      message: "hello",
      timestamp: 123,
    });

    // Giả lập reconnect nhiều lần -> listener chat:message vẫn chỉ 1
    (sock as any).trigger("connect");
    (sock as any).trigger("connect");
    (sock as any).trigger(RealtimeEvents.CHAT_MESSAGE, {
      id: "log_1",
      senderId: "p1",
      senderName: "p1",
      message: "<script>",
      timestamp: 123,
    });
    expect(onChat).toHaveBeenCalledTimes(1);
    rt.dispose();
  });
});

describe("Khôi phục realtime khi mở lại /play", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(["resume", "visibilitychange", "pageshow"])(
    "%s kiểm tra ack, nối lại socket chết một lần và chờ snapshot",
    async (event) => {
      vi.useFakeTimers();
      const browser = Object.assign(new EventTarget(), { navigator: { onLine: true } });
      const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
      vi.stubGlobal("window", browser);
      vi.stubGlobal("document", page);

      const sock = makeFakeSocket();
      let alive = false;
      const ping = vi.fn();
      const timeout = (ms: number) => ({
        emit(ev: string, ack: (error: Error | null) => void) {
          ping(ev);
          if (alive) ack(null);
          else setTimeout(() => ack(new Error("ack timeout")), ms);
        },
      });
      const onSnapshot = vi.fn();
      const onReconnecting = vi.fn();
      const rt = createRealtimeClient({
        onSnapshot, onReconnecting,
        onSpawn: vi.fn(), onMoved: vi.fn(), onDespawn: vi.fn(),
        onCorrection: vi.fn(), onReplaced: vi.fn(), onError: vi.fn(),
      }, () => Object.assign(sock, { timeout }) as unknown as ReturnType<
        NonNullable<Parameters<typeof createRealtimeClient>[1]>
      >);
      try {
        rt.joinZone();
        const snapshot = { zoneId: "in:showroom_oto", self: { x: 2, y: 3 }, players: [] };
        sock.emit(RealtimeEvents.ZONE_SNAPSHOT, snapshot);
        onReconnecting.mockClear();
        browser.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
        page.visibilityState = "hidden";
        page.dispatchEvent(new Event("visibilitychange"));
        expect(ping).not.toHaveBeenCalled();
        page.visibilityState = "visible";

        const target = event === "pageshow" ? browser : page;
        const signal = Object.assign(new Event(event), { persisted: true });
        await vi.advanceTimersByTimeAsync(5 * 60_000);
        target.dispatchEvent(signal);
        target.dispatchEvent(signal);
        expect(ping).toHaveBeenCalledExactlyOnceWith(RealtimeEvents.SESSION_PING);
        // Đang chờ ack: chưa coi là rớt mạng, banner không được nhấp nháy
        await vi.advanceTimersByTimeAsync(1_199);
        expect(sock.disconnect).not.toHaveBeenCalled();
        expect(onReconnecting).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(sock.disconnect).toHaveBeenCalledTimes(1);
        expect(sock.connect).toHaveBeenCalledTimes(1);
        expect(onReconnecting.mock.calls).toEqual([[true]]);
        sock.emit("connect");
        expect(onReconnecting.mock.calls).toEqual([[true]]);
        const joins = sock.emitted.filter((packet) => packet.ev === RealtimeEvents.ZONE_JOIN);
        expect(joins).toHaveLength(2);
        expect(joins[1]?.payload).toEqual(joins[0]?.payload);
        sock.emit(RealtimeEvents.ZONE_SNAPSHOT, snapshot);
        expect(onSnapshot.mock.calls).toEqual([[snapshot], [snapshot]]);
        expect(onReconnecting).toHaveBeenLastCalledWith(false);
        expect(sock.listenerCount(RealtimeEvents.ZONE_SNAPSHOT)).toBe(1);

        browser.navigator.onLine = false;
        browser.dispatchEvent(new Event("offline"));
        target.dispatchEvent(signal);
        await vi.advanceTimersByTimeAsync(30_000);
        expect(sock.connect).toHaveBeenCalledTimes(1);
        browser.navigator.onLine = true;
        browser.dispatchEvent(new Event("online"));
        expect(sock.connect).toHaveBeenCalledTimes(2);

        alive = true;
        browser.dispatchEvent(new Event("online"));
        expect(ping).toHaveBeenCalledTimes(2);
        expect(sock.disconnect).toHaveBeenCalledTimes(2);
      } finally {
        rt.dispose();
      }
      page.dispatchEvent(new Event("resume"));
      browser.dispatchEvent(new Event("online"));
      expect(ping).toHaveBeenCalledTimes(2);
      expect(sock.connect).toHaveBeenCalledTimes(2);
    },
  );

  it.each(["resume", "visibilitychange", "pageshow"])(
    "%s giữ nguyên socket khi ping còn ack, không hiện banner",
    async (event) => {
      vi.useFakeTimers();
      const browser = Object.assign(new EventTarget(), { navigator: { onLine: true } });
      const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
      vi.stubGlobal("window", browser);
      vi.stubGlobal("document", page);

      let ack!: (error: Error | null) => void;
      const ping = vi.fn((_ev: string, cb: typeof ack) => { ack = cb; });
      const sock = Object.assign(makeFakeSocket(), {
        timeout: () => ({ emit: ping }),
      });
      const onSnapshot = vi.fn();
      const onReconnecting = vi.fn();
      const rt = createRealtimeClient({
        onSnapshot, onReconnecting,
        onSpawn: vi.fn(), onMoved: vi.fn(), onDespawn: vi.fn(),
        onCorrection: vi.fn(), onReplaced: vi.fn(), onError: vi.fn(),
      }, () => sock as unknown as ReturnType<NonNullable<Parameters<typeof createRealtimeClient>[1]>>);
      try {
        rt.joinZone();
        sock.emit(RealtimeEvents.ZONE_SNAPSHOT, { zoneId: "in:showroom_oto", self: { x: 2, y: 3 }, players: [] });

        const target = event === "pageshow" ? browser : page;
        const signal = Object.assign(new Event(event), { persisted: true });
        target.dispatchEvent(signal);
        target.dispatchEvent(signal);
        // Đang chờ ack thì tín hiệu kế tiếp không gửi thêm ping
        expect(ping).toHaveBeenCalledTimes(1);
        ack(null);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(sock.disconnect).not.toHaveBeenCalled();
        expect(sock.connect).not.toHaveBeenCalled();
        expect(onReconnecting).not.toHaveBeenCalledWith(true);
        expect(sock.emitted.filter((packet) => packet.ev === RealtimeEvents.ZONE_JOIN)).toHaveLength(1);
        expect(onSnapshot).toHaveBeenCalledTimes(1);
      } finally {
        rt.dispose();
      }
    },
  );
});
