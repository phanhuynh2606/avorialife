import { describe, it, expect, vi, afterEach } from "vitest";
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
    ee.connected = false;
    return ee;
  });
  const origEmit = ee.emit.bind(ee);
  (ee as any).emit = (
    ev: string,
    payload?: unknown,
    cb?: (ack: any) => void,
  ) => {
    if (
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
