import { useState, useEffect, useRef } from "react";
import { playSound } from "@avoria/game-client/audio";
import type { CareerView, CareerIntent, Dining } from "@avoria/contracts";
import styles from "./Barista.module.css";

export function DiningRoom({
  shift,
  tables,
  now,
  send,
  total,
}: {
  shift: NonNullable<CareerView["shift"]>;
  tables: Dining;
  now: number;
  send: (i: CareerIntent) => void;
  total: number;
}) {
  const [selected, select] = useState(0);
  const tray = tables.filter((t) => t.state === "tray");
  const active =
    tables[selected]?.state === "tray"
      ? selected
      : tables.findIndex((t) => t.state === "tray");
  const ready = tables.filter(
    (t) => t.state === "cooking" && now >= t.readyAt,
  ).length;
  const previous = useRef({ ready, shift });
  useEffect(() => {
    const last = previous.current;
    if (shift.fixes > last.shift.fixes) playSound("ui_error");
    else if (
      ready > last.ready ||
      tables.some(
        (t, i) =>
          t.state === "dirty" && last.shift.dining?.[i]?.state !== "dirty",
      )
    )
      playSound("ui_notify");
    else if (shift.version !== last.shift.version) playSound("ui_click");
    previous.current = { ready, shift };
  }, [ready, shift, tables]);
  function act(
    action: Extract<CareerIntent, { index: number }>["action"],
    index: number,
  ) {
    send({ action, index, id: shift.id, version: shift.version });
  }
  return (
    <>
      <p aria-live="polite">{shift.message}</p>
      <b>
        Đã dọn {shift.completed}/{total} bàn · Bếp Dì Út
      </b>
      <div className={styles.tables}>
        {tables.map((t, i) => {
          const name = i === 0 ? "A" : "B";
          const seconds = Math.max(0, Math.ceil((t.readyAt - now) / 1000));
          const dirty = t.state === "dirty";
          const deliver = active >= 0 && !dirty;
          return (
            <div key={name}>
              <img
                width="56"
                height="56"
                src={"/icons/food/" + t.icon + ".webp"}
                alt=""
              />
              <div>{t.dish}</div>
              <strong>{t.noOnions ? "Không hành" : "Có hành"}</strong>
              <button
                className={deliver && active === i ? "gpn-btn" : "gpn-btn alt"}
                disabled={!dirty && !deliver && t.state !== "guest"}
                onClick={() =>
                  dirty
                    ? act("clear", i)
                    : deliver
                      ? act(i === 0 ? "deliverA" : "deliverB", active)
                      : act("order", i)
                }
              >
                {dirty ? "Dọn" : deliver ? "Giao" : "Bàn"} {name}
                {!dirty &&
                  !deliver &&
                  (t.state === "guest" ? " · Gọi món" : " · Đợi món")}
              </button>
              {t.state === "cooking" && (
                <button
                  className="gpn-btn"
                  disabled={seconds > 0}
                  onClick={() => act("collect", i)}
                >
                  {seconds ? "Nấu · " + seconds + "s" : "Lấy món " + name}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <b>Khay · {tray.length}/2</b>
      {!tray.length && (
        <div>Nhận hai phiếu trước khi lấy món để bưng cùng lượt.</div>
      )}
      {tables.map(
        (t, i) =>
          t.state === "tray" && (
            <button
              key={i}
              aria-pressed={active === i}
              className={active === i ? "gpn-btn" : "gpn-btn alt"}
              onClick={() => select(i)}
            >
              {active === i ? "✓ " : ""}
              {i === 0 ? "A" : "B"} · {t.dish} ·{" "}
              {t.noOnions ? "Không hành" : "Có hành"}
            </button>
          ),
      )}
    </>
  );
}
