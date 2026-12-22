"use client";

import {
  getAudioVolumes,
  getDefaultAudioVolumes,
  previewVolume,
  setAudioVolume,
  subscribeAudioVolumes,
  type AudioBus,
} from "@avoria/game-client/audio";
import { useRef, useSyncExternalStore } from "react";
import type { PlayerSettings } from "../../lib/settings";
import { Slider, Switch } from "../ui";
import styles from "./game-settings.module.css";

const CONTROLS: readonly { bus: AudioBus; label: string; desc: string }[] = [
  { bus: "music", label: "Nhạc nền", desc: "Nhạc sáng, chiều, đêm và khi trời mưa." },
  { bus: "sfx", label: "Hiệu ứng", desc: "Tiếng bước chân, còi và thao tác giao diện." },
  { bus: "engine", label: "Động cơ xe", desc: "Tiếng máy khi lái xe." },
  { bus: "chat", label: "Âm lượng chat", desc: "Độ lớn của tiếng báo tin nhắn khu vực." },
  { bus: "voice", label: "Giọng nói", desc: "Âm báo tương tác và thoại nhân vật." },
];

export function AudioSettings({
  prefs,
  setPref,
}: {
  prefs?: Pick<PlayerSettings, "gpsSound" | "chatSound" | "chatDot">;
  setPref?: (patch: Partial<PlayerSettings>) => void;
}) {
  const previous = useRef({ ...getDefaultAudioVolumes() });
  const volumes = useSyncExternalStore(
    subscribeAudioVolumes,
    getAudioVolumes,
    getDefaultAudioVolumes,
  );

  return (
    <div className={styles.list}>
      <div className={styles.groupTitle}>Kênh âm lượng</div>
      {CONTROLS.map(({ bus, label, desc }) => {
        const pct = Math.round(volumes[bus] * 100);
        return (
          <div className={styles.row} key={bus}>
            <div className={styles.info}>
              <span className={styles.label}>{label}</span>
              <span className={styles.desc}>{desc}</span>
            </div>
            <div className={styles.ctl}>
              {(bus === "music" || bus === "sfx") && (
                <Switch
                  label={`Bật ${label.toLowerCase()}`}
                  checked={volumes[bus] > 0}
                  onChange={(enabled) => {
                    if (!enabled) previous.current[bus] = volumes[bus];
                    setAudioVolume(bus, enabled ? previous.current[bus] : 0);
                  }}
                />
              )}
              <div className={styles.sliderWrap}>
                <Slider
                  label={label}
                  min={0}
                  max={100}
                  value={pct}
                  onChange={(value) => setAudioVolume(bus, value / 100)}
                  onCommit={() => previewVolume(bus)}
                />
                <span className={`${styles.numBox} num`}>{pct}%</span>
              </div>
            </div>
          </div>
        );
      })}
      {prefs && setPref && (
        <>
          <div className={styles.groupTitle}>Thông báo âm thanh</div>
          <div className={styles.row}>
            <div className={styles.info}>
              <span className={styles.label}>Âm báo dẫn đường (GPS)</span>
              <span className={styles.desc}>Phát tiếng nhẹ khi tới gần ngã rẽ hoặc điểm giao đơn.</span>
            </div>
            <div className={styles.ctl}>
              <Switch
                label="Âm báo dẫn đường GPS"
                checked={prefs.gpsSound}
                onChange={(gpsSound) => setPref({ gpsSound })}
              />
            </div>
          </div>
          <div className={styles.row}>
            <div className={styles.info}>
              <span className={styles.label}>Âm thanh chat khu vực</span>
              <span className={styles.desc}>Phát tiếng khi người khác gửi tin nhắn trong khu vực.</span>
            </div>
            <div className={styles.ctl}>
              <Switch
                label="Âm thanh chat khu vực"
                checked={prefs.chatSound}
                onChange={(chatSound) => setPref({ chatSound })}
              />
            </div>
          </div>
          <div className={styles.row}>
            <div className={styles.info}>
              <span className={styles.label}>Chấm đỏ chat</span>
              <span className={styles.desc}>Báo có tin nhắn mới khi đang thu gọn khung chat.</span>
            </div>
            <div className={styles.ctl}>
              <Switch label="Chấm đỏ chat" checked={prefs.chatDot} onChange={(chatDot) => setPref({ chatDot })} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
