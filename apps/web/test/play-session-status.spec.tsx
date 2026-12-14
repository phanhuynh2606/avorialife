// @vitest-environment happy-dom
import { RealtimeEvents } from "@avoria/contracts";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi, type Mock } from "vitest";
import { PlaySessionStatus } from "../src/components/play/PlaySessionStatus";
import { createRealtimeClient } from "../src/lib/realtime";

const BANNER = "Đang kết nối lại máy chủ…";
const RESUME_ACK_TIMEOUT_MS = 1_200;

interface SleepingSocket {
  connected: boolean;
  listeners: Map<string, (payload?: unknown) => void>;
  joins: unknown[];
  connect: Mock<() => void>;
  disconnect: Mock<() => SleepingSocket>;
  on: (ev: string, fn: (payload?: unknown) => void) => void;
  timeout: () => { emit: (ev: string, ack: (error: Error) => void) => void };
  emit: (ev: string, payload: unknown) => void;
  removeAllListeners: () => void;
}

// Socket giả tối thiểu cho banner: ping không bao giờ được ack = đường truyền chết khi máy ngủ
function makeSleepingSocket(): SleepingSocket {
  const sock: SleepingSocket = {
    connected: false,
    listeners: new Map(),
    joins: [],
    connect: vi.fn(() => {
      sock.connected = true;
    }),
    disconnect: vi.fn(() => {
      sock.connected = false;
      sock.listeners.get("disconnect")?.();
      return sock;
    }),
    on: (ev, fn) => {
      sock.listeners.set(ev, fn);
    },
    timeout: () => ({
      emit: (ev, ack) => {
        if (ev === RealtimeEvents.SESSION_PING)
          setTimeout(
            () => ack(new Error("ack timeout")),
            RESUME_ACK_TIMEOUT_MS,
          );
      },
    }),
    emit: (ev, payload) => {
      if (ev === RealtimeEvents.ZONE_JOIN) sock.joins.push(payload);
    },
    removeAllListeners: () => sock.listeners.clear(),
  };
  return sock;
}

const SNAPSHOT = {
  zoneId: "in:showroom_oto",
  self: { x: 2, y: 3 },
  players: [],
};

async function renderBanner(sock: SleepingSocket) {
  function Harness() {
    const [reconnecting, setReconnecting] = useState(false);
    useEffect(() => {
      const rt = createRealtimeClient(
        {
          onReconnecting: setReconnecting,
          onSnapshot: vi.fn(),
          onSpawn: vi.fn(),
          onMoved: vi.fn(),
          onDespawn: vi.fn(),
          onCorrection: vi.fn(),
          onReplaced: vi.fn(),
          onError: vi.fn(),
        },
        () =>
          sock as unknown as ReturnType<
            NonNullable<Parameters<typeof createRealtimeClient>[1]>
          >,
      );
      rt.joinZone();
      return () => rt.dispose();
    }, [sock]);
    return (
      <PlaySessionStatus
        reconnecting={reconnecting}
        guest={false}
        onLogin={() => {}}
      />
    );
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<Harness />));
  return {
    banner: () => host.querySelector("[role=status]"),
    async fromServer(...events: string[]) {
      await act(async () => {
        for (const ev of events) sock.listeners.get(ev)?.(SNAPSHOT);
      });
    },
    async inPage(run: () => void) {
      await act(async () => {
        run();
      });
    },
    async advance(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    },
    close: () => act(async () => root.unmount()),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("banner nổi khi mất kết nối, không nhấp nháy khi ping còn chờ và tắt khi có snapshot", async () => {
  vi.useFakeTimers();
  let online = true;
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    get: () => online,
  });
  const sock = makeSleepingSocket();
  const view = await renderBanner(sock);
  // Các tín hiệu khi quay lại tab / khôi phục từ bfcache, gửi liền nhau
  const signals = () =>
    view.inPage(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(
        Object.assign(new Event("pageshow"), { persisted: true }),
      );
      document.dispatchEvent(new Event("resume"));
    });
  try {
    await view.fromServer("connect", RealtimeEvents.ZONE_SNAPSHOT);
    expect(view.banner()).toBeNull();

    // Máy vừa thức: socket vẫn báo connected nhưng đường truyền đã chết
    await signals();
    await view.advance(RESUME_ACK_TIMEOUT_MS - 1);
    expect(view.banner()).toBeNull();
    await view.advance(1);
    expect(view.banner()?.textContent).toContain(BANNER);
    expect(sock.disconnect).toHaveBeenCalledTimes(1);
    expect(sock.connect).toHaveBeenCalledTimes(2);

    await view.fromServer("connect");
    expect(sock.joins).toHaveLength(2);
    expect(sock.joins[1]).toEqual(sock.joins[0]);
    expect(view.banner()).not.toBeNull();
    await view.fromServer(RealtimeEvents.ZONE_SNAPSHOT);
    expect(view.banner()).toBeNull();

    // Mất mạng hẳn 30 giây: banner giữ, không thử nối; có mạng lại mới nối rồi chờ snapshot
    online = false;
    await view.inPage(() => window.dispatchEvent(new Event("offline")));
    expect(view.banner()?.textContent).toContain(BANNER);
    await signals();
    await view.advance(30_000);
    expect(sock.connect).toHaveBeenCalledTimes(2);
    expect(view.banner()).not.toBeNull();

    online = true;
    await view.inPage(() => window.dispatchEvent(new Event("online")));
    expect(sock.connect).toHaveBeenCalledTimes(3);
    expect(view.banner()).not.toBeNull();
    await view.fromServer("connect", RealtimeEvents.ZONE_SNAPSHOT);
    expect(view.banner()).toBeNull();
    expect(sock.disconnect).toHaveBeenCalledTimes(2);
  } finally {
    await view.close();
  }
});

it("rời trang thì gỡ listener, tín hiệu sau đó không chạm socket", async () => {
  vi.useFakeTimers();
  const sock = makeSleepingSocket();
  const view = await renderBanner(sock);
  await view.fromServer("connect", RealtimeEvents.ZONE_SNAPSHOT);
  await view.close();
  sock.listeners.get("disconnect")?.();
  await view.inPage(() => {
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(
      Object.assign(new Event("pageshow"), { persisted: true }),
    );
    document.dispatchEvent(new Event("resume"));
  });
  await view.advance(30_000);
  expect(sock.connect).toHaveBeenCalledTimes(1);
  expect(sock.disconnect).toHaveBeenCalledTimes(1);
});
