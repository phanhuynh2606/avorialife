"use client";

import type { Quality } from "@avoria/game-client";
import { FPS_LIMITS } from "@avoria/game-client/bridge";
import Link from "next/link";
import { Fragment, useState } from "react";
import { CHAT_SIZES, DRIVE_MODES, type PlayerSettings } from "../../lib/settings";
import { LATEST_NEWS, WHATS_NEW } from "../../lib/whats-new";
import { ChangePasswordForm } from "../ChangePasswordForm";
import { Icon } from "../icons";
import { NotificationSettings } from "../notifications/NotificationSettings";
import { SupportPanel } from "../support/SupportPanel";
import { AlertDialog, GamePanel, Segmented } from "../ui";
import { AudioSettings } from "./AudioSettings";
import { TitlePicker } from "./TitlePicker";

// Phím tắt thật đang có trong game (đổi phím ở đâu thì sửa danh sách này)
const KEYBINDS: [string, string][] = [
  ["W A S D / ←↑↓→", "Đi lại theo hướng camera"],
  ["Space", "Nhảy tại chỗ / chống tay vượt vật cản thấp"],
  ["Kéo chuột / chạm kéo", "Xoay camera · lăn chuột để gần/xa"],
  ["Bấm mặt đất", "Đi tới chỗ bấm"],
  ["E", "Mở ô đất gần nhất trong vườn / nói chuyện"],
  ["B", "Lên / xuống xe ngoài phố"],
  ["G", "Mở bảng gọi / đổi xe nhanh ngoài phố"],
  ["V", "Đổi góc nhìn khi đang lái xe"],
  ["M", "Mở / đóng bản đồ"],
  ["Esc", "Đóng bảng đang mở"],
];

const QUALITIES = [
  "Thấp",
  "Trung",
  "Cao",
] as const satisfies readonly Quality[];
interface GameSettingsProps {
  open: boolean;
  onClose: () => void;
  onLogout: () => void;
  onPasswordChanged?: () => void;
  prefs: PlayerSettings;
  setPref: (patch: Partial<PlayerSettings>) => void;
  renderer: string;
  fps: number;
  tutorialFinished: boolean;
  /** Thông tin người chơi hiện ở tab Tài khoản (ID để bạn bè tìm). */
  player: { username: string; displayName: string; level: number; title?: string | null; drivingLicenses?: string[] };
  /** Đổi danh hiệu xong: tải lại hồ sơ để tên trên đầu và HUD cập nhật. */
  onProfileChanged?: () => void;
}

