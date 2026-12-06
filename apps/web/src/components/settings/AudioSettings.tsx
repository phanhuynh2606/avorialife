"use client";

import {
  getAudioVolumes,
  getDefaultAudioVolumes,
  setAudioVolume,
  subscribeAudioVolumes,
  type AudioBus,
} from "@avoria/game-client/audio";
import { useSyncExternalStore } from "react";
import type { PlayerSettings } from "../../lib/settings";
import { Slider, Switch } from "../ui";
import styles from "./game-settings.module.css";

const CONTROLS: readonly { bus: AudioBus; label: string; desc: string }[] = [
  { bus: "music", label: "Nhạc nền", desc: "Nhạc theo 4 buổi trong ngày tại vườn và phố." },
  { bus: "sfx", label: "Hiệu ứng & Động cơ", desc: "Tiếng bước chân, còi, động cơ xe và thao tác giao diện." },
  { bus: "voice", label: "Giọng nói", desc: "Âm báo tương tác và thoại nhân vật." },
];

export function AudioSettings({
  prefs,
  setPref,
}: {
  prefs?: Pick<PlayerSettings, "gpsSound" | "chatSound">;
  setPref?: (patch: Partial<PlayerSettings>) => void;
}) {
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
              <div className={styles.sliderWrap}>
                <Slider
                  label={label}
                  min={0}
                  max={100}
                  value={pct}
                  onChange={(value) => setAudioVolume(bus, value / 100)}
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
              <span className={styles.desc}>Tắt nếu muốn yên tĩnh làm vườn hoặc khi khu phố đông người.</span>
            </div>
            <div className={styles.ctl}>
              <Switch
                label="Âm thanh chat khu vực"
                checked={prefs.chatSound}
                onChange={(chatSound) => setPref({ chatSound })}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
