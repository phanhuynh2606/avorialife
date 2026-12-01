"use client";

import { useEffect, useState } from "react";
import {
  NotificationRoutes,
  OPS_STATUS,
  OpsStatusSchema,
  type NotificationFeed,
  type NotificationsReadInput,
  type OpsStatus,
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
  const [announcements, setAnnouncements] = useState<
    OpsStatus["announcements"] | null
  >();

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

  useEffect(() => {
    const controller = new AbortController();
    api(OPS_STATUS, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setAnnouncements(OpsStatusSchema.parse(result).announcements);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setAnnouncements(null);
      });
    return () => controller.abort();
  }, []);

  const latest = feed?.items[0];
  return (
    <GamePanel title="Thông báo" icon="🔔" onClose={onClose} size="sm">
      {(!feed || announcements === undefined) && <p>Đang tải thông báo…</p>}
      {feed?.items.length === 0 && announcements?.length === 0 && (
        <p>Chưa có thông báo.</p>
      )}
      {announcements === null && (
        <p role="alert">Không tải được thông báo chung.</p>
      )}
      {latest && !!feed?.unreadCount && (
        <button
          type="button"
          className="gpn-btn"
          disabled={busy}
          onClick={() => void markRead({ through: latest.sentAt })}
        >
          Đánh dấu tất cả thông báo cá nhân đã đọc
        </button>
      )}
      <ul>
        {announcements?.map(({ id, title, body }) => (
          <li key={`announcement-${id}`}>
            <h3>{title}</h3>
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {body}
            </p>
          </li>
        ))}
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
