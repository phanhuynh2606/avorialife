"use client";

import {
  SHIPPER_HANDOFF as H,
  type ShipperActive,
  type ShipperHandoffInput,
} from "@avoria/contracts";
import type { GameBridge } from "@avoria/game-client/bridge";
import { useEffect, useRef, useState } from "react";
import { shipperClockNow } from "../../hooks/use-shipper";
import styles from "./ShipperHandoffPanel.module.css";

type Props = {
  handoff: NonNullable<ShipperActive["handoff"]>;
  clockOffset: number;
  busy: boolean;
  error?: string;
  bridge?: GameBridge;
  onStep: (input: ShipperHandoffInput) => void;
};

export function ShipperHandoffPanel({
  handoff,
  clockOffset,
  busy,
  error,
  bridge,
  onStep,
}: Props) {
  const panel = useRef<HTMLElement>(null);
  const [now, setNow] = useState(shipperClockNow);
  const [remindHelmet, setRemindHelmet] = useState(false);
  const remaining = Math.max(0, (handoff.readyAt ?? 0) - (now + clockOffset));
  useEffect(() => {
    // Bảng làm mới đổi clockOffset giữa chừng; cập nhật giờ ngay để không kẹt ở số cũ khi đã quá hạn.
    setNow(shipperClockNow());
    if (!handoff.readyAt || handoff.readyAt <= shipperClockNow() + clockOffset) return;
    const timer = setInterval(() => {
      const current = shipperClockNow();
      setNow(current);
      if (current + clockOffset >= (handoff.readyAt ?? 0)) clearInterval(timer);
    }, 200);
    return () => clearInterval(timer);
  }, [handoff.readyAt, clockOffset]);
  useEffect(
    () =>
      bridge?.onEvent((event) => {
        if (event.type !== "shipperHandoffAnchor") return;
        panel.current?.style.setProperty("--handoff-x", `${event.x * 100}%`);
        panel.current?.style.setProperty("--handoff-y", `${event.y * 100}%`);
      }),
    [bridge],
  );
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof HTMLElement &&
          event.target.closest("input, textarea, [contenteditable]"))
      )
        return;
      const button = /^[1-3]$/.test(event.key)
        ? panel.current?.querySelector<HTMLButtonElement>(
            `button[data-key="${event.key}"]:not(:disabled)`,
          )
        : undefined;
      if (!button) return;
      event.preventDefault();
      button.click();
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  const [step] = handoff.actions;
  const cargoStep = step === H.LOAD_BULKY || step === H.UNLOAD_BULKY;
  const carProgress = handoff.carProgress;
  const waitingForCar = !!carProgress && remaining > 0;
  const primary: { label: string; input: ShipperHandoffInput } | null =
    cargoStep && carProgress
      ? {
          label: `${step === H.LOAD_BULKY ? "Chất hàng" : "Dỡ hàng"} · ${carProgress.count + 1}/${carProgress.total}`,
          input: { step, index: carProgress.count },
        }
      : step === H.EXIT_GROUP
        ? { label: "Trả nhóm khách", input: { step } }
        : step === H.INSPECT
      ? {
          label: `Kiểm bao ${(handoff.inspected ?? 0) + 1}`,
          input: { step, index: handoff.inspected ?? 0 },
        }
      : step === H.REPLACE
        ? { label: "Đổi bao bị lỗi", input: { step } }
        : step === H.STRAP
          ? { label: "Chằng thùng và nhận hàng", input: { step } }
          : step === H.CALL
            ? { label: "Gọi khách ra nhận", input: { step } }
            : step === H.GIVE
              ? { label: "Giao hàng cho khách", input: { step } }
              : step === H.TAKE
                ? { label: "Nhận hàng", input: { step } }
                : step === H.LOAN_HELMET
                  ? { label: "Đưa mũ và đón khách", input: { step } }
                  : step === H.RETURN_HELMET
                    ? { label: "Thu mũ và trả khách", input: { step } }
                    : null;
  const pack = step === H.PACK_CUP || step === H.PACK_FOOD ? step : null;
  return (
    <section
      ref={panel}
      className={`${styles.panel} ${bridge ? styles.anchored : ""}`}
      aria-label="Thao tác giao nhận Crab"
    >
      <h3>Giao nhận Crab</h3>
      {handoff.door && <p>Xuống xe và đi bộ tới cửa để giao hàng.</p>}
      {step === H.INSPECT && (
        <p>
          Đã kiểm {handoff.inspected}/{handoff.quantity} bao.
        </p>
      )}
      {step === H.REPLACE && <p>Bao vừa kiểm bị lỗi.</p>}
      {step === H.TAKE && remaining > 0 && <p>Quán đang chuẩn bị món · {Math.ceil(remaining / 1000)} giây</p>}
      {waitingForCar && (
        <p aria-live="polite">
          {carProgress.count ? "Đang chuyển hàng" : "Khách đang lên xe"} · {Math.ceil(remaining / 1000)} giây
        </p>
      )}
      {step === H.CAR_READY && !waitingForCar && <p>Giữ xe dừng để Crab xác nhận.</p>}
      {primary && (
        <button
          type="button"
          data-key="1"
          disabled={busy || waitingForCar || (step === H.TAKE && remaining > 0)}
          onClick={() => onStep(primary.input)}
        >
          <kbd>1</kbd> {primary.label}
        </button>
      )}
      {step === H.RETURN_HELMET &&
        handoff.actions.includes(H.LEAVE_HELMET) &&
        (remindHelmet ? (
          <>
            <p>Bạn chưa thu mũ của khách. Vẫn kết thúc chuyến?</p>
            <button
              type="button"
              data-key="2"
              disabled={busy}
              onClick={() => onStep({ step: H.LEAVE_HELMET })}
            >
              <kbd>2</kbd> Kết thúc chuyến
            </button>
          </>
        ) : (
          <button
            type="button"
            data-key="2"
            disabled={busy}
            onClick={() => setRemindHelmet(true)}
          >
            <kbd>2</kbd> Bỏ qua thu mũ
          </button>
        ))}
      {step === H.MATCH &&
        (remaining > 0 ? (
          <>
            <p>Quán đang chuẩn bị món · {Math.ceil(remaining / 1000)} giây</p>
            <progress
              aria-label="Quán chuẩn bị món"
              value={Math.max(0, (handoff.prepSeconds ?? 1) * 1000 - remaining)}
              max={(handoff.prepSeconds ?? 1) * 1000}
            />
          </>
        ) : (
          <>
            <p>
              Mã trên app · <b>{handoff.ticket}</b>. Chọn túi có mã trùng.
            </p>
            <div className={styles.choices}>
              {handoff.choices?.map((code, index) => (
                <button
                  key={code}
                  type="button"
                  data-key={index + 1}
                  disabled={busy}
                  onClick={() => onStep({ step: H.MATCH, index })}
                >
                  <kbd>{index + 1}</kbd> {code}
                </button>
              ))}
            </div>
          </>
        ))}
      {pack && (
        <div className={styles.pack}>
          <span
            draggable={!busy}
            onDragStart={(e) => e.dataTransfer.setData("text/plain", pack)}
          >
            {pack === H.PACK_CUP ? "Ly nước" : "Hộp đồ ăn"}
          </span>
          <button
            type="button"
            data-key="1"
            disabled={busy}
            onClick={() => onStep({ step: pack })}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!busy && e.dataTransfer.getData("text/plain") === pack)
                onStep({ step: pack });
            }}
          >
            <kbd>1</kbd>{" "}
            {pack === H.PACK_CUP
              ? "Đặt ly vào khay"
              : "Xếp hộp vào túi giữ nhiệt"}
          </button>
        </div>
      )}
      {step === H.PIN && (
        <>
          <p aria-live="polite">
            {handoff.callback ? "Khách gọi lại, nhắc mã" : "Khách đọc mã"} ·{" "}
            <b>{handoff.pin}</b>
          </p>
          {!handoff.callback && !!handoff.wrongPins && (
            <p>Mã chưa đúng. Bạn đã chọn sai {handoff.wrongPins} lần.</p>
          )}
          <div className={styles.choices} aria-label="Chọn mã nhận hàng">
            {pinChoices(handoff.pin ?? "").map((code, index) => (
              <button
                key={code}
                type="button"
                data-key={index + 1}
                disabled={busy}
                onClick={() => onStep({ step: H.PIN, pin: code })}
              >
                <kbd>{index + 1}</kbd> {code}
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

/** Mã đúng lẫn với 2 mã na ná (đảo 2 số cuối, lệch số đầu) để người chơi phải đọc kỹ thay vì gõ lại. */
export function pinChoices(pin: string): string[] {
  if (!/^\d{4}$/.test(pin)) return [];
  const bump = (digit: string) => String((Number(digit) + 1) % 10);
  const swapped = pin[2] === pin[3] ? pin.slice(0, 3) + bump(pin[3]!) : pin.slice(0, 2) + pin[3] + pin[2];
  const shifted = bump(pin[0]!) + pin.slice(1);
  const codes = [pin, swapped, shifted];
  const turn = [...pin].reduce((sum, digit) => sum + Number(digit), 0) % 3;
  return [...codes.slice(turn), ...codes.slice(0, turn)];
}
