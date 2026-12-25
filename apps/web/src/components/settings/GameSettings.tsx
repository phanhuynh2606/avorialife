"use client";

import { resetHudPositions } from "../hud-drag";
import { getDefaultAudioVolumes, setAudioVolume, type AudioBus } from "@avoria/game-client/audio";
import { type GameBridge, CAMERA_FOV, COLOR_PRESETS, FPS_LIMITS, type QualityPreference } from "@avoria/game-client/bridge";
import {
  DEFAULT_DRIVING, DRIVE_ACTIONS, DRIVE_KEYS, bindDriveKey, drivingPreferences, saveDrivingPreferences,
} from "@avoria/game-client/drive-input";
import Link from "next/link";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import {
  CHAT_SIZES,
  DEFAULT_SETTINGS,
  DRIVE_MODES,
  FONT_SCALES,
  TOUCH_MODES,
  type PlayerSettings,
} from "../../lib/settings";
import { ChangePasswordForm } from "../ChangePasswordForm";
import { Icon } from "../icons";
import { NotificationSettings } from "../notifications/NotificationSettings";
import { SupportPanel } from "../support/SupportPanel";
import { AlertDialog, GamePanel, Segmented, Slider, Switch } from "../ui";
import { AudioSettings } from "./AudioSettings";
import styles from "./game-settings.module.css";
import { TitlePicker } from "./TitlePicker";
import { GameSelect } from "../GameSelect";

// Phím tắt thật đang có trong game (đổi phím ở đâu thì sửa danh sách này)
const KEYBINDS: [string, string][] = [
  ["W A S D / ←↑↓→", "Đi lại theo hướng camera"],
  ["Space", "Nhảy tại chỗ / chống tay vượt vật cản thấp"],
  ["Kéo chuột / chạm kéo", "Xoay camera · lăn chuột để gần/xa"],
  ["E", "Mở ô đất gần nhất trong vườn / nói chuyện"],
  ["B", "Lên xe ngoài phố · đổi phím xuống xe ở mục Lái xe"],
  ["O", "Chuyển kênh radio khi ngồi trên xe (gồm Tắt)"],
  ["G", "Mở bảng gọi / đổi xe nhanh ngoài phố"],
  ["V", "Đổi góc nhìn khi đi bộ · xem phím lái xe ở mục Lái xe"],
  ["M", "Mở / đóng bản đồ"],
  ["Esc", "Đóng bảng đang mở"],
];

const QUALITIES = [
  "auto",
  "Thấp",
  "Trung",
  "Cao",
] as const satisfies readonly QualityPreference[];

type SettingsTabId = "play" | "controls" | "driving" | "audio" | "keys" | "notify" | "account";

interface GameSettingsProps {
  bridge?: GameBridge;
  open: boolean;
  onClose: () => void;
  onLogout: () => void;
  onPasswordChanged?: () => void;
  prefs: PlayerSettings;
  setPref: (patch: Partial<PlayerSettings>) => void;
  renderer: string;
  colorGrading: boolean;
  fps: number;
  tutorialFinished: boolean;
  /** Thông tin người chơi hiện ở tab Tài khoản (ID để bạn bè tìm). */
  player: { username: string; displayName: string; level: number; title?: string | null; drivingLicenses?: string[] };
  /** Đổi danh hiệu xong: tải lại hồ sơ để tên trên đầu và HUD cập nhật. */
  onProfileChanged?: () => void;
  onOpenWardrobe?: () => void;
}

