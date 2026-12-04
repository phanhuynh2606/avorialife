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
  feed: (NotificationFeed & { stale?: true }) | null | undefined;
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

  async function retryFeed() {
    setBusy(true);
    try {
      await onRead();
    } catch {
      setError("Không tải được thông báo cá nhân.");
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
      <div className="gpn-qlist">
        {(feed === undefined || announcements === undefined) && (
          <div className="gpn-empty">Đang tải thông báo…</div>
        )}
        {(feed === null || feed?.stale) && (
          <div className="gpn-err" role="alert">
            Không tải được thông báo cá nhân.{" "}
            <button type="button" className="gpn-btn sm" disabled={busy} onClick={() => void retryFeed()}>
              Thử lại
            </button>
          </div>
        )}
        {feed?.items.length === 0 && !feed.stale && announcements?.length === 0 && (
          <div className="gpn-empty">Chưa có thông báo.</div>
        )}
        {announcements === null && (
          <div className="gpn-err" role="alert">
            Không tải được thông báo chung.
          </div>
        )}
        {latest && !!feed?.unreadCount && (
          <button
            type="button"
            className="gpn-btn sm"
            disabled={busy}
            onClick={() => void markRead({ through: latest.sentAt })}
          >
            Đánh dấu tất cả thông báo cá nhân đã đọc
          </button>
        )}
        <ul className="gpn-list-clean">
          {announcements?.map(({ id, title, body }) => (
            <li key={`announcement-${id}`} className="gpn-notif-card ann">
              <h3>{title}</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{body}</p>
            </li>
          ))}
          {feed?.items.map((item) => (
            <li
              key={item.id}
              className={`gpn-notif-card${item.readAt ? "" : " unread"}`}
            >
              <h3>{item.title}</h3>
              <p>{item.body}</p>
              {!item.readAt && (
                <div>
                  <button
                    type="button"
                    className="gpn-btn sm alt"
                    disabled={busy}
                    onClick={() => void markRead({ ids: [item.id] })}
                  >
                    Đánh dấu đã đọc
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {error && (
          <div className="gpn-err" role="alert">
            {error}
          </div>
        )}
      </div>
    </GamePanel>
  );
}
