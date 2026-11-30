"use client";

import { useState } from "react";
import {
  NotificationRoutes,
  type NotificationFeed,
  type NotificationsReadInput,
} from "@avoria/contracts";
import { api, ApiError } from "../../lib/api";
import { GamePanel } from "../ui";

interface NotificationFeedPanelProps {
  feed: NotificationFeed | null;
  onClose(): void;
  onRead(): Promise<void>;
}

export function NotificationFeedPanel({
  feed,
  onClose,
  onRead,
}: NotificationFeedPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function markRead(input: NotificationsReadInput) {
    setBusy(true);
    setError("");
    try {
      await api(`${NotificationRoutes.BASE}/${NotificationRoutes.READ}`, {
        method: "POST",
        body: JSON.stringify(input),
      });
      await onRead();
    } catch (error) {
      setError(
        error instanceof ApiError
          ? error.message
          : "Chưa đánh dấu đã đọc được.",
      );
    } finally {
      setBusy(false);
    }
  }

  const latest = feed?.items[0];
  return (
    <GamePanel title="Thông báo" icon="🔔" onClose={onClose} size="sm">
      {!feed && <p>Đang tải thông báo…</p>}
      {feed?.items.length === 0 && <p>Chưa có thông báo.</p>}
      {latest && !!feed?.unreadCount && (
        <button
          type="button"
          className="gpn-btn"
          disabled={busy}
          onClick={() => void markRead({ through: latest.sentAt })}
        >
          Đánh dấu tất cả đã đọc
        </button>
      )}
      <ul>
        {feed?.items.map((item) => (
          <li key={item.id}>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
            {!item.readAt && (
              <button
                type="button"
                className="gpn-btn"
                disabled={busy}
                onClick={() => void markRead({ ids: [item.id] })}
              >
                Đánh dấu đã đọc
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
    </GamePanel>
  );
}
