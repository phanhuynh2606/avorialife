"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { GameBridge } from "@avoria/game-client/bridge";
import { useTouchControls } from "../../hooks/use-touch-controls";
import type { DriveMode, TouchControlMode } from "../../lib/settings";
import styles from "./mobile-drive.module.css";

const WHEEL_MAX_DEG = 120; // xoay vô lăng tới đây là đánh lái hết
const STICK_RADIUS = 44; // px, bán kính hành trình núm joystick

function tapVibrate(enabled: boolean) {
  if (enabled && typeof navigator !== "undefined") navigator.vibrate?.(12);
}

/** Cụm lái cảm ứng ngoài phố: tự ẩn/hiện theo touchMode; gửi trục analog cho cảnh 3D qua lệnh drivePad. */
export function MobileDriveControls({
  bridge,
  car,
  mode,
  leftHand,
  sens,
  touchMode = "auto",
  btnSize = 1,
  btnOpacity = 0.9,
  btnHeight = 0,
  haptic = true,
}: {
  bridge: GameBridge;
  car?: boolean;
  mode: DriveMode;
  leftHand: boolean;
  sens: number;
  touchMode?: TouchControlMode;
  btnSize?: number;
  btnOpacity?: number;
  btnHeight?: number;
  haptic?: boolean;
}) {
  const visible = useTouchControls(touchMode);
  const [driverView, setDriverView] = useState(false);
  useEffect(() => bridge.onEvent(event => {
    if (event.type === "driverView") setDriverView(event.active);
  }), [bridge]);
  const axes = useRef({ throttle: 0, turn: 0, drift: false });
  const braking = useRef(false);
  const send = (patch: Partial<typeof axes.current>) => {
    axes.current = { ...axes.current, ...patch };
    if (braking.current) axes.current.throttle = -1;
    bridge.send({ type: "drivePad", ...axes.current });
  };
  // rời phố hoặc đổi kiểu lái giữa chừng thì nhả hết, tránh xe tự chạy
  useEffect(() => () => {
    braking.current = false;
    axes.current = { throttle: 0, turn: 0, drift: false };
    bridge.send({ type: "drivePad", ...axes.current });
  }, [bridge, mode, visible, car]);
  useEffect(() => {
    if (!driverView || !visible) return;
    return () => bridge.send({ type: "driverLook", direction: null });
  }, [bridge, driverView, visible]);
  if (!visible) return null;

  const steer = mode === "wheel" ? <Wheel onTurn={(t) => send({ turn: t * sens })} />
    : mode === "joystick" ? <Stick onMove={(t, x) => send({ throttle: t, turn: x * sens })} />
      : <TurnButtons haptic={haptic} onTurn={(t) => send({ turn: t * sens })} />;
  const vars = {
    "--mdc-scale": String(btnSize),
    "--mdc-opacity": String(btnOpacity),
    "--mdc-lift": `${btnHeight}px`,
  } as CSSProperties;
  return (
    <div className={`${styles.root} ${leftHand ? styles.left : ""}`} style={vars}>
      {driverView && (
        <div className={styles.look}>
          {([["left", "Nhìn trái"], ["rear", "Nhìn sau"], ["right", "Nhìn phải"]] as const).map(([direction, label]) => (
            <Hold key={direction} label={label} haptic={haptic}
              onChange={on => bridge.send({ type: "driverLook", direction: on ? direction : null })} />
          ))}
        </div>
      )}
      <div className={styles.steer}>{steer}</div>
      <div className={styles.pedals}>
        <button
          type="button"
          className={`${styles.btn} ${styles.horn}`}
          aria-label="Còi xe"
          onClick={() => {
            tapVibrate(haptic);
            bridge.send({ type: "honk" });
          }}
        />
        {car && <Hold className={styles.drift} label="Drift" haptic={haptic} onChange={drift => send({ drift })} />}
        {mode !== "joystick" && (
          <Hold className={styles.gas} label="Ga" haptic={haptic} onChange={(on) => send({ throttle: on ? 1 : 0 })} />
        )}
        {/* Luôn giữ nút Phanh riêng cả khi dùng Joystick để phanh gấp hoặc giữ lùi dễ hơn */}
        <Hold className={styles.brake} label="Phanh" haptic={haptic} onChange={(on) => {
          braking.current = on;
          send({ throttle: 0 });
        }} />
      </div>
    </div>
  );
}

/** Nút giữ: bấm là bật, nhả/kéo ra ngoài là tắt (setPointerCapture để không kẹt khi trượt tay). */
function Hold({
  label,
  className,
  haptic = false,
  onChange,
}: {
  label: string;
  className?: string;
  haptic?: boolean;
  onChange(on: boolean): void;
}) {
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    tapVibrate(haptic);
    onChange(true);
  };
  return (
    <button type="button" className={`${styles.btn} ${className ?? ""}`} aria-label={label}
      onPointerDown={down} onPointerUp={() => onChange(false)} onPointerCancel={() => onChange(false)}
      onContextMenu={(e) => e.preventDefault()} />
  );
}

function TurnButtons({ haptic, onTurn }: { haptic: boolean; onTurn(turn: number): void }) {
  return (
    <div className={styles.turns}>
      <Hold className={styles.turnLeft} label="Rẽ trái" haptic={haptic} onChange={(on) => onTurn(on ? 1 : 0)} />
      <Hold className={styles.turnRight} label="Rẽ phải" haptic={haptic} onChange={(on) => onTurn(on ? -1 : 0)} />
    </div>
  );
}

/** Vô lăng: góc giữa tâm và ngón tay so với lúc chạm → đánh lái; thả tay tự trả về giữa. */
function Wheel({ onTurn }: { onTurn(turn: number): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ previous: number; degrees: number } | null>(null);
  const angleAt = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    // Cộng từng bước để không đảo hướng khi ngón tay đi qua nửa vòng.
    const angle = angleAt(e);
    const delta = ((angle - drag.current.previous + 540) % 360) - 180;
    drag.current.previous = angle;
    const deg = Math.max(-WHEEL_MAX_DEG, Math.min(WHEEL_MAX_DEG, drag.current.degrees + delta));
    drag.current.degrees = deg;
    ref.current!.style.transform = `rotate(${deg}deg)`;
    onTurn(-deg / WHEEL_MAX_DEG); // xoay theo chiều kim đồng hồ = rẽ phải
  };
  const end = () => {
    drag.current = null;
    ref.current!.style.transform = "";
    onTurn(0);
  };
  return (
    <div ref={ref} className={styles.wheel} role="slider" aria-label="Vô lăng" aria-valuenow={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { previous: angleAt(e), degrees: 0 };
      }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
  );
}

/** Joystick: kéo lên = ga, xuống = phanh/lùi, ngang = rẽ. */
function Stick({ onMove }: { onMove(throttle: number, turn: number): void }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!active.current) return;
    const r = base.current!.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) { dx *= STICK_RADIUS / len; dy *= STICK_RADIUS / len; }
    knob.current!.style.transform = `translate(${dx}px, ${dy}px)`;
    onMove(-dy / STICK_RADIUS, -dx / STICK_RADIUS);
  };
  const end = () => {
    active.current = false;
    knob.current!.style.transform = "";
    onMove(0, 0);
  };
  return (
    <div ref={base} className={styles.stick} role="slider" aria-label="Joystick" aria-valuenow={0}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); active.current = true; move(e); }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div ref={knob} className={styles.knob} />
    </div>
  );
}
