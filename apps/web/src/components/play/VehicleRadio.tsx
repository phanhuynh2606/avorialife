"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  getRadioState,
  setRadioChannel,
  subscribeRadio,
} from "@avoria/game-client/audio";
import { nextRadioChannel, RADIO_CHANNELS } from "@avoria/game-config";
import { loadSettings, saveSettings, useSetting } from "../../lib/settings";
import styles from "./vehicle-radio.module.css";

interface VehicleRadioProps {
  riding: boolean;
  onToast: (message: string) => void;
}

export function VehicleRadio({ riding, onToast }: VehicleRadioProps) {
  const radio = useSyncExternalStore(
    subscribeRadio,
    getRadioState,
    getRadioState,
  );
  const remembered = useSetting("radioChannel");
  const channel = RADIO_CHANNELS.find((item) => item.id === radio.channel);
  const lastChannel = RADIO_CHANNELS.find((item) => item.id === remembered);
  const cycle = () => {
    if (!riding || !radio.available) return;
    const next = nextRadioChannel(radio.channel);
    setRadioChannel(next);
    if (next) saveSettings({ ...loadSettings(), radioChannel: next });
    onToast(
      next
        ? `Radio · ${RADIO_CHANNELS.find((item) => item.id === next)!.name}`
        : "Radio · Tắt",
    );
  };

  useEffect(() => {
    if (!riding) setRadioChannel(null);
    return () => {
      setRadioChannel(null);
    };
  }, [riding]);

  useEffect(() => {
    if (radio.error) onToast(radio.error);
  }, [radio.error, onToast]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.code !== "KeyO" ||
        event.repeat ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.defaultPrevented
      )
        return;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest(
            "input, textarea, select, [role=dialog], [role=combobox]",
          ))
      )
        return;
      if (!riding || !radio.available) return;
      event.preventDefault();
      cycle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!riding || !radio.available) return null;
  const label = channel ? `Radio · ${channel.name}` : "Radio · Tắt";
  return (
    <button
      type="button"
      data-vehicle-radio
      className={styles.radio}
      aria-label={`${label}. Chuyển kênh`}
      aria-pressed={!!channel}
      title={`${label} (O)${!channel && lastChannel ? ` · Kênh gần nhất: ${lastChannel.name}` : ""}`}
      onClick={cycle}
    >
      <img src="/brand/radio.webp" alt="" width={30} height={30} />
      <span>{channel ? channel.name : "Radio"}</span>
    </button>
  );
}
