import { useRef, useState, useEffect } from "react";
import type { FishingView } from "@avoria/game-client/bridge";
import styles from "./FishingPanel.module.css";

const WINDUP_MS = 1200;
interface FishingCastButtonProps {
  view: FishingView;
  cast: () => Promise<void>;
}

export function FishingCastButton({ view, cast }: FishingCastButtonProps) {
  const charge = useRef<{ id: number | string; start: number } | null>(null);
  const meter = useRef<HTMLProgressElement>(null);
  const frame = useRef(0);
  const [charging, setCharging] = useState(false);
  function start(id: number | string) {
    if (charge.current) return;
    charge.current = { id, start: performance.now() };
    setCharging(true);
    function draw() {
      if (!charge.current) return;
      view.power = Math.min(
        1,
        (performance.now() - charge.current.start) / WINDUP_MS,
      );
      if (meter.current) meter.current.value = view.power;
      if (view.power < 1) frame.current = requestAnimationFrame(draw);
    }
    draw();
  }
  function release(id?: number | string) {
    if (!charge.current || (id !== undefined && charge.current.id !== id))
      return;
    charge.current = null;
    cancelAnimationFrame(frame.current);
    setCharging(false);
    if (id !== undefined) void cast();
    else view.power = 0;
  }
  useEffect(() => {
    const cancel = () => release();
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
      cancelAnimationFrame(frame.current);
    };
  }, []);
  return (
    <button
      className={`gpn-btn ${styles.pull}`}
      autoFocus
      type="button"
      onPointerDown={(e) => {
        if (e.button !== 0 || charge.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start(e.pointerId);
      }}
      onPointerUp={(e) => release(e.pointerId)}
      onPointerCancel={(e) => {
        if (charge.current?.id === e.pointerId) release();
      }}
      // Không hủy khi mất capture: trên cảm ứng lostpointercapture có thể đến trước pointerup và nuốt lượt quăng.
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          if (!e.repeat) start(e.key);
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          release(e.key);
        }
      }}
      onClick={(e) => {
        if (!e.detail && !charge.current) void cast();
      }}
      onBlur={() => release()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {charging ? (
        <>
          Lực quăng <progress ref={meter} max={1} aria-label="Lực quăng" />
        </>
      ) : (
        <>
          <span className={styles.rod} aria-hidden="true" />
          Quăng câu
        </>
      )}
    </button>
  );
}