export function GameSettings({
  open,
  onClose,
  onLogout,
  onPasswordChanged,
  prefs,
  setPref,
  renderer,
  fps,
  tutorialFinished,
  player,
  onProfileChanged,
}: GameSettingsProps) {
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [settingsTab, setSettingsTab] = useState("Chơi");
  const [supportOpen, setSupportOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  return (
    <>
      {!supportOpen ? (
        <GamePanel
          title="Cài đặt"
          icon={<Icon.settings />}
          onClose={onClose}
          size="sm"
        >
          <div style={{ display: "grid", gap: 16 }}>
            <Segmented
              label="Mục cài đặt"
              value={settingsTab}
              options={[
                "Chơi",
                "Âm thanh",
                "Phím tắt",
                "Thông báo",
                "Tài khoản",
                "Có gì mới",
              ]}
              onChange={(t) => {
                setSettingsTab(t);
                if (t === "Có gì mới") setPref({ seenNews: LATEST_NEWS });
              }}
            />
            <button
              type="button"
              className="gpn-btn alt"
              onClick={() => setSupportOpen(true)}
            >
              Hỗ trợ
            </button>
            {settingsTab === "Chơi" && (
              <>
                <div className="gpn-section">
                  <b className="gpn-label">Đồ họa</b>
                  <Segmented
                    label="Mức đồ họa"
                    value={prefs.quality}
                    options={QUALITIES}
                    onChange={(q) => setPref({ quality: q })}
                  />
                  <div className="gpn-row-wrap">
                    <label>
                      Giới hạn FPS{" "}
                      <select
                        value={prefs.limitFps}
                        onChange={(e) => {
                          const limitFps = FPS_LIMITS.find(
                            (fps) => String(fps) === e.target.value,
                          );
                          if (limitFps !== undefined) setPref({ limitFps });
                        }}
                      >
                        {FPS_LIMITS.map((fps) => (
                          <option key={fps} value={fps}>
                            {fps === 0 ? "Theo màn hình" : `${fps} FPS`}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <Link
                    href="/huong-dan/do-hoa"
                    target="_blank"
                    prefetch={false}
                    style={{ color: "#ffe1a0", fontSize: 13 }}
                  >
                    Game giật? Xem hướng dẫn
                  </Link>
                </div>
                <div className="gpn-section">
                  <b className="gpn-label">
                    Camera · độ nhạy xoay {prefs.camSpeed.toFixed(1)}×
                  </b>
                  <input
                    type="range"
                    min={0.3}
                    max={2}
                    step={0.1}
                    value={prefs.camSpeed}
                    aria-label="Độ nhạy xoay camera"
                    onChange={(e) =>
                      setPref({ camSpeed: Number(e.target.value) })
                    }
                  />
                  <label className="gpn-check-row">
                    <input
                      type="checkbox"
                      checked={prefs.invertY}
                      onChange={(e) => setPref({ invertY: e.target.checked })}
                    />
                    <span>Đảo trục dọc khi kéo chuột xoay camera</span>
                  </label>
                  <label className="gpn-check-row">
                    <input
                      type="checkbox"
                      checked={prefs.petNames}
                      onChange={(e) => setPref({ petNames: e.target.checked })}
                    />
                    <span>Hiện tên thú cưng trên đầu</span>
                  </label>
                  <label className="gpn-check-row">
                    <input
                      type="checkbox"
                      checked={prefs.mapRotate}
                      onChange={(e) => setPref({ mapRotate: e.target.checked })}
                    />
                    <span>Bản đồ nhỏ xoay theo hướng đi (tắt để giữ Bắc ở trên)</span>
                  </label>
                  <label className="gpn-check-row">
                    <input
                      type="checkbox"
                      checked={prefs.reduceMotion}
                      onChange={(e) => setPref({ reduceMotion: e.target.checked })}
                    />
                    <span>Giảm chuyển động giao diện</span>
                  </label>
                  <Segmented
                    label="Cỡ chữ chat"
                    value={CHAT_SIZES.find((c) => c.px === prefs.chatSize)?.label ?? CHAT_SIZES[0].label}
                    options={CHAT_SIZES.map((c) => c.label)}
                    onChange={(label) => {
                      const c = CHAT_SIZES.find((s) => s.label === label);
                      if (c) setPref({ chatSize: c.px });
                    }}
                  />
                </div>
                <div className="gpn-section">
                  <b className="gpn-label">
                    Điều khiển cảm ứng · độ nhạy lái{" "}
                    {prefs.steerSens.toFixed(1)}×
                  </b>
                  <Segmented
                    label="Kiểu lái"
                    value={
                      DRIVE_MODES.find((m) => m.id === prefs.driveMode)
                        ?.label ?? DRIVE_MODES[0]!.label
                    }
                    options={DRIVE_MODES.map((m) => m.label)}
                    onChange={(label) => {
                      const m = DRIVE_MODES.find((d) => d.label === label);
                      if (m) setPref({ driveMode: m.id });
                    }}
                  />
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.1}
                    value={prefs.steerSens}
                    aria-label="Độ nhạy lái cảm ứng"
                    onChange={(e) =>
                      setPref({ steerSens: Number(e.target.value) })
                    }
                  />
                  <label className="gpn-check-row">
                    <input
                      type="checkbox"
                      checked={prefs.leftHand}
                      onChange={(e) => setPref({ leftHand: e.target.checked })}
                    />
                    <span>Lái tay trái (đổi bên vô lăng và ga/phanh)</span>
                  </label>
                </div>
                <div
                  className="num"
                  style={{
                    fontSize: 12,
                    opacity: 0.72,
                    overflowWrap: "anywhere",
                  }}
                >
                  {renderer} · {fps} FPS
                </div>
                <a
                  className="gpn-btn"
                  href="/create"
                  style={{ textDecoration: "none" }}
                >
                  Tủ đồ
                </a>
                <button
                  className="gpn-btn danger"
                  onClick={() => setConfirmLogout(true)}
                >
                  Đăng xuất
                </button>
              </>
            )}
            {settingsTab === "Âm thanh" && <AudioSettings />}
            {settingsTab === "Phím tắt" && (
              <dl className="set-keys">
                {KEYBINDS.map(([k, v]) => (
                  <Fragment key={k}>
                    <dt>
                      <kbd>{k}</kbd>
                    </dt>
                    <dd>{v}</dd>
                  </Fragment>
                ))}
              </dl>
            )}
            {settingsTab === "Thông báo" && (
              <NotificationSettings tutorialFinished={tutorialFinished} />
            )}
            {settingsTab === "Có gì mới" && <WhatsNew />}
            {settingsTab === "Tài khoản" && (
              <div className="gpn-section" style={{ overflowWrap: "anywhere" }}>
                <b className="gpn-label">Người chơi</b>
                <div style={{ color: "#fff4dc", fontSize: 16 }}>{player.displayName}</div>
                {player.title && <div style={{ color: "#ffd45a" }}>{player.title}</div>}
                <div>Cấp {player.level}</div>
                <div>Bằng lái · {player.drivingLicenses?.join(", ") || "Chưa có"}</div>
                <div className="gpn-row-wrap">
                  <span>ID: <b style={{ color: "#ffd45a" }}>@{player.username}</b></span>
                  <button
                    type="button"
                    className="gpn-btn sm alt"
                    onClick={() => void navigator.clipboard?.writeText(player.username).then(() => setCopied(true), () => undefined)}
                  >
                    {copied ? "Đã chép" : "Chép ID"}
                  </button>
                </div>
                <small className="gpn-hint">Gửi ID này cho bạn bè để họ tìm và kết bạn trong bảng Bạn bè.</small>
                <small className="gpn-hint">Có giftcode? Mở bảng Quà → tab Giftcode.</small>
                <div className="gpn-row-wrap" style={{ fontSize: 13 }}>
                  {([["/dieu-khoan", "Điều khoản"], ["/chinh-sach-bao-mat", "Bảo mật"], ["/luat-board-game", "Luật trò chơi"], ["/faq", "Hỏi đáp"]] as const).map(([href, label]) => (
                    <Link key={href} href={href} target="_blank" prefetch={false} style={{ color: "#ffe1a0" }}>{label}</Link>
                  ))}
                </div>
              </div>
            )}
            {settingsTab === "Tài khoản" && <TitlePicker onChanged={onProfileChanged} />}
            {settingsTab === "Tài khoản" && onPasswordChanged && (
              <ChangePasswordForm
                onPasswordChanged={onPasswordChanged}
                className="gpn-section"
                buttonClassName="gpn-btn"
                errorClassName="gpn-err"
              />
            )}
          </div>
        </GamePanel>
      ) : (
        <SupportPanel onClose={() => setSupportOpen(false)} />
      )}

      {confirmLogout && (
        <AlertDialog
          title="Đăng xuất?"
          message="Vườn của bạn vẫn được lưu, lần sau đăng nhập là chơi tiếp."
          cancel="Ở lại"
          action="Đăng xuất"
          destructive
          onCancel={() => setConfirmLogout(false)}
          onAction={() => {
            setConfirmLogout(false);
            onLogout();
          }}
        />
      )}
    </>
  );
}

function WhatsNew() {
  return (
    <div className="set-news">
      {WHATS_NEW.map((n) => (
        <section key={n.version}>
          <b className="gpn-label">{n.date}</b>
          <ul>
            {n.items.map((it) => (
              <li key={it}>{it}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
