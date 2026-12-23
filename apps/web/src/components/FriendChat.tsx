"use client";

import type { DirectMessage } from "@avoria/contracts";
import { CHAT_CONFIG } from "@avoria/game-config";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import type { FriendPlayer } from "./FriendsPanel";
import styles from "./FriendsPanel.module.css";

const POLL_MS = 4000;
const time = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

/** Hội thoại riêng với một người bạn. */
export function FriendChat({ friend, onBack, onToast }: { friend: FriendPlayer; onBack(): void; onToast?(text: string): void }) {
  const url = `v1/friends/${friend.id}/messages`;
  const [messages, setMessages] = useState<DirectMessage[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reporting, setReporting] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const last = messages?.at(-1)?.id;

  const load = useCallback(() => api<DirectMessage[]>(url).then(setMessages), [url]);

  // shortcut: hỏi lại máy chủ mỗi 4 giây khi đang mở, chuyển sang socket khi lượng người chơi lớn.
  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return;
      load().then(() => setError(""), (e) => setError(e instanceof ApiError ? e.message : "Không tải được tin nhắn."));
    };
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  // Có ngoặc nhọn: trình duyệt mới trả Promise từ scrollIntoView, React sẽ tưởng đó là hàm dọn dẹp và làm hỏng màn hình.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [last]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError("");
    try {
      await api(url, { method: "POST", body: JSON.stringify({ message }) });
      setText("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không gửi được tin nhắn.");
    } finally {
      setBusy(false);
    }
  }

  /** Bấm hai lần mới gửi báo cáo, tránh báo nhầm bạn. */
  async function report(id: string) {
    if (reporting !== id) return setReporting(id);
    setReporting(null);
    try {
      await api("v1/chat/reports", {
        method: "POST",
        body: JSON.stringify({ targetId: friend.id, chatLogId: id, reason: "Quấy rối trong tin nhắn riêng" }),
      });
      onToast?.("✓ Đã gửi báo cáo tới quản trị viên");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không gửi được báo cáo.");
    }
  }

  return (
    <section className={styles.chat} aria-label={`Trò chuyện với ${friend.displayName}`}>
      <header>
        <button type="button" className="gpn-btn sm alt" onClick={onBack}>‹ Danh sách</button>
        <strong>{friend.displayName}</strong>
      </header>
      <div className={styles.log} role="log" aria-live="polite">
        {!messages && !error && <p>Đang tải tin nhắn…</p>}
        {messages?.length === 0 && <p>Chưa có tin nào. Gửi lời chào nhé!</p>}
        {messages?.map((m) => (
          <div key={m.id} className={styles.bubble} data-mine={m.senderId !== friend.id || undefined}>
            <span>{m.message}</span>
            <small className="num">
              {time.format(new Date(m.createdAt))}
              {m.senderId === friend.id && (
                <button type="button" onClick={() => void report(m.id)}>{reporting === m.id ? "Chắc chắn báo cáo?" : "Báo cáo"}</button>
              )}
            </small>
          </div>
        ))}
        <div ref={end} />
      </div>
      {error && <div className="gpn-err" role="alert">{error}</div>}
      <form onSubmit={send}>
        <input type="text" value={text} maxLength={CHAT_CONFIG.maxLength} onChange={(e) => setText(e.target.value)}
          placeholder={`Nhắn cho ${friend.displayName}…`} aria-label="Nội dung tin nhắn" enterKeyHint="send" autoComplete="off" />
        <button type="submit" className="gpn-btn" disabled={busy || !text.trim()}>{busy ? "Đang gửi…" : "Gửi"}</button>
      </form>
    </section>
  );
}
