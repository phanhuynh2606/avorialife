"use client";

import { useEffect, useRef, useState } from "react";
import type { GameBridge } from "@avoria/game-client/bridge";
import { useTouchControls } from "../../hooks/use-touch-controls";
import type { PlayerSettings } from "../../lib/settings";
import { walkJoystick } from "../../lib/walk-joystick";
import { MobileDriveControls } from "./MobileDriveControls";
import styles from "./mobile-walk.module.css";

const HOLD_MS = 350;
const GESTURE_SLOP = 6;
const CLICK_TIMEOUT_MS = 700;

interface MobileWalkControlsProps {
  bridge: GameBridge;
  prefs: PlayerSettings;
  outdoors: boolean;
}

export function MobileWalkControls({
  bridge,
  prefs,
  outdoors,
}: MobileWalkControlsProps) {
  const enabled = useTouchControls(prefs.touchControls);
  const [ride, setRide] = useState({ riding: false, car: false });
  useEffect(
    () =>
      bridge.onEvent((event) => {
        if (event.type === "rideControls") setRide({ riding: event.riding, car: !!event.car });
      }),
    [bridge],
  );

  if (!enabled) return null;
  if (outdoors && ride.riding) {
    return (
      <MobileDriveControls
        car={ride.car}
        bridge={bridge}
        mode={prefs.driveMode}
        leftHand={prefs.leftHand}
        sens={prefs.steerSens}
        touchMode={prefs.touchControls}
        btnSize={prefs.btnSize}
        btnOpacity={prefs.btnOpacity}
        btnHeight={prefs.btnHeight}
        haptic={prefs.haptic}
      />
    );
  }
  return <WalkSurface bridge={bridge} />;
}

interface Touch {
  x: number;
  y: number;
  startX: number;
  startY: number;
  side: "walk" | "camera" | "extra";
  consumed: boolean;
  dragging: boolean;
}

function WalkSurface({ bridge }: { bridge: GameBridge }) {
  const ring = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const visual = ring.current;
    const handle = knob.current;
    const scope = visual?.parentElement?.parentElement;
    if (!visual || !handle || !scope) return;
    const touches = new Map<number, Touch>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let suppressedClick: { x: number; y: number; until: number } | undefined;
    const onCanvas = (target: EventTarget | null) =>
      target instanceof HTMLCanvasElement &&
      scope.contains(target) &&
      !!target.closest("[data-walk-surface]");
    const stopWalking = () => {
      bridge.send({ type: "walkPad", x: 0, z: 0, running: false });
      visual.hidden = true;
    };
    const reset = () => {
      clearTimeout(timer);
      touches.clear();
      stopWalking();
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || !onCanvas(event.target)) return;
      const { pointerId, clientX: x, clientY: y } = event;
      const left = x < window.innerWidth / 2;
      const peers = [...touches.values()];
      const side = left
        ? peers.some((touch) => touch.side === "walk")
          ? "extra"
          : "walk"
        : peers.filter((touch) => touch.side === "camera").length < 2
          ? "camera"
          : "extra";
      const touch: Touch = {
        x,
        y,
        startX: x,
        startY: y,
        side,
        consumed: peers.length > 0,
        dragging: false,
      };
      touches.set(pointerId, touch);
      suppressedClick = undefined;
      if (side === "walk") {
        visual.style.left = `${x}px`;
        visual.style.top = `${y}px`;
        handle.style.transform = "";
        visual.hidden = false;
      }
      clearTimeout(timer);
      if (peers.length) {
        for (const peer of peers) peer.consumed = true;
      } else {
        timer = setTimeout(() => {
          touch.consumed = true;
          bridge.send({ type: "holdGround", pointerId });
        }, HOLD_MS);
      }
    };
    const move = (event: PointerEvent) => {
      const touch = touches.get(event.pointerId);
      if (!touch) return;
      // Giữ pointerdown/click cho R3F, chặn pointermove để camera mặc định không nhận cùng cử chỉ.
      event.stopPropagation();
      const { clientX: x, clientY: y } = event;
      const dx = x - touch.startX,
        dy = y - touch.startY;
      if (Math.hypot(dx, dy) > GESTURE_SLOP) {
        clearTimeout(timer);
        touch.consumed = true;
        touch.dragging = true;
      }
      const cameraPeer = [...touches.values()].find(
        (peer) => peer !== touch && peer.side === "camera",
      );
      if (touch.side === "walk") {
        const intent = walkJoystick(dx, dy);
        handle.style.transform = `translate(${intent.dx}px, ${intent.dy}px)`;
        bridge.send({
          type: "walkPad",
          x: intent.x,
          z: intent.z,
          running: intent.running,
        });
      } else if (touch.side === "camera" && cameraPeer) {
        const zoom =
          Math.hypot(x - cameraPeer.x, y - cameraPeer.y) -
          Math.hypot(touch.x - cameraPeer.x, touch.y - cameraPeer.y);
        bridge.send({ type: "touchCamera", dx: 0, dy: 0, zoom });
      } else if (touch.side === "camera" && touch.dragging) {
        bridge.send({
          type: "touchCamera",
          dx: x - touch.x,
          dy: y - touch.y,
          zoom: 0,
        });
      }
      touch.x = x;
      touch.y = y;
    };
    const end = (event: PointerEvent) => {
      const touch = touches.get(event.pointerId);
      if (!touch) return;
      clearTimeout(timer);
      touches.delete(event.pointerId);
      if (touch.side === "walk") stopWalking();
      if (touch.consumed) {
        suppressedClick = {
          x: event.clientX,
          y: event.clientY,
          until: performance.now() + CLICK_TIMEOUT_MS,
        };
      }
    };
    const click = (event: MouseEvent) => {
      if (event instanceof PointerEvent && event.pointerType !== "touch")
        return;
      const last = suppressedClick;
      if (
        !last ||
        performance.now() > last.until ||
        !onCanvas(event.target) ||
        Math.hypot(event.clientX - last.x, event.clientY - last.y) >
          GESTURE_SLOP
      )
        return;
      suppressedClick = undefined;
      event.stopPropagation();
    };
    const contextMenu = (event: MouseEvent) => {
      if (touches.size && onCanvas(event.target)) event.preventDefault();
    };
    const inputs = new AbortController();
    const capture = { capture: true, signal: inputs.signal };
    document.addEventListener("pointerdown", down, capture);
    document.addEventListener("pointermove", move, capture);
    document.addEventListener("pointerup", end, capture);
    document.addEventListener("pointercancel", end, capture);
    document.addEventListener("lostpointercapture", end, capture);
    document.addEventListener("click", click, capture);
    document.addEventListener("contextmenu", contextMenu, capture);
    document.addEventListener("visibilitychange", reset, capture);
    window.addEventListener("blur", reset, capture);
    window.addEventListener("resize", reset, capture);
    const unsubscribe = bridge.onEvent((event) => {
      if (event.type === "sceneLoading" && event.active) reset();
    });
    return () => {
      inputs.abort();
      unsubscribe();
      reset();
    };
  }, [bridge]);

  return (
    <div className={styles.ring} ref={ring} hidden aria-hidden="true">
      <div className={styles.knob} ref={knob} />
    </div>
  );
}
