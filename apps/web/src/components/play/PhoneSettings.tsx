"use client";

import { ApiRoutes, PROFILE_VISIBILITY, type ProfilePrivacy, type ProfileVisibility } from "@avoria/contracts";
import { RAINBOW_TITLE } from "@avoria/game-config";
import { useEffect, useRef, useState } from "react";
import { VehIcon } from "../icons";
import { api, ApiError } from "../../lib/api";
import styles from "./PhoneSettings.module.css";

type WallpaperUnlock = { level: number } | { title: string };
export interface WallpaperEntry {
  id: string;
  name: string;
  /** Không ghi unlock là mở sẵn. */
  unlock?: WallpaperUnlock;
}

export const PHONE_WALLPAPERS = [
  { id: "ho-guom", name: "Hồ Gươm bình minh" },
  { id: "dong-lua", name: "Đồng lúa" },
  { id: "pho-dem", name: "Phố cổ về đêm" },
  { id: "doi-chieu", name: "Đồi chiều" },
  { id: "mua-pho", name: "Phố mưa", unlock: { level: 10 } },
  { id: "trang-ram", name: "Trăng rằm", unlock: { level: 20 } },
  { id: "cau-vong", name: "Cầu vồng Hồ Gươm", unlock: { title: RAINBOW_TITLE.code } },
] as const satisfies readonly WallpaperEntry[];
export type PhoneWallpaper = (typeof PHONE_WALLPAPERS)[number]["id"];

const KEY = "avoria.phone.wallpaper";
export const DEFAULT_WALLPAPER: PhoneWallpaper = PHONE_WALLPAPERS[0].id;
export const wallpaperUrl = (id: PhoneWallpaper) => `/images/phone/wallpaper-${id}.webp?v=20261221`;

const TITLE_NAMES: Record<string, string> = { [RAINBOW_TITLE.code]: RAINBOW_TITLE.name };

export interface WallpaperUnlockState {
  level: number;
  /** Mã danh hiệu đã có; null khi chưa tải xong thì chưa chặn, để hình nền đã lưu không nháy về mặc định. */
  titles: readonly string[] | null;
}

// shortcut: kiểm tra mở khoá chỉ ở client vì hình nền là trang trí lưu localStorage; sửa localStorage vẫn chọn được, không ảnh hưởng gameplay
/** Hình nền đủ cấp hoặc đã có danh hiệu thì mở; mục không ghi unlock mở sẵn. */
export function isWallpaperUnlocked(entry: WallpaperEntry, { level, titles }: WallpaperUnlockState): boolean {
  if (!entry.unlock) return true;
  if ("level" in entry.unlock) return level >= entry.unlock.level;
  return titles === null || titles.includes(entry.unlock.title);
}

/** Điều kiện ghi dưới mục còn khoá, ví dụ "Cấp 10" hay "Danh hiệu Thợ săn cầu vồng". */
export function wallpaperUnlockLabel({ unlock }: WallpaperEntry): string {
  if (!unlock) return "";
  return "level" in unlock ? `Cấp ${unlock.level}` : `Danh hiệu ${TITLE_NAMES[unlock.title] ?? unlock.title}`;
}

/** Hình nền khoá theo danh hiệu mới cần đọc danh hiệu người chơi; mục khoá theo cấp biết ngay từ cấp. */
export function needsOwnedTitles({ unlock }: WallpaperEntry): boolean {
  return !!unlock && !("level" in unlock);
}

/** Hình nền điện thoại lưu theo máy, như cài đặt của điện thoại thật. */
export function usePhoneWallpaper() {
  const [wallpaper, setWallpaper] = useState<PhoneWallpaper>(DEFAULT_WALLPAPER);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (PHONE_WALLPAPERS.some(({ id }) => id === saved)) setWallpaper(saved as PhoneWallpaper);
    } catch {}
  }, []);
  const choose = (id: PhoneWallpaper) => {
    setWallpaper(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {}
  };
  return [wallpaper, choose] as const;
}

/** Mã danh hiệu người chơi đã có, đọc từ API Danh hiệu sẵn có của Cài đặt; gọi một lần khi được yêu cầu, [] khi là khách hoặc lỗi. */
export function useOwnedTitles(enabled: boolean) {
  const [titles, setTitles] = useState<string[] | null>(null);
  const requested = useRef(false);
  useEffect(() => {
    if (!enabled || requested.current) return;
    requested.current = true;
    api<{ titles: { code: string; owned: boolean }[] }>(ApiRoutes.RETENTION.TITLES).then(
      (view) => setTitles(view.titles.filter((title) => title.owned).map((title) => title.code)),
      () => setTitles([]),
    );
  }, [enabled]);
  return titles;
}

/** Nhãn và câu giải thích của 3 mức riêng tư hồ sơ/vườn (UPG-13b). */
export const PROFILE_VISIBILITY_TEXT: Record<ProfileVisibility, { label: string; hint: string }> = {
  [PROFILE_VISIBILITY.PUBLIC]: { label: "Công khai", hint: "Ai cũng thăm vườn và thả tim được" },
  [PROFILE_VISIBILITY.FRIENDS]: { label: "Bạn bè", hint: "Chỉ bạn bè và vợ/chồng thăm vườn, thả tim được" },
  [PROFILE_VISIBILITY.PRIVATE]: { label: "Chỉ mình tôi", hint: "Không ai thăm vườn hay thả tim được" },
};

