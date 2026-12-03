"use client";

import {
  getAudioVolumes,
  getDefaultAudioVolumes,
  setAudioVolume,
  subscribeAudioVolumes,
  type AudioBus,
} from "@avoria/game-client/audio";
import { useSyncExternalStore } from "react";
import { Slider } from "../ui";

const CONTROLS: readonly { bus: AudioBus; label: string }[] = [
  { bus: "music", label: "Nhạc" },
  { bus: "sfx", label: "Hiệu ứng" },
  { bus: "voice", label: "Giọng nói" },
];

export function AudioSettings() {
  const volumes = useSyncExternalStore(
    subscribeAudioVolumes,
    getAudioVolumes,
    getDefaultAudioVolumes,
  );

  return (
    <div className="gpn-qlist">
      {CONTROLS.map(({ bus, label }) => (
        <div className="gpn-section" key={bus}>
          <b className="gpn-label">
            {label} · {Math.round(volumes[bus] * 100)}%
          </b>
          <Slider
            label={label}
            min={0}
            max={100}
            value={Math.round(volumes[bus] * 100)}
            onChange={(value) => setAudioVolume(bus, value / 100)}
          />
        </div>
      ))}
    </div>
  );
}