export function GameSettings({
  bridge,
  open,
  onClose,
  onLogout,
  onPasswordChanged,
  prefs,
  setPref,
  renderer,
  colorGrading,
  fps,
  tutorialFinished,
  player,
  onProfileChanged,
  onOpenWardrobe,
}: GameSettingsProps) {
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [cacheMessage, setCacheMessage] = useState("");
  async function clearCache() {
    setClearing(true);
    setCacheMessage("");
    try {
      const { clearStreetCache } = await import("@avoria/game-client");
      await clearStreetCache();
      setCacheMessage("Đã xóa bộ nhớ đệm phố.");
    } catch {
      setCacheMessage("Chưa xóa được. Hãy thử lại.");
    } finally {
      setClearing(false);
    }
  }
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("play");
  const [supportOpen, setSupportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [inAppBrowser, setInAppBrowser] = useState(false);

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    setInAppBrowser(/Zalo|FBAN|FBAV|Instagram|Line|TikTok/i.test(navigator.userAgent));
  }, []);

  if (!open) return null;

  const tabs: { id: SettingsTabId; label: string; badge?: number }[] = [
    { id: "play", label: "Đồ họa & Chơi" },
    { id: "controls", label: "Điều khiển" },
    { id: "driving", label: "Lái xe" },
    { id: "audio", label: "Âm thanh" },
    { id: "keys", label: "Phím tắt" },
    { id: "notify", label: "Thông báo" },
    { id: "account", label: "Tài khoản" },
  ];

  const canResetGroup = settingsTab === "play" || settingsTab === "controls" || settingsTab === "audio";
  const resetCurrentGroup = () => {
    if (settingsTab === "play") {
      resetHudPositions();
      setPref({
        quality: DEFAULT_SETTINGS.quality,
        colorPreset: DEFAULT_SETTINGS.colorPreset,
        limitFps: DEFAULT_SETTINGS.limitFps,
        batterySaver: DEFAULT_SETTINGS.batterySaver,
        showFps: DEFAULT_SETTINGS.showFps,
        camSpeed: DEFAULT_SETTINGS.camSpeed,
        fovDeg: DEFAULT_SETTINGS.fovDeg,
        walkView: DEFAULT_SETTINGS.walkView,
        envEffects: DEFAULT_SETTINGS.envEffects,
        cropLabels: DEFAULT_SETTINGS.cropLabels,
        invertY: DEFAULT_SETTINGS.invertY,
        petNames: DEFAULT_SETTINGS.petNames,
        mapRotate: DEFAULT_SETTINGS.mapRotate,
        reduceMotion: DEFAULT_SETTINGS.reduceMotion,
        chatSize: DEFAULT_SETTINGS.chatSize,
        fontScale: DEFAULT_SETTINGS.fontScale,
        highContrast: DEFAULT_SETTINGS.highContrast,
        confirmBigSpend: DEFAULT_SETTINGS.confirmBigSpend,
      });
    } else if (settingsTab === "controls") {
      setPref({
        touchControls: DEFAULT_SETTINGS.touchControls,
        autoCollapseDrivingHud: DEFAULT_SETTINGS.autoCollapseDrivingHud,
        driveMode: DEFAULT_SETTINGS.driveMode,
        steerSens: DEFAULT_SETTINGS.steerSens,
        leftHand: DEFAULT_SETTINGS.leftHand,
        btnSize: DEFAULT_SETTINGS.btnSize,
        btnOpacity: DEFAULT_SETTINGS.btnOpacity,
        btnHeight: DEFAULT_SETTINGS.btnHeight,
        haptic: DEFAULT_SETTINGS.haptic,
      });
    } else if (settingsTab === "audio") {
      const defaults = getDefaultAudioVolumes();
      (Object.keys(defaults) as AudioBus[]).forEach((bus) => setAudioVolume(bus, defaults[bus]));
      setPref({ gpsSound: DEFAULT_SETTINGS.gpsSound, chatSound: DEFAULT_SETTINGS.chatSound, chatDot: DEFAULT_SETTINGS.chatDot });
    }
  };

  const footer = (
    <div className={styles.footBar}>
      <div className={styles.footLeft}>
        <button type="button" className="gpn-btn sm alt" onClick={() => setSupportOpen(true)}>
          Hỗ trợ
        </button>
        {onOpenWardrobe ? (
          <button type="button" className="gpn-btn sm alt" onClick={() => { onClose(); onOpenWardrobe(); }}>
            Tủ đồ
          </button>
        ) : (
          <a className="gpn-btn sm alt" href="/create" style={{ textDecoration: "none" }}>Tủ đồ</a>
        )}
      </div>
      <div className={styles.footRight}>
        {canResetGroup && (
          <button type="button" className={styles.resetBtn} onClick={resetCurrentGroup}>
            Đặt lại nhóm này
          </button>
        )}
        <button type="button" className="gpn-btn sm" onClick={onClose}>
          Xong
        </button>
      </div>
    </div>
  );

  return (
    <>
      {!supportOpen ? (
        <GamePanel
          title="Cài đặt"
          icon={<Icon.settings />}
          onClose={onClose}
          size="lg"
          tabs={tabs}
          tab={settingsTab}
          onTab={(id) => {
            const next = id as SettingsTabId;
            setSettingsTab(next);
          }}
          footer={footer}
        >
          {settingsTab === "play" && (
            <div className={styles.list}>
              <div className={styles.groupTitle}>Đồ họa & Hiệu năng</div>
              <SettingRow
                label="Chất lượng đồ họa"
                desc="Tự động hạ đồ họa khi tốc độ khung hình thấp kéo dài."
              >
                <Segmented
                  label="Mức đồ họa"
                  value={prefs.quality}
                  options={QUALITIES}
                  labels={{ auto: "Tự động", Thấp: "Thấp", Trung: "Trung", Cao: "Cao" }}
                  onChange={(q) => setPref({ quality: q })}
                />
              </SettingRow>
              <SettingRow
                label="Bộ lọc ảnh"
                desc={colorGrading
                  ? "Đổi màu cảnh, giữ nguyên màu giao diện."
                  : "Bật hiệu ứng môi trường, tắt tiết kiệm pin và chọn đồ họa Trung trở lên (Cao trên màn hình cảm ứng)."}
              >
                {colorGrading && (
                  <div className={styles.colorPreset}>
                    <img src={`/images/color-${prefs.colorPreset}.webp`} width={240} height={80} alt="" />
                    <Segmented
                      label="Bộ lọc ảnh"
                      value={prefs.colorPreset}
                      options={COLOR_PRESETS}
                      labels={{ default: "Mặc định", sunny: "Nắng Hà Nội", film: "Phim xưa" }}
                      onChange={(colorPreset) => setPref({ colorPreset })}
                    />
                  </div>
                )}
              </SettingRow>
              <SettingRow
                label="Giới hạn khung hình (FPS)"
                desc="Theo màn hình hoặc khóa 30 FPS cho máy yếu, mát máy hơn."
              >
                <GameSelect
                  label="Giới hạn FPS"
                  value={prefs.batterySaver ? 30 : prefs.limitFps}
                  disabled={prefs.batterySaver}
                  onValueChange={(limitFps) => setPref({ limitFps })}
                  options={FPS_LIMITS.map((f) => ({ value: f, label: f === 0 ? "Theo màn hình" : `${f} FPS` }))}
                />
              </SettingRow>
              <SettingRow
                label="Tiết kiệm pin"
                desc="Khóa 30 FPS, giảm chuyển động và tắt hiệu ứng môi trường."
              >
                <Switch
                  label="Tiết kiệm pin"
                  checked={prefs.batterySaver}
                  onChange={(batterySaver) => setPref({ batterySaver })}
                />
              </SettingRow>
              <SettingRow
                label="Hiệu ứng môi trường"
                desc="Hiện mưa, hiệu ứng ánh sáng và phản chiếu."
              >
                <Switch
                  label="Hiệu ứng môi trường"
                  checked={prefs.envEffects && !prefs.batterySaver}
                  disabled={prefs.batterySaver}
                  onChange={(envEffects) => setPref({ envEffects })}
                />
              </SettingRow>
              <SettingRow
                label="Hiện FPS"
                desc="Hiển thị bộ đếm khung hình nhỏ ở góc màn hình."
              >
                <Switch
                  label="Hiện FPS"
                  checked={prefs.showFps}
                  onChange={(showFps) => setPref({ showFps })}
                />
              </SettingRow>

              <div className={styles.groupTitle}>Camera & Hiển thị</div>
              <SettingRow label="Bộ nhớ đệm phố" desc="Chỉ xóa bản đồ lưu trên trình duyệt này. Lần sau vào phố có thể lâu hơn.">
                <button type="button" disabled={clearing} className="gpn-btn sm alt" onClick={clearCache}>
                  {clearing ? "Đang xóa…" : "Xóa bộ nhớ đệm"}
                </button>
              </SettingRow>
              {cacheMessage && <div role="status">{cacheMessage}</div>}
              <SettingRow label="Trường nhìn (FOV)" desc="Tăng góc để nhìn rộng hơn khi đi bộ.">
                <div className={styles.sliderWrap}>
                  <Slider
                    label="Trường nhìn camera"
                    min={CAMERA_FOV.min}
                    max={CAMERA_FOV.max}
                    value={prefs.fovDeg}
                    onChange={(fovDeg) => setPref({ fovDeg })}
                  />
                  <span className={`${styles.numBox} num`}>{prefs.fovDeg}°</span>
                </div>
              </SettingRow>
              <SettingRow label="Góc nhìn đi bộ" desc="Chuyển giữa toàn thân và cận qua vai bằng phím V.">
                <Segmented
                  label="Góc nhìn đi bộ"
                  value={prefs.walkView}
                  options={["standard", "close"]}
                  labels={{ standard: "Toàn thân", close: "Cận qua vai" }}
                  onChange={(walkView) => setPref({ walkView })}
                />
              </SettingRow>
              <SettingRow
                label="Độ nhạy xoay camera"
                desc="Tốc độ xoay khi kéo chuột hoặc vuốt màn hình."
              >
                <div className={styles.sliderWrap}>
                  <Slider
                    label="Độ nhạy xoay camera"
                    min={0.3}
                    max={2}
                    step={0.1}
                    value={prefs.camSpeed}
                    onChange={(camSpeed) => setPref({ camSpeed })}
                  />
                  <span className={`${styles.numBox} num`}>{prefs.camSpeed.toFixed(1)}×</span>
                </div>
              </SettingRow>
              <SettingRow
                label="Đảo trục dọc camera"
                desc="Đảo chiều lên/xuống khi kéo xoay góc nhìn."
              >
                <Switch
                  label="Đảo trục dọc camera"
                  checked={prefs.invertY}
                  onChange={(invertY) => setPref({ invertY })}
                />
              </SettingRow>
              <SettingRow
                label="Bản đồ nhỏ xoay theo hướng đi"
                desc="Tắt để giữ cố định hướng Bắc ở phía trên."
              >
                <Switch
                  label="Bản đồ nhỏ xoay theo hướng đi"
                  checked={prefs.mapRotate}
                  onChange={(mapRotate) => setPref({ mapRotate })}
                />
              </SettingRow>
              <SettingRow
                label="Hiện tên thú cưng"
                desc="Hiển thị nhãn tên trên đầu thú cưng của mình và người khác."
              >
                <Switch
                  label="Hiện tên thú cưng"
                  checked={prefs.petNames}
                  onChange={(petNames) => setPref({ petNames })}
                />
              </SettingRow>
              <SettingRow label="Nhãn cây trồng" desc="Hiện tên và thời gian cây chín trong vườn nhà.">
                <Switch label="Nhãn cây trồng" checked={prefs.cropLabels} onChange={(cropLabels) => setPref({ cropLabels })} />
              </SettingRow>

              <div className={styles.groupTitle}>Trợ năng & An toàn</div>
              <SettingRow
                label="Cỡ chữ giao diện"
                desc="Phóng to chữ dễ đọc hơn trên màn hình nhỏ."
              >
                <Segmented
                  label="Cỡ chữ giao diện"
                  value={FONT_SCALES.find((f) => f.value === prefs.fontScale)?.label ?? "100%"}
                  options={FONT_SCALES.map((f) => f.label)}
                  onChange={(label) => {
                    const hit = FONT_SCALES.find((f) => f.label === label);
                    if (hit) setPref({ fontScale: hit.value });
                  }}
                />
              </SettingRow>
              <SettingRow
                label="Cỡ chữ khung chat"
                desc="Điều chỉnh riêng cỡ chữ trong khung trò chuyện."
              >
                <Segmented
                  label="Cỡ chữ chat"
                  value={CHAT_SIZES.find((c) => c.px === prefs.chatSize)?.label ?? CHAT_SIZES[0].label}
                  options={CHAT_SIZES.map((c) => c.label)}
                  onChange={(label) => {
                    const c = CHAT_SIZES.find((s) => s.label === label);
                    if (c) setPref({ chatSize: c.px });
                  }}
                />
              </SettingRow>
              <SettingRow
                label="Giảm chuyển động giao diện"
                desc="Tắt hiệu ứng trượt, nảy cho người dễ chóng mặt."
              >
                <Switch
                  label="Giảm chuyển động giao diện"
                  checked={prefs.reduceMotion || prefs.batterySaver}
                  disabled={prefs.batterySaver}
                  onChange={(reduceMotion) => setPref({ reduceMotion })}
                />
              </SettingRow>
              <SettingRow
                label="Tương phản cao"
                desc="Tăng độ nét viền khung và độ rõ chữ trên nền tối."
              >
                <Switch
                  label="Tương phản cao"
                  checked={prefs.highContrast}
                  onChange={(highContrast) => setPref({ highContrast })}
                />
              </SettingRow>
              <SettingRow
                label="Xác nhận trước khi tiêu lớn"
                desc="Hỏi xác nhận lại trước khi mua đồ/xe tốn nhiều Xu hoặc Gem."
              >
                <Switch
                  label="Xác nhận trước khi tiêu lớn"
                  checked={prefs.confirmBigSpend}
                  onChange={(confirmBigSpend) => setPref({ confirmBigSpend })}
                />
              </SettingRow>

              <div className={styles.meta}>
                <span className="num">{renderer} · {fps} FPS</span>
                {" · "}
                <Link href="/huong-dan/do-hoa" target="_blank" prefetch={false} style={{ color: "#ffe1a0" }}>
                  Game giật? Xem hướng dẫn
                </Link>
              </div>
            </div>
          )}

          {settingsTab === "controls" && (
            <div className={styles.list}>
              <div className={styles.groupTitle}>Điều khiển cảm ứng</div>
              <SettingRow
                label="Hiển thị điều khiển cảm ứng"
                desc="Áp dụng cho cần đi bộ và cụm lái. Có thể bật hoặc tắt thủ công trên tablet gắn bàn phím."
              >
                <Segmented
                  label="Hiển thị điều khiển cảm ứng"
                  value={TOUCH_MODES.find((t) => t.id === prefs.touchControls)?.label ?? "Tự động"}
                  options={TOUCH_MODES.map((t) => t.label)}
                  onChange={(label) => {
                    const hit = TOUCH_MODES.find((t) => t.label === label);
                    if (hit) setPref({ touchControls: hit.id });
                  }}
                />
              </SettingRow>
              <SettingRow
                label="Tự thu gọn khi lái xe"
                desc="Trên màn hình cảm ứng, chạm đồng hồ tốc độ để mở Chat và các nút xe."
              >
                <Switch label="Tự thu gọn khi lái xe" checked={prefs.autoCollapseDrivingHud}
                  onChange={(autoCollapseDrivingHud) => setPref({ autoCollapseDrivingHud })} />
              </SettingRow>
              <SettingRow
                label="Kiểu lái cảm ứng"
                desc="Chế độ Joystick vẫn giữ riêng nút Phanh bên tay còn lại để phanh gấp."
              >
                <Segmented
                  label="Kiểu lái"
                  value={DRIVE_MODES.find((m) => m.id === prefs.driveMode)?.label ?? DRIVE_MODES[0]!.label}
                  options={DRIVE_MODES.map((m) => m.label)}
                  onChange={(label) => {
                    const m = DRIVE_MODES.find((d) => d.label === label);
                    if (m) setPref({ driveMode: m.id });
                  }}
                />
              </SettingRow>
              <SettingRow
                label="Độ nhạy tay lái"
                desc="Tăng để rẽ gắt hơn hoặc giảm để giữ lái êm."
              >
                <div className={styles.sliderWrap}>
                  <Slider
                    label="Độ nhạy lái cảm ứng"
                    min={0.5}
                    max={1.5}
                    step={0.1}
                    value={prefs.steerSens}
                    onChange={(steerSens) => setPref({ steerSens })}
                  />
                  <span className={`${styles.numBox} num`}>{prefs.steerSens.toFixed(1)}×</span>
                </div>
              </SettingRow>
              <SettingRow
                label="Lái tay trái"
                desc="Đổi vị trí cụm đánh lái và cụm ga/phanh giữa hai bên."
              >
                <Switch
                  label="Lái tay trái"
                  checked={prefs.leftHand}
                  onChange={(leftHand) => setPref({ leftHand })}
                />
              </SettingRow>

              <div className={styles.groupTitle}>Tùy biến nút bấm</div>
              <SettingRow
                label="Cỡ nút lái"
                desc="Thu nhỏ hoặc phóng to nút bấm/vô lăng/joystick."
              >
                <div className={styles.sliderWrap}>
                  <Slider
                    label="Cỡ nút lái"
                    min={0.8}
                    max={1.25}
                    step={0.05}
                    value={prefs.btnSize}
                    onChange={(btnSize) => setPref({ btnSize })}
                  />
                  <span className={`${styles.numBox} num`}>{Math.round(prefs.btnSize * 100)}%</span>
                </div>
              </SettingRow>
              <SettingRow
                label="Độ rõ nút lái"
                desc="Giảm độ rõ để nhìn đường phố thoáng hơn."
              >
                <div className={styles.sliderWrap}>
                  <Slider
                    label="Độ rõ nút lái"
                    min={0.5}
                    max={1}
                    step={0.05}
                    value={prefs.btnOpacity}
                    onChange={(btnOpacity) => setPref({ btnOpacity })}
                  />
                  <span className={`${styles.numBox} num`}>{Math.round(prefs.btnOpacity * 100)}%</span>
                </div>
              </SettingRow>
              <SettingRow
                label="Nâng độ cao cụm nút"
                desc="Đẩy cụm lái cao hơn mép dưới (hữu ích cho tablet hoặc máy đeo ốp dày)."
              >
                <div className={styles.sliderWrap}>
                  <Slider
                    label="Nâng độ cao cụm nút"
                    min={0}
                    max={48}
                    step={4}
                    value={prefs.btnHeight}
                    onChange={(btnHeight) => setPref({ btnHeight })}
                  />
                  <span className={`${styles.numBox} num`}>+{prefs.btnHeight}px</span>
                </div>
              </SettingRow>
              <SettingRow
                label="Rung nhẹ khi bấm"
                desc="Phản hồi rung xúc giác trên điện thoại có hỗ trợ."
              >
                <Switch
                  label="Rung nhẹ khi bấm"
                  checked={prefs.haptic}
                  onChange={(haptic) => setPref({ haptic })}
                />
              </SettingRow>
            </div>
          )}

          {settingsTab === "driving" && <DrivingSettings />}

          {settingsTab === "audio" && <AudioSettings prefs={prefs} setPref={setPref} />}

          {settingsTab === "keys" && (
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

          {settingsTab === "notify" && <NotificationSettings tutorialFinished={tutorialFinished} />}

          {settingsTab === "account" && (
            <div className="gpn-qlist">
              <div className="gpn-section" style={{ overflowWrap: "anywhere" }}>
                <b className="gpn-label">Người chơi</b>
                <div style={{ color: "#fff4dc", fontSize: 16 }}>{player.displayName}</div>
                {player.title && <div style={{ color: "#ffd45a" }}>{player.title}</div>}
                <div>Cấp {player.level}</div>
                <div>Bằng lái · {player.drivingLicenses?.join(", ") || "Chưa có"}</div>
                <div className="gpn-row-wrap">
                  <span>
                    ID: <b style={{ color: "#ffd45a" }}>@{player.username}</b>
                  </span>
                  <button
                    type="button"
                    className="gpn-btn sm alt"
                    onClick={() =>
                      void navigator.clipboard?.writeText(player.username).then(() => setCopied(true), () => undefined)
                    }
                  >
                    {copied ? "Đã chép" : "Chép ID"}
                  </button>
                </div>
                <small className="gpn-hint">Gửi ID này cho bạn bè để họ tìm và kết bạn trong bảng Bạn bè.</small>
                <small className="gpn-hint">Có giftcode? Mở bảng Quà → tab Giftcode.</small>
                <div className="gpn-row-wrap" style={{ fontSize: 13 }}>
                  {(
                    [
                      ["/dieu-khoan", "Điều khoản"],
                      ["/chinh-sach-bao-mat", "Bảo mật"],
                      ["/luat-board-game", "Luật trò chơi"],
                      ["/faq", "Hỏi đáp"],
                    ] as const
                  ).map(([href, label]) => (
                    <Link key={href} href={href} target="_blank" prefetch={false} style={{ color: "#ffe1a0" }}>
                      {label}
                    </Link>
                  ))}
                </div>
              </div>

              <div className={`${styles.pwaBox} ${inAppBrowser ? styles.pwaWarn : ""}`}>
                <b className="gpn-label">
                  {inAppBrowser ? "Đang mở trong trình duyệt Zalo / Facebook" : "Cài ra Màn hình chính (PWA)"}
                </b>
                <small className="gpn-hint">
                  {inAppBrowser
                    ? "Trình duyệt trong ứng dụng thường bị giật và không lưu toàn màn hình. Sao chép đường dẫn rồi mở bằng Safari hoặc Chrome để chơi mượt hơn."
                    : "Trên iPhone (Safari): bấm Chia sẻ → Thêm vào MH chính. Trên Android (Chrome): bấm Menu ⋮ → Cài đặt ứng dụng."}
                </small>
                <div className="gpn-row-wrap">
                  <button
                    type="button"
                    className="gpn-btn sm alt"
                    onClick={() =>
                      void navigator.clipboard
                        ?.writeText(window.location.href)
                        .then(() => setCopiedLink(true), () => undefined)
                    }
                  >
                    {copiedLink ? "Đã chép đường dẫn" : "Sao chép link game"}
                  </button>
                  <button
                    type="button"
                    className="gpn-btn sm danger"
                    onClick={() => setConfirmLogout(true)}
                  >
                    Đăng xuất
                  </button>
                </div>
              </div>

              <TitlePicker onChanged={onProfileChanged} />
              {onPasswordChanged && (
                <ChangePasswordForm
                  onPasswordChanged={onPasswordChanged}
                  className="gpn-section"
                  buttonClassName="gpn-btn"
                  errorClassName="gpn-err"
                />
              )}
            </div>
          )}
        </GamePanel>
      ) : (
        <SupportPanel bridge={bridge} onClose={() => setSupportOpen(false)} />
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

function SettingRow({ label, desc, children }: { label: string; desc?: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <div className={styles.info}>
        <span className={styles.label}>{label}</span>
        {desc && <span className={styles.desc}>{desc}</span>}
      </div>
      <div className={styles.ctl}>{children}</div>
    </div>
  );
}

function DrivingSettings() {
  const [prefs, setPrefs] = useState(drivingPreferences);
  function update(next: typeof prefs) {
    saveDrivingPreferences(next);
    setPrefs(next);
  }
  return (
    <div className={styles.list}>
      <SettingRow label="Giảm rung camera" desc="Giữ góc nhìn ổn định khi tăng ga và qua vỉa hè. Tắt cảnh quay chậm và rung tay cầm khi va chạm.">
        <Switch label="Giảm rung camera" checked={prefs.reduceMotion}
          onChange={(reduceMotion) => update({ ...prefs, reduceMotion })} />
      </SettingRow>
      <div className={styles.groupTitle}>Tay cầm chơi game</div>
      <span className={styles.desc}>
        Cần trái để lái, RT để tăng ga, LT để phanh hoặc lùi. Nhấn Y đổi góc, giữ B nhìn sau trong cabin, nhấn A bấm còi.
      </span>
      <SettingRow label="Vùng chết" desc="Tăng nếu xe tự lăn hoặc lệch hướng khi thả tay.">
        <div className={styles.sliderWrap}>
          <Slider label="Vùng chết" min={0} max={50} step={1} value={Math.round(prefs.deadZone * 100)}
            onChange={(value) => update({ ...prefs, deadZone: value / 100 })} />
          <span className={styles.numBox}>{Math.round(prefs.deadZone * 100)}%</span>
        </div>
      </SettingRow>
      <div className={styles.groupTitle}>Phím khi lái xe</div>
      <span className={styles.desc}>Chọn phím đã dùng để đổi chỗ. Trong cabin, nhấn nhanh để xuống xe, giữ để nhìn sau.</span>
      <div className={styles.driveKeys}>
        {Object.entries(DRIVE_ACTIONS).map(([action, label]) => (
          <label key={action} className={styles.label}>
            {label}
            <select value={prefs.keys[action]} aria-label={label}
              onChange={(event) => update({ ...prefs, keys: bindDriveKey(prefs.keys, action, event.target.value) })}>
              {DRIVE_KEYS.map(code => <option key={code} value={code}>{code.replace("Key", "")}</option>)}
            </select>
          </label>
        ))}
      </div>
      <button type="button" className={styles.resetBtn} onClick={() => update(DEFAULT_DRIVING)}>
        Đặt lại cài đặt lái xe
      </button>
    </div>
  );
}