const PRIVACY_ROUTE = `${ApiRoutes.CHARACTERS.BASE}/${ApiRoutes.CHARACTERS.ME_PRIVACY}`;

/** Chọn ai được xem hồ sơ và vườn: đọc mức đã lưu khi mở Cài đặt, lưu ngay khi chọn; lỗi thì về mức đã lưu và báo dưới danh sách. */
function PhonePrivacy() {
  const [value, setValue] = useState<ProfileVisibility | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    api<ProfilePrivacy>(PRIVACY_ROUTE).then(
      (d) => { if (alive) setValue(d.profileVisibility); },
      (e) => {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 401) setSignedOut(true);
        else setError(e instanceof ApiError ? e.message : "Không tải được mức riêng tư.");
      },
    );
    return () => { alive = false; };
  }, [attempt]);

  async function choose(next: ProfileVisibility) {
    if (next === value) return;
    const before = value;
    setBusy(true);
    setError("");
    setValue(next);
    try {
      const saved = await api<ProfilePrivacy>(PRIVACY_ROUTE, {
        method: "PUT", body: JSON.stringify({ profileVisibility: next }),
      });
      setValue(saved.profileVisibility);
    } catch (e) {
      setValue(before);
      setError(e instanceof ApiError ? e.message : "Không lưu được, thử lại sau.");
    } finally {
      setBusy(false);
    }
  }

  if (signedOut) return <p className={styles.foot}>Đăng nhập để chọn ai được xem vườn của bạn.</p>;
  return (
    <section className={styles.privacy}>
      <div role="radiogroup" aria-label="Ai được xem hồ sơ và vườn">
        {Object.values(PROFILE_VISIBILITY).map((id) => {
          const { label, hint } = PROFILE_VISIBILITY_TEXT[id];
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={value === id}
              disabled={value === null || busy}
              className={styles.privacyOpt}
              onClick={() => void choose(id)}
            >
              <span className={styles.privacyRadio} aria-hidden />
              <span className={styles.privacyText}>
                <b>{label}</b>
                <small>{hint}</small>
              </span>
            </button>
          );
        })}
      </div>
      {value === null && !error && <p className={styles.foot}>Đang tải…</p>}
      {error && (
        <p className={styles.privacyError} role="alert">
          {error}{" "}
          {value === null && (
            <button type="button" className={styles.privacyRetry} onClick={() => { setError(""); setAttempt(attempt + 1); }}>
              Thử lại
            </button>
          )}
        </p>
      )}
      <p className={styles.privacyNote}>Tên vẫn hiện ngoài phố và trên bảng xếp hạng. Giúp nhanh và vặt trộm vẫn hoạt động.</p>
    </section>
  );
}

export function PhoneSettings({
  wallpaper,
  onWallpaper,
  apps,
  onMove,
  level,
  titles,
}: {
  apps: { id: string; label: string }[];
  onMove: (from: number, to: number) => void;
  wallpaper: PhoneWallpaper;
  onWallpaper: (id: PhoneWallpaper) => void;
  level: number;
  titles: readonly string[] | null;
}) {
  return (
    <div>
      {apps.length > 0 && (
        <details className={styles.order}>
          <summary>Chỉnh trang chủ</summary>
          {apps.map(({ id, label }, index) => (
            <div key={id}>
              <span>{index + 1}. {label}</span>
              <button type="button" disabled={!index} aria-label={`Ghim ${label} lên đầu`}
                onClick={() => onMove(index, 0)}>Ghim</button>
              <button type="button" disabled={!index} aria-label={`Đưa ${label} lên`}
                onClick={() => onMove(index, index - 1)}>↑</button>
              <button type="button" disabled={index === apps.length - 1} aria-label={`Đưa ${label} xuống`}
                onClick={() => onMove(index, index + 1)}>↓</button>
            </div>
          ))}
        </details>
      )}
      <h3 className={styles.label}>Riêng tư hồ sơ và vườn</h3>
      <PhonePrivacy />
      <h3 className={styles.label}>Hình nền</h3>
      <div className={styles.grid} role="radiogroup" aria-label="Hình nền điện thoại">
        {PHONE_WALLPAPERS.map((entry) => {
          const unlocked = isWallpaperUnlocked(entry, { level, titles: titles ?? [] });
          return (
            <button
              key={entry.id}
              type="button"
              role="radio"
              aria-checked={wallpaper === entry.id}
              disabled={!unlocked}
              className={styles.opt}
              onClick={() => onWallpaper(entry.id)}
            >
              <span className={styles.thumb}>
                <img src={wallpaperUrl(entry.id)} alt="" draggable={false} loading="lazy"
                  onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
                {!unlocked && <span className={styles.lock} aria-hidden><VehIcon.lock /></span>}
              </span>
              <span>{entry.name}</span>
              {!unlocked && <small className={styles.condition}>{wallpaperUnlockLabel(entry)}</small>}
            </button>
          );
        })}
      </div>
      <p className={styles.foot}>Hình nền lưu trên máy này.</p>
    </div>
  );
}
