"use client";

import { useEffect, useState } from "react";
import {
  NotificationRoutes,
  type NotificationPreferencesInput,
  type NotificationPreferencesView,
} from "@avoria/contracts";
import { api, ApiError } from "../../lib/api";

const PREFERENCES_PATH = `${NotificationRoutes.BASE}/${NotificationRoutes.PREFERENCES}`;
const SUBSCRIPTION_PATH = `${NotificationRoutes.BASE}/${NotificationRoutes.SUBSCRIPTION}`;
const SETTINGS = {
  cropsReady: "Cây chín",
  buildDone: "Xây xong",
  eventStart: "Sự kiện",
  dogHungry: "Mực đói",
  quietHoursEnabled: "Giờ yên lặng 22:00–07:00",
} satisfies Record<keyof NotificationPreferencesInput, string>;

function getBrowserSubscription() {
  return navigator.serviceWorker
    .getRegistration("/play")
    .then((registration) => registration?.pushManager.getSubscription());
}

interface NotificationSettingsProps {
  tutorialFinished: boolean;
}

export function NotificationSettings({
  tutorialFinished,
}: NotificationSettingsProps) {
  const [settings, setSettings] = useState<NotificationPreferencesView>();
  const [subscription, setSubscription] = useState<PushSubscription | null>(
    null,
  );
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void api<NotificationPreferencesView>(PREFERENCES_PATH)
      .then((data) => {
        if (active) setSettings(data);
      })
      .catch(() => {
        if (active) setError("Chưa tải được cài đặt thông báo.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (
      !tutorialFinished ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    )
      return;
    let active = true;
    void getBrowserSubscription()
      .then((current) => {
        if (!active) return;
        setSubscription(current ?? null);
        setSupported(true);
      })
      .catch(() => {
        if (active) setError("Trình duyệt chưa sẵn sàng nhận Web Push.");
      });
    return () => {
      active = false;
    };
  }, [tutorialFinished]);

  async function change(
    key: keyof NotificationPreferencesInput,
    checked: boolean,
  ) {
    if (!settings) return;
    const { vapidPublicKey: _vapidPublicKey, ...prefs } = settings;
    setBusy(true);
    setError("");
    try {
      setSettings(
        await api<NotificationPreferencesView>(PREFERENCES_PATH, {
          method: "PUT",
          body: JSON.stringify({ ...prefs, [key]: checked }),
        }),
      );
    } catch (error) {
      setError(
        error instanceof ApiError
          ? error.message
          : "Chưa lưu được cài đặt thông báo.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function togglePush() {
    if (!tutorialFinished || !supported) return;
    setBusy(true);
    setError("");
    try {
      if (subscription) {
        await api(SUBSCRIPTION_PATH, {
          method: "DELETE",
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
        setSubscription(null);
        return;
      }
      if (!settings?.vapidPublicKey) return;
      if ((await Notification.requestPermission()) !== "granted") {
        setError("Trình duyệt chưa cấp quyền nhận thông báo.");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/play",
      });
      // scope /play không điều khiển trang khác và phải active trước khi tạo subscription.
      const ready = registration.active
        ? registration
        : await navigator.serviceWorker.ready;
      const current = await ready.pushManager.getSubscription();
      const next =
        current ??
        (await ready.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: settings.vapidPublicKey,
        }));
      try {
        await api(SUBSCRIPTION_PATH, {
          method: "POST",
          body: JSON.stringify({
            ...next.toJSON(),
            expirationTime: undefined,
            userAgent: navigator.userAgent,
          }),
        });
      } catch (error) {
        if (!current) await next.unsubscribe().catch(() => undefined);
        throw error;
      }
      setSubscription(next);
    } catch (error) {
      setError(
        error instanceof ApiError
          ? error.message
          : "Chưa đổi được trạng thái Web Push.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gpn-qlist">
      <fieldset disabled={busy || !settings}>
        <legend>Thông báo</legend>
        {!settings && !error && <div className="gpn-hint">Đang tải cài đặt…</div>}
        {settings &&
          Object.entries(SETTINGS).map(([name, label]) => {
            const key = name as keyof NotificationPreferencesInput;
            return (
              <label key={key} className="gpn-check-row">
                <input
                  type="checkbox"
                  checked={settings[key]}
                  onChange={(event) => void change(key, event.target.checked)}
                />
                <span>{label}</span>
              </label>
            );
          })}
      </fieldset>
      {tutorialFinished &&
        supported &&
        (settings?.vapidPublicKey || subscription) && (
          <button
            type="button"
            className="gpn-btn sm"
            disabled={busy}
            onClick={() => void togglePush()}
          >
            {subscription
              ? "Tắt Web Push trên trình duyệt này"
              : "Bật Web Push trên trình duyệt này"}
          </button>
        )}
      {error && (
        <div className="gpn-err" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
