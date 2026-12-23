"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CareerIntent, CareerView } from "@avoria/contracts";
import { DiningRoom } from "./DiningRoom";
import { DiningShift } from "./work/FoodShift";
import { Checkout } from "./Checkout";
import { BaristaShift } from "./work/DrinkShift";
import { ShopShift } from "./work/ShopShift";
import styles from "./Barista.module.css";

type Props = {
  view: CareerView;
  serverNow: number;
  send: (i: CareerIntent) => void;
};
export function Barista({ view: v, serverNow, send }: Props) {
  const c = v.shift,
    result = v.result;
  const [confirmQuit, confirm] = useState(false);
  const [minimized, minimize] = useState(false);
  const [hidden, hide] = useState("");
  const [plain, setPlain] = useState(false);
  const [now, setNow] = useState(serverNow);
  const released = useRef(false);
  useEffect(() => {
    const start = Date.now();
    const tick = () => setNow(serverNow + Date.now() - start);
    tick();
    const timer = setInterval(tick, c?.pouring ? 32 : 500);
    return () => clearInterval(timer);
  }, [serverNow, c?.pouring]);
  useEffect(() => {
    confirm(false);
    minimize(false);
  }, [c?.id]);
  function stop() {
    released.current = true;
    if (c?.pouring) send({ id: c.id, version: c.version, action: "stop" });
  }
  useEffect(() => {
    if (c?.pouring && released.current) stop();
    window.addEventListener("blur", stop);
    return () => window.removeEventListener("blur", stop);
  }, [c]);
  if (!c && (!result || hidden === result.id)) return null;
  if (c && minimized)
    return (
      <button
        className={styles.resume + " gpn-btn"}
        onClick={() => minimize(false)}
      >
        Trở lại quầy
      </button>
    );
  const t = c?.target;
  function pour(key: "base" | "milk") {
    return (
      (c?.[key] ?? 0) +
      (c?.pouring === key ? (Math.max(0, now - c.since) * 100) / v.pourMs : 0)
    );
  }
  function button(
    action: Extract<CareerIntent, { id: string; index?: never }>["action"],
    label: string,
    selected = false,
  ) {
    if (!c) return null;
    const hold = action === "base" || action === "milk";
    const act = () => {
      released.current = false;
      send({ id: c.id, version: c.version, action });
    };
    return (
      <button
        className={selected ? "gpn-btn" : "gpn-btn alt"}
        disabled={
          !!c.pouring &&
          c.pouring !== action &&
          action !== "stop" &&
          action !== "quit"
        }
        onPointerDown={
          hold
            ? (e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                act();
              }
            : undefined
        }
        onPointerUp={hold ? stop : undefined}
        onPointerCancel={hold ? stop : undefined}
        onKeyDown={
          hold
            ? (e) => {
                if (!e.repeat && (e.key === " " || e.key === "Enter")) act();
              }
            : undefined
        }
        onKeyUp={hold ? stop : undefined}
        onClick={hold ? undefined : act}
      >
        {label}
      </button>
    );
  }
  const dining = !!c?.dining || !!result?.restaurant;
  const retail = !!c?.register || !!result?.retail;
  const title = dining ? "Nhà hàng" : retail ? "Bán hàng" : "Pha chế";
  const card = dining ? v.restaurant : retail ? v.retail : v;
  const unit = dining ? "phiếu" : retail ? "giỏ" : "ly";
  const total = c?.endsAt ? v.cups : 1;
  if (c?.dining && !plain && !c.replaced && c.completed < total)
    return <DiningShift key={c.id} shift={c} tables={c.dining} now={now} total={total} send={send}
      onMinimize={() => minimize(true)} onFailed={() => setPlain(true)} />;
  if (c?.register && !plain && !c.replaced && c.completed < total)
    return (
      <ShopShift
        shift={c}
        register={c.register}
        total={total}
        left={Math.max(0, Math.ceil((c.deadline - now) / 1000))}
        now={now}
        send={send}
        onMinimize={() => minimize(true)}
        onFailed={() => setPlain(true)}
      />
    );
  if (c && t && !dining && !retail && !plain && !c.replaced && c.completed < total)
    return (
      <BaristaShift
        view={v}
        shift={c}
        total={total}
        serverNow={serverNow}
        left={Math.max(0, Math.ceil((c.deadline - now) / 1000))}
        onAct={(action) => {
          released.current = false;
          send({ id: c.id, version: c.version, action });
        }}
        onStop={stop}
        onMinimize={() => minimize(true)}
        onFailed={() => setPlain(true)}
      />
    );
  const share = (result?.completed ?? 0) / v.cups;
  const stars = share >= 1 ? 3 : share >= 0.6 ? 2 : share > 0 ? 1 : 0;
  const topping = (a: string) => (a === "pearls" ? "Trân châu" : "Pudding");
  // Đưa ra body để bảng nằm trên lời thoại hướng dẫn, không bị che nút.
  return createPortal(
    <div className={styles.backdrop} onKeyDown={(e) => e.stopPropagation()}>
      <section className={styles.panel} role="dialog" aria-label={title}>
        <header>
          <img
            src={
              dining
                ? "/icons/poi/quan_an_vat.webp"
                : retail
                  ? "/icons/poi/tiem_tien_loi.webp"
                  : "/icons/poi/tra_da_ba_tu.webp"
            }
            width="40"
            height="40"
            alt=""
          />
          <b>
            {title} · {card.title}
          </b>
          <strong>
            {c
              ? (c.endsAt ? "" : "Học · ") +
                Math.max(0, Math.ceil((c.deadline - now) / 1000)) +
                "s"
              : "Kết ca"}
          </strong>
        </header>
        {c && t ? (
          <>
            {c.replaced ? (
              <p>{c.message}</p>
            ) : c.completed < total && c.dining ? (
              <DiningRoom
                key={c.id}
                shift={c}
                tables={c.dining}
                now={now}
                send={send}
                total={total}
              />
            ) : c.completed < total && c.register ? (
              <Checkout
                key={c.completed}
                shift={c}
                register={c.register}
                now={now}
                send={send}
                total={total}
              />
            ) : c.completed < total ? (
              <>
                <div className={styles.ticket}>
                  <b>
                    Phiếu {c.completed + 1}/{total} · {t.drink}
                  </b>
                  <div>
                    Cốt {t.base} · Sữa {t.milk} · {t.sugar ? "Có" : "Không"}{" "}
                    đường
                  </div>
                  {t.ice ? "Nhiều đá" : "Ít đá"} · {topping(t.topping)}
                </div>
                <div className={styles.station}>
                  <div className={styles.glass}>
                    <div style={{ height: pour("base") + "%" }} />
                    <div
                      style={{
                        height: pour("milk") + "%",
                        background: "#ffedc4",
                      }}
                    />
                    <i style={{ bottom: t.base + "%" }} />
                    <i style={{ bottom: t.base + t.milk + "%" }} />
                    {c.topping && (
                      <div
                        className={
                          c.topping === "pearls"
                            ? styles.pearls
                            : styles.pudding
                        }
                      />
                    )}
                    {c.ice && <div className={styles.ice} />}
                    {c.topping && <span>{topping(c.topping)}</span>}
                  </div>
                  <div>
                    Giữ để rót · ±{v.tolerance}%
                    {button("base", "Cốt " + Math.round(pour("base")))}
                    {button("milk", "Sữa " + Math.round(pour("milk")))}
                    {c.pouring
                      ? button("stop", "Dừng")
                      : button("drain", "Chắt hết")}
                  </div>
                </div>
                <div className={styles.actions}>
                  {button(
                    "sugar",
                    c.sugar ? "Có đường" : "Không đường",
                    c.sugar,
                  )}
                  {button("ice", c.ice ? "Nhiều đá" : "Ít đá", c.ice)}
                  {button("pearls", "Trân châu", c.topping === "pearls")}
                  {button("pudding", "Pudding", c.topping === "pudding")}
                </div>
                <p aria-live="polite">{c.message}</p>
                <div className={styles.actions}>
                  {button("reset", "Làm lại")}
                  {c.mixed
                    ? button("serve", "Giao ly", true)
                    : button("shake", "Lắc ly", true)}
                </div>
              </>
            ) : (
              <p>
                Đã giao đủ {total} {unit}. Chờ bạn cùng ca xong là nhận công.
              </p>
            )}
            <div className={styles.actions}>
              {c.replaced ? null : confirmQuit ? (
                <>
                  <button
                    className="gpn-btn alt"
                    onClick={() => confirm(false)}
                  >
                    Tiếp tục
                  </button>
                  {button("quit", "Xác nhận bỏ ca")}
                </>
              ) : (
                <>
                  <button
                    className="gpn-btn alt"
                    onClick={() => minimize(true)}
                  >
                    Thu nhỏ
                  </button>
                  <button className="gpn-btn alt" onClick={() => confirm(true)}>
                    Bỏ ca
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          result && (
            <>
              {!result.quit && !result.practice && (
                <p className={styles.stars} role="img" aria-label={`${stars} trên 3 sao`}>
                  {"★".repeat(stars)}
                  {"☆".repeat(3 - stars)}
                </p>
              )}
              <p>
                {result.quit
                  ? "Đã bỏ ca"
                  : result.practice
                    ? result.completed
                      ? "Thẻ nhân viên " + title + " · Đã mở ca làm"
                      : "Hết giờ học, hãy thử lại"
                    : "Đã kết ca"}{" "}
                · {result.completed} {unit} · {result.fixes} lần sửa
              </p>
              {result.retail && (
                <p>
                  {result.mistakes} lỗi quét hoặc trả tiền · {result.shortages}{" "}
                  lần thiếu hàng
                </p>
              )}
              <p>
                {result.practice && !result.paid && !result.xp
                  ? "Ca thử để học nghề. Nhận ca chính thức để kiếm Xu và XP."
                  : `+${result.paid} Xu · +${result.xp} XP · ${card.points} điểm nghề`}
              </p>
              {!result.quit && !result.practice && !!v.nextAt && v.nextAt > now && (
                <p>Quầy mở ca mới sau {Math.ceil((v.nextAt - now) / 60000)} phút. Trong lúc chờ bạn cứ đi chơi hoặc làm việc khác.</p>
              )}
              <button className="gpn-btn" onClick={() => hide(result.id)}>
                Đóng
              </button>
            </>
          )
        )}
      </section>
    </div>,
    document.body,
  );
}
