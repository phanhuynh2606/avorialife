"use client";

import { useEffect, useRef, useState } from "react";
import type { AnimationItem } from "lottie-web";
import styles from "./home.module.css";

const COVER_PAINT_DELAY_MS = 500;

export function HeroWind() {
  const element = useRef<HTMLDivElement>(null);
  const animation = useRef<AnimationItem | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPlaying(!motion.matches);

    function reduceMotion(event: MediaQueryListEvent) {
      if (event.matches) setPlaying(false);
    }

    motion.addEventListener("change", reduceMotion);
    return () => {
      motion.removeEventListener("change", reduceMotion);
      animation.current?.destroy();
      animation.current = null;
    };
  }, []);

  useEffect(() => {
    if (!playing) {
      animation.current?.pause();
      return;
    }
    if (animation.current) {
      animation.current.play();
      return;
    }
    let disposed = false;
    let startTimer: number | undefined;

    async function play() {
      try {
        const { default: lottie } =
          await import("lottie-web/build/player/lottie_light");
        const container = element.current;
        if (disposed || !container) return;
        animation.current = lottie.loadAnimation({
          container,
          path: "/images/landing/gio-qua-vuon.lottie.json",
          renderer: "svg",
          loop: true,
          autoplay: true,
        });
      } catch {
        if (!disposed) setPlaying(false);
      }
    }

    function schedulePlay() {
      // Give the cover a chance to paint before loading the animation player.
      startTimer = window.setTimeout(play, COVER_PAINT_DELAY_MS);
    }

    if (document.readyState === "complete") schedulePlay();
    else window.addEventListener("load", schedulePlay, { once: true });

    return () => {
      disposed = true;
      window.clearTimeout(startTimer);
      window.removeEventListener("load", schedulePlay);
    };
  }, [playing]);

  return (
    <>
      <div ref={element} className={styles.heroWind} aria-hidden="true" />
      <button
        type="button"
        className={styles.windControl}
        onClick={() => setPlaying((current) => !current)}
      >
        {playing ? "Dừng gió" : "Phát gió"}
      </button>
    </>
  );
}
