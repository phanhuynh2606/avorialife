import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Quaternion, Vector3 } from "three/webgpu";

import type { FpsLimit } from "../bridge";
import { useHeldMovementKeys } from "./use-player-movement-keys";
import { usePlayerPos } from "./use-player-pos";

const MOBILE_IDLE_FPS = 15;
const MOBILE_IDLE_AFTER_MS = 2000;
const MOTION_EPSILON = 0.001;

export function isGameFrameIdle(
  now: number,
  lastActivity: number,
  held: ReadonlySet<string>,
) {
  return held.size === 0 && now - lastActivity >= MOBILE_IDLE_AFTER_MS;
}

/** R3F advance() ở chế độ manual nhận thời gian tích lũy bằng giây. */
export function startGameFrameLoop(
  elapsedSeconds: number,
  advance: (seconds: number) => void,
  limitFps: FpsLimit,
  isIdle?: (now: number) => boolean,
) {
  const activeFrameMs = limitFps ? 1000 / limitFps : 0;
  let frameMs = activeFrameMs;
  let previous = performance.now();
  let next = previous + frameMs;
  let request = requestAnimationFrame(tick);
  function tick(now: number) {
    request = requestAnimationFrame(tick);
    const targetFrameMs = isIdle?.(now)
      ? 1000 / MOBILE_IDLE_FPS
      : activeFrameMs;
    if (targetFrameMs !== frameMs) {
      frameMs = targetFrameMs;
      next = previous + frameMs;
    }
    // Timestamp của trình duyệt có thể làm tròn ngay trước mốc 60 Hz.
    if (now <= previous || (frameMs && now + 0.5 < next)) return;
    elapsedSeconds += (now - previous) / 1000;
    previous = now;
    if (frameMs)
      next += (1 + Math.floor((now + 0.5 - next) / frameMs)) * frameMs;
    advance(elapsedSeconds);
  }
  return () => cancelAnimationFrame(request);
}

export function useGameFrameLoop(
  paused: boolean,
  limitFps: FpsLimit,
  allowIdle: boolean,
) {
  const get = useThree((state) => state.get);
  const player = usePlayerPos();
  const held = useHeldMovementKeys();
  const lastActivity = useRef(0);
  const idle = useRef(false);
  const pose = useRef({
    player: new Vector3(),
    camera: new Vector3(),
    rotation: new Quaternion(),
  });
  useFrame(({ camera }) => {
    if (!allowIdle) return;
    const last = pose.current;
    if (
      last.player.distanceToSquared(player) <= MOTION_EPSILON ** 2 &&
      last.camera.distanceToSquared(camera.position) <= MOTION_EPSILON ** 2 &&
      last.rotation.angleTo(camera.quaternion) <= MOTION_EPSILON
    )
      return;
    last.player.copy(player);
    last.camera.copy(camera.position);
    last.rotation.copy(camera.quaternion);
    lastActivity.current = performance.now();
  });

  useEffect(() => {
    idle.current = false;
    if (paused) return;
    let stop: (() => void) | undefined;
    function wake() {
      lastActivity.current = performance.now();
    }
    function isIdle(now: number) {
      idle.current = isGameFrameIdle(now, lastActivity.current, held.current);
      return idle.current;
    }
    function sync() {
      stop?.();
      stop = undefined;
      if (!document.hidden) {
        wake();
        const { clock, advance } = get();
        stop = startGameFrameLoop(
          clock.elapsedTime,
          advance,
          limitFps,
          allowIdle ? isIdle : undefined,
        );
      }
    }
    const inputEvents = [
      "pointerdown",
      "pointermove",
      "pointerup",
      "keydown",
      "keyup",
      "wheel",
    ] as const;
    if (allowIdle) {
      for (const event of inputEvents)
        window.addEventListener(event, wake, { capture: true, passive: true });
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      if (allowIdle) {
        for (const event of inputEvents)
          window.removeEventListener(event, wake, true);
      }
      stop?.();
    };
  }, [get, paused, limitFps, allowIdle, held]);
  return idle;
}
