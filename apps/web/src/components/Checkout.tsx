import { playSound } from "@avoria/game-client/audio";
import { useState, useEffect, useRef } from "react";
import type { CareerIntent, CareerView, Register } from "@avoria/contracts";
import styles from "./Checkout.module.css";

export function Checkout({
  shift,
  register: s,
  now,
  send,
  total,
}: {
  shift: NonNullable<CareerView["shift"]>;
  register: Register;
  now: number;
  send: (i: CareerIntent) => void;
  total: number;
}) {
  const [selected, select] = useState(0);
  const previous = useRef(s);
  useEffect(() => {
    const last = previous.current;
    if (s.mistakes > last.mistakes || s.shortages > last.shortages)
      playSound("ui_error");
    else if (s.scanned.length > last.scanned.length) playSound("ui_notify");
    else if (
      s.bag.length > last.bag.length ||
      s.change.length > last.change.length
    )
      playSound("ui_click");
    previous.current = s;
  }, [s]);
  const key = { id: shift.id, version: shift.version };
  const item = (i: number) => s.goods[s.basket[i]!]!;
  const bill = s.scanned.reduce((sum, i) => sum + item(i).price, 0);
  const paid = s.change.reduce((sum, n) => sum + n, 0);
  const command = (action: "scan" | "bag" | "return", index = selected) =>
    send({ ...key, action, index });
  const cancelled = s.cancelled !== null && !s.returned ? s.cancelled : null;
  const waiting = shift.completed + 1 < total && now >= s.nextCustomer;
  return (
    <div className={styles.store}>
      <div className={styles.queue}>
        <img
          src={
            shift.completed % 2
              ? "/icons/npc/npc_chi_lan.webp"
              : "/icons/npc/npc_anh_tin.webp"
          }
          width="34"
          height="34"
          alt=""
        />
        <b>
          Khách {shift.completed + 1}/{total}
        </b>
        <span>
          Chờ {Math.max(0, Math.floor((now - s.waitingSince) / 1000))}s
        </span>
        <b>{waiting ? "Thêm khách đợi" : "Tiệm Cô Mai"}</b>
      </div>
      <nav className={styles.line}>
        <button
          className={"gpn-btn" + (s.counter ? " alt" : "")}
          onClick={() => send({ ...key, action: "shelf" })}
        >
          Kệ hàng
        </button>
        <button
          className={"gpn-btn" + (s.counter ? "" : " alt")}
          onClick={() => send({ ...key, action: "counter" })}
        >
          Quầy tính tiền
        </button>
      </nav>
      <div className={styles.help} role="status">
        {shift.message}
      </div>
      {cancelled !== null && (
        <button
          className="gpn-btn danger"
          onClick={() => command("return", cancelled)}
        >
          Trả lại #{cancelled + 1} · {item(cancelled).name}
        </button>
      )}
      {!s.counter ? (
        <>
          <div className={styles.shelves}>
            {s.goods.map((g, i) => (
              <button
                key={g.name}
                onClick={() => send({ ...key, action: "stock", index: i })}
              >
                <span>
                  {g.name} · {g.price}
                </span>
                <div>
                  {Array.from({ length: s.shelf[i]! }, (_, j) => (
                    <img
                      key={j}
                      src={"/icons/food/" + g.icon + ".webp"}
                      alt=""
                    />
                  ))}
                </div>
                <b>+ Xếp hàng ({s.shelf[i]})</b>
              </button>
            ))}
          </div>
          <p>
            Giỏ đang chờ ·{" "}
            {s.basket
              .map((i, j) => (j === s.cancelled ? null : s.goods[i]!.name))
              .filter(Boolean)
              .join(", ")}
          </p>
          <small>
            Chạm kệ để xếp một món. Có thể quay lại kệ giữa lúc quét.
          </small>
        </>
      ) : (
        <>
          <div className={styles.line}>
            {s.basket.map((_, i) => (
              <button
                key={i}
                className={styles.product}
                aria-pressed={i === selected}
                disabled={i === s.cancelled && s.returned}
                draggable
                onDragStart={(e) => {
                  select(i);
                  e.dataTransfer.setData("text/plain", String(i));
                }}
                onClick={() => select(i)}
              >
                <img
                  src={"/icons/food/" + item(i).icon + ".webp"}
                  alt=""
                  draggable={false}
                />
                #{i + 1} {item(i).name}
                <small>
                  {i === s.cancelled
                    ? "Bỏ món"
                    : s.bag.includes(i)
                      ? "Trong túi"
                      : s.scanned.includes(i)
                        ? "Đã quét"
                        : item(i).price + " Xu"}
                </small>
              </button>
            ))}
          </div>
          <div className={styles.line}>
            {(["scan", "bag"] as const).map((a) => (
              <button
                key={a}
                className="gpn-btn alt"
                onClick={() => command(a)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = Number(e.dataTransfer.getData("text/plain"));
                  if (s.basket[id] !== undefined) command(a, id);
                }}
              >
                {a === "scan" ? "Quét" : "Bỏ túi"} #{selected + 1}
              </button>
            ))}
          </div>
          <div className={styles.bill}>
            <strong>Hóa đơn · {bill} Xu</strong>
            {s.scanned.map((i, j) => (
              <button
                key={j}
                onClick={() => send({ ...key, action: "void", index: j })}
              >
                #{i + 1} {item(i).name} · {item(i).price}{" "}
                {s.scanned.indexOf(i) < j ? "· Trùng" : ""} × Hủy
              </button>
            ))}
            {!s.scanned.length && <div>Chọn từng món → Quét → Bỏ túi</div>}
          </div>
          {s.transferAt !== null ? (
            <button
              className="gpn-btn alt"
              onClick={() => send({ ...key, action: "verify" })}
            >
              {s.verified
                ? "Đã nhận chuyển khoản"
                : s.transferAt && now >= s.transferAt
                  ? "Kiểm tra chuyển khoản"
                  : "Chờ chuyển khoản giả lập"}
            </button>
          ) : (
            <>
              <div>
                Khách đưa {s.cash} · Đã trả {paid} Xu
              </div>
              <div className={styles.line}>
                {s.notes.map((n, i) => (
                  <button
                    className="gpn-btn alt"
                    key={n}
                    onClick={() => send({ ...key, action: "note", index: i })}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className={styles.line}>
            {s.transferAt === null && (
              <button
                className="gpn-btn alt"
                disabled={!s.change.length}
                onClick={() => send({ ...key, action: "undo" })}
              >
                Rút lại
              </button>
            )}
            <button
              className="gpn-btn"
              onClick={() => send({ ...key, action: "checkout" })}
            >
              Giao giỏ
            </button>
          </div>
          <small>Tiền giả lập · không trừ ví</small>
        </>
      )}
    </div>
  );
}
