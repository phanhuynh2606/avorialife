"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ApiRoutes,
  RealtimeEvents as E,
  SUPPORT_ROUTES,
  type TableInvitation,
  type VoicePeer,
} from "@avoria/contracts";
import { MINIGAME_VENUES, POIS, SOCIAL_AUDIO } from "@avoria/game-config";
import type { Socket } from "socket.io-client";
import { api, idempotentApi } from "../../lib/api";
import { listen } from "../../lib/voice";
import type { FriendsData } from "../FriendsPanel";
import css from "./VoiceDock.module.css";

export const InviteContext = createContext<(() => void) | null>(null);
export function InviteButton() {
  const open = useContext(InviteContext);
  return (
    open && (
      <button className="gpn-btn sm alt" type="button" onClick={open}>
        Mời bạn chơi
      </button>
    )
  );
}
const venueName = (code: string) =>
  POIS.find((p) => p.code === code)?.name ?? code;
type Props = {
  tableHost: HTMLDivElement | null;
  socket: Socket;
  channel: string | null;
  toast: (msg: string) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  navigate: (code: string) => void;
};
export function VoiceDock({
  tableHost,
  socket,
  channel,
  toast,
  open,
  setOpen,
  navigate,
}: Props) {
  const [invite, setInvite] = useState<TableInvitation | null>(null);
  const [friends, setFriends] = useState<FriendsData | null>(null);
  const table = channel && channel !== "street";
  useEffect(() => {
    function incoming(i: TableInvitation) {
      setInvite(i);
    }
    socket.on(E.TABLE_INVITE, incoming);
    return () => {
      socket.off(E.TABLE_INVITE, incoming);
    };
  }, [socket]);
  useEffect(() => {
    if (!invite) return;
    const timer = setTimeout(
      () => {
        setInvite(null);
        toast("Lời mời đã hết hạn");
      },
      Math.max(0, invite.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [invite, toast]);
  useEffect(() => {
    if (!open || !table) return;
    setFriends(null);
    let live = true;
    api<FriendsData>("v1/friends")
      .then((d) => {
        if (live) setFriends(d);
      })
      .catch(() => {
        if (live) toast("Không tải được bạn bè");
      });
    return () => {
      live = false;
    };
  }, [open, table, toast]);
  function reply(accept: boolean) {
    socket.emit(E.TABLE_REPLY, invite?.id, accept, (error: string) => {
      if (error) toast(error);
      if (!error || !accept) setInvite(null);
    });
  }
  return (
    <aside className={css.dock} aria-label="Trò chuyện và mời bạn">
      {invite && (
        <section>
          <strong>
            @{invite.name} mời chơi {invite.game} · {venueName(invite.venue)}
          </strong>
          <button onClick={() => reply(true)}>Tham gia</button>
          <button onClick={() => navigate(invite.venue)}>Chỉ đường</button>
          <button onClick={() => reply(false)}>Từ chối</button>
        </section>
      )}
      {open && (
        <section>
          <strong>
            {table
              ? "Mời bạn đang trực tuyến"
              : "Chọn điểm đến để tạo hoặc vào bàn, sau đó mời bạn"}
          </strong>
          {!table
            ? MINIGAME_VENUES.map((code) => (
                <button
                  key={code}
                  onClick={() => {
                    setOpen(false);
                    navigate(code);
                  }}
                >
                  {venueName(code)}
                </button>
              ))
            : friends?.friends.length === 0
              ? "Chưa có bạn bè"
              : friends?.friends.map((f) => (
                  <button
                    key={f.id}
                    onClick={() =>
                      socket.emit(E.TABLE_INVITE, f.id, (msg: string) => {
                        toast(msg);
                        setOpen(false);
                      })
                    }
                  >
                    {f.displayName} (@{f.username})
                  </button>
                ))}
          <button onClick={() => setOpen(false)}>Đóng</button>
        </section>
      )}
      {channel && (
        <Controls
          host={table ? tableHost : null}
          key={channel + socket.id}
          channel={channel}
          socket={socket}
          toast={toast}
        />
      )}
    </aside>
  );
}

function Controls({
  host,
  channel,
  socket,
  toast,
}: {
  channel: string;
  socket: Socket;
  toast: Props["toast"];
  host: Props["tableHost"];
}) {
  const session = useRef<ReturnType<typeof listen> | null>(null);
  const [peers, show] = useState<VoicePeer[]>([]);
  const [speakers, speaking] = useState<string[]>([]);
  const [muted, mute] = useState<string[]>([]);
  const [on, setOn] = useState(false),
    [talk, talking] = useState(false);
  function exit() {
    session.current?.close();
    session.current = null;
    setOn(false);
    show([]);
    mute([]);
  }
  useEffect(
    () => () => {
      session.current?.close();
      session.current = null;
    },
    [],
  );
  function start() {
    if (!socket.connected || !window.RTCPeerConnection || !window.AudioContext)
      return toast("Thiết bị chưa hỗ trợ hoặc mất kết nối");
    session.current = listen(
      socket,
      channel,
      show,
      speaking,
      talking,
      exit,
      toast,
    );
    setOn(true);
  }
  async function action(p: VoicePeer, block: boolean) {
    try {
      if (block) {
        if (!window.confirm("Chặn @" + p.username + "?")) return;
        await api(ApiRoutes.SOCIAL.BLOCKS, {
          method: "POST",
          body: JSON.stringify({ username: p.username }),
        });
        exit();
        toast("Đã chặn, hãy bật nghe lại");
      } else {
        const reason = window.prompt(
          "Báo cáo @" +
            p.username +
            " với hỗ trợ. Mô tả sự việc, không gửi thông tin riêng tư.",
        );
        if (!reason?.trim()) return;
        await idempotentApi(SUPPORT_ROUTES.BASE, {
          method: "POST",
          body: JSON.stringify({
            category: "other",
            title: "Báo cáo mic @" + p.username,
            body: "Người chơi " + p.peer + " · " + reason,
          }),
        });
        toast("Đã gửi báo cáo");
      }
    } catch {
      toast("Không thực hiện được. Hãy thử lại.");
    }
  }
  const stop = () => session.current?.stop();
  const controls = (
    <section className={channel === "street" && !on ? css.idleStreet : undefined}>
      <button aria-pressed={on} onClick={on ? exit : start}>
        {on ? "Tắt nghe" : "Bật nghe"} · {channel === "street" ? "Phố" : "Bàn"}
      </button>
      {on && (
        <>
          <button
            className={css.hold}
            aria-pressed={talk}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.isPrimary && e.button === 0) {
                e.currentTarget.setPointerCapture(e.pointerId);
                void session.current?.start();
              }
            }}
            onLostPointerCapture={stop}
            onPointerCancel={stop}
            onPointerUp={stop}
            onKeyDown={(e) => {
              if (!e.repeat && (e.key === " " || e.key === "Enter"))
                void session.current?.start();
            }}
            onKeyUp={stop}
            onBlur={stop}
          >
            {talk ? "Đang nói" : "Giữ để nói"} · {SOCIAL_AUDIO.holdSeconds}s
          </button>
          <details>
            <summary>
              Người nghe ({peers.length}){" "}
              {peers
                .filter((p) => speakers.includes(p.peer))
                .map((p) => "@" + p.username)
                .join(", ")}
            </summary>
            {peers.map((p) => (
              <div key={p.link}>
                @{p.username}
                <button
                  onClick={() => {
                    const next = !muted.includes(p.peer);
                    session.current?.mute(p.peer, next);
                    mute(
                      next
                        ? [...muted, p.peer]
                        : muted.filter((id) => id !== p.peer),
                    );
                  }}
                >
                  {muted.includes(p.peer) ? "Bật tiếng" : "Tắt tiếng"}
                </button>
                <button onClick={() => void action(p, true)}>Chặn</button>
                <button onClick={() => void action(p, false)}>Báo cáo</button>
              </div>
            ))}
          </details>
        </>
      )}
    </section>
  );
  return host ? createPortal(<div className={`${css.dock} ${css.inline}`}>{controls}</div>, host) : controls;
}
